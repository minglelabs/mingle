import { COIN_INSUFFICIENT_ERROR } from "@/lib/coin-errors";
import { resolveRoyceRoomHost, withRoyceInCall } from "@/server/voice/royce-room";
import { readCallAudioReport } from "@/server/voice/call-audio-report";
import { leaveVoiceRoomLater, leaveVoiceRoomNow, VOICE_ROOM_CLOSED_CALL_MS } from "@/server/voice/voice-room-leave";
import { isInvitedToStage, stageInviteResult } from "@/server/voice/voice-stage-invites";
import { noteStageInviteDeclined, watchStageInvite } from "@/server/voice/voice-stage-notices";
import { startedVoiceCallJustBefore } from "@/server/voice/voice-call-push-repeat";
import { markVoiceTalkLeftByChoice } from "@/server/voice/voice-talk-presence";
import { endRoyceRing, royceRing, ringRoyce, type HostRingState } from "@/server/voice/royce-room-ring";
import { canSpendCoins } from "@/server/coins/wallet";
import { after, NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { getAuthOptions } from "@/lib/auth-options";
import { getConversationSessionKeyForMember, listChannelMemberUserIdsBySessionKey, rejoinVoiceRoom } from "@/lib/app-conversations";
import { notifyConversationMessage } from "@/server/conversation-realtime";
import { sendPushNotificationForVoiceCallStarted } from "@/server/push-notifications";
import { resolveOrCreateUserIdForRequest } from "@/lib/request-user-identity";
import { prisma } from "@/lib/prisma";
import { listRoomIdentities, mintVoiceJoinToken, readLiveKitConfig, setRoomParticipantCanPublish, verifyLiveKitWebhook } from "@/server/voice/livekit-auth";
import { changeVoiceStage, isVoiceStageAction, isVoiceStageOpen } from "@/server/voice/voice-stage";
import { prismaVoiceStore } from "@/server/voice/prisma-voice-store";
import { VOICE_CALL_INVITE_MESSAGE_TEXT, VOICE_CALL_MESSAGE_TEXT, buildVoiceCallInviteMessageClientId, buildVoiceCallMessageClientId } from "@/lib/voice-call-message";
import {
  applyLiveKitWebhookEvent,
  getLiveCallView,
  joinVoiceCall,
  leaveVoiceCall,
  reconcileLiveCall,
  setVoiceInterpret,
  voiceCaptionViewers,
  type LiveKitWebhookEvent,
  type VoiceCallView,
  type VoiceStore,
  VoiceRoomFullError,
} from "@/server/voice/voice-calls";

export const runtime = "nodejs";

// Tests swap the store and the LiveKit lookup; production uses Prisma and LiveKit.
let store: VoiceStore = prismaVoiceStore;
let listIdentities: typeof listRoomIdentities = listRoomIdentities;
export function setVoiceStoreForTests(next: VoiceStore | null, lookup?: typeof listRoomIdentities) {
  store = next ?? prismaVoiceStore;
  listIdentities = lookup ?? listRoomIdentities;
}

// An open room's call has a stage (server/voice/voice-stage.ts): its host is
// the one who made the room. A chat room's call has none (null).
// `alwaysOn`: Royce's own room (server/voice/royce-room.ts), where everyone
// comes in listening and Royce is shown also while not in the call.
// `hostRing`: Royce is being called, or did not come (server/voice/royce-room-ring.ts).
type VoiceStageInfo = { hostUserId: string; alwaysOn?: boolean; open?: boolean; hostRing?: HostRingState };
let findStage = async (conversationId: string): Promise<VoiceStageInfo | null> => {
  const channel = await prisma.appConversationChannel.findUnique({
    where: { id: conversationId },
    select: { isPublic: true, ownerUserId: true },
  });
  if (!channel?.isPublic) return null;
  const royce = await resolveRoyceRoomHost(conversationId);
  return royce ? { hostUserId: royce, alwaysOn: true } : { hostUserId: channel.ownerUserId };
};
let updateCanPublish: typeof setRoomParticipantCanPublish = setRoomParticipantCanPublish;
export function setVoiceStageForTests(next: { findStage?: typeof findStage; updateCanPublish?: typeof setRoomParticipantCanPublish } | null) {
  if (next?.findStage) findStage = next.findStage;
  if (next?.updateCanPublish) updateCanPublish = next.updateCanPublish;
}

/**
 * The call as the app reads it: with `stage` (who the host is) when the room's
 * call has one. `open` there is whether anyone may step up now: while the
 * host is not in the call (isVoiceStageOpen). Only the host reads what came of
 * an invitation.
 */
async function withStage<T extends VoiceCallView>(call: T, stage: VoiceStageInfo | null, conversationId: string, viewerUserId: string): Promise<T & { stage: VoiceStageInfo | null }> {
  // Royce is always shown in Royce's room; who is really in the call decides the rest.
  const shown = stage?.alwaysOn ? await withRoyceInCall(call, viewerUserId).catch(() => call) : call;
  const now = Date.now();
  const participants = stage
    ? shown.participants.map((participant) => {
      if (participant.role !== "listener") return participant;
      if (isInvitedToStage(call.id, participant.userId, now)) return { ...participant, invited: true };
      const inviteResult = viewerUserId === stage.hostUserId ? stageInviteResult(call.id, participant.userId, now) : null;
      return inviteResult ? { ...participant, inviteResult } : participant;
    })
    : shown.participants;
  const here = call.participants.map((participant) => participant.userId);
  const hostRing = stage?.alwaysOn && !here.includes(stage.hostUserId) ? royceRing(conversationId) : null;
  const view = stage ? { ...stage, open: isVoiceStageOpen(stage, here), ...(hostRing ? { hostRing } : {}) } : null;
  return { ...shown, participants, stage: view };
}

type MemberCheck = { userId: string; sessionKey: string } | { response: NextResponse };

/**
 * `comeBack`: someone whose talk in a voice room broke off long enough to be
 * out of the room (voice-room-leave.ts), and whose app joins again, is let in.
 */
async function requireChannelMember(request: NextRequest, conversationId: string, options: { comeBack?: boolean } = {}): Promise<MemberCheck> {
  const session = await getServerSession(getAuthOptions());
  const resolvedUser = await resolveOrCreateUserIdForRequest({ request, session });
  if (!resolvedUser.userId) {
    return { response: NextResponse.json({ error: "unauthorized" }, { status: 401 }) };
  }
  const identity = { conversationId, userId: resolvedUser.userId };
  let sessionKey = await getConversationSessionKeyForMember(identity);
  if (!sessionKey && options.comeBack && await rejoinVoiceRoom(identity).catch(() => false)) {
    sessionKey = await getConversationSessionKeyForMember(identity);
  }
  if (!sessionKey) {
    return { response: NextResponse.json({ error: "forbidden" }, { status: 403 }) };
  }
  return { userId: resolvedUser.userId, sessionKey };
}

// The list shows which rooms have a live call: a join or leave refreshes the
// list of every member. A failure only delays that until the next refresh.
function refreshMemberLists(sessionKey: string) {
  after(async () => {
    try {
      const memberUserIds = await listChannelMemberUserIdsBySessionKey(sessionKey);
      await notifyConversationMessage("", memberUserIds, undefined, { timeoutMs: 3000 });
    } catch (error) {
      console.warn("[voice] list_refresh_failed", error instanceof Error ? error.name : "unknown");
    }
  });
}

// A call that starts leaves a message in the room ("<name> started a voice
// talk", with a Join button): members who were not looking see it when they
// open the room, and can join from it as long as the call is live. One per
// call: a retried start finds the message already there.
// Somebody in the call may put the card in the room again as an invitation
// (`inviteId`), once the first one has scrolled away.
let announceCallStarted = async (input: { sessionKey: string; callId: string; starterUserId: string; inviteId?: string }) => {
  const clientMessageId = input.inviteId ?? buildVoiceCallMessageClientId(input.callId);
  await prisma.appMessage.upsert({
    where: { sessionKey_clientMessageId: { sessionKey: input.sessionKey, clientMessageId } },
    update: {},
    create: {
      userId: input.starterUserId,
      sessionKey: input.sessionKey,
      clientMessageId,
      sourceLanguage: "en",
      metadata: { voiceCall: { callId: input.callId, ...(input.inviteId ? { invite: true } : {}) } },
      contents: { create: { contentType: "SOURCE", language: "en", text: input.inviteId ? VOICE_CALL_INVITE_MESSAGE_TEXT : VOICE_CALL_MESSAGE_TEXT } },
    },
  });
  // Open rooms load the new message; lists show it as the latest.
  const memberUserIds = await listChannelMemberUserIdsBySessionKey(input.sessionKey);
  await notifyConversationMessage(input.sessionKey, memberUserIds, undefined, { timeoutMs: 3000 });
};
export function setVoiceCallAnnouncerForTests(next: typeof announceCallStarted | null) {
  if (next) announceCallStarted = next;
}

// Reading the call also frees the seats of apps that were closed without
// leaving (LiveKit no longer has them), so a phone that only looks at the
// room sees who is really there. Every open room reads this every few
// seconds; LiveKit is asked at most once per interval per room.
const READ_RECONCILE_INTERVAL_MS = 5_000;
const lastReadReconcileAt = new Map<string, number>();
export function resetVoiceReadReconcileForTests() {
  lastReadReconcileAt.clear();
}

async function reconcileOnRead(conversationId: string) {
  const config = readLiveKitConfig();
  if (!config) return;
  const now = Date.now();
  if (now - (lastReadReconcileAt.get(conversationId) ?? 0) < READ_RECONCILE_INTERVAL_MS) return;
  lastReadReconcileAt.set(conversationId, now);
  if (lastReadReconcileAt.size > 2000) {
    for (const [key, at] of lastReadReconcileAt) {
      if (now - at > 60_000) lastReadReconcileAt.delete(key);
    }
  }
  await reconcileLiveCall(store, {
    channelId: conversationId,
    listIdentities: (room) => listIdentities(config, room),
  }).catch((error) => console.warn("[voice] read_reconcile_failed", error instanceof Error ? error.name : "unknown"));
}

export async function getVoiceCallResponse(request: NextRequest, conversationId: string) {
  const member = await requireChannelMember(request, conversationId);
  if ("response" in member) return member.response;
  await reconcileOnRead(conversationId);
  const call = await getLiveCallView(store, conversationId);
  // The starter may have left the call; their name still says who started it.
  if (call?.startedBy && call.startedBy.name === null) {
    const starter = await prisma.user.findUnique({ where: { id: call.startedBy.userId }, select: { name: true } }).catch(() => null);
    call.startedBy = { ...call.startedBy, name: starter?.name ?? null };
  }
  const stage = call ? await findStage(conversationId).catch(() => null) : null;
  return NextResponse.json({ call: call ? await withStage(call, stage, conversationId, member.userId) : null });
}

function readLang(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return /^[A-Za-z]{2,3}(?:[-_][A-Za-z0-9]{2,8})?$/.test(trimmed) ? trimmed : null;
}

async function isDuoCallRoom(conversationId: string): Promise<boolean> {
  try {
    const row = await prisma.appConversationChannel.findUnique({ where: { id: conversationId }, select: { isDuoCall: true } });
    return row?.isDuoCall === true;
  } catch {
    return false;
  }
}

export async function postVoiceCallTokenResponse(request: NextRequest, conversationId: string) {
  const member = await requireChannelMember(request, conversationId, { comeBack: true });
  if ("response" in member) return member.response;

  let body: { lang?: unknown; interpret?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }
  const lang = readLang(body.lang);
  if (!lang) return NextResponse.json({ error: "invalid_lang" }, { status: 400 });
  // The call carries the original voices only. Translated speech comes from
  // the room itself: each phone's STT posts room messages, and the room's
  // speaker / earphone mode reads them aloud. There is no interpreter bot,
  // so `interpret` from older apps is ignored.
  const interpretOn = false;

  const config = readLiveKitConfig();
  if (!config) return NextResponse.json({ error: "voice_unavailable" }, { status: 503 });

  // Free seats left by apps that dropped without saying goodbye.
  await reconcileLiveCall(store, {
    channelId: conversationId,
    listIdentities: (room) => listIdentities(config, room),
  }).catch((error) => console.warn("[voice] reconcile_failed", error));

  // Not knowing is not "no stage": in Royce's room that would tell every member.
  let stageKnown = true;
  const stage = await findStage(conversationId).catch(() => { stageKnown = false; return null; });
  let joined;
  try {
    joined = await joinVoiceCall(store, { channelId: conversationId, userId: member.userId, lang, interpretOn, ...(stage ? { stage } : {}) });
  } catch (error) {
    if (error instanceof VoiceRoomFullError) {
      return NextResponse.json({ error: "voice_room_full" }, { status: 409 });
    }
    throw error;
  }
  const { created, ...call } = joined;

  refreshMemberLists(member.sessionKey);
  // A 1:1 voice talk from a post rang its author already (server/post-calls.ts):
  // its hidden room gets no "started a voice talk" message and no second push.
  // Royce's room is always open: a call starting there is nobody's
  // news, so no message and no push either.
  const duoCall = created ? await isDuoCallRoom(conversationId) : false;
  if (created && !duoCall && stageKnown && !stage?.alwaysOn) {
    // Everyone else in the room gets a voice talk push; tapping it opens the
    // room, where the panel offers Join or Decline.
    const sessionKey = member.sessionKey;
    const starterUserId = member.userId;
    after(async () => {
      try {
        await announceCallStarted({ sessionKey, callId: call.id, starterUserId });
      } catch (error) {
        console.error("[voice] start_message_failed", error instanceof Error ? error.name : "unknown");
      }
      try {
        if (await startedVoiceCallJustBefore({ channelId: conversationId, starterUserId, callId: call.id })) return;
        const memberUserIds = await listChannelMemberUserIdsBySessionKey(sessionKey);
        await sendPushNotificationForVoiceCallStarted({ channelId: conversationId, callId: call.id, starterUserId, memberUserIds });
      } catch (error) {
        console.error("[voice] start_push_failed", error instanceof Error ? error.name : "unknown");
      }
    });
  }

  if (stage?.alwaysOn) {
    const { hostUserId } = stage;
    const hostIsIn = (view: VoiceCallView) => view.participants.some((participant) => participant.userId === hostUserId);
    if (member.userId === hostUserId) endRoyceRing();
    else if (!hostIsIn(call)) {
      const visitorUserId = member.userId;
      after(() => ringRoyce({
        conversationId,
        callId: call.id,
        visitorUserId,
        hostUserId,
      }).catch((error) => console.error("[royce-room] ring_failed", error instanceof Error ? error.name : "unknown")));
    }
  }

  const self = call.participants.find((participant) => participant.userId === member.userId);
  const displayName = self?.name
    ?? (await prisma.user.findUnique({ where: { id: member.userId }, select: { name: true } }))?.name
    ?? "";

  const token = mintVoiceJoinToken({
    config,
    room: call.room,
    identity: member.userId,
    name: displayName,
    attributes: { lang, interpret: interpretOn ? "on" : "off", role: self?.role ?? "speaker" },
    // A listener hears the call; the stage (and so the voice) is the host's to give.
    canPublish: self?.role !== "listener",
  });
  // A listener's pass. The media server may still let this person talk on a
  // connection it has (they were on the stage, and the seat was given up or
  // lost since): it is told too, so no microphone stays open behind a
  // listener's seat. Someone not connected yet: it answers "not found".
  if (stage && self?.role === "listener") {
    const room = call.room;
    const identity = member.userId;
    after(async () => {
      await updateCanPublish(config, { room, identity, canPublish: false });
    });
  }

  return NextResponse.json({ url: config.url, token, room: call.room, identity: member.userId, call: await withStage(call, stage, conversationId, member.userId) });
}

/**
 * POST { action, userId? }: the stage of an open room's call. A listener
 * raises or lowers a hand, a speaker steps down, and the host asks someone up
 * on the stage (`invite`; they answer with `accept_invite` or `decline_invite`,
 * and a raised hand is a yes already) or takes them off it (`remove`). Answers
 * the call as it is afterwards.
 */
export async function postVoiceCallStageResponse(request: NextRequest, conversationId: string) {
  const member = await requireChannelMember(request, conversationId);
  if ("response" in member) return member.response;
  const body = await request.json().catch(() => null) as { action?: unknown; userId?: unknown } | null;
  if (!isVoiceStageAction(body?.action)) return NextResponse.json({ error: "invalid_action" }, { status: 400 });
  const stage = await findStage(conversationId);
  if (!stage) return NextResponse.json({ error: "no_stage" }, { status: 409 });
  const result = await changeVoiceStage(store, {
    channelId: conversationId,
    actorUserId: member.userId,
    hostUserId: stage.hostUserId,
    action: body.action,
    targetUserId: typeof body.userId === "string" ? body.userId : null,
  });
  if (!result.ok) {
    const status = result.error === "forbidden" ? 403 : result.error === "invalid_target" ? 400 : 409;
    return NextResponse.json({ error: result.error }, { status });
  }
  // For the host, in the chat as well as on the panel (voice-stage-notices.ts).
  const invite = { conversationId, sessionKey: member.sessionKey, callId: result.call.id };
  if (result.invitedUserId) watchStageInvite({ ...invite, userId: result.invitedUserId });
  if (result.declined) after(() => noteStageInviteDeclined({ ...invite, userId: member.userId }));
  if (result.changed) {
    // The media server takes the voice away at once (or allows it again).
    const config = readLiveKitConfig();
    if (config) {
      await updateCanPublish(config, { room: result.call.room, identity: result.changed.userId, canPublish: result.changed.role === "speaker" });
    }
    refreshMemberLists(member.sessionKey);
  }
  return NextResponse.json({ call: await withStage(result.call, stage, conversationId, member.userId), changed: result.changed, invited: result.invitedUserId ?? null });
}

/**
 * POST: somebody in the call invites the room to it again: a card with the
 * Join button at the bottom of the chat, and a push to those not in the call.
 */
export async function postVoiceCallInviteResponse(request: NextRequest, conversationId: string) {
  const member = await requireChannelMember(request, conversationId);
  if ("response" in member) return member.response;
  const call = await getLiveCallView(store, conversationId);
  const inCall = call?.participants.map((participant) => participant.userId) ?? [];
  if (!call || !inCall.includes(member.userId)) return NextResponse.json({ error: "not_in_call" }, { status: 409 });
  // A 1:1 voice talk from a post keeps its room without such messages.
  if (await isDuoCallRoom(conversationId)) return NextResponse.json({ error: "duo_call" }, { status: 409 });
  const inviteId = buildVoiceCallInviteMessageClientId(call.id, member.userId, Date.now());
  await announceCallStarted({ sessionKey: member.sessionKey, callId: call.id, starterUserId: member.userId, inviteId });
  after(async () => {
    try {
      const memberUserIds = (await listChannelMemberUserIdsBySessionKey(member.sessionKey)).filter((userId) => !inCall.includes(userId));
      await sendPushNotificationForVoiceCallStarted({ channelId: conversationId, callId: call.id, starterUserId: member.userId, memberUserIds, inviteId });
    } catch (error) {
      console.error("[voice] invite_push_failed", error instanceof Error ? error.name : "unknown");
    }
  });
  return NextResponse.json({ ok: true });
}

/**
 * POST { leaveRoom? }: out of the call. In a voice room, `leaveRoom` (the
 * person's own "leave") is out of the room at once as well; without it (the
 * app closing the call, which it also does to join again) that follows a
 * little later (voice-room-leave.ts).
 */
export async function postVoiceCallLeaveResponse(request: NextRequest, conversationId: string) {
  // Not only for members: the app says it after the room was left, and must
  // not stay behind in its call.
  const { userId } = await resolveOrCreateUserIdForRequest({ request, session: await getServerSession(getAuthOptions()) });
  if (!userId) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const sessionKey = await getConversationSessionKeyForMember({ conversationId, userId });
  const body = await request.json().catch(() => null) as { leaveRoom?: unknown; audio?: unknown } | null;
  const audio = readCallAudioReport(body?.audio);
  if (audio) console.log("[voice] call_audio", JSON.stringify({ userId, ...audio }));
  const result = await leaveVoiceCall(store, { channelId: conversationId, userId });
  if (body?.leaveRoom === true) {
    // No seat on the stage is kept for someone who left by choice.
    await changeVoiceStage(store, { channelId: conversationId, actorUserId: userId, hostUserId: userId, action: "step_down" })
      .catch((error) => console.warn("[voice] seat_give_up_failed", error instanceof Error ? error.name : "unknown"));
    if (sessionKey) await markVoiceTalkLeftByChoice(sessionKey, userId).catch((error) => console.warn("[voice] leave_mark_failed", error instanceof Error ? error.name : "unknown"));
    await leaveVoiceRoomNow({ conversationId, userId });
  } else {
    leaveVoiceRoomLater(conversationId, userId, VOICE_ROOM_CLOSED_CALL_MS);
  }
  if (sessionKey) refreshMemberLists(sessionKey);
  return NextResponse.json({ ok: true, ended: result.ended });
}

/**
 * POST { on }: turns this person's interpretation on or off in the room's
 * call (the server decides who reads each caption from this). Answers who has
 * it on.
 */
export async function postVoiceCallInterpretResponse(request: NextRequest, conversationId: string) {
  const member = await requireChannelMember(request, conversationId);
  if ("response" in member) return member.response;
  const body = await request.json().catch(() => null) as { on?: unknown } | null;
  if (typeof body?.on !== "boolean") return NextResponse.json({ error: "invalid_on" }, { status: 400 });
  // Interpretation is paid (captions and their read-aloud): it cannot be
  // turned on with no Hash. Turning it off is always allowed.
  if (body.on && !(await canSpendCoins(member.userId))) {
    return NextResponse.json({ error: COIN_INSUFFICIENT_ERROR }, { status: 402 });
  }
  const call = await setVoiceInterpret(store, { channelId: conversationId, userId: member.userId, on: body.on });
  if (!call) return NextResponse.json({ error: "not_in_call" }, { status: 409 });
  return NextResponse.json({ callId: call.id, viewers: voiceCaptionViewers(call) });
}

export async function postLiveKitWebhookResponse(request: NextRequest) {
  const config = readLiveKitConfig();
  if (!config) return NextResponse.json({ error: "voice_unavailable" }, { status: 503 });

  const rawBody = await request.text();
  const authorization = request.headers.get("authorization");
  if (!verifyLiveKitWebhook({ config, rawBody, authorization })) {
    return NextResponse.json({ error: "invalid_signature" }, { status: 401 });
  }

  let event: LiveKitWebhookEvent;
  try {
    event = JSON.parse(rawBody) as LiveKitWebhookEvent;
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  try {
    const result = await applyLiveKitWebhookEvent(store, event);
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    // e.g. an identity that is not a user. Answer 200 so LiveKit does not
    // retry an event that will never apply; the log keeps it visible.
    console.error("[voice] webhook_apply_failed", event.event, error);
    return NextResponse.json({ ok: false, handled: false });
  }
}
