import { getServerSession } from "next-auth";
import { NextRequest, NextResponse } from "next/server";
import { getConversationSessionKeyForMember, isMessageSenderBlockedInConversation } from "@/lib/app-conversations";
import { getAuthOptions } from "@/lib/auth-options";
import { resolveOrCreateUserIdForRequest } from "@/lib/request-user-identity";
import { notifyConversationMessage } from "@/server/conversation-realtime";
import { changeWatch, readWatch, readWatchAction, readWatchRoom } from "@/server/watch-together";

const NO_STORE = { headers: { "Cache-Control": "no-store" } };

async function requireWatchRoom(request: NextRequest, conversationId: string) {
  const session = await getServerSession(getAuthOptions());
  const { userId } = await resolveOrCreateUserIdForRequest({ request, session });
  if (!userId) return { response: NextResponse.json({ error: "unauthorized" }, { status: 401 }) };
  const sessionKey = await getConversationSessionKeyForMember({ conversationId, userId });
  const room = sessionKey ? await readWatchRoom(conversationId) : null;
  if (!sessionKey || !room) return { response: NextResponse.json({ error: "forbidden" }, { status: 403 }) };
  return { userId, sessionKey, room };
}

/** GET: what the room is watching now, and whether this person may change it. */
export async function getWatchResponse(request: NextRequest, conversationId: string) {
  const member = await requireWatchRoom(request, conversationId);
  if (member.response) return member.response;
  return NextResponse.json(await readWatch(conversationId, member.room, member.userId), NO_STORE);
}

/** POST { action, … } (WatchAction): changes it for everyone in the room, and answers what is on afterwards. */
export async function postWatchResponse(request: NextRequest, conversationId: string) {
  const member = await requireWatchRoom(request, conversationId);
  if (member.response) return member.response;
  const action = readWatchAction(await request.json().catch(() => null));
  if (!action) return NextResponse.json({ error: "invalid_action" }, { status: 400 });
  if (action.action !== "duration" && await isMessageSenderBlockedInConversation({ sessionKey: member.sessionKey, userId: member.userId })) {
    return NextResponse.json({ error: "blocked" }, { status: 403 });
  }
  const result = await changeWatch({ conversationId, room: member.room, userId: member.userId, action });
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.error === "forbidden" ? 403 : result.error === "nothing_on" ? 409 : 400 });
  }
  if (result.changed) await notifyConversationMessage(member.sessionKey, [], undefined, { timeoutMs: 3000 });
  return NextResponse.json(await readWatch(conversationId, member.room, member.userId), NO_STORE);
}
