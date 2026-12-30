import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { getAuthOptions } from "@/lib/auth-options";
import { prisma } from "@/lib/prisma";
import { resolveOrCreateUserIdForRequest } from "@/lib/request-user-identity";
import { handleTranslateFinalizeV1 } from "@/server/api/handlers/v1/translate-finalize-handler";
import { synthesizeSpeech } from "@/server/api/shared/tts-provider";
import {
  isSeoulIdentity,
  isSeoulInternalRequestAuthorized,
  isSeoulRoom,
  issueSeoulTicket,
  readSeoulLanguage,
  readSeoulTranslateSource,
  seoulCorsHeaders,
  seoulGuestSub,
  seoulTranslateReply,
} from "@/server/seoul/seoul";
import { readNpcLineRequest, writeNpcLine } from "@/server/seoul/npc-line";
import { mintVoiceJoinToken, readLiveKitConfig, setRoomParticipantAttributes } from "@/server/voice/livekit-auth";

export const runtime = "nodejs";

const NAME_MAX = 16;

/** OPTIONS /api/seoul/ticket: the browser's preflight from the Hash Seoul page. */
export function optionsSeoulTicketResponse(request: NextRequest) {
  return new NextResponse(null, {
    status: 204,
    headers: {
      ...seoulCorsHeaders(request.headers.get("origin")),
      "access-control-allow-methods": "POST, OPTIONS",
      "access-control-allow-headers": "content-type",
      "access-control-max-age": "600",
    },
  });
}

/**
 * POST /api/seoul/ticket { deviceId }: the entry ticket for the world server.
 * A signed-in HashChat user walks in as themselves (a member: no limit on
 * interpretation); anyone else as a guest tied to their browser.
 */
export async function postSeoulTicketResponse(request: NextRequest) {
  const headers = { ...seoulCorsHeaders(request.headers.get("origin")), "cache-control": "no-store" };
  const secret = (process.env.SEOUL_TICKET_SECRET || "").trim();
  if (!secret) return NextResponse.json({ error: "seoul_unavailable" }, { status: 503, headers });
  const body = await request.json().catch(() => null) as { deviceId?: unknown } | null;

  const session = await getServerSession(getAuthOptions()).catch(() => null);
  if (session?.user) {
    const resolvedUser = await resolveOrCreateUserIdForRequest({ request, session }).catch(() => ({ userId: null as string | null }));
    if (resolvedUser.userId) {
      const user = await prisma.user.findUnique({ where: { id: resolvedUser.userId }, select: { name: true } });
      const name = [...(user?.name || "").trim()].slice(0, NAME_MAX).join("");
      const issued = issueSeoulTicket({ sub: resolvedUser.userId, kind: "member", name }, secret);
      return NextResponse.json({ ...issued, kind: "member", name }, { headers });
    }
  }

  const sub = seoulGuestSub(body?.deviceId, secret);
  if (!sub) return NextResponse.json({ error: "invalid_device" }, { status: 400, headers });
  const issued = issueSeoulTicket({ sub, kind: "guest", name: "" }, secret);
  return NextResponse.json({ ...issued, kind: "guest", name: "" }, { headers });
}

function unauthorized() {
  return NextResponse.json({ error: "unauthorized" }, { status: 401 });
}

/** POST /api/internal/seoul/status: what this backend can do for the world server right now. */
export async function postSeoulStatusResponse(request: NextRequest) {
  if (!isSeoulInternalRequestAuthorized(request.headers.get("x-seoul-internal-secret"))) return unauthorized();
  return NextResponse.json({ voice: !!readLiveKitConfig(), translate: true });
}

/**
 * POST /api/internal/seoul/voice-token { room, identity, name, lang, listenLang?, interpret }:
 * a join token for one talk. The attributes are what the interpreter agent
 * reads: `interpret: "on"` asks for captions, `listen: "off"` means captions
 * only (no translated voice), `listenLang` is a second language the person's
 * lines are also translated into (Hash Seoul shows every line in two). They are the server's to set, not the visitor's,
 * so the world server can switch interpretation off when a guest's free
 * minutes are used up.
 */
export async function postSeoulVoiceTokenResponse(request: NextRequest) {
  if (!isSeoulInternalRequestAuthorized(request.headers.get("x-seoul-internal-secret"))) return unauthorized();
  const config = readLiveKitConfig();
  if (!config) return NextResponse.json({ error: "voice_unavailable" }, { status: 503 });
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  const lang = readSeoulLanguage(body?.lang);
  if (!body || !isSeoulRoom(body.room) || !isSeoulIdentity(body.identity) || !lang) {
    return NextResponse.json({ error: "invalid_voice_token" }, { status: 400 });
  }
  const name = typeof body.name === "string" ? [...body.name.trim()].slice(0, NAME_MAX).join("") : "";
  const listenLang = readSeoulLanguage(body.listenLang);
  const token = mintVoiceJoinToken({
    config,
    room: body.room,
    identity: body.identity,
    name,
    attributes: {
      lang,
      ...(listenLang && listenLang !== lang ? { listenLang } : {}),
      interpret: body.interpret === true ? "on" : "off",
      listen: "off",
      role: "speaker",
      seoul: "1",
    },
    canUpdateOwnMetadata: false,
    ttlSec: 2 * 60 * 60,
  });
  return NextResponse.json({ url: config.url, token });
}

