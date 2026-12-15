// What the interface shows, in one place. The session (src/session.ts)
// writes it; React components read slices of it.

import { useSyncExternalStore } from 'react';
import type { ScreenVideo } from '../shared/kpop.ts';
import { languageBase, type AiState, type AvatarLook, type InstanceInfo, type NoteAllowance, type PlaceNote, type PlayerKind } from '../shared/protocol.ts';
import type { PastryRow } from '../shared/protocol.ts';
import type { QualitySetting, Tier } from './world/quality.ts';

export type Phase = 'entry' | 'connecting' | 'world' | 'error';
export type SheetName = 'map' | 'servers' | 'settings' | 'ai' | 'gate' | 'download' | 'leave' | 'notes' | 'give' | 'photo' | 'party' | 'visitor' | 'bread' | 'gift' | 'pastries' | null;

/** The guestbook that is open: a place's notes, newest first. */
export type OpenNotes = {
  place: string;
  items: PlaceNote[];
  loading: boolean;
  /** A note of the visitor's is on its way to the server. */
  sending: boolean;
  /** Goes up with every note of theirs that was taken (the writing box empties on it). */
  sent: number;
  canAdd: NoteAllowance;
};

/** The last picture the visitor took, or was in when somebody near took one. */
export type Photo = {
  /** An object URL of the JPEG (and the JPEG itself, for saving and sharing). */
  url: string;
  blob: Blob;
  /** Whose shutter it was. */
  mine: boolean;
  by: string;
  /** The others in it. */
  names: string[];
  /** The guestbook its people may write in from where they stand (the nearest), and whether they have. */
  place: string;
  takenAt: number;
  /** Looked at (the photographer's opens by itself; the others get a chip). */
  seen: boolean;
};

export type FeedEntry = { key: number; id: number; name: string; near: boolean; gone: boolean };

export type Line = {
  id: string;
  from: number;
  name: string;
  mine: boolean;
  /** How it was said: typed, or spoken and transcribed. */
  via: 'chat' | 'voice';
  lang: string;
  text: string;
  /**
   * The same thing in its second language, once it arrives (companionLanguage:
   * the reader's own, or Korean / English when it was said in the reader's own).
   */
  translated?: string;
  /** The language of `translated`. */
  trLang?: string;
  /** Still being spoken (a live caption) or still being translated. */
  pending?: boolean;
  waitingTranslation?: boolean;
  ts: number;
};

/**
 * A line as shown: the part in the reader's language big (`main`), the other
 * small (`sub`). Said in the reader's own language: the words, then their
 * second language. Said in another: the translation, then the words.
 * `main` null: its translation is on the way ("translating…" holds its place).
 * `subWaiting`: the second language of words in the reader's own is on the way.
 */
export function lineLanguages(line: Line, readerLang: string): { main: string | null; sub: string | null; subWaiting: boolean } {
  const own = languageBase(line.lang) === languageBase(readerLang);
  if (own) return { main: line.text, sub: line.translated ?? null, subWaiting: !line.translated && !!line.waitingTranslation };
  if (line.translated) return { main: line.translated, sub: line.text, subWaiting: false };
  if (line.waitingTranslation) return { main: null, sub: line.text, subWaiting: false };
  return { main: line.text, sub: null, subWaiting: false };
}

/** `country`: where the visitor is from (ISO code, '' when not said). */
export type Profile = { name: string; lang: string; country: string; look: AvatarLook };

export type VoiceStatus = 'off' | 'connecting' | 'on' | 'failed';

