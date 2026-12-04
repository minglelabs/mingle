// The wire format between the web client and the world server, and the
// numbers both sides must agree on. JSON over one WebSocket per visitor.

export const PROTOCOL_VERSION = 1;

/** Position snapshots per second, both ways. */
export const TICK_HZ = 10;

/** People this close (meters) are put in one voice talk. */
export const TALK_JOIN_RADIUS = 6;
/** A person leaves the talk once nobody of it is within this distance. */
export const TALK_LEAVE_RADIUS = 9.5;
/** A typed message reaches everybody within this distance. */
export const CHAT_RADIUS = 14;
/** HashChat's voice talk holds 8 people (VOICE_MAX_PARTICIPANTS). */
export const MAX_TALK_GROUP = 8;
/** People per copy of the map ("Seoul 01", "Seoul 02", ...). */
export const INSTANCE_CAPACITY = 50;
export const MAX_INSTANCES = 20;

export const WALK_SPEED = 5.4;
export const RUN_SPEED = 9.2;
export const AVATAR_RADIUS = 0.42;

export const NAME_MAX = 16;
export const CHAT_MAX = 280;

/** Free minutes of AI (speech-to-text + translation) for a visitor who is not signed in. */
export const GUEST_AI_LIMIT_SEC = 10 * 60;
/** What one translated chat message costs of that allowance. */
export const CHAT_TRANSLATION_COST_SEC = 3;

export type MoveState = 0 | 1 | 2; // idle, walk, run

export const EMOTES = ['bow', 'heart', 'laugh', 'cheer'] as const;
export type Emote = (typeof EMOTES)[number];

/** How an avatar looks: all small numbers, picked on the entry screen. */
export type AvatarLook = {
  /** Fur color index. */
  fur: number;
  /** Hanbok top (jeogori) color index. */
  top: number;
  /** Hanbok skirt / trousers color index. */
  bottom: number;
  /** 0 none, 1 gat, 2 jokduri, 3 daenggi ribbon, 4 king's cap. */
  hat: number;
};

export type PlayerKind = 'guest' | 'member' | 'bot';

export type PlayerInfo = {
  id: number;
  /** The LiveKit identity this person joins voice talks with; captions name their speaker by it. */
  vid: string;
  name: string;
  lang: string;
  kind: PlayerKind;
  look: AvatarLook;
  x: number;
  z: number;
  r: number;
  m: MoveState;
};

export type AiState = {
  /** false when the HashChat backend is not reachable: no translation at all. */
  available: boolean;
  /** null for a signed-in member (no free allowance to run out). */
  limitSec: number | null;
  usedSec: number;
  exhausted: boolean;
};

export type TalkState = {
  id: string;
  /** The LiveKit room of this talk. */
  room: string;
  members: number[];
};

export type VoiceGrant = { url: string; token: string; room: string; interpret: boolean };

export type ChatMessage = {
  id: string;
  from: number;
  name: string;
  lang: string;
  text: string;
  ts: number;
};

// ---- client -> server ----

export type ClientMessage =
  | { t: 'hello'; v: number; name: string; lang: string; look: AvatarLook }
  | { t: 'pos'; x: number; z: number; r: number; m: MoveState }
  | { t: 'chat'; text: string; cid: string }
  | { t: 'emote'; e: Emote }
  | { t: 'profile'; name?: string; lang?: string; look?: AvatarLook }
  | { t: 'voice'; state: 'joined' | 'left' | 'failed'; room: string }
  | { t: 'ping'; ts: number };

// ---- server -> client ----