/** POST /api/internal/seoul/voice-interpret { room, identity, on }: interpretation on or off for one person in a talk. */
export async function postSeoulVoiceInterpretResponse(request: NextRequest) {
  if (!isSeoulInternalRequestAuthorized(request.headers.get("x-seoul-internal-secret"))) return unauthorized();
  const config = readLiveKitConfig();
  if (!config) return NextResponse.json({ error: "voice_unavailable" }, { status: 503 });
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!body || !isSeoulRoom(body.room) || !isSeoulIdentity(body.identity) || typeof body.on !== "boolean") {
    return NextResponse.json({ error: "invalid_voice_interpret" }, { status: 400 });
  }
  const ok = await setRoomParticipantAttributes(config, {
    room: body.room,
    identity: body.identity,
    attributes: { interpret: body.on ? "on" : "off" },
  });
  return NextResponse.json({ ok });
}

/**
 * POST /api/internal/seoul/translate { text, sourceLanguage, targetLanguages }:
 * a chat message into its readers' languages, with the request a chat room
 * sends for a typed message (`/translate/finalize`). No coins are charged
 * here: the world server counts a guest's free allowance itself.
 * sourceLanguage "auto" has the language found from the text, and the reply
 * says which it was (`sourceLanguage`).
 */
export async function postSeoulTranslateResponse(request: NextRequest) {
  if (!isSeoulInternalRequestAuthorized(request.headers.get("x-seoul-internal-secret"))) return unauthorized();
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  const text = typeof body?.text === "string" ? body.text.trim().slice(0, 1000) : "";
  const sourceLanguage = readSeoulTranslateSource(body?.sourceLanguage);
  const targetLanguages = Array.isArray(body?.targetLanguages)
    ? [...new Set(body.targetLanguages.map(readSeoulLanguage).filter((language): language is string => !!language))].slice(0, 15)
    : [];
  if (!text || !sourceLanguage) return NextResponse.json({ error: "invalid_translate" }, { status: 400 });
  if (targetLanguages.length === 0) return NextResponse.json({ translations: {} });
  const forwarded = new NextRequest(new URL("/api/translate/finalize", request.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ text, sourceLanguage, targetLanguages, isFinal: true, typedMessage: true, sessionKey: "seoul-chat" }),
  });
  const response = await handleTranslateFinalizeV1(forwarded);
  const payload = await response.json().catch(() => ({})) as { translations?: unknown; sourceLanguage?: unknown };
  return NextResponse.json(seoulTranslateReply(payload, sourceLanguage === "unknown"), { status: response.ok ? 200 : response.status });
}

/** Gemini voices a Hash Seoul passer-by may speak with (the world server picks one per passer-by). */
const SEOUL_NPC_VOICES = new Set(["Leda", "Aoede", "Kore", "Puck", "Fenrir", "Orus", "Charon"]);
const SEOUL_NPC_STYLE = "casual and friendly, like chatting with a stranger you just met; natural pace";
const SEOUL_NPC_TEXT_MAX = 160;

/**
 * POST /api/internal/seoul/npc-tts: one short line of an AI passer-by, spoken
 * (Gemini TTS, a whole clip). { text, lang, voice? } -> { audio (base64), mime }.
 */
export async function postSeoulNpcTtsResponse(request: NextRequest) {
  if (!isSeoulInternalRequestAuthorized(request.headers.get("x-seoul-internal-secret"))) return unauthorized();
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  const text = typeof body?.text === "string" ? body.text.trim().slice(0, SEOUL_NPC_TEXT_MAX) : "";
  const language = readSeoulLanguage(body?.lang);
  if (!text || !language) return NextResponse.json({ error: "invalid_npc_tts" }, { status: 400 });
  const voice = typeof body?.voice === "string" && SEOUL_NPC_VOICES.has(body.voice) ? body.voice : undefined;
  const result = await synthesizeSpeech({
    text,
    language: language.split("-")[0],
    ttsModel: "gemini-3.8-flash-lite-tts",
    ...(voice ? { voiceId: voice } : {}),
    style: SEOUL_NPC_STYLE,
  });
  if (!result.ok) {
    console.warn("[seoul] npc tts failed", { reason: result.reason, status: result.status, modelId: result.modelId });
    return NextResponse.json({ error: "tts_failed" }, { status: 502 });
  }
  return NextResponse.json({ audio: result.audio.toString("base64"), mime: result.mime });
}

/**
 * POST /api/internal/seoul/npc-line { name, home, lang, turns: [{ role, content }] }:
 * what an AI passer-by answers, one short line -> { line }. `line` is null when
 * there is none (the world server has stock answers).
 */
export async function postSeoulNpcLineResponse(request: NextRequest) {
  if (!isSeoulInternalRequestAuthorized(request.headers.get("x-seoul-internal-secret"))) return unauthorized();
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  const input = readNpcLineRequest(body, readSeoulLanguage(body?.lang));
  if (!input) return NextResponse.json({ error: "invalid_npc_line" }, { status: 400 });
  try {
    return NextResponse.json({ line: await writeNpcLine(input) });
  } catch (error) {
    console.warn("[seoul] npc line failed", { code: (error as { code?: unknown })?.code ?? "unknown" });
    return NextResponse.json({ error: "npc_line_failed" }, { status: 502 });
  }
}
