import { timingSafeEqual } from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { buildVoiceCaptionClientMessageId, buildVoiceCaptionTag, voiceCaptionLineStartedAtMs } from "@/lib/voice-caption";
import { chargeCoinUsageSafely } from "@/server/coins/wallet";
import { notifyConversationMessage } from "@/server/conversation-realtime";
import { prismaVoiceStore } from "@/server/voice/prisma-voice-store";
import { setVoiceInterpret, voiceCaptionPayer } from "@/server/voice/voice-calls";

// Reports from the voice interpreter (mingle-voice-agent, app-report.ts). It
// joins a voice talk while someone there has interpretation on, writes down
// each speaker from the call audio, and tells the app about each line and
// each translation it read aloud.

/**
 * Out of Hash in the middle of a call: this person's interpretation goes off
 * on the server, so no more captions are saved for them and nobody is charged
 * in their place. Their phone turns the call's switch off when it next reads
 * the wallet. Never throws: billing must not break a caption.
 */
async function stopInterpretationForExhaustedUser(channelId: string, userId: string): Promise<void> {
  try {
    await setVoiceInterpret(prismaVoiceStore, { channelId, userId, on: false });
  } catch (error) {
    console.warn("[voice] interpret_off_on_exhausted_failed", error instanceof Error ? error.message : String(error));
  }
}

/** The shared secret: VOICE_INTERNAL_SECRET, else the realtime secret both already have in one container. */
export function readVoiceInternalSecret(env: NodeJS.ProcessEnv = process.env): string {
  return (env.VOICE_INTERNAL_SECRET || env.MINGLE_REALTIME_SECRET || "").trim();
}

