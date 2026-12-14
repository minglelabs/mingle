import type { ScreenVideo } from './kpop.ts';
import type { Weather } from './seoul.ts';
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
/** How many a pinned voice talk (a "party", kept however far apart its people walk) holds. */
export const MAX_PARTY = 8;
/** A party keeps the place of somebody whose connection dropped (a reload, a tunnel) for this long. */
export const PARTY_HOLD_MS = 2 * 60_000;
/** People in the one talk of a gathering spot (shared/map.ts SPOTS): a spot holds more than a chance meeting. */
export const SPOT_TALK_MAX = 12;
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

export type MoveState = 0 | 1 | 2 | 3; // idle, walk, run, sitting

export const EMOTES = ['bow', 'heart', 'laugh', 'cheer', 'thumb', 'cry'] as const;
export type Emote = (typeof EMOTES)[number];

/** How an avatar looks: all small numbers, picked on the entry screen. */
export type AvatarLook = {
  /** Fur color index. */
  fur: number;
  /** Hanbok top (jeogori) color index. */
  top: number;
  /** Hanbok skirt / trousers color index. */
  bottom: number;
  /** 0 none, 1 gat, 2 jokduri, 3 daenggi ribbon, 4 king's cap, 5 Santa's cap. */
  hat: number;
  /** 1: Santa's red suit with white fur trim (it covers the jacket and skirt colors). Older pages leave it out. */
  suit?: number;
};

export type PlayerKind = 'guest' | 'member' | 'bot';

export type HeartRow = { id:number; name:string; ts:number };
export type PastryReply = 'bite' | 'ate' | 'thanks';
/** One pastry in a visitor's log: `sent` by them (to `name`) or got (from `name`), and what the one who got it did with it. */
export type PastryRow = { id: number; at: number; cream: boolean; sent: boolean; name: string; ai: boolean; replies: PastryReply[] };

export type PlayerInfo = {
  id: number;
  /** Where they are from (ISO country, '' or absent when not said): its flag stands before the name. */
  country?: string;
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
  /** Turned off joining voice talks with whoever is near: nobody hears them, they hear nobody. */
  quiet?: boolean;
  /** Still on their way down out of the sky (see DIVE_SEC): how long ago their dive began, in ms. */
  air?: number;
};

/** Walking in: a dive out of the sky that takes this long (the page shows it; the server tells who else is in the air). */
export const DIVE_SEC = 5;
/**
 * The dive is played at this many times the pace its seconds are written in: its five seconds take two and a half
 * (the owner: "5초 너무 길다. 2.5초만에"). Everything about the dive (DIVE_SEC, DIVE_HOLD_SEC, a hello's `fall`) is in
 * the dive's own seconds; only `air` (ms, on the wall clock) is not.
 */
export const DIVE_RATE = 2;
/** Where a dive waits (seconds in) while the page is still connecting. */
export const DIVE_HOLD_SEC = 2.3;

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
  /** The receiver's pinned talk: these stay in it however far apart they walk (the receiver included). */
  party?: number[];
  /** A talk with an AI passer-by (their id): what the visitor says aloud is answered aloud. */
  npc?: number;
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

// ---- the guestbook: a line left at a place, for whoever comes by later ----

export const NOTE_MIN = 2;
export const NOTE_MAX = 80;
/** How close to a place's board a visitor stands to read it or leave a note (meters). */
export const NOTE_REACH = 14;
/** Notes one person may leave in a Seoul day; at most one of them per place. */
export const NOTES_PER_DAY = 3;
/** The newest this many of a place are shown. */
export const NOTES_SHOWN = 30;

// ---- a photo together: one person frames it, everybody near gets the countdown and their own copy ----

/** Everybody this close to the photographer (meters) is in the picture: they see the countdown and get it too. */
export const PHOTO_RADIUS = 14;
/** From the shutter to the picture. */
export const PHOTO_COUNTDOWN_MS = 3000;
/** One person's pictures are at least this far apart. */
export const PHOTO_EVERY_MS = 5000;
/** For this long after a picture, its people may leave a line in the nearest guestbook from where they stand. */
export const PHOTO_NOTE_MS = 10 * 60_000;

/** Where the picture is taken from, what it looks at, and the upright angle of its 3:4 frame (degrees). */
/** `wide`: the picture lies on its side (4:3) instead of standing upright (3:4). */
export type PhotoView = { cam: [number, number, number]; look: [number, number, number]; fov: number; wide?: boolean };

export type PlaceNote = {
  id: string;
  place: string;
  name: string;
  lang: string;
  text: string;
  /** Left right after a picture taken there. */
  photo?: boolean;
  /** The same in the reader's language, once it has been translated. */
  tr?: string;
  ts: number;
  mine: boolean;
};

