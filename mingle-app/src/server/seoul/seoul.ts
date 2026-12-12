import { createHash, createHmac, timingSafeEqual } from "node:crypto";

// Hash Seoul (hash-seoul/): the walkable Gwanghwamun + Gyeongbokgung world.
// It is a service of its own (a web page and a world server), and this app is
// its backend for everything that needs an account or a paid provider:
//   - the entry ticket (who is walking in: a signed-in member or a guest),
//   - join tokens for its voice talks (the same LiveKit server and interpreter
//     agent as a chat room's voice talk),
//   - chat translation.
// The world server calls the internal routes with SEOUL_INTERNAL_SECRET.

/** "<base64url JSON>.<base64url HMAC-SHA256>", checked by the world server with the same SEOUL_TICKET_SECRET. */
export type SeoulTicket = {
  /** A user id, or "guest-..." for a visitor who is not signed in. */
  sub: string;
  kind: "guest" | "member";
  /** A member's name. Empty for a guest: they pick one on the entry screen. */
  name: string;
  exp: number;
};

export const SEOUL_TICKET_TTL_SEC = 6 * 60 * 60;

/** A talk's LiveKit room. The "voice-" start is what makes the interpreter agent look at it. */
export const SEOUL_ROOM_PREFIX = "voice-seoul-";

const b64url = (input: Buffer | string) =>
  Buffer.from(input).toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");

export function signSeoulTicket(payload: SeoulTicket, secret: string): string {
  const body = b64url(JSON.stringify(payload));
  return `${body}.${b64url(createHmac("sha256", secret).update(body).digest())}`;
}

export function issueSeoulTicket(
  input: { sub: string; kind: SeoulTicket["kind"]; name: string },
  secret: string,
  nowSec = Math.floor(Date.now() / 1000),
): { ticket: string; exp: number; expiresIn: number } {
  const exp = nowSec + SEOUL_TICKET_TTL_SEC;
  return { ticket: signSeoulTicket({ ...input, exp }, secret), exp, expiresIn: SEOUL_TICKET_TTL_SEC };
}

export function verifySeoulTicket(ticket: string, secret: string, nowSec = Math.floor(Date.now() / 1000)): SeoulTicket | null {
  const [body, signature, ...rest] = String(ticket || "").split(".");
  if (!body || !signature || rest.length || !secret) return null;
  const expected = createHmac("sha256", secret).update(body).digest();
  const actual = Buffer.from(signature.replace(/-/g, "+").replace(/_/g, "/"), "base64");
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8")) as SeoulTicket;
    return typeof payload.exp === "number" && payload.exp >= nowSec ? payload : null;
  } catch {
    return null;
  }
}

const DEVICE_ID = /^[A-Za-z0-9-]{8,64}$/;

/**
 * A guest is the browser they came with: the same device id gives the same
 * guest, so their free AI minutes do not start over on a reload. The secret
 * in the hash keeps a guest id from being worked out from a device id.
 */
export function seoulGuestSub(deviceId: unknown, secret: string): string | null {
  if (typeof deviceId !== "string" || !DEVICE_ID.test(deviceId)) return null;
  return `guest-${createHash("sha256").update(`${secret}:${deviceId.toLowerCase()}`).digest("hex").slice(0, 24)}`;
}

export function readSeoulInternalSecret(env: NodeJS.ProcessEnv = process.env): string {
  return (env.SEOUL_INTERNAL_SECRET || "").trim();
}

export function isSeoulInternalRequestAuthorized(given: string | null, env: NodeJS.ProcessEnv = process.env): boolean {
  const secret = readSeoulInternalSecret(env);
  if (!secret || !given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

const SEOUL_ROOM = /^voice-seoul-[a-z0-9-]{1,60}$/;
// "<ticket sub>~<instance>.<player>": one identity per connection (see hash-seoul/server/instance.ts).
const SEOUL_IDENTITY = /^[A-Za-z0-9_-]{4,80}~\d{1,3}\.\d{1,9}$/;
const LANG = /^[A-Za-z]{2,3}(?:[-_][A-Za-z0-9]{2,8})?$/;

/** The internal routes hand out tokens for Hash Seoul talks only, never for a chat room's call. */
export function isSeoulRoom(room: unknown): room is string {
  return typeof room === "string" && SEOUL_ROOM.test(room);
}

export function isSeoulIdentity(identity: unknown): identity is string {
  return typeof identity === "string" && SEOUL_IDENTITY.test(identity);
}

export function readSeoulLanguage(value: unknown): string | null {
  return typeof value === "string" && LANG.test(value.trim()) ? value.trim() : null;
}

/**
 * The language a typed Hash Seoul message is translated from. "auto" (the
 * world server's "find out what it is written in": somebody with English set
 * may type Korean) goes on as "unknown", which has the translation redetect it.
 */
export function readSeoulTranslateSource(value: unknown): string | null {
  if (typeof value === "string" && value.trim().toLowerCase() === "auto") return "unknown";
  return readSeoulLanguage(value);
}

/** What the world server gets back: the translations, and the language the model found (when it was asked to find it). */
export function seoulTranslateReply(payload: { translations?: unknown; sourceLanguage?: unknown }, askedToDetect: boolean): {
  translations: Record<string, string>;
  sourceLanguage?: string;
} {
  const translations: Record<string, string> = {};
  if (payload.translations && typeof payload.translations === "object") {
    for (const [language, text] of Object.entries(payload.translations as Record<string, unknown>)) {
      if (typeof text === "string" && text.trim()) translations[language] = text;
    }
  }
  const detected = askedToDetect ? readSeoulLanguage(payload.sourceLanguage) : null;
  return detected ? { translations, sourceLanguage: detected } : { translations };
}

/**
 * The languages a line of a Hash Seoul talk is translated into: what the
 * interpreter says its readers read in. Null for any other room, so a chat
 * room's call can never be translated on the caller's say-so.
 */
export function readSeoulReaderLanguages(room: string, readerLanguages: unknown): string[] | null {
  if (!isSeoulRoom(room) || !Array.isArray(readerLanguages)) return null;
  const languages = new Set<string>();
  for (const entry of readerLanguages) {
    const language = readSeoulLanguage(entry);
    if (language) languages.add(language);
    if (languages.size >= 15) break;
  }
  return [...languages];
}

/**
 * CORS for the public ticket route: the Hash Seoul page is served from its
 * own origin. SEOUL_WEB_ORIGINS lists the origins allowed (comma separated);
 * without it only a page on this computer (development) may ask.
 */
export function seoulCorsHeaders(origin: string | null, env: NodeJS.ProcessEnv = process.env): Record<string, string> {
  if (!origin) return {};
  const allowed = (env.SEOUL_WEB_ORIGINS || "").split(",").map((entry) => entry.trim().replace(/\/+$/, "")).filter(Boolean);
  const ok = allowed.length > 0
    ? allowed.includes(origin)
    : /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\]|[a-z0-9-]+\.localhost)(:\d+)?$/i.test(origin);
  if (!ok) return {};
  return {
    "access-control-allow-origin": origin,
    "access-control-allow-credentials": "true",
    vary: "origin",
  };
}