export function isVoiceInternalRequestAuthorized(given: string | null, env: NodeJS.ProcessEnv = process.env): boolean {
  const secret = readVoiceInternalSecret(env);
  if (!secret || !given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

const LANG = /^[A-Za-z]{2,3}(?:[-_][A-Za-z0-9]{2,8})?$/;
const str = (value: unknown, max: number) => (typeof value === "string" && value.trim() ? value.trim().slice(0, max) : null);

export type VoiceCaptionReport = {
  room: string;
  id: string;
  speaker: string;
  lang: string;
  text: string;
  translations: Record<string, string>;
  durationMs: number;
  /** When the line started (ms since epoch), 0 when not said. */
  startedAt: number;
};

/** Soniox's end-of-line marks and half letters: never words (owner, 2026-12-31). The interpreter takes them out already; this is the last gate before a room. */
function spokenWords(value: unknown): unknown {
  return typeof value === "string" ? value.replace(/<\/?(?:end|fin)>/gi, " ").replace(/\uFFFD/g, "").replace(/ {2,}/g, " ") : value;
}

export function parseVoiceCaptionReport(body: unknown): VoiceCaptionReport | null {
  if (!body || typeof body !== "object") return null;
  const record = body as Record<string, unknown>;
  const room = str(record.room, 200);
  const id = str(record.id, 200);
  const speaker = str(record.speaker, 100);
  const lang = str(record.lang, 20);
  const text = str(spokenWords(record.text), 4000);
  if (!room || !id || !speaker || !lang || !LANG.test(lang) || !text) return null;
  const translations: Record<string, string> = {};
  if (record.translations && typeof record.translations === "object" && !Array.isArray(record.translations)) {
    for (const [key, value] of Object.entries(record.translations as Record<string, unknown>)) {
      const translated = str(spokenWords(value), 4000);
      if (LANG.test(key) && translated && key !== lang) translations[key] = translated;
    }
  }
  const durationMs = typeof record.durationMs === "number" && Number.isFinite(record.durationMs)
    ? Math.max(0, Math.min(10 * 60_000, Math.round(record.durationMs)))
    : 0;
  const startedAt = typeof record.startedAt === "number" && Number.isFinite(record.startedAt) && record.startedAt > 0
    ? Math.round(record.startedAt)
    : 0;
  return { room, id, speaker, lang, text, translations, durationMs, startedAt };
}

export type VoicePlaybackReport = { room: string; id: string; lang: string; listeners: string[]; audioMs: number };

export function parseVoicePlaybackReport(body: unknown): VoicePlaybackReport | null {
  if (!body || typeof body !== "object") return null;
  const record = body as Record<string, unknown>;
  const room = str(record.room, 200);
  const id = str(record.id, 200);
  const lang = str(record.lang, 20);
  if (!room || !id || !lang || !LANG.test(lang)) return null;
  const listeners = Array.isArray(record.listeners)
    ? [...new Set(record.listeners.map((value) => str(value, 100)).filter((value): value is string => !!value))]
    : [];
  const audioMs = typeof record.audioMs === "number" && Number.isFinite(record.audioMs)
    ? Math.max(0, Math.min(10 * 60_000, Math.round(record.audioMs)))
    : 0;
  return { room, id, lang, listeners, audioMs };
}

/** The live call of a LiveKit room, with who is in it now. */
async function findLiveCallByRoom(room: string) {
  return prisma.appVoiceCall.findFirst({
    where: { livekitRoom: room, status: "live" },
    select: {
      id: true,
      channelId: true,
      channel: { select: { sessionKey: true } },
      participants: { where: { leftAt: null }, select: { userId: true, interpretOn: true } },
    },
  });
}

/**
 * Saves a line said in the call as a caption: a room message from the
 * speaker that only the people with interpretation on (and the speaker) read.
 * Its speech-to-text is charged to one reader (`voiceCaptionPayer`).
 */
export async function recordVoiceCaption(report: VoiceCaptionReport): Promise<"saved" | "no_call" | "no_readers"> {
  const call = await findLiveCallByRoom(report.room);
  if (!call || !call.participants.some((participant) => participant.userId === report.speaker)) return "no_call";
  const payer = voiceCaptionPayer(call, report.speaker);
  if (!payer) return "no_readers";
  const tag = buildVoiceCaptionTag({
    callId: call.id,
    speakerUserId: report.speaker,
    viewers: call.participants.filter((participant) => participant.interpretOn).map((participant) => participant.userId),
  });
  const sessionKey = call.channel.sessionKey;
  const clientMessageId = buildVoiceCaptionClientMessageId(report.id);
  const targetLanguages = Object.keys(report.translations);
  // The same fields a spoken message has (log-client-event), so it is drawn
  // the same; only `voiceCaption` differs. Ordered by when the line started,
  // where its live bubble already stood (a time from the future is ignored).
  const firstWordsAt = voiceCaptionLineStartedAtMs(report.id) ?? report.startedAt;
  const startedAt = firstWordsAt > Date.now() - 60 * 60_000 && firstWordsAt <= Date.now() + 5_000 ? firstWordsAt : Date.now();
  const metadata: Prisma.JsonObject = {
    clientMessageId,
    sourceLanguage: report.lang,
    provider: "voice-interpreter",
    model: null,
    infrastructureProvider: null,
    translationLanguages: targetLanguages,
    translationTargetLanguages: targetLanguages,
    orderStartedAtMs: startedAt,
    clientMetadata: {
      reason: "voice_interpreter",
      singleLanguageMode: false,
      skipTranslation: false,
      hasInlineTts: false,
      speaker: null,
    },
    voiceCaption: tag,
  };
  const message = await prisma.appMessage.upsert({
    where: { sessionKey_clientMessageId: { sessionKey, clientMessageId } },
    update: {},
    create: {
      userId: report.speaker,
      sessionKey,
      clientMessageId,
      sourceLanguage: report.lang,
      sttDurationMs: report.durationMs,
      metadata,
      contents: {
        create: [
          { contentType: "SOURCE", language: report.lang, text: report.text },
          ...Object.entries(report.translations).map(([language, text]) => ({ contentType: "TRANSLATION_FINAL", language, text })),
        ],
      },
    },
    select: { id: true },
  });
  // No text on the room's channel (others in the room watch it too): open
  // rooms reload and get what each viewer may read.
  await notifyConversationMessage(sessionKey, [], undefined, { timeoutMs: 3000 });
  if (report.durationMs > 0) {
    const charge = await chargeCoinUsageSafely({
      userId: payer,
      kind: "stt",
      units: { second: report.durationMs / 1000 },
      idempotencyKey: `voice-caption-stt:${report.id}`,
      conversationId: call.channelId,
      messageId: message.id,
      sessionKey,
    });
    if (charge?.balanceExhausted) await stopInterpretationForExhaustedUser(call.channelId, payer);
  }
  return "saved";
}

/**
 * The room's languages, as its language picker shows them: the union of the
 * active members' own picks in a shared room, the channel's list otherwise.
 */
export function roomLanguagesOf(channel: {
  selectedLanguages: string[];
  members: ReadonlyArray<{ selectedLanguages: string[] }>;
}): string[] {
  const picks = channel.members.length >= 2
    ? channel.members.flatMap((member) => member.selectedLanguages)
    : channel.selectedLanguages;
  return [...new Set(picks.map((language) => language.trim()).filter((language) => LANG.test(language)))];
}

/** The languages a line said in this call is translated into (all of the room's but its own). */
export async function readVoiceRoomLanguages(room: string): Promise<string[] | null> {
  const call = await prisma.appVoiceCall.findFirst({
    where: { livekitRoom: room, status: "live" },
    select: {
      channel: {
        select: {
          selectedLanguages: true,
          members: { where: { leftAt: null }, select: { selectedLanguages: true } },
        },
      },
    },
  });
  return call ? roomLanguagesOf(call.channel) : null;
}

export type VoiceSpeakerStt = {
  /** "end": Soniox finds where a line ends (auto-detect step); "fin": a set silence ends it. */
  mode: "end" | "fin";
  /** Auto-detect step 0-4 (the app shows it as 1-5). */
  tuningStep: number;
  maxDelayMs: number;
  silenceMs: number;
  /**
   * Always null: voice talk interpretation runs on the app's default
   * translation model, whatever the speaker picked for their own rooms.
   */
  translationModel: null;
};

const clampInt = (value: number | null | undefined, min: number, max: number, fallback: number) =>
  typeof value === "number" && Number.isFinite(value) ? Math.max(min, Math.min(max, Math.floor(value))) : fallback;

/**
 * How a speaker's speech is split into lines: their own setting, the same
 * one their phone's speech-to-text uses (mingle-stt's segmentation defaults
 * when they never chose). Null when they are not in the room's live call.
 */
export async function readVoiceSpeakerStt(room: string, userId: string): Promise<VoiceSpeakerStt | null> {
  const call = await findLiveCallByRoom(room);
  if (!call || !call.participants.some((participant) => participant.userId === userId)) return null;
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { sttSegmentationMode: true, demoEndpointTuningStep: true, demoEndpointMaxDelayMs: true, demoSilenceFinalizeMs: true },
  });
  return {
    mode: user?.sttSegmentationMode === "fin" ? "fin" : "end",
    tuningStep: clampInt(user?.demoEndpointTuningStep, 0, 4, 2),
    maxDelayMs: clampInt(user?.demoEndpointMaxDelayMs, 500, 3000, 3000),
    silenceMs: clampInt(user?.demoSilenceFinalizeMs, 500, 5000, 1000),
    translationModel: null,
  };
}

/** Charges each listener of a translation read aloud, when they are in the call. */
export async function recordVoicePlayback(report: VoicePlaybackReport): Promise<number> {
  if (report.audioMs <= 0 || report.listeners.length === 0) return 0;
  const call = await findLiveCallByRoom(report.room);
  if (!call) return 0;
  const inCall = new Set(call.participants.map((participant) => participant.userId));
  let charged = 0;
  for (const listener of report.listeners) {
    if (!inCall.has(listener)) continue;
    const charge = await chargeCoinUsageSafely({
      userId: listener,
      kind: "tts",
      units: { second: report.audioMs / 1000 },
      idempotencyKey: `voice-playback-tts:${report.id}:${report.lang}:${listener}`,
      conversationId: call.channelId,
      sessionKey: call.channel.sessionKey,
    });
    if (charge?.balanceExhausted) await stopInterpretationForExhaustedUser(call.channelId, listener);
    charged++;
  }
  return charged;
}