export type AppState = {
  translating:boolean;
  visitors:{id:number;name:string;quiet?:boolean}[];
  visitor:number|null;
  /** A pastry in the visitor's hands: from whom, which, and its number on the server (none for one that came by link). */
  gift: {name:string; cream:boolean; gid?:number} | null;
  /** The visitor's pastries, sent and got (null: not asked for yet). */
  pastryLog: PastryRow[] | null;
  delivery: 'idle'|'sending'|'sent'|'away'|'busy'|'left';
  invite:number|null;
  /** Whom the visitor walks after, wherever they go. */
  following: number | null;
  /** Who of the people here are the visitor's friends (by an invitation link): a party with them needs no asking. */
  friends: number[];
  heartRows:import('../shared/protocol.ts').HeartRow[];
  participants:number;
  moreHearts:boolean;
  phase: Phase;
  errorCode: 'full' | 'connect' | 'ticket' | 'version' | null;
  profile: Profile;
  /** A HashChat member's name comes from their account, so they cannot retype it. */
  nameLocked: boolean;
  me: { id: number; kind: PlayerKind; instance: number } | null;
  people: number;
  ai: AiState;
  voiceOffered: boolean;
  /** `party`: the visitor's pinned talk, kept however far apart its people walk (the first one pinned it). */
  talk: { room: string; members: number[]; names: string[]; party?: number[]; /** The AI passer-by (their id) this talk is with. */ npc?: number } | null;
  /** Joining voice talks with whoever is near (on by default). Off: nobody hears the visitor, they hear nobody. */
  autoVoice: boolean;
  /** Whose voice is heard right now (the visitor's own too), for the list at the side of the screen. */
  speakers: Array<{ id: number; name: string }>;
  voice: VoiceStatus;
  /** The visitor wants their microphone on (it is only live while in a talk). */
  micOn: boolean;
  micDenied: boolean;
  soundOn: boolean;
  /** The browser refuses to play voices until the page is touched. */
  soundBlocked: boolean;
  /** The visitor's own voice is being heard in the talk right now (the mic button ripples). */
  selfSpeaking: boolean;
  interpreting: boolean;
  nearbyChat: number;
  nearest: number;
  lines: Line[];
  sheet: SheetName;
  toast: { id: number; text: string } | null;
  instances: InstanceInfo[];
  reconnecting: boolean;
  typing: boolean;
  hintSeen: boolean;
  /** After the first talk: a word that the clothes and the name can be changed (once, until looked at). */
  dressHint: boolean;
  /** Somebody just walked in (shown for a few seconds). `near`: already within chat distance, so there is nowhere to go. */
  /** Who just walked in, newest first: the feed in the top right corner. Each entry fades out by itself (`gone` while it does). */
  feed: FeedEntry[];
  /** A car has just hit the visitor: the screen goes dark until they are back on the sidewalk. */
  hit: boolean;
  /** The visitor is coming down out of the sky: nothing shows over the picture until they have landed. */
  arriving: boolean;
  /** The day's question was asked or closed today (remembered for the day), or somebody has just asked it (for this visit). */
  dailyDone: boolean;
  /** How many notes each place's guestbook holds. */
  noteCounts: Record<string, number>;
  /** The place whose guestbook the visitor stands next to. */
  board: string | null;
  /** The visitor has left the spot they arrived at (walked, or jumped with the map). */
  moved: boolean;
  notes: OpenNotes | null;
  /** The gathering spot the visitor is in, whether they sit there, and how many people each spot holds now. */
  spot: string | null;
  seated: boolean;
  carousel: 'near' | 'riding' | null;
  spotCounts: Record<string, number>;
  /** When each nudge chip (where people are, e.g. "find" or "gather:<spot>") last came up: it shows for a few seconds, not for good. */
  nudged: Record<string, number>;
  /** The square's hearts so far (null until the server says), and whether the visitor added theirs today. */
  hearts: { n: number; given: boolean } | null;
  /** The busking stage's screen: the YouTube video on it, when it was put on (this page's clock), by whom ('' the stage's playlist) and its title. */
  screen: { video: string; since: number; by: string; title: string } | null;
  /** A YouTube search for the screen: what was asked, and what came back (null: still looking). */
  screenFound: { q: string; items: ScreenVideo[] | null; failed: boolean } | null;
  /** The visitor has the screen up before their eyes (it plays only then). */
  screenOpen: boolean;
  /** The giving berry the visitor stands next to. */
  bread:boolean;
  berry: string | null;
  /** Framing a picture: the camera screen is up instead of the walking controls. */
  camera: boolean;
  /** The picture being framed lies on its side (4:3), not upright. */
  cameraWide: boolean;
  /** A picture is about to be taken, by the visitor or by somebody near: whose, and when (the page's clock). */
  shutter: { mine: boolean; name: string; at: number } | null;
  photo: Photo | null;
  /** Goes up with every picture taken: the screen flashes white. */
  flash: number;
  /** How much the 3D view draws: the visitor's pick, and the tier in use (auto picks it). */
  quality: QualitySetting;
  tier: Tier;
};

type Listener = () => void;

export function createStore<T extends object>(initial: T) {
  let state = initial;
  const listeners = new Set<Listener>();
  return {
    get: () => state,
    set(patch: Partial<T> | ((current: T) => Partial<T>)): void {
      const next = typeof patch === 'function' ? patch(state) : patch;
      let changed = false;
      for (const key of Object.keys(next) as Array<keyof T>) {
        if (!Object.is(state[key], next[key])) {
          changed = true;
          break;
        }
      }
      if (!changed) return;
      state = { ...state, ...next };
      for (const listener of listeners) listener();
    },
    subscribe(listener: Listener): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export type Store<T extends object> = ReturnType<typeof createStore<T>>;

/** Reads one field (or a derived primitive). The selector must return something stable for an unchanged state. */
export function useStore<T extends object, S>(store: Store<T>, selector: (state: T) => S): S {
  return useSyncExternalStore(
    store.subscribe,
    () => selector(store.get()),
    () => selector(store.get()),
  );
}