/** Why a note was not taken: too short, a link or contact, today's limit, one already left here today, too far from the board. */
export type NoteRefusal = 'text' | 'link' | 'limit' | 'place' | 'far';
/** Whether the reader may leave a note at this place now, and if not, which limit is in the way. */
export type NoteAllowance = 'ok' | 'limit' | 'place';

// ---- client -> server ----

export type ClientMessage =
  /** `auto`: false when the visitor turned off joining voice talks with whoever is near (default on). */
  /** `fall`: they are diving in out of the sky (it began on the tap, before the connection), this many seconds so far. */
  /** `join`: they came by somebody's invitation link (that person's `invite` code): they land beside them, in their party. `near`: where that person stood, should they be gone. */
  /** `at`: the page was reloaded: where they stood, to stand there again (the server checks it is open ground). */
  | { t: 'hello'; v: number; name: string; lang: string; country?: string; look: AvatarLook; auto?: boolean; interpret?: boolean; fall?: number; at?: { x: number; z: number; r: number }; join?: string; near?: { x: number; z: number }; via?: string; ref?: string }
  | { t: 'ride'; board: boolean }
  | { t: 'pos'; x: number; z: number; r: number; m: MoveState }
  | { t: 'chat'; text: string; cid: string }
  | { t: 'emote'; e: Emote }
  /** A hop on the spot (the space bar). */
  | { t: 'jump' }
  | { t: 'profile'; name?: string; lang?: string; country?: string; look?: AvatarLook }
  | { t: 'voice'; state: 'joined' | 'left' | 'failed'; room: string }
  /** Joining voice talks with whoever is near, on or off. */
  | { t: 'voice_auto'; on: boolean }
  /** The visitor's microphone, on or off: with it on, an AI passer-by they stand by talks with them aloud. */
  | { t: 'mic'; on: boolean }
  /** What the visitor just said aloud to the AI passer-by they are in a talk with (the interpreter's words for it). */
  | { t: 'npc_say'; text: string }
  /** Keeps the visitor's talk together however far apart its people walk (up to MAX_PARTY), or leaves it. */
  | { t: 'pin' }
  | { t: 'unpin' }
  /** The guestbook of a place: read it, leave a line, take one's own back, report somebody else's. */
  | { t: 'notes'; place: string }
  /** `photo`: left right after a picture (the people of a picture need not walk up to the board). */
  | { t: 'note_add'; place: string; text: string; photo?: boolean }
  | { t: 'note_del'; id: string }
  | { t: 'note_report'; id: string }
  /** Adds the visitor's heart at a giving berry (once a Seoul day). */
  | { t: 'heart'; publish?: boolean }
  /** Before the busking stage: put this YouTube link (or video id) on its screen ('' skips to the stage's own playlist). */
  | { t: 'screen'; url: string }
  /** Before the busking stage: look for videos on YouTube. */
  | { t: 'screen_search'; q: string }
  /** The player on the page says how long the video on the screen is (when the server does not know). */
  | { t: 'screen_len'; video: string; sec: number }
  | { t:'heart_page'; before?:number }
  | { t:'interpret'; on:boolean }
  | { t:'pastry_send'; id:number; cream:boolean }
  | { t:'pastry_take' }
  /** The one who got a pastry (`gid`, from the `pastry` message) took a bite, ate it all, or says thanks. */
  | { t:'pastry_reply'; gid:number; reply:PastryReply }
  /** This visitor's pastries, sent and got. */
  | { t:'pastry_log' }
  | { t:'invite'|'accept'; id:number }
  /** The shutter: a picture of whoever is near, in PHOTO_COUNTDOWN_MS. */
  | ({ t: 'photo' } & PhotoView)
  | { t: 'ping'; ts: number };

// ---- server -> client ----