export type ServerMessage =
  | {
      t: 'welcome';
      v: number;
      id: number;
      instance: number;
      kind: PlayerKind;
      name: string;
      lang: string;
      spawn: { x: number; z: number; r: number };
      players: PlayerInfo[];
      ai: AiState;
      /** false when voice cannot be offered at all (no HashChat backend / LiveKit). */
      voice: boolean;
    }
  | { t: 'join'; p: PlayerInfo }
  | { t: 'leave'; id: number }
  /** [id, x, z, r, m] for everybody but the receiver. */
  | { t: 'state'; ts: number; p: Array<[number, number, number, number, MoveState]> }
  | { t: 'profile'; id: number; name: string; lang: string; look: AvatarLook }
  | { t: 'chat'; m: ChatMessage; cid?: string }
  /** The translation of a chat message into the receiver's language (arrives after the message). */
  | { t: 'chat_tr'; id: string; lang: string; text: string }
  | { t: 'emote'; id: number; e: Emote }
  /**
   * The receiver's voice talk changed: null = alone again. `grant` joins its
   * LiveKit room. `interpret` says interpretation was switched on or off for
   * them in the room they are already in (somebody with another language
   * joined or left).
   */
  | { t: 'talk'; talk: TalkState | null; grant?: VoiceGrant; interpret?: boolean }
  | { t: 'ai'; ai: AiState }
  /** The free AI minutes ran out: show the sign-in sheet. */
  | { t: 'gate'; reason: 'ai_limit' }
  | { t: 'nope'; code: 'full' | 'ticket' | 'version' | 'kicked' | 'rate' }
  | { t: 'pong'; ts: number };

export type InstanceInfo = { index: number; people: number; capacity: number };

/** Languages offered on the entry screen: HashChat's 15 primary UI languages. */
export const LANGUAGES: ReadonlyArray<{ code: string; label: string }> = [
  { code: 'ko', label: '한국어' },
  { code: 'en', label: 'English' },
  { code: 'ja', label: '日本語' },
  { code: 'zh-CN', label: '简体中文' },
  { code: 'zh-TW', label: '繁體中文' },
  { code: 'es', label: 'Español' },
  { code: 'fr', label: 'Français' },
  { code: 'de', label: 'Deutsch' },
  { code: 'pt', label: 'Português' },
  { code: 'it', label: 'Italiano' },
  { code: 'ru', label: 'Русский' },
  { code: 'ar', label: 'العربية' },
  { code: 'hi', label: 'हिन्दी' },
  { code: 'th', label: 'ไทย' },
  { code: 'vi', label: 'Tiếng Việt' },
];

const LANG_CODES = new Set(LANGUAGES.map((l) => l.code));

export function normalizeLanguage(value: unknown, fallback = 'en'): string {
  const raw = typeof value === 'string' ? value.trim().replace(/_/g, '-') : '';
  if (LANG_CODES.has(raw)) return raw;
  const lower = raw.toLowerCase();
  if (lower.startsWith('zh')) return /tw|hk|mo|hant/.test(lower) ? 'zh-TW' : 'zh-CN';
  const base = lower.split('-')[0];
  return LANG_CODES.has(base) ? base : fallback;
}

/** "ko" for "ko-KR": what two languages are compared by when deciding whether to translate. */
export function languageBase(value: string): string {
  const lower = value.trim().toLowerCase().replace(/_/g, '-');
  // Simplified and traditional Chinese read differently, so they stay apart.
  if (lower.startsWith('zh')) return /tw|hk|mo|hant/.test(lower) ? 'zh-tw' : 'zh-cn';
  return lower.split('-')[0] || '';
}

export function sanitizeName(value: unknown, fallback: string): string {
  const text = typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim() : '';
  return [...text].slice(0, NAME_MAX).join('') || fallback;
}

export function sanitizeLook(value: unknown): AvatarLook {
  const record = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  const int = (input: unknown, max: number) => {
    const number = Math.floor(Number(input));
    return Number.isFinite(number) && number >= 0 && number < max ? number : 0;
  };
  return { fur: int(record.fur, 6), top: int(record.top, 8), bottom: int(record.bottom, 8), hat: int(record.hat, 5) };
}

export function instanceLabel(index: number): string {
  return String(index + 1).padStart(2, '0');
}
