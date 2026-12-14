// The one object that ties the parts together: the 3D engine, the connection
// to the world server, the voice talk and the state the interface reads.
// Components call its methods; it never touches React.

import {
  type PastryReply,
  CHAT_RADIUS,
  EMOTES,
  GUEST_AI_LIMIT_SEC,
  NOTE_MIN,
  PHOTO_NOTE_MS,
  TALK_LEAVE_RADIUS,
  cleanNoteText,
  companionLanguage,
  languageBase,
  noteHasContact,
  normalizeLanguage,
  sanitizeLook,
  sanitizeName,
  type AvatarLook,
  type Emote,
  type NoteRefusal,
  type PhotoView,
  type PlayerInfo,
  type ServerMessage,
  type TalkState,
  type VoiceGrant,
} from '../shared/protocol.ts';
import { SEJONG_STATUE, YI_STATUE, NOTE_BOARD_BY_PLACE, PLACES, SPOT_ARRIVALS, freePointNear, pointAround } from '../shared/map.ts';
import { christmasSeason, parseWeather } from '../shared/seoul.ts';
import { FireworkSound } from './sound/fireworks.ts';
import { Music, musicStyleAt } from './sound/music.ts';
import { youtubeId } from '../shared/youtube.ts';
import { ARRIVAL_SEC } from './world/arrival.ts';
import { rushMix } from './sound/rush.ts';
import type { ShellKind } from './world/fireworks.ts';
import { config, serverHttpUrl, siteUrl } from './config.ts';
import { dailyQuestionKey, isDailyQuestion, seoulDay } from './daily.ts';
import { COPY_TABLES, setCopyLanguage, t, type CopyKey } from './i18n/copy.ts';
import { WorldClient, fetchInstances } from './net/client.ts';
import { createStore, lineLanguages, type AppState, type Line, type Profile, type SheetName } from './store.ts';
import { randomName } from './names.ts';
import { countryOfLanguage, flaggedName, normalizeCountry } from '../shared/country.ts';
import { composePhoto, photoFileName, photoLine } from './world/photo.ts';
import { Voice, type Caption } from './voice/voice.ts';
import type { Engine, Nearby } from './world/engine.ts';
import { QUALITY_SETTINGS, type QualitySetting, type Tier } from './world/quality.ts';

/** After an AI passer-by's voice ends: what the microphone still hears of it is not the visitor's. */
const NPC_ECHO_MS = 600;
const PROFILE_KEY = 'hash-seoul:profile';
const HINT_KEY = 'hash-seoul:hint';
const DRESS_KEY = 'hash-seoul:dress-hint';
const SPOTS_KEY = 'hash-seoul:spots';
const DAILY_KEY = 'hash-seoul:daily';
const MAX_LINES = 500;

/** Somebody farther than this is jumped to; closer, the visitor walks. */
const WALK_TO_PERSON_MAX = 60;
/** How far from somebody a jump lands: within chat distance, outside the talk radius, so no talk starts by surprise. */
const ARRIVE_DISTANCE = 11;
/** Where a walk to somebody stops: a few steps short of them. */
const WALK_GAP = 3;
/** How long a newcomer stays in the corner feed, how long it takes to fade out, and how many it shows at once. */
const FEED_SHOWN_MS = 6000;
const FEED_FADE_MS = 700;
const FEED_MAX = 4;

const NOTE_REFUSAL: Record<NoteRefusal, CopyKey> = { text: 'notes.err.text', link: 'notes.err.link', limit: 'notes.err.limit', place: 'notes.err.place', far: 'notes.err.far' };


export function randomLook(): AvatarLook {
  const pick = (count: number) => Math.floor(Math.random() * count);
  // Everybody starts in clothes of their own. In the Christmas season one newcomer in six is Santa (the picker has the suit for the rest).
  if (christmasNow() && pick(6) === 0) return { fur: pick(6), top: pick(8), bottom: pick(8), hat: 5, suit: 1 };
  return { fur: pick(6), top: pick(8), bottom: pick(8), hat: pick(5), suit: 0 };
}

/** The season as this page shows it (a developer's `?season=` wins). */
export function christmasNow(): boolean {
  return config.sky.christmas ?? christmasSeason(config.sky.at ?? Date.now());
}

/** A first guess at the visitor's country, from the browser's language ('en-NA' → NA). The server's look at where they connect from comes after (`locateCountry`). */
function guessCountry(): string {
  return typeof navigator === 'undefined' ? '' : countryOfLanguage(navigator.language);
}

/** Has the visitor a country they picked (or kept) on an earlier visit? */
function countrySaved(): boolean {
  try {
    return !!normalizeCountry((JSON.parse(localStorage.getItem(PROFILE_KEY) || 'null') as Partial<Profile> | null)?.country);
  } catch {
    return false;
  }
}

function loadProfile(): Profile {
  const lang = normalizeLanguage(typeof navigator === 'undefined' ? 'en' : navigator.language, 'en');
  const fallbackName = randomName(lang);
  try {
    const saved = JSON.parse(localStorage.getItem(PROFILE_KEY) || 'null') as Partial<Profile> | null;
    if (saved && typeof saved === 'object') {
      return { name: sanitizeName(saved.name, fallbackName), lang: normalizeLanguage(saved.lang, lang), country: normalizeCountry(saved.country) || guessCountry(), look: saved.look ? sanitizeLook(saved.look) : randomLook() };
    }
  } catch {
    // a broken or blocked storage: start fresh
  }
  return { name: fallbackName, lang, country: guessCountry(), look: randomLook() };
}

const QUALITY_KEY = 'hash-seoul:quality';
const AUTO_VOICE_KEY = 'hash-seoul:auto-voice';

function readQuality(): QualitySetting {
  try {
    const saved = localStorage.getItem(QUALITY_KEY) as QualitySetting | null;
    return saved && QUALITY_SETTINGS.includes(saved) ? saved : 'auto';
  } catch {
    return 'auto';
  }
}

function readAutoVoice(): boolean {
  try {
    return localStorage.getItem(AUTO_VOICE_KEY) !== '0';
  } catch {
    return true;
  }
}