export type ServerMessage =
  | { t: 'ride'; id: number; slot: number | null; ts: number; x: number; z: number }
  | { t: 'ride_error'; reason: 'full' | 'away' }
  | {
      t: 'welcome';
      v: number;
      id: number;
      instance: number;
      kind: PlayerKind;
      name: string;
      lang: string;
      spawn: { x: number; z: number; r: number };
      /** The receiver's code for invitation links: whoever walks in with it lands beside them, in their party. */
      invite?: string;
      players: PlayerInfo[];
      ai: AiState;
      /** false when voice cannot be offered at all (no HashChat backend / LiveKit). */
      voice: boolean;
      /** How many notes each place's guestbook holds. */
      notes?: Record<string, number>;
      /** Seoul's weather now, for the sky. */
      weather?: Weather;
      /** The square's hearts so far, and whether the receiver added theirs today. */
      hearts?: { n: number; given: boolean };
    }
  | { t: 'join'; p: PlayerInfo }
  | { t: 'leave'; id: number }
  /** [id, x, z, r, m] for everybody but the receiver. */
  | { t: 'state'; ts: number; p: Array<[number, number, number, number, MoveState]> }
  | { t: 'profile'; id: number; name: string; lang: string; country?: string; look: AvatarLook }
  | { t: 'chat'; m: ChatMessage; cid?: string }
  /**
   * A chat message in the receiver's second language (companionLanguage: their own, or Korean /
   * English when it is written in their own), after the message. `src`: the language it is written in.
   */
  | { t: 'chat_tr'; id: string; lang: string; text: string; src?: string }
  /**
   * The language a chat message turned out to be written in, when that is not
   * the sender's own (somebody with English set typed Korean). It comes after
   * the receiver's translation, if any: pages correct the line, and stop
   * waiting for a translation.
   */
  | { t: 'chat_src'; id: string; lang: string }
  | { t: 'emote'; id: number; e: Emote }
  | { t: 'jump'; id: number }
  /** Who of the people here are the receiver's friends (they came by each other's invitation link): no asking to be in a party. */
  | { t: 'friends'; ids: number[] }
  /** Somebody turned joining voice talks with whoever is near off (quiet) or on again. */
  | { t: 'quiet'; id: number; quiet: boolean }
  /**
   * The receiver's voice talk changed: null = alone again. `grant` joins its
   * LiveKit room. `interpret` says interpretation was switched on or off for
   * them in the room they are already in (somebody with another language
   * joined or left).
   * `held`: alone only because the rest of their party dropped out for a moment; the party is kept for them (PARTY_HOLD_MS).
   */
  | { t: 'talk'; talk: TalkState | null; grant?: VoiceGrant; interpret?: boolean; held?: boolean }
  /** The AI passer-by of the receiver's talk says this aloud: a whole clip (base64), for the line they just wrote. */
  | { t: 'npc_voice'; from: number; mime: string; audio: string }
  | { t: 'ai'; ai: AiState }
  /** The free AI minutes ran out: show the sign-in sheet. */
  | { t: 'gate'; reason: 'ai_limit' }
  /** A place's guestbook, newest first. */
  | { t: 'notes'; place: string; notes: PlaceNote[]; total: number; canAdd: NoteAllowance }
  /** The receiver's note was taken. */
  | { t: 'note_added'; note: PlaceNote; canAdd: NoteAllowance }
  | { t: 'note_no'; code: NoteRefusal }
  /** The receiver deleted this note of theirs, or reported it: it is off their list. */
  | { t: 'note_gone'; id: string; place: string; canAdd: NoteAllowance }
  /** A note's translation into the receiver's language (arrives after the list). */
  | { t: 'note_tr'; id: string; text: string }
  /** A place's guestbook grew or shrank (to everybody). */
  | { t: 'note_count'; place: string; n: number }
  | { t: 'nope'; code: 'full' | 'ticket' | 'version' | 'kicked' | 'rate' }
  /** Seoul's weather changed. */
  | { t: 'weather'; w: Weather }
  /**
   * Somebody near pressed the shutter (the receiver too, when it is theirs): the picture is taken `in` ms
   * from now, from `cam`. `with`: everybody in it. `place`: the guestbook its people may write in from here.
   */
  | ({ t: 'photo'; id: number; in: number; with: number[]; place: string } & PhotoView)
  /** The square's hearts went up (to everybody); `given` tells the receiver theirs is in today. */
  | { t:'heart_page'; rows:HeartRow[]; participants:number; more:boolean; before?:number }
  | { t:'pastry'; name:string; cream:boolean; gid?:number }
  /** Somebody replied to a pastry this visitor gave them. */
  | { t:'pastry_replied'; name:string; reply:PastryReply }
  | { t:'pastry_log'; rows:PastryRow[] }
  | { t:'pastry_result'; result:'sent'|'away'|'busy'|'left' }
  | { t:'invited'; id:number }
  | { t:'party_error' }
  | { t: 'hearts'; n: number; given?: boolean }
  /** What is on the busking stage's screen: a YouTube video's id (null: nothing), how long it has been on (ms), who put it on ('' the stage's own playlist), and its title when known. */
  | { t: 'screen'; video: string | null; ago: number; by: string; title: string }
  /** What a YouTube search for the screen found (`failed`: YouTube did not answer). */
  | { t: 'screen_found'; q: string; items: ScreenVideo[]; failed?: boolean }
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

/**
 * The second language every line (spoken or typed) is shown in, next to the
 * words as said: the reader's own when it was said in another language; when
 * it was said in the reader's own, Korean, or English for Korean. So a Korean
 * reads English as Korean and Korean as English, and an English speaker who
 * says something in Korean reads it back in English.
 */
export function companionLanguage(source: string, reader: string): string {
  if (languageBase(source) !== languageBase(reader)) return reader;
  return languageBase(source) === 'ko' ? 'en' : 'ko';
}

