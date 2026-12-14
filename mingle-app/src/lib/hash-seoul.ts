// Hash Seoul (hash-seoul/ in this repo): the walkable Gwanghwamun world, a web
// page of its own. The voice tab opens it full screen inside this app
// (owner, 2026-12-15: it takes the lounge's place). The page is told it is
// embedded (`embed=1`) and who is walking in (an entry ticket from this app's
// /api/seoul/ticket, in the URL's hash so it never reaches a server log), and
// it answers with window messages: "ready", "need_login", "close".

const DEFAULT_HASH_SEOUL_URL = "https://hashseoul-win.minglelabs.app";

export const HASH_SEOUL_URL = (process.env.NEXT_PUBLIC_HASH_SEOUL_URL || DEFAULT_HASH_SEOUL_URL).trim().replace(/\/+$/, "");

/** Messages from the page are only believed from its own origin. */
export const HASH_SEOUL_ORIGIN = (() => {
  try {
    return new URL(HASH_SEOUL_URL).origin;
  } catch {
    return DEFAULT_HASH_SEOUL_URL;
  }
})();

/** The card picture on the voice tab and behind the loading screen. */
export const HASH_SEOUL_CARD_IMAGE = "/hash-seoul/card.jpg";

export function buildHashSeoulEmbedUrl(ticket: string, base = HASH_SEOUL_URL): string {
  return `${base}/?embed=1#ticket=${encodeURIComponent(ticket)}`;
}

export type HashSeoulMessage = "ready" | "need_login" | "close";

/** What a window message from the embedded page says, or null when it is not one of its own. */
export function readHashSeoulMessage(origin: string, data: unknown, expectedOrigin = HASH_SEOUL_ORIGIN): HashSeoulMessage | null {
  if (origin !== expectedOrigin || !data || typeof data !== "object") return null;
  const { source, type } = data as { source?: unknown; type?: unknown };
  if (source !== "hash-seoul") return null;
  return type === "ready" || type === "need_login" || type === "close" ? type : null;
}

const DEVICE_KEY = "hashchat:hash-seoul-device";

/** A stable id for this device, sent with the ticket request (a guest's ticket is tied to it). */
export function hashSeoulDeviceId(): string {
  try {
    const saved = window.localStorage.getItem(DEVICE_KEY);
    if (saved && /^[A-Za-z0-9-]{8,64}$/.test(saved)) return saved;
    const made = typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
    window.localStorage.setItem(DEVICE_KEY, made);
    return made;
  } catch {
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  }
}

let openedFromVoiceTab = false;

/**
 * Whether the voice tab's card opened the screen (closing it then goes back there) or it was opened
 * straight from a link (closing it replaces it with the voice tab). The voice tab clears it as it shows.
 */
export function setHashSeoulOpenedFromVoiceTab(opened: boolean): void {
  openedFromVoiceTab = opened;
}

export function wasHashSeoulOpenedFromVoiceTab(): boolean {
  return openedFromVoiceTab;
}