function readFlag(key: string): boolean {
  try {
    return localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}

function readDailyDone(): boolean {
  try {
    return localStorage.getItem(DAILY_KEY) === String(seoulDay());
  } catch {
    return false;
  }
}

const RESUME_KEY = 'hash-seoul:resume';
/** A reloaded page goes straight back to where the visitor stood, if that was this recently. */
const RESUME_WITHIN_MS = 30 * 60_000;
type Resume = { x: number; z: number; r: number; i: number; mic: boolean; at: number };

/** Where the visitor stood when this tab was reloaded (or came back from being put away): null on a first visit. */
function readResume(): Resume | null {
  try {
    const entry = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
    if (entry?.type !== 'reload' && entry?.type !== 'back_forward') return null;
    const saved = JSON.parse(sessionStorage.getItem(RESUME_KEY) || 'null') as Partial<Resume> | null;
    if (!saved || ![saved.x, saved.z, saved.r, saved.i, saved.at].every((value) => typeof value === 'number' && Number.isFinite(value))) return null;
    if (Date.now() - saved.at! > RESUME_WITHIN_MS) return null;
    return { x: saved.x!, z: saved.z!, r: saved.r!, i: saved.i!, mic: saved.mic === true, at: saved.at! };
  } catch {
    return null;
  }
}

const resume = readResume();
const profile = loadProfile();
setCopyLanguage(profile.lang);

export const store = createStore<AppState>({
  // A reload walks straight back in (App calls resume()): no entry screen in between.
  phase: resume ? 'connecting' : 'entry',
  errorCode: null,
  following: null,
  friends: [],
  profile,
  nameLocked: false,
  me: null,
  gift:null,pastryLog:null,delivery:'idle',visitors:[],visitor:null,invite:null,heartRows:[],participants:0,moreHearts:false,
  translating:(()=>{try{return localStorage.getItem('seoul.interpret')==='1'}catch{return false}})(),
  people: 0,
  ai: { available: false, limitSec: GUEST_AI_LIMIT_SEC, usedSec: 0, exhausted: false },
  voiceOffered: false,
  talk: null,
  autoVoice: readAutoVoice(),
  speakers: [],
  voice: 'off',
  micOn: false,
  micDenied: false,
  soundOn: true,
  soundBlocked: false,
  selfSpeaking: false,
  interpreting: false,
  nearbyChat: 0,
  nearest: Infinity,
  lines: [],
  sheet: null,
  toast: null,
  instances: [],
  reconnecting: false,
  typing: false,
  hintSeen: readFlag(HINT_KEY),
  dressHint: false,
  screen: null,
  screenFound: null,
  screenOpen: false,
  feed: [],
  hit: false,
  arriving: false,
  dailyDone: readDailyDone(),
  noteCounts: {},
  board: null,
  moved: false,
  spot: null,
  seated: false,
  carousel: null,
  spotCounts: {},
  spotsSeen: readFlag(SPOTS_KEY),
  notes: null,
  hearts: null,
  bread:false, berry: null,
  camera: false,
  cameraWide: false,
  shutter: null,
  photo: null,
  flash: 0,
  quality: config.quality ?? readQuality(),
  tier: 'high',
});

class Session {
  engine: Engine | null = null;
  private readonly client: WorldClient;
  private readonly voice: Voice;
  private readonly fireworkSound = new FireworkSound();
  /** The carols under everything (see sound/music.ts). */
  readonly music = new Music();

  /** The music follows the page's sound switch, the place the visitor is in, and steps back in a talk. */
  private syncMusic(): void {
    const state = store.get();
    const self = this.engine?.self();
    this.music.setStyle(musicStyleAt(self ? self.z : 300, state.carousel === 'riding'));
    this.music.setTalking(!!state.talk);
    // Before the stage, with a video on its screen, the square's own music is silent.
    const watching = state.spot === 'busking' && !!state.screen && state.screenOpen;
    this.music.setEnabled(state.soundOn && state.phase === 'world' && !state.arriving && !watching);
  }
  private readonly players = new Map<number, PlayerInfo>();
  private readonly byVid = new Map<string, number>();
  private speaking: number[] = [];
  /** The AI passer-by's voice that is playing, and until when the visitor's own words are not sent on to them (the microphone hears that voice). */
  private npcAudio: HTMLAudioElement | null = null;
  private npcDeafUntil = 0;
  private toastSeq = 0;
  private toastTimer = 0;
  private arrivalSeq = 0;
  /** Where the map sheet starts next time it opens. */
  private mapFocus: 'map' | 'spots' = 'map';
  private secondTimer = 0;
  private wasInside = false;
  /** The page was reloaded: where to stand again, until the server has put the visitor there. */
  private resumeAt: Resume | null = resume;
  /** Where this visit began, until the visitor has left that spot. */
  private arrivedAt: { x: number; z: number } | null = null;
  private arrivalTimer = 0;
  private pendingTranslation = new Map<string, number>();
  /** The timers of pictures about to be taken (the turn to the camera, the pose, the picture). */
  private photoTimers: number[] = [];

  constructor() {
    void this.locateCountry();
    store.subscribe(() => this.syncMusic());
    this.client = new WorldClient({
      onMessage: (message) => this.onMessage(message),
      onReconnecting: (reconnecting) => {
        store.set({ reconnecting });
        if (reconnecting) {
          // The talk is the server's to hand out again once we are back.
          this.voice.leave();
          store.set({ talk: null, voice: 'off', interpreting: false });
          this.engine?.setTalk([], []);
        } else {
          this.toast('toast.reconnected');
        }
      },
      onClosed: (reason) => {
        this.voice.leave();
        this.wasInside = false;
        this.forgetPlace();
        this.stopFollowing();
        // No way in: a dive that was waiting in the clouds for the server is over.
        this.engine?.cancelDive();
        window.clearTimeout(this.arrivalTimer);
        store.set({ phase: 'error', errorCode: reason, reconnecting: false, talk: null, voice: 'off', sheet: null, arriving: false });
      },
    });
    this.voice = new Voice({
      onState: (state, room) => {
        // A late report about a room we already left must not overwrite the current one.
        const current = store.get().talk;
        if (state === 'off' && current && current.room !== room) return;
        store.set({ voice: state });
        if (room) this.client.send({ t: 'voice', state: state === 'on' ? 'joined' : state === 'failed' ? 'failed' : 'left', room });
        if (state === 'failed') this.toast('toast.voiceFailed');
      },
      onSpeakers: (identities) => {
        const me = store.get().me;
        const own = this.voice.identity;
        this.speaking = identities.map((identity) => (identity === own && me ? me.id : (this.byVid.get(identity) ?? -1))).filter((id) => id >= 0);
        this.engine?.setTalk(store.get().talk?.members ?? [], this.speaking);
        const selfSpeaking = !!own && identities.includes(own);
        if (selfSpeaking !== store.get().selfSpeaking) store.set({ selfSpeaking });
        store.set({ speakers: this.speaking.map((id) => ({ id, name: me && id === me.id ? store.get().profile.name : (this.players.get(id)?.name ?? '…') })) });
      },
      onCaption: (caption) => this.onCaption(caption),
      onMicDenied: () => {
        store.set({ micOn: false, micDenied: true });
        this.tellMic();
        this.toast('toast.micDenied');
      },
      onPlaybackBlocked: (blocked) => store.set({ soundBlocked: blocked && store.get().soundOn }),
    });
    if (config.local && typeof window !== 'undefined') (window as unknown as { __seoul?: unknown }).__seoul = { session: this, store };
  }

  // ------------------------------------------------------------ engine

  attach(engine: Engine): void {
    this.engine = engine;
    engine.setHearts(store.get().hearts?.n??0);
    store.set({ tier: engine.qualityNow().tier });
    this.showNoteBoards();
    window.clearInterval(this.secondTimer);
    this.secondTimer = window.setInterval(() => this.everySecond(), 1000);
    window.addEventListener('pagehide', this.onPageHide);
  }

  private readonly onPageHide = (): void => this.rememberPlace();

  detach(): void {
    this.engine = null;
    window.clearInterval(this.secondTimer);
    window.removeEventListener('pagehide', this.onPageHide);
  }

  onPose(pose: { x: number; z: number; r: number; m: 0 | 1 | 2 | 3 }): void {
    this.syncMusic();
    const round = (value: number) => Math.round(value * 100) / 100;
    this.client.send({ t: 'pos', x: round(pose.x), z: round(pose.z), r: round(pose.r), m: pose.m });
    if (!store.get().moved && this.arrivedAt && Math.hypot(pose.x - this.arrivedAt.x, pose.z - this.arrivedAt.z) > 1) store.set({ moved: true });
    if (!store.get().hintSeen && pose.m !== 0) {
      store.set({ hintSeen: true });
      try {
        localStorage.setItem(HINT_KEY, '1');
      } catch {
        // fine without
      }
    }
  }

  onNearby(nearby: Nearby): void {
    // The first time in a gathering spot: what its circle means.
    if (nearby.spot && !store.get().spot && !this.spotExplained) {
      this.spotExplained = true;
      this.spotsKnown();
    }
    store.set({ nearbyChat: nearby.chat, nearest: nearby.nearest, board: nearby.board, spot: nearby.spot, seated: nearby.seated, carousel: nearby.carousel, bread:nearby.bread, berry: nearby.berry });
  }

  private spotExplained = false;

  onSpots(counts: Record<string, number>): void {
    store.set({ spotCounts: counts });
  }

  /** The list of gathering spots (on top of the map). */
  openSpots(): void {
    this.spotsKnown();
    this.mapFocus = 'spots';
    this.openSheet('map');
  }

  /** Where the map sheet starts this time (the map around the visitor, or the spot list); back to the map after. */
  takeMapFocus(): 'map' | 'spots' {
    const focus = this.mapFocus;
    this.mapFocus = 'map';
    return focus;
  }

  private spotsKnown(): void {
    if (store.get().spotsSeen) return;
    store.set({ spotsSeen: true });
    try {
      localStorage.setItem(SPOTS_KEY, '1');
    } catch {
      // fine without
    }
  }

  toggleRide(): void {
    const state = store.get().carousel;
    if (!state || !this.engine) return;
    if (state === 'near') {
      const pose = this.engine.self();
      if (pose) this.client.send({ t: 'pos', ...pose });
    }
    this.client.send({ t: 'ride', board: state === 'near' });
  }

  /** The keys of the walking screen: space hops, x sits down in a gathering spot or gets on the carousel (and up, and off). False: not now. */
  shortcut(kind: 'jump' | 'sit'): boolean {
    const state = store.get();
    if (!this.engine || state.phase !== 'world' || state.sheet || state.camera || state.arriving || state.hit) return false;
    if (kind === 'jump') {
      if (this.engine.jump()) this.client.send({ t: 'jump' });
      return true;
    }
    // One key for whatever is at hand: the carousel's horse, else a seat.
    if (state.carousel) {
      this.toggleRide();
      return true;
    }
    if (!state.spot && !state.seated) return false;
    this.sitOrStand();
    return true;
  }

  /** Sits down in the gathering spot the visitor is in, or gets up again. */
  sitOrStand(): void {
    if (!this.engine) return;
    if (store.get().seated) this.engine.stand();
    else if (!this.engine.sit()) this.toast('spot.full');
  }

  /** Jumps to a gathering spot picked on the map: a few steps outside its circle, looking in. */
  goToSpot(id: string): void {
    if (store.get().carousel === 'riding') return this.toast('ride.first');
    const arrival = SPOT_ARRIVALS[id];
    if (!arrival || !this.engine) return;
    this.engine.teleport(arrival.x, arrival.z, arrival.r);
    store.set({ sheet: null });
    this.toast('toast.moved', { place: t(`spot.${id}` as CopyKey) });
  }

  // ------------------------------------------------------------ entering and leaving

  /** The visitor chose their country themself (or has one from before): the server's guess does not replace it. */
  private countryPicked = countrySaved();

  /**
   * Asks the world server which country the visitor connects from, and has it chosen for them
   * (somebody from Namibia finds Namibia already picked), unless they chose one themself.
   */
  async locateCountry(): Promise<void> {
    if (this.countryPicked) return;
    try {
      const data = (await (await fetch(`${serverHttpUrl()}/geo`)).json()) as { country?: string };
      const country = normalizeCountry(data.country);
      if (!country || this.countryPicked) return;
      store.set({ profile: { ...store.get().profile, country } });
    } catch {
      // the guess from the browser's language stays
    }
  }

  /** Puts a YouTube link on the busking stage's screen for everybody there. False when it is not a YouTube link. */
  setScreen(link: string): boolean {
    if (!youtubeId(link)) {
      this.toast('screen.bad');
      return false;
    }
    this.client.send({ t: 'screen', url: link.trim() });
    return true;
  }

  /** The screen's one field: a YouTube link goes on the screen, anything else is looked for on YouTube. */
  screenInput(text: string): boolean {
    const query = text.trim();
    if (!query) return false;
    if (youtubeId(query) && /youtu|^[A-Za-z0-9_-]{11}$/.test(query)) return this.setScreen(query);
    store.set({ screenFound: { q: query.replace(/\s+/g, ' ').slice(0, 60), items: null, failed: false } });
    this.client.send({ t: 'screen_search', q: query });
    return true;
  }

  /** Back from a search to the stage's own list. */
  screenPopular(): void {
    store.set({ screenFound: null });
  }

  /** What the page's player says the video on the screen lasts (the server may not know). */
  screenLength(video: string, sec: number): void {
    this.client.send({ t: 'screen_len', video, sec });
  }

  /** The stage's screen, large before the visitor's eyes: only from inside its zone. */
  openScreen(): boolean {
    if (store.get().spot !== 'busking') return false;
    store.set({ screenOpen: true });
    return true;
  }

  closeScreen(): void {
    store.set({ screenOpen: false });
  }

  /** From the word after the first talk: the settings, where the clothes, the name and the language are. */
  openDress(): void {
    store.set({ dressHint: false, sheet: 'settings' });
    try {
      localStorage.setItem(DRESS_KEY, '1');
    } catch {
      // said again next visit
    }
  }

  setProfile(patch: Partial<Profile>): void {
    const current = store.get().profile;
    const next: Profile = {
      name: patch.name !== undefined ? patch.name : current.name,
      lang: patch.lang !== undefined ? normalizeLanguage(patch.lang, current.lang) : current.lang,
      country: patch.country !== undefined ? normalizeCountry(patch.country) : current.country,
      look: patch.look !== undefined ? sanitizeLook(patch.look) : current.look,
    };
    if (patch.country !== undefined) this.countryPicked = true;
    store.set({ profile: next });
    if (patch.lang !== undefined) setCopyLanguage(next.lang);
  }

  private saveProfile(): Profile {
    const current = store.get().profile;
    const saved: Profile = { ...current, name: sanitizeName(current.name, randomName(current.lang)) };
    store.set({ profile: saved });
    try {
      localStorage.setItem(PROFILE_KEY, JSON.stringify(saved));
    } catch {
      // fine without
    }
    return saved;
  }

  /** From the entry screen. Must be called straight from a tap: the microphone prompt and sound need one. */
  async enter(withMic: boolean): Promise<void> {
    const saved = this.saveProfile();
    this.unlockSound();
    this.fireworkSound.unlock();
    this.music.unlock();
    store.set({ phase: 'connecting', errorCode: null, micOn: withMic, micDenied: false, lines: [], sheet: null, arriving: this.startDive() });
    if (withMic) {
      try {
        // Opened once here and kept: every later talk uses it, so the browser does not ask or announce again.
        await this.voice.openMic();
      } catch {
        store.set({ micOn: false, micDenied: true });
        this.toast('toast.micDenied');
      }
    }
    this.voice.setMic(store.get().micOn);
    this.client.connect({ name: saved.name, lang: saved.lang, country: saved.country, look: saved.look, interpret:store.get().translating,auto: store.get().autoVoice, fall: this.diveClock, back: this.backTo, invited: this.invitedBy }, config.instance ?? 'auto');
  }

  retry(): void {
    const saved = store.get().profile;
    store.set({ phase: 'connecting', errorCode: null, arriving: this.startDive() });
    this.client.connect({ name: saved.name, lang: saved.lang, country: saved.country, look: saved.look, interpret:store.get().translating,auto: store.get().autoVoice, fall: this.diveClock, back: this.backTo, invited: this.invitedBy }, config.instance ?? 'auto');
  }

  /** Whether this page load is a reload of a visit: App then walks straight back in. */
  get resuming(): boolean {
    return this.resumeAt !== null;
  }

  /**
   * After a reload: back in at once, where the visitor stood, with no entry screen and no dive. No tap came
   * before it, so sound waits for the first touch (voices have their "tap for sound" chip).
   */
  resume(): void {
    const back = this.resumeAt;
    if (!back) return;
    const unlock = () => {
      this.unlockSound();
      this.fireworkSound.unlock();
    this.music.unlock();
    };
    window.addEventListener('pointerdown', unlock, { once: true, capture: true });
    const saved = store.get().profile;
    store.set({ phase: 'connecting', errorCode: null, micOn: back.mic, micDenied: false, lines: [], sheet: null, arriving: false });
    this.voice.setMic(back.mic);
    this.client.connect({ name: saved.name, lang: saved.lang, country: saved.country, look: saved.look, interpret: store.get().translating, auto: store.get().autoVoice, fall: this.diveClock, back: this.backTo, invited: this.invitedBy }, back.i);
  }

  /** The invitation this visit began with: only the first walk in goes by it. */
  private readonly invitedBy = () => (this.wasInside || this.resumeAt ? null : config.invited);

  /** The visitor's code for invitation links (from the server). */
  private inviteCode = '';

  /** A link for a friend: whoever opens it lands beside the visitor (where they are by then), in their party. */
  shareInvite(): void {
    const state = store.get();
    const here = this.engine?.self();
    if (!state.me || !here) return;
    void this.shareLink(`${siteUrl()}/i?${this.whereQuery()}&n=${encodeURIComponent(state.profile.name)}`, t('share.invite'));
  }

  /** Where the visitor stands now, for a link: whoever opens it lands beside them, in their party ('' outside the square). */
  private whereQuery(): string {
    const me = store.get().me;
    const here = this.engine?.self();
    if (!me || !here) return '';
    return `c=${this.inviteCode}&i=${me.instance}&x=${here.x.toFixed(1)}&z=${here.z.toFixed(1)}`;
  }

  /** `link` with where the visitor stands added to it. */
  private withWhere(link: string): string {
    const where = this.whereQuery();
    return where ? `${link}${link.includes('?') ? '&' : '?'}${where}` : link;
  }

  /** What the hello says of where the visitor already stood: after a reload, or after a dropped connection. */
  private readonly backTo = (): { x: number; z: number; r: number } | null => {
    const round = (value: number) => Math.round(value * 100) / 100;
    const at = this.resumeAt ?? (this.wasInside && store.get().carousel !== 'riding' ? this.engine?.self() : null);
    return at ? { x: round(at.x), z: round(at.z), r: round(at.r) } : null;
  };

  /** Remembers where the visitor stands, for a reload of this tab. */
  private rememberPlace(): void {
    const state = store.get();
    const here = this.engine?.self();
    if (!here || !state.me || state.phase !== 'world' || state.arriving || state.hit || state.carousel === 'riding') return;
    try {
      const saved: Resume = { x: here.x, z: here.z, r: here.r, i: state.me.instance, mic: state.micOn, at: Date.now() };
      sessionStorage.setItem(RESUME_KEY, JSON.stringify(saved));
    } catch {
      // fine without: a reload starts at the entry screen
    }
  }

  private forgetPlace(): void {
    this.resumeAt = null;
    try {
      sessionStorage.removeItem(RESUME_KEY);
    } catch {
      // nothing kept
    }
  }

  leave(): void {
    this.forgetPlace();
    this.stopFollowing();
    this.client.close();
    this.voice.leave();
    this.voice.closeMic();
    this.wasInside = false;
    this.players.clear();
    this.byVid.clear();
    this.engine?.clearPlayers();
    this.engine?.clearSelf();
    this.engine?.setTalk([], []);
    this.dropPhotoTimers();
    this.engine?.setPhotoMode(false);
    store.set({ camera: false, shutter: null });
    store.set({ phase: 'entry', me: null, talk: null, voice: 'off', sheet: null, lines: [], people: 0, interpreting: false, feed: [], board: null, notes: null, spot: null, seated: false, carousel: null, spotCounts: {}, berry: null, hit: false, arriving: false });
    if (config.embed) this.tellHost('close');
  }

  async switchInstance(index: number): Promise<void> {
    const state = store.get();
    if (state.me?.instance === index) {
      store.set({ sheet: null });
      return;
    }
    this.forgetPlace();
    this.stopFollowing();
    this.client.close();
    this.voice.leave();
    this.voice.closeMic();
    this.wasInside = false;
    this.players.clear();
    this.byVid.clear();
    this.engine?.clearPlayers();
    this.engine?.setTalk([], []);
    store.set({ phase: 'connecting', talk: null, voice: 'off', sheet: null, lines: [], interpreting: false, feed: [], notes: null });
    this.client.connect({ name: state.profile.name, lang: state.profile.lang, country: state.profile.country, look: state.profile.look, interpret:state.translating,auto: state.autoVoice, fall: this.diveClock, back: this.backTo, invited: this.invitedBy }, index);
  }

  /** A silent blip inside the tap, so voices may play later without another touch. */
  private unlockSound(): void {
    try {
      const AudioContextClass = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioContextClass) return;
      const context = new AudioContextClass();
      const source = context.createBufferSource();
      source.buffer = context.createBuffer(1, 1, 22050);
      source.connect(context.destination);
      source.start(0);
      void context.resume();
      window.setTimeout(() => void context.close().catch(() => undefined), 600);
    } catch {
      // no sound unlock; the "tap for sound" chip covers it
    }
  }

  // ------------------------------------------------------------ server messages

  private onMessage(message: ServerMessage): void {
    const engine = this.engine;
    switch (message.t) {
      case 'weather': {
        const weather = parseWeather(message.w);
        if (weather) engine?.setWeather(weather);
        break;
      }
      case 'welcome': {
        this.tellMic();
        const weather = parseWeather(message.weather);
        if (weather) engine?.setWeather(weather);
        engine?.setHearts(message.hearts?.n??0);
        if (message.hearts) store.set({ hearts: { n: Number(message.hearts.n) || 0, given: message.hearts.given === true } });
        this.players.clear();
        this.byVid.clear();
        engine?.clearPlayers();
        const current = store.get().profile;
        // After a dropped connection: stay where we stood instead of jumping back to the statue.
        const pose = this.wasInside ? (engine?.self() ?? message.spawn) : message.spawn;
        if (!this.wasInside) {
          this.arrivedAt = { x: pose.x, z: pose.z };
          store.set({ moved: false });
        }
        engine?.setSelf(message.id, flaggedName(message.name, current.country), current.look, pose);
        // Walking in (not coming back after a dropped connection): down out of the sky like a comet.
        const arriving = !this.wasInside && !this.resumeAt && !!engine && this.cometsOn();
        this.resumeAt = null;
        if (arriving) {
          // With no dive on yet (after an error, or moving to another copy of the map), it starts now.
          engine?.arrive();
          // Whatever happens to the 3D view, the buttons come back.
          window.clearTimeout(this.arrivalTimer);
          this.arrivalTimer = window.setTimeout(() => store.set({ arriving: false }), (ARRIVAL_SEC + 2) * 1000);
        } else {
          engine?.cancelDive();
        }
        engine?.setQuiet(message.id, !store.get().autoVoice);
        if (this.wasInside) this.client.send({ t: 'pos', x: pose.x, z: pose.z, r: pose.r, m: 0 });
        // Whoever is still on their way down out of the sky comes down on this screen too: beside the visitor, when
        // the visitor is in the air themself (everybody who walks in at the same time falls together).
        for (const player of message.players) this.addPlayer(player, typeof player.air === 'number' && this.cometsOn());
        this.inviteCode = message.invite ?? '';
        // The invitation is used up: a reload of this address comes back as a reload, not as a newcomer.
        if (!this.wasInside && (config.invited || config.entry.via || config.entry.ref)) {
          try {
            const query = new URLSearchParams(location.search);
            query.delete('join');
            query.delete('near');
            // and so is the tag on the way in: a reload is not another visit by that link
            for (const key of ['via', 'ref', 'utm_source', 'utm_medium', 'utm_campaign']) query.delete(key);
            history.replaceState(null, '', `${location.pathname}${query.size ? `?${query}` : ''}${location.hash}`);
          } catch {
            // the address keeps it
          }
        }
        this.wasInside = true;
        store.set({
          phase: 'world',
          arriving,
          carousel: null,
          me: { id: message.id, kind: message.kind, instance: message.instance },
          nameLocked: message.kind === 'member',
          profile: { ...current, name: message.name, lang: message.lang },
          gift:null, delivery:'idle', invite:null, visitor:null, friends: [], visitors:this.roster(), people:this.roster().length+1,
          ai: message.ai,
          voiceOffered: message.voice,
          reconnecting: false,
          noteCounts: message.notes ?? {},
        });
        this.showNoteBoards();
        // An open guestbook is read again: the connection it was asked over is gone.
        if (store.get().sheet === 'notes' && store.get().notes) this.client.send({ t: 'notes', place: store.get().notes!.place });
        if (config.embed) this.tellHost('ready');
        return;
      }
      case 'join':
        this.addPlayer(message.p, this.cometsOn());
        store.set({ visitors:this.roster(), people:this.roster().length+1 });
        this.announceArrival(message.p);
        return;
      case 'leave': {
        const player = this.players.get(message.id);
        if (player) this.byVid.delete(player.vid);
        this.players.delete(message.id);
        if(store.get().invite===message.id)store.set({invite:null});
        engine?.removePlayer(message.id);
        const feed = store.get().feed;
        store.set({ visitors:this.roster(), people:this.roster().length+1, ...(feed.some((entry) => entry.id === message.id) ? { feed: feed.filter((entry) => entry.id !== message.id) } : {}) });
        return;
      }
      case 'ride':
        engine?.setRide(message.id, message.slot, message.ts, message.x, message.z);
        if (message.id === store.get().me?.id) store.set({ carousel: message.slot === null ? 'near' : 'riding' });
        return;
      case 'ride_error':
        this.toast(message.reason === 'full' ? 'ride.full' : 'ride.away');
        return;
      case 'state':
        engine?.applyState(message.p);
        return;
      case 'profile': {
        const player = this.players.get(message.id);
        if (player) {
          player.name = message.name;
          player.lang = message.lang;
          player.country = message.country;
          player.look = message.look;
        }
        store.set({visitors:this.roster()});
        engine?.updateProfile(message.id, flaggedName(message.name, message.country), message.look);
        this.refreshTalkNames();
        return;
      }
      case 'chat': {
        const me = store.get().me;
        const mine = !!me && message.m.from === me.id;
        const state = store.get();
        // Every line gets a second language (the sender's own too), while the free minutes last.
        const waiting = state.translating && state.ai.available && !state.ai.exhausted;
        const line: Line = { id: message.m.id, from: message.m.from, name: message.m.name, mine, via: 'chat', lang: message.m.lang, text: message.m.text, ts: message.m.ts, waitingTranslation: waiting };
        this.pushLine(line);

        // Somebody has just asked the day's question: no need to offer it again in this visit.
        if (!mine && isDailyQuestion(message.m.text)) store.set({ dailyDone: true });
        if (waiting) {
          // No translation after a while (the same words, or the backend is slow): stop the "translating" dots.
          const timer = window.setTimeout(() => {
            this.pendingTranslation.delete(message.m.id);
            this.patchLine(message.m.id, { waitingTranslation: false });
          }, 9000);
          this.pendingTranslation.set(message.m.id, timer);
        }
        return;
      }
      case 'chat_tr': {
        const timer = this.pendingTranslation.get(message.id);
        if (timer) window.clearTimeout(timer);
        this.pendingTranslation.delete(message.id);

        const patch: Partial<Line> = { translated: message.text, trLang: message.lang, waitingTranslation: false, ...(message.src ? { lang: message.src } : {}) };
        this.patchLine(message.id, patch);

        return;
      }
      case 'chat_src': {
        // The message is in another language than its sender's setting. Its translation, if one was coming, came first.
        const timer = this.pendingTranslation.get(message.id);
        if (timer) window.clearTimeout(timer);
        this.pendingTranslation.delete(message.id);
        this.patchLine(message.id, { lang: message.lang, waitingTranslation: false });
        return;
      }
      case 'emote':
        engine?.emote(message.id, message.e);
        return;
      case 'quiet': {
        const player = this.players.get(message.id);
        if (player) player.quiet = message.quiet;
        store.set({visitors:this.roster()});
        engine?.setQuiet(message.id, message.quiet);
        return;
      }
      case 'jump':
        engine?.hop(message.id);
        return;
      case 'friends':
        store.set({ friends: message.ids });
        return;
      case 'talk':
        this.onTalk(message.talk, message.grant, message.held === true);
        if (message.talk && message.interpret !== undefined) store.set({ interpreting: message.interpret });
        return;
      case 'npc_voice':
        this.playNpcVoice(message.from, message.mime, message.audio);
        return;
      case 'ai':
        store.set({ ai: message.ai });
        return;
      case 'gate':
        store.set({ sheet: 'gate', interpreting: false });
        if (config.embed) this.tellHost('need_login');
        return;
      case 'notes': {
        const open = store.get().notes;
        this.setNoteCount(message.place, message.total);
        if (open && open.place === message.place) store.set({ notes: { ...open, items: message.notes, loading: false, canAdd: message.canAdd } });
        return;
      }
      case 'note_added': {
        const open = store.get().notes;
        if (open && open.place === message.note.place) store.set({ notes: { ...open, items: [message.note, ...open.items], sending: false, sent: open.sent + 1, canAdd: message.canAdd } });
        this.toast('notes.left');
        return;
      }
      case 'note_no': {
        const open = store.get().notes;
        if (open) store.set({ notes: { ...open, sending: false, ...(message.code === 'limit' || message.code === 'place' ? { canAdd: message.code } : {}) } });
        this.toast(NOTE_REFUSAL[message.code]);
        return;
      }
      case 'note_gone': {
        const open = store.get().notes;
        if (!open || open.place !== message.place) return;
        const gone = open.items.find((note) => note.id === message.id);
        store.set({ notes: { ...open, items: open.items.filter((note) => note.id !== message.id), canAdd: message.canAdd } });
        if (gone) this.toast(gone.mine ? 'notes.deleted' : 'notes.reported');
        return;
      }
      case 'note_tr': {
        const open = store.get().notes;
        if (open && open.items.some((note) => note.id === message.id)) {
          store.set({ notes: { ...open, items: open.items.map((note) => (note.id === message.id ? { ...note, tr: message.text } : note)) } });
        }
        return;
      }
      case 'note_count':
        this.setNoteCount(message.place, message.n);
        return;
      case 'pastry':
        store.set({gift:{name:message.name,cream:message.cream,...(message.gid?{gid:message.gid}:{})}});
        return;
      case 'pastry_replied':
        this.toast(`pastry.replied.${message.reply}` as CopyKey, { name: message.name }, 3500);
        // The log, if it is open, shows it at once.
        if (store.get().sheet === 'pastries') this.client.send({ t: 'pastry_log' });
        return;
      case 'pastry_log':
        store.set({ pastryLog: message.rows });
        return;
      case 'pastry_result':
        store.set({delivery:message.result});
        return;
      case 'invited':
        store.set({invite:message.id});
        clearTimeout(this.inviteTimer);
        this.inviteTimer=window.setTimeout(()=>store.set({invite:null}),30000);
        return;
      case 'party_error': return this.unavailable();
      case 'heart_page': {
        const rows=message.before?store.get().heartRows:[];
        if(message.before && rows.at(-1)?.id!==message.before)return;
        store.set({heartRows:[...rows,...message.rows],participants:message.participants,moreHearts:message.more});
        return;
      }
      case 'screen':
        store.set({ screen: message.video ? { video: message.video, since: Date.now() - message.ago, by: message.by, title: message.title ?? '' } : null });
        return;
      case 'screen_found': {
        const asked = store.get().screenFound;
        if (asked && asked.q === message.q) store.set({ screenFound: { q: message.q, items: message.items, failed: !!message.failed } });
        return;
      }
      case 'hearts': {
        if(store.get().sheet==='give' && message.n!==(store.get().hearts?.n??0))this.loadHearts();
        engine?.setHearts(message.n);
        const before = store.get().hearts;
        store.set({ hearts: { n: Math.max(Number(message.n) || 0, before?.n ?? 0), given: message.given ?? before?.given ?? false } });
        return;
      }
      case 'photo':
        this.onPhoto(message);
        return;
      case 'nope':
        if (message.code === 'rate') this.toast('toast.rate');
        return;
      default:
        return;
    }
  }

  private setNoteCount(place: string, count: number): void {
    const counts = store.get().noteCounts;
    if ((counts[place] ?? 0) === count) return;
    store.set({ noteCounts: { ...counts, [place]: count } });
    this.showNoteBoards();
  }

  /** The boards in the world: a slip per note, and a label in the visitor's language. */
  private showNoteBoards(): void {
    this.engine?.setNoteBoards(store.get().noteCounts, t('notes.title'));
    this.engine?.setSpotLabels((id) => t(`spot.${id}` as CopyKey));
  }

  private addPlayer(player: PlayerInfo, arriving = false): void {
    this.players.set(player.id, player);
    this.byVid.set(player.vid, player.id);
    this.engine?.addPlayer(player, arriving);
  }

  /**
   * The moment the visitor asks to come in: instead of a loading screen they
   * dive out of the sky at once (see arrival.ts), and the page connects to the
   * world, and fetches what it needs for talking, while they fall. False when
   * no dive starts (less motion asked for, or they are coming back to where
   * they stood): then the loading screen shows.
   */
  private startDive(): boolean {
    if (this.wasInside || this.resumeAt || !this.engine || !this.cometsOn() || !this.engine.dive(store.get().profile.look)) return false;
    // Its sound follows the picture (onDive), from the moment this same tap has let the page play sound.
    if (store.get().autoVoice) this.voice.preload();
    return true;
  }

  /**
   * What the hello tells the server: how far into their dive out of the sky the visitor is (null: not diving in).
   * Walking in with no dive on yet (to another copy of the map), it starts with the welcome: 0.
   */
  private readonly diveClock = (): number | null => {
    if (!this.engine) return null;
    if (this.resumeAt) return null;
    return this.engine.diveClock() ?? (!this.wasInside && this.cometsOn() ? 0 : null);
  };

  /** Newcomers come down out of the sky, unless the visitor's device asks for less motion. */
  private cometsOn(): boolean {
    if (!config.intro) return false;
    return !(typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  /** The visitor's own dive, every frame: the rush of air goes with it (how far in, how much cloud, the roll). Null: it is over. */
  onDive(dive: { t: number; cloud: number; twirl: number } | null): void {
    if (dive) this.fireworkSound.dive(rushMix(dive.t, dive.cloud, dive.twirl), store.get().soundOn);
    else this.fireworkSound.diveEnd();
  }

  /** Somebody else's comet starts down: seen, not heard (the rush of air is for those who fall; the others get a line in the corner feed). */
  onIncoming(_distance: number, _seconds: number): void {}

  /** Somebody's comet has landed (`mine`: the visitor's own, so the buttons show), `distance` m from the camera. */
  onLanding(mine: boolean, distance: number): void {
    if (mine) {
      window.clearTimeout(this.arrivalTimer);
      store.set({ arriving: false });
      this.fireworkSound.diveEnd();
    }
    // Only one's own landing is heard.
    if (mine) this.fireworkSound.landing(distance, store.get().soundOn && store.get().phase === 'world');
  }

  /** Somebody walked in: a line in the corner feed for a few seconds (a tap on it goes to meet them), then it fades. */
  private announceArrival(player: PlayerInfo): void {
    const me = this.engine?.self();
    const near = !!me && Math.hypot(player.x - me.x, player.z - me.z) <= CHAT_RADIUS;
    const key = ++this.arrivalSeq;
    const feed = [{ key, id: player.id, name: player.name, near, gone: false }, ...store.get().feed.filter((entry) => entry.id !== player.id)];
    store.set({ feed: feed.slice(0, FEED_MAX) });
    window.setTimeout(() => this.fadeFeed(key), FEED_SHOWN_MS);
  }

  /** A feed entry fades out, then leaves. */
  private fadeFeed(key: number): void {
    const feed = store.get().feed;
    if (!feed.some((entry) => entry.key === key)) return;
    store.set({ feed: feed.map((entry) => (entry.key === key ? { ...entry, gone: true } : entry)) });
    window.setTimeout(() => store.set({ feed: store.get().feed.filter((entry) => entry.key !== key) }), FEED_FADE_MS);
  }

  private talkNames(members: number[]): string[] {
    const me = store.get().me;
    return members.filter((id) => !me || id !== me.id).map((id) => this.players.get(id)?.name ?? '…');
  }

  private refreshTalkNames(): void {
    const talk = store.get().talk;
    if (talk) store.set({ talk: { ...talk, names: this.talkNames(talk.members) } });
  }

  private onTalk(talk: TalkState | null, grant?: VoiceGrant, held = false): void {
    const previous = store.get().talk;
    if (!talk) {
      this.quietNpc();
      this.voice.leave();
      // The party only waits for somebody who dropped (a reload): nothing ended.
      if (held) void 0;
      // Turning auto voice off ends the talk on purpose: nothing to say.
      else if (previous?.party && store.get().autoVoice) this.toast('toast.partyEnded');
      // The first talk is over: now is the time for the clothes and the name (the owner's order: walk, talk, then dress).
      const dressHint = !!previous && !held && !readFlag(DRESS_KEY);
      store.set({ talk: null, interpreting: false, voice: 'off', selfSpeaking: false, speakers: [], ...(dressHint ? { dressHint } : {}) });
      if (dressHint) {
        // Said once, for a quarter of a minute: it must not stand in the way of the notices that lead somewhere.
        try {
          localStorage.setItem(DRESS_KEY, '1');
        } catch {
          // said again next visit
        }
        window.setTimeout(() => store.set({ dressHint: false }), 15_000);
      }
      this.speaking = [];
      this.engine?.setTalk([], []);
      this.engine?.setParty([]);
      return;
    }
    if (!talk.npc) this.quietNpc();
    const names = this.talkNames(talk.members);
    const changedRoom = !previous || previous.room !== talk.room;
    const party = talk.party && talk.party.length > 1 ? talk.party : undefined;
    store.set({ talk: { room: talk.room, members: talk.members, names, ...(party ? { party } : {}), ...(talk.npc ? { npc: talk.npc } : {}) } });
    const me = store.get().me;
    if (party && !previous?.party) {
      const pinner = party[0] === me?.id ? null : this.players.get(party[0]);
      if (pinner) this.toast('toast.partyFormedBy', { name: pinner.name });
      else this.toast('toast.partyFormed');
    } else if (!party && previous?.party) {
      this.toast('toast.partyEnded');
    }
    if (changedRoom && !grant) {
      // Walked from one group into another: the old room goes now, the new one comes with its grant.
      this.voice.leave();
      store.set({ interpreting: false });
    }
    if (grant) {
      store.set({ interpreting: grant.interpret });
      this.voice.join(grant);
    }
    this.engine?.setTalk(talk.members, this.speaking);
    this.engine?.setParty(party ?? []);
  }

  // ------------------------------------------------------------ captions (speech to text + translation)

  private onCaption(caption: Caption): void {
    const state = store.get();
    const me = state.me;
    if (!me) return;
    // The free minutes are over: the interpreter may still be running for others in the talk, but not for this visitor.
    if (!state.translating || state.ai.exhausted) return;
    if (caption.type === 'translation') {
      const line = state.lines.find((entry) => entry.id === `v:${caption.id}`);
      if (!line) return;
      // The interpreter writes each line in every language somebody in the talk needs: this reader keeps one.
      if (languageBase(caption.lang) !== languageBase(companionLanguage(line.lang, state.profile.lang))) return;
      const patch: Partial<Line> = { translated: caption.text, trLang: caption.lang, waitingTranslation: false };
      this.patchLine(line.id, patch);

      return;
    }
    const mine = caption.speaker === this.voice.identity;
    const from = mine ? me.id : (this.byVid.get(caption.speaker) ?? -1);
    if (from < 0) return;
    const name = mine ? state.profile.name : (this.players.get(from)?.name ?? '');
    const lang = caption.lang ?? (mine ? state.profile.lang : (this.players.get(from)?.lang ?? ''));
    const text = caption.text.trim();
    if (!text) return;
    // While interpreted, every line gets its second language (the listener's own, or Korean / English).
    const expect = state.interpreting;
    /** A second language already shown that no longer fits (the language heard changed as the words went on). */
    const stale = (line: Line | undefined): Partial<Line> =>
      line?.trLang && languageBase(line.trLang) !== languageBase(companionLanguage(lang, state.profile.lang)) ? { translated: undefined, trLang: undefined } : {};
    if (caption.type === 'partial') {
      const id = `v:${caption.id}`;
      const existing = state.lines.find((entry) => entry.id === id);
      // The second language's row is kept from the first words on, so the line does not change shape when they end.
      if (existing) this.patchLine(id, { text, lang, waitingTranslation: expect && !existing.translated, ...stale(existing) });
      else {
        this.pushLine({ id, from, name, mine, via: 'voice', lang, text, pending: true, ts: Date.now(), waitingTranslation: expect });
        // A sentence that is never finished keeps no "translating…" row for good.
        if (expect) window.setTimeout(() => this.patchLine(id, { waitingTranslation: false }), 30_000);
      }


      return;
    }
    const partialId = `v:${caption.partialId ?? caption.id}`;
    const finalId = `v:${caption.id}`;
    const existing = state.lines.find((entry) => entry.id === partialId);
    if (existing) this.patchLine(partialId, { id: finalId, text, lang, pending: false, waitingTranslation: expect && !existing.translated, ...stale(existing) });
    else this.pushLine({ id: finalId, from, name, mine, via: 'voice', lang, text, ts: Date.now(), waitingTranslation: expect });


    if (expect) window.setTimeout(() => this.patchLine(finalId, { waitingTranslation: false }), 9000);
    // Said aloud to the AI passer-by of this talk: they answer it.
    if (mine && state.talk?.npc && Date.now() >= this.npcDeafUntil) this.client.send({ t: 'npc_say', text });
  }



  /** The bubble over the speaker's head: the line in the reader's language big, its other language small under it. */
  private bubble(line: Line): void {
    if (line.pending) return;
    const { main, sub } = lineLanguages(line, store.get().profile.lang);
    // Its translation still on the way: the words alone for now.
    if (main === null) this.engine?.say(line.from, line.text);
    else this.engine?.say(line.from, main, sub ?? undefined);
  }

  private pushLine(line: Line): void {
    const lines = [...store.get().lines, line];
    store.set({ lines: lines.length > MAX_LINES ? lines.slice(lines.length - MAX_LINES) : lines });
    this.bubble(line);
  }

  private patchLine(id: string, patch: Partial<Line>): void {
    const lines = store.get().lines;
    const index = lines.findIndex((entry) => entry.id === id);
    if (index < 0) return;
    const next = lines.slice();
    next[index] = { ...lines[index], ...patch };
    store.set({ lines: next });
    // The words are final, or their other language has come: the bubble says so too.
    if (patch.translated !== undefined || patch.pending === false) this.bubble(next[index]);
  }

  // ------------------------------------------------------------ what the visitor does

  sendChat(text: string): boolean {
    const trimmed = text.trim();
    if (!trimmed || !this.client.connected) return false;
    this.client.send({ t: 'chat', text: trimmed, cid: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}` });
    return true;
  }

  emote(kind: Emote): void {
    if (!EMOTES.includes(kind)) return;
    this.client.send({ t: 'emote', e: kind });
  }

  toggleMic(): void {
    const next = !store.get().micOn;
    store.set({ micOn: next, micDenied: false });
    this.voice.setMic(next);
    this.tellMic();
  }

  private quietNpc(): void {
    this.npcAudio?.pause();
    this.npcAudio = null;
    this.npcDeafUntil = 0;
  }

  /** The server knows whether the microphone is on: with it on, an AI passer-by the visitor stands by talks with them aloud. */
  private tellMic(): void {
    if (this.client.connected) this.client.send({ t: 'mic', on: store.get().micOn });
  }

  /** The AI passer-by of the visitor's talk says their line aloud (while the page's sound is on). */
  private playNpcVoice(from: number, mime: string, audio: string): void {
    const state = store.get();
    if (!state.soundOn || state.talk?.npc !== from) return;
    this.npcAudio?.pause();
    const clip = new Audio(`data:${mime};base64,${audio}`);
    this.npcAudio = clip;
    // What the visitor's own microphone picks up of it is not theirs to answer: nothing they "say" until it is over.
    this.npcDeafUntil = Date.now() + 15_000;
    const over = () => {
      if (this.npcAudio !== clip) return;
      this.npcAudio = null;
      this.npcDeafUntil = Date.now() + NPC_ECHO_MS;
      this.speaking = this.speaking.filter((id) => id !== from);
      this.engine?.setTalk(store.get().talk?.members ?? [], this.speaking);
    };
    clip.addEventListener('ended', over);
    clip.addEventListener('error', over);
    clip.play().then(() => {
      if (this.npcAudio !== clip) return;
      if (!this.speaking.includes(from)) this.speaking = [...this.speaking, from];
      this.engine?.setTalk(store.get().talk?.members ?? [], this.speaking);
    }, over);
  }

  /** Joining voice talks with whoever is near, on or off (remembered on this device). */
  setAutoVoice(on: boolean): void {
    if (store.get().autoVoice === on) return;
    store.set({ autoVoice: on });
    try {
      localStorage.setItem(AUTO_VOICE_KEY, on ? '1' : '0');
    } catch {
      // fine without
    }
    this.client.setAuto(on);
    if (this.client.connected) this.client.send({ t: 'voice_auto', on });
    const me = store.get().me;
    if (me) this.engine?.setQuiet(me.id, !on);
    this.toast(on ? 'toast.autoVoiceOn' : 'toast.autoVoiceOff');
  }

  /** Keeps the visitor's talk together however far apart its people walk, or leaves the pinned talk. */
  togglePin(): void {
    const talk = store.get().talk;
    if (!talk || !this.client.connected) return;
    this.client.send({ t: talk.party ? 'unpin' : 'pin' });
  }

  toggleSound(): void {
    const next = !store.get().soundOn;
    store.set({ soundOn: next, soundBlocked: false });
    if (!next) this.fireworkSound.diveEnd();
    this.voice.setSound(next);
    if (next) {
      this.voice.unblock();
      this.fireworkSound.unlock();
    this.music.unlock();
    }
  }

  /** The visitor picked how much the 3D view draws (auto, or a tier). */
  setQuality(setting: QualitySetting): void {
    store.set({ quality: setting });
    try {
      localStorage.setItem(QUALITY_KEY, setting);
    } catch {
      // fine without
    }
    this.engine?.setQuality(setting);
  }

  onQuality(tier: Tier): void {
    store.set({ tier });
  }

  unblockSound(): void {
    this.voice.unblock();
    this.fireworkSound.unlock();
    this.music.unlock();
    store.set({ soundBlocked: false });
  }

  /** A firework burst over the palace: now and then its boom, if the page's sound is on. */
  onFirework(distance: number, kind: ShellKind): void {
    this.fireworkSound.burst(distance, kind, store.get().soundOn && store.get().phase === 'world');
  }

  /** Jumps to a landmark picked on the map. */
  goTo(placeId: string): void {
    if (store.get().carousel === 'riding') return this.toast('ride.first');
    const place = PLACES.find((entry) => entry.id === placeId);
    if (!place || !this.engine) return;
    const spot = freePointNear(place.x, place.z, 2.5);
    this.engine.teleport(spot.x, spot.z, place.r);
    store.set({ sheet: null });
    this.toast('toast.moved', { place: t(`place.${place.id}` as CopyKey) });
  }

  /**
   * Goes to somebody (the closest person when no one is named). Close by, the
   * visitor walks up and stops a few steps short. Far away, they jump to a
   * spot near that person but outside the talk radius: the last steps, and so
   * the start of a talk, stay their own choice.
   */
  goToPerson(id?: number): void {
    if (store.get().carousel === 'riding') return this.toast('ride.first');
    const engine = this.engine;
    const me = engine?.self();
    if (id !== undefined) store.set({ feed: store.get().feed.filter((entry) => entry.id !== id) });
    if (!engine || !me) return;
    let target: { id: number; x: number; z: number } | null = null;
    let distance = Infinity;
    for (const person of engine.people()) {
      if (person.mine || (id !== undefined && person.id !== id)) continue;
      const away = Math.hypot(person.x - me.x, person.z - me.z);
      if (away < distance) {
        distance = away;
        target = person;
      }
    }
    if(!target)return this.unavailable();
    if(id!==undefined)store.set({sheet:null});
    if(distance<=WALK_GAP)return;
    const spot = id!==undefined || distance > WALK_TO_PERSON_MAX ? pointAround(target.x, target.z, id===undefined?ARRIVE_DISTANCE:2.7, me.x, me.z) : null;
    if (spot) {
      engine.teleport(spot.x, spot.z, Math.atan2(-(target.x - spot.x), -(target.z - spot.z)));
      this.toast('toast.movedNear', { name: this.players.get(target.id)?.name ?? '' });
      return;
    }
    engine.walkTo(target.x + ((me.x - target.x) / distance) * WALK_GAP, target.z + ((me.z - target.z) / distance) * WALK_GAP);
  }

  /** Sends the day's question to the people nearby, in the visitor's own language. */
  askDaily(): void {
    if (this.sendChat(t(dailyQuestionKey()))) this.closeDaily();
  }

  closeDaily(): void {
    store.set({ dailyDone: true });
    try {
      localStorage.setItem(DAILY_KEY, String(seoulDay()));
    } catch {
      // fine without: it shows again next visit
    }
  }

  // ------------------------------------------------------------ the guestbook

  /** Opens the guestbook of a place: the one the visitor stands next to, unless another is named. */
  /** The giving berry's sheet: the square's hearts, and (soon) a real donation. */
  private inviteTimer=0;
  private roster(){
    return Array.from(this.players.values()).filter(p=>p.kind!=='bot').map(({id,name,quiet})=>({id,name,quiet}));
  }
  private unavailable(){
    clearTimeout(this.toastTimer);
    store.set({toast:{id:++this.toastSeq,text:store.get().profile.lang==='ko'?'상대가 나갔거나 지금은 함께할 수 없어요.':'Visitor unavailable'}});
    this.toastTimer=window.setTimeout(()=>store.set({toast:null}),1800);
  }
  /** Walks after somebody wherever they go, until the visitor moves by themself (or taps "stop"). */
  follow(id: number): void {
    const player = this.players.get(id);
    if (!player || !this.engine) return this.unavailable();
    if (store.get().carousel === 'riding') return this.toast('ride.first');
    this.engine.follow(id);
    store.set({ following: id, sheet: null });
    this.toast('toast.following', { name: player.name });
  }

  stopFollowing(): void {
    this.engine?.follow(null);
    store.set({ following: null });
  }

  /** The engine let go of whoever was followed: the visitor moved by themself, or that person is gone. */
  onFollowEnd(): void {
    if (store.get().following === null) return;
    store.set({ following: null });
    this.toast('toast.followStopped');
  }

  /** Whoever is followed is suddenly far off (they jumped with the map): jump after them. */
  onFollowFar(id: number): void {
    const engine = this.engine;
    const me = engine?.self();
    const target = engine?.people().find((person) => person.id === id);
    if (!engine || !me || !target) return;
    const spot = pointAround(target.x, target.z, 2.7, me.x, me.z);
    if (spot) engine.teleport(spot.x, spot.z, Math.atan2(-(target.x - spot.x), -(target.z - spot.z)), true);
  }

  selectVisitor(id:number){
    if(this.players.has(id))store.set({visitor:id,sheet:'visitor'});
  }
  partyAction(t:'invite'|'accept',id:number){
    this.client.send({t,id});
    store.set({sheet:null,...(t==='accept'?{invite:null}:{})});
  }
  sendPastry(id:number,cream:boolean){
    if(store.get().delivery==='sending'||!this.client.connected)return;
    store.set({delivery:'sending'});
    this.client.send({t:'pastry_send',id,cream});
  }

  takePastry(){
    store.set({gift:null});
    this.client.send({t:'pastry_take'});
  }

  /** What the visitor did with a pastry they got: its giver hears of it at once, and both find it in their log. */
  replyPastry(gid: number | undefined, reply: PastryReply) {
    if (gid) this.client.send({ t: 'pastry_reply', gid, reply });
    if (reply === 'thanks') this.toast('pastry.thanked');
  }

  /** The log of pastries, sent and got. */
  openPastryLog() {
    store.set({ pastryLog: null, sheet: 'pastries' });
    this.client.send({ t: 'pastry_log' });
  }

  /** Whom a pastry can go to: the visitors here, then the AI passers-by nearest first. */
  giftable(): Array<{ id: number; name: string; ai: boolean }> {
    const engine = this.engine;
    const all = [...this.players.values()].filter((player) => player.id !== store.get().me?.id);
    const people = all.filter((player) => player.kind !== 'bot').map(({ id, name }) => ({ id, name, ai: false }));
    const ai = all
      .filter((player) => player.kind === 'bot')
      .map(({ id, name }) => ({ id, name, ai: true, far: engine?.distanceTo(id) ?? Infinity }))
      .sort((a, b) => a.far - b.far)
      .slice(0, 6)
      .map(({ id, name, ai: flag }) => ({ id, name, ai: flag }));
    return [...people, ...ai];
  }

  toggleTranslation(){
    // The free minutes are gone: each press of the button says so (it is not held up on the screen all the while).
    const now=store.get();
    if(now.me?.kind==='guest'&&now.ai.exhausted)return store.set({sheet:'gate'});
    const on=!store.get().translating;
    store.set({translating:on,...(!on?{interpreting:false,lines:store.get().lines.map(l=>({...l,waitingTranslation:false}))}:{})});
    try{localStorage.setItem('seoul.interpret',on?'1':'0')}catch{}
    this.client.setInterpret(on);
  }
  loadHearts(before?:number){this.client.send({t:'heart_page',before})}
  openGive(): void {
    this.loadHearts();
    store.set({ sheet: 'give' });
  }

  /** Adds the visitor's heart for today; the server answers with the new count. */
  giveHeart(publish=false): void {
    if (store.get().hearts?.given) return;
    this.client.send({ t: 'heart',publish });
  }

  openNotes(place: string | null = store.get().board): void {
    if (!place || !NOTE_BOARD_BY_PLACE[place]) return;
    const previous = store.get().notes;
    const kept = previous && previous.place === place ? previous : null;
    store.set({ sheet: 'notes', notes: { place, items: kept?.items ?? [], loading: true, sending: false, sent: kept?.sent ?? 0, canAdd: kept?.canAdd ?? 'ok' } });
    this.client.send({ t: 'notes', place });
  }

  // ---- a picture together

  /** The camera screen: the view turns to the visitor's face, with a frame to fit everybody in. */
  openCamera(): void {
    const engine = this.engine;
    if (!engine || !store.get().me || store.get().camera) return;
    store.set({ camera: true, sheet: null, typing: false });
    engine.setPhotoMode(true);
  }

  closeCamera(): void {
    if (!store.get().camera) return;
    store.set({ camera: false });
    this.engine?.setPhotoMode(false);
  }

  /** The picture's shape: upright, or on its side. */
  toggleCameraWide(): void {
    const wide = !store.get().cameraWide;
    store.set({ cameraWide: wide });
    this.engine?.setPhotoWide(wide);
  }

  /** The shutter. The server answers with the countdown, to everybody near and to the visitor too. */
  shoot(): void {
    const engine = this.engine;
    if (!engine || !store.get().camera || store.get().shutter || !this.client.connected) return;
    this.client.send({ t: 'photo', ...engine.photoView() });
  }

  private dropPhotoTimers(): void {
    for (const timer of this.photoTimers) window.clearTimeout(timer);
    this.photoTimers = [];
  }

  /**
   * Somebody near (or the visitor) pressed the shutter: the countdown shows, whoever stands still turns to
   * the camera, everybody in it cheers, and at zero this page draws its own copy of the picture.
   */
  private onPhoto(message: Extract<ServerMessage, { t: 'photo' }>): void {
    const engine = this.engine;
    const me = store.get().me;
    if (!engine || !me) return;
    const mine = message.id === me.id;
    const by = mine ? store.get().profile.name : (this.players.get(message.id)?.name ?? '');
    const wait = Math.max(0, Math.min(10_000, Number(message.in) || 0));
    const at = Date.now() + wait;
    store.set({ shutter: { mine, name: by, at } });
    const later = (delay: number, run: () => void) => {
      this.photoTimers.push(window.setTimeout(run, Math.max(0, delay)));
    };
    later(wait - 1600, () => this.engine?.faceCamera(message.cam[0], message.cam[2]));
    // Played here for everybody in it, so the pose is at its height on this page when this page's picture is taken.
    later(wait - 420, () => {
      for (const id of message.with) this.engine?.emote(id, 'cheer');
    });
    later(wait, () => {
      if (store.get().shutter?.at === at) store.set({ shutter: null });
      this.takePhoto(message, mine, by);
    });
  }

  private takePhoto(message: Extract<ServerMessage, { t: 'photo' }>, mine: boolean, by: string): void {
    const engine = this.engine;
    const me = store.get().me;
    if (!engine || !me || store.get().phase !== 'world') return;
    // The photographer's own picture is what their frame shows now (they may have turned it during the countdown).
    const view: PhotoView = mine && store.get().camera ? engine.photoView() : { cam: message.cam, look: message.look, fov: message.fov, wide: message.wide };
    const shot = engine.snapshot(view);
    if (mine) this.closeCamera();
    if (!shot) {
      if (mine) this.toast('photo.failed');
      return;
    }
    store.set({ flash: store.get().flash + 1 });
    const takenAt = Date.now();
    const names = message.with.filter((id) => id !== me.id).map((id) => this.players.get(id)?.name ?? '').filter(Boolean);
    // The picture is what a link to it shows in a messenger: its words are in English whoever took it (the owner: no Korean in a link's preview).
    const finished = composePhoto(shot.picture, shot.tags, { title: 'Hash Seoul', line: photoLine(engine.seoulNow(), 'Seoul'), invite: COPY_TABLES.en['photo.invite'] ?? t('photo.invite'), link: `${location.origin}/` });
    finished.toBlob(
      (blob) => {
        if (!blob) {
          if (mine) this.toast('photo.failed');
          return;
        }
        const state = store.get();
        // Somebody else's picture does not take the place of the one the visitor is looking at.
        if (!mine && state.sheet === 'photo') return;
        if (state.photo) URL.revokeObjectURL(state.photo.url);
        store.set({ photo: { url: URL.createObjectURL(blob), blob, mine, by, names, place: message.place, takenAt, seen: false } });
        if (mine) this.openPhoto();
      },
      'image/jpeg',
      0.92,
    );
  }

  /** The picture, with the guestbook of the place it was taken at under it: one line there says what the picture cannot. */
  openPhoto(): void {
    const photo = store.get().photo;
    if (!photo) return;
    const previous = store.get().notes;
    const kept = previous && previous.place === photo.place ? previous : null;
    store.set({
      sheet: 'photo',
      photo: { ...photo, seen: true },
      notes: { place: photo.place, items: kept?.items ?? [], loading: true, sending: false, sent: kept?.sent ?? 0, canAdd: kept?.canAdd ?? 'ok' },
    });
    this.client.send({ t: 'notes', place: photo.place });
  }

  /** Whether the picture's people may still write in its guestbook from where they stand. */
  photoNoteOpen(): boolean {
    const photo = store.get().photo;
    return !!photo && Date.now() - photo.takenAt < PHOTO_NOTE_MS;
  }

  /** To the phone's own share sheet (where "save image" is), or a download where there is none. */
  async sharePhoto(): Promise<void> {
    const photo = store.get().photo;
    if (!photo) return;
    const name = photoFileName(photo.takenAt);
    try {
      const file = new File([photo.blob], name, { type: 'image/jpeg' });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file] });
        return;
      }
    } catch (error) {
      // Put away without choosing: nothing to say.
      if ((error as Error | null)?.name === 'AbortError') return;
    }
    const link = document.createElement('a');
    link.href = photo.url;
    link.download = name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    this.toast('photo.saved');
  }

  /**
   * Hands a link to whatever the phone shares with (KakaoTalk, messages); where there is no such thing, it is
   * copied. Must come straight from a tap.
   */
  async shareLink(url: string, text: string): Promise<void> {
    try {
      if (typeof navigator.share === 'function') {
        await navigator.share({ text, url });
        return;
      }
    } catch (error) {
      // Put away without choosing: nothing to say.
      if ((error as Error | null)?.name === 'AbortError') return;
    }
    try {
      await navigator.clipboard.writeText(url);
      this.toast('share.copied');
    } catch {
      this.toast('share.failed');
    }
  }

  /** The picture as a link: it is put up once (the page that opens shows it, with the way into the square). */
  async sharePhotoLink(): Promise<void> {
    const photo = store.get().photo;
    if (!photo || this.photoUploading) return;
    let link = this.photoLinks.get(photo.blob);
    if (!link) {
      this.photoUploading = true;
      try {
        const response = await fetch(`${serverHttpUrl()}/share/photo`, { method: 'POST', headers: { 'content-type': 'image/jpeg' }, body: photo.blob });
        const data = (await response.json()) as { id?: string };
        if (!response.ok || typeof data.id !== 'string') throw new Error('upload');
        link = `${siteUrl()}/p/${data.id}`;
        this.photoLinks.set(photo.blob, link);
      } catch {
        return this.toast('share.failed');
      } finally {
        this.photoUploading = false;
      }
    }
    await this.shareLink(this.withWhere(link), t('photo.invite'));
  }
  private photoUploading = false;
  private readonly photoLinks = new WeakMap<Blob, string>();

  /** A fish pastry as a link: whoever opens it walks in and finds it in their hands. */
  sharePastry(cream: boolean): void {
    const name = store.get().profile.name;
    void this.shareLink(this.withWhere(`${siteUrl()}/b?f=${cream ? 'c' : 'r'}&n=${encodeURIComponent(name)}`), t('share.pastry'));
  }

  /** A line the visitor left in a guestbook, as a link. */
  shareNote(id: string): void {
    void this.shareLink(this.withWhere(`${siteUrl()}/n/${encodeURIComponent(id)}`), t('share.note'));
  }

  /** The heart the visitor added today, as a link. */
  shareHeart(): void {
    void this.shareLink(this.withWhere(`${siteUrl()}/h?n=${encodeURIComponent(store.get().profile.name)}`), t('share.heart'));
  }

  /** The link that brought the visitor in carried a fish pastry: it is in their hands once they have landed. */
  private openLinkedGift(): void {
    const gift = config.gift;
    if (!gift || this.giftOpened || store.get().phase !== 'world' || store.get().sheet) return;
    this.giftOpened = true;
    store.set({ gift: { name: gift.from, cream: gift.cream }, sheet: 'gift' });
    try {
      history.replaceState(null, '', location.pathname + location.hash);
    } catch {
      // the address keeps its gift; it is only opened once a visit anyway
    }
  }
  private giftOpened = false;

  /** Leaves a line at the open guestbook. The server has the last word; what it would refuse anyway is said at once. */
  leaveNote(text: string): void {
    const open = store.get().notes;
    if (!open || open.sending || !this.client.connected) return;
    const cleaned = cleanNoteText(text);
    if ([...cleaned].length < NOTE_MIN) return this.toast('notes.err.text');
    if (noteHasContact(cleaned)) return this.toast('notes.err.link');
    store.set({ notes: { ...open, sending: true } });
    // From the picture's sheet: its people need not walk up to the board.
    const afterPhoto = store.get().sheet === 'photo' && store.get().photo?.place === open.place;
    this.client.send({ t: 'note_add', place: open.place, text: cleaned, ...(afterPhoto ? { photo: true } : {}) });
    // No answer (the connection dropped on the way): let them try again.
    window.setTimeout(() => {
      const now = store.get().notes;
      if (now && now.sending && now.sent === open.sent) store.set({ notes: { ...now, sending: false } });
    }, 6000);
  }

  deleteNote(id: string): void {
    this.client.send({ t: 'note_del', id });
  }

  reportNote(id: string): void {
    this.client.send({ t: 'note_report', id });
  }

  /** Saves a changed nickname, language or look while inside. */
  applyProfile(): void {
    const saved = this.saveProfile();
    this.showNoteBoards();
    this.client.send({ t: 'profile', name: saved.name, lang: saved.lang, country: saved.country, look: saved.look });
    const me = store.get().me;
    if (me) this.engine?.updateProfile(me.id, flaggedName(saved.name, saved.country), saved.look);
  }

  openSheet(sheet: SheetName): void {
    store.set({ sheet });
    if (sheet === 'servers') void fetchInstances().then((instances) => store.set({ instances }));
  }

  /** "Sign in": inside the HashChat app that is the app's own screen; on the web it is the app download. */
  login(): void {
    if (config.embed) {
      this.tellHost('need_login');
      store.set({ sheet: null });
      return;
    }
    store.set({ sheet: 'download' });
  }

  setTyping(typing: boolean): void {
    store.set({ typing });
  }

  toast(key: CopyKey, vars?: Record<string, string | number>, ms = 1800): void {
    window.clearTimeout(this.toastTimer);
    store.set({ toast: { id: ++this.toastSeq, text: t(key, vars) } });
    this.toastTimer = window.setTimeout(() => store.set({ toast: null }), ms);
  }

  /** Inside the HashChat app, before entering: back to the app's own screen. */
  closeEmbed(): void {
    this.tellHost('close');
  }

  private tellHost(type: 'ready' | 'need_login' | 'close'): void {
    try {
      window.parent?.postMessage({ source: 'hash-seoul', type }, '*');
    } catch {
      // not embedded after all
    }
  }

  private readonly statueVisits = new Map<string,number>();
  private greetAtMonument(x:number,z:number,ko:boolean){
    for(const [id, center, lines] of [
      ['sejong',SEJONG_STATUE,ko ? [
        '세종대왕 · 과인은 여러 나라의 말이 궁금하구나. 세 사람에게 그 나라의 인사말을 배워 오겠느냐?',
        '세종대왕 · 그대가 좋아하는 우리말은 무엇이냐? 곁에 있는 벗에게 그 뜻을 알려 주겠느냐?'
      ] : [
        'King Sejong · I love learning languages. Could you ask three visitors how they say hello?',
        'King Sejong · What word do you love in your language? Teach it to a new friend.'
      ]],
      ['yi',YI_STATUE,ko ? [
        '이순신 · 혼자 노를 저어서는 멀리 갈 수 없지. 저기 혼자 걷는 벗에게 함께 불꽃을 보자고 해 보게.',
        '이순신 · 내게는 함께한 이들이 큰 힘이 되었네. 오늘 그대에게 힘이 된 한마디를 옆 사람에게도 건네 보게.'
      ] : [
        'Admiral Yi · We row farther together. Invite someone walking alone to watch the fireworks.',
        'Admiral Yi · My companions gave me courage. Share a word of encouragement with someone here.'
      ]]
    ] as const){
      const distance=Math.hypot(x-center.x,z-center.z);
      if(distance>18){this.statueVisits.delete(id+'-near');continue}
      if(distance>12 || this.statueVisits.has(id+'-near'))continue;
      const count=this.statueVisits.get(id)??0;
      this.statueVisits.set(id+'-near',1);
      this.statueVisits.set(id,count+1);
      store.set({toast:{id:++this.toastSeq,text:lines[count%lines.length]}});
      this.toastTimer=window.setTimeout(()=>store.set({toast:null}),7000);
    }
  }

  private everySecond(): void {
    const state = store.get();
    const engine = this.engine;
    if (!engine || !state.me) return;
    this.rememberPlace();
    if (!state.arriving) this.openLinkedGift();
    const here=engine.self();
    if(here && state.phase==='world' && !state.arriving && !state.camera && !state.sheet && !state.typing && !state.toast)
      this.greetAtMonument(here.x,here.z,state.profile.lang==='ko');
    // Voices get quieter toward the edge of the talk.
    if (state.talk && state.voice === 'on') {
      for (const id of state.talk.members) {
        const player = this.players.get(id);
        if (!player) continue;
        // Somebody of the visitor's pinned talk is heard in full wherever they are.
        if (state.talk.party?.includes(id) || (state.carousel==='riding' && engine.isRider(id))) {
          this.voice.setVolume(player.vid, 1);
          continue;
        }
        const distance = engine.distanceTo(id);
        this.voice.setVolume(player.vid, Math.max(0.35, Math.min(1, 1.2 - (distance / TALK_LEAVE_RADIUS) * 0.8)));
      }
    }
    // The server counts the free AI minutes; between its reports the clock keeps ticking here.
    if (state.interpreting && state.talk && state.ai.limitSec !== null && !state.ai.exhausted && state.voice === 'on') {
      store.set({ ai: { ...state.ai, usedSec: Math.min(state.ai.limitSec, state.ai.usedSec + 1) } });
    }
  }
}

export const session = new Session();