/** What the interpreter is told to translate into besides the speaker's own language (its "listenLang"). */
export function voiceListenLanguage(lang: string): string {
  return languageBase(lang) === 'ko' ? 'en' : 'ko';
}

// The writing systems of the languages above, for telling at a glance whether
// a message is written in its sender's language (Hangul from somebody with
// English set is not). Latin-script languages cannot be told apart this way.
const SCRIPTS: Array<[string, RegExp]> = [
  ['hangul', /[\u1100-\u11ff\u3130-\u318f\uac00-\ud7af]/g],
  ['kana', /[\u3040-\u30ff]/g],
  ['han', /[\u4e00-\u9fff]/g],
  ['cyrillic', /[\u0400-\u04ff]/g],
  ['arabic', /[\u0600-\u06ff]/g],
  ['devanagari', /[\u0900-\u097f]/g],
  ['thai', /[\u0e00-\u0e7f]/g],
  ['latin', /[a-z\u00c0-\u024f]/gi],
];
const LANGUAGE_SCRIPTS: Record<string, string[]> = {
  ko: ['hangul', 'han'],
  ja: ['kana', 'han'],
  'zh-cn': ['han'],
  'zh-tw': ['han'],
  ru: ['cyrillic'],
  ar: ['arabic'],
  hi: ['devanagari'],
  th: ['thai'],
};

/** The writing system most of the text's letters are in, or null for too few letters to say. */
export function mainScript(text: string): string | null {
  let best: string | null = null;
  let most = 1;
  for (const [name, pattern] of SCRIPTS) {
    const count = text.match(pattern)?.length ?? 0;
    if (count > most) {
      best = name;
      most = count;
    }
  }
  return best;
}

/** False when the text is plainly in another writing system than the language's (so it may be another language). */
export function scriptFits(text: string, lang: string): boolean {
  const script = mainScript(text);
  if (!script) return true;
  return (LANGUAGE_SCRIPTS[languageBase(lang)] ?? ['latin']).includes(script);
}

export function sanitizeName(value: unknown, fallback: string): string {
  const text = typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim() : '';
  return [...text].slice(0, NAME_MAX).join('') || fallback;
}

/** A note as it is kept: one line, no control characters, at most NOTE_MAX characters. */
export function cleanNoteText(value: unknown): string {
  const text = typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim() : '';
  return [...text].slice(0, NOTE_MAX).join('');
}

/**
 * Links, addresses, handles and phone numbers. A note is words about having
 * been here, not a way to reach somebody: it stays up for strangers to read.
 */
export function noteHasContact(text: string): boolean {
  const plain = text.normalize('NFKC').toLowerCase();
  if (/https?:\/\/|www\./.test(plain)) return true;
  if (/[a-z0-9-]+\.(com|net|org|io|kr|co|me|app|xyz|ly|gg|tv|cn|jp|ru|info|biz|link|shop|site|top|vip|cc|to)(?![a-z])/.test(plain)) return true;
  if (/[^\s@]+@[^\s@]+\.[a-z]{2,}/.test(plain)) return true;
  if (/(^|[\s:(])@[a-z0-9_.]{3,}/.test(plain)) return true;
  // A date ("2026.12.11") is not a phone number; nine digits in a row, however spaced, is.
  const withoutDates = plain.replace(/\d{4}[./-]\d{1,2}[./-]\d{1,2}/g, ' ');
  return /(?:\d[\s\-.()]*){9,}/.test(withoutDates);
}

/** The Seoul calendar day as a number that goes up by one at Seoul midnight. */
export function seoulDay(now: number = Date.now()): number {
  return Math.floor((now + 9 * 60 * 60 * 1000) / (24 * 60 * 60 * 1000));
}

export function sanitizeLook(value: unknown): AvatarLook {
  const record = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  const int = (input: unknown, max: number) => {
    const number = Math.floor(Number(input));
    return Number.isFinite(number) && number >= 0 && number < max ? number : 0;
  };
  return { fur: int(record.fur, 6), top: int(record.top, 8), bottom: int(record.bottom, 8), hat: int(record.hat, 6), suit: int(record.suit, 2) };
}

export function instanceLabel(index: number): string {
  return String(index + 1).padStart(2, '0');
}

/**
 * How a visitor came in, for the attendance counts: `via` names the way (a link of ours: photo, note, invite, gift,
 * heart; or a tag put on a link posted elsewhere, `?via=threads`), `ref` the site the visit came from (its host only).
 */
export function entryVia(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const via = value.trim().toLowerCase();
  return /^[a-z0-9_-]{1,24}$/.test(via) ? via : null;
}
export function entryRef(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const host = value.trim().toLowerCase().replace(/^www\./, '');
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host) && host.length <= 80 ? host : null;
}
