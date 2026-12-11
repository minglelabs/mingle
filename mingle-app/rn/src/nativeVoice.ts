// Voice room connection + state controller.
//
// Owns the LiveKit Room lifecycle and projects it into a plain, observable
// snapshot the React screens render. All non-LiveKit logic (subscription
// decisions, volume mix, caption parsing) lives in ./voice/voiceProtocol so it
// stays unit-testable; this module is the glue that drives a real Room with it.
//
// Connection flow mirrors the POC:
//   token = api.requestToken(convId, { lang, interpret })
//   room.connect(url, token, { autoSubscribe: false })
//   setMicrophoneEnabled(true)  (listener-only fallback if denied)
//   on TrackPublished/ParticipantConnected -> syncSubscriptions()
//   on TrackSubscribed -> applyVolumes()
//   on DataReceived(topic=interpreter) -> parse caption, update store
//   on ActiveSpeakersChanged -> update speaking set
//   interpret toggle -> setAttributes({interpret}) + re-sync + re-mix
//
// The microphone follows two things: what this phone wants (its mic button)
// and what the media server allows (a listener of an open room may not send
// its voice until it is put on the stage). A listener's microphone is never
// opened, and the right to talk arrives on the connection the phone already
// has: going up on the stage does not join the call again.
//
// A call the media server gives up on (signal lost for long, or this account
// joined on another phone) is over here too: `onDropped` tells the host,
// which lets go of it so the room can be joined again.

import {
  INTERPRETER_TOPIC,
  LANE_PREFIX,
  DUCK_ORIG_STATIC,
  type CaptionLine,
  type InterpretVolumeMode,
  type SubscriptionState,
  type VoiceParticipantView,
  type VolumeState,
  applyCaption,
  captionLinesNewestFirst,
  clampVolumeFraction,
  createCaptionStore,
  decodeCaptionPayload,
  isInterpreterParticipant,
  participantInterpretOff,
  participantMicOff,
  participantLang,
  shouldSubscribe,
  volumeForTrack,
} from './voice/voiceProtocol';
import type { VoiceApi, VoiceCall, VoiceParticipant } from './voice/voiceApi';

// --- Minimal structural LiveKit types (so tests can supply a fake room) -----

export type LkTrack = {
  kind: string;
  setVolume?: (v: number) => void;
};

export type LkPublication = {
  kind: string;
  trackName?: string;
  isSubscribed?: boolean;
  track?: LkTrack | null;
  setSubscribed?: (want: boolean) => void;
};

export type LkParticipant = {
  identity: string;
  name?: string;
  attributes?: Record<string, string>;
  /** What the media server lets this participant do: from the token, changed by the stage. */
  permissions?: { canPublish?: boolean } | null;
  trackPublications: Map<string, LkPublication>;
  setMicrophoneEnabled?: (enabled: boolean) => Promise<void>;
  setAttributes?: (attrs: Record<string, string>) => Promise<void>;
};

export type LkRoom = {
  name?: string;
  localParticipant: LkParticipant;
  remoteParticipants: Map<string, LkParticipant>;
  activeSpeakers: LkParticipant[];
  on: (event: string, cb: (...args: unknown[]) => void) => LkRoom;
  connect: (url: string, token: string, opts?: Record<string, unknown>) => Promise<void>;
  disconnect: () => Promise<void>;
  startAudio?: () => Promise<void>;
};

// LiveKit RoomEvent string names we subscribe to.
export const ROOM_EVENTS = {
  TrackPublished: 'trackPublished',
  ParticipantConnected: 'participantConnected',
  ParticipantDisconnected: 'participantDisconnected',
  ParticipantAttributesChanged: 'participantAttributesChanged',
  ParticipantPermissionsChanged: 'participantPermissionsChanged',
  ActiveSpeakersChanged: 'activeSpeakersChanged',
  TrackSubscribed: 'trackSubscribed',
  TrackUnsubscribed: 'trackUnsubscribed',
  DataReceived: 'dataReceived',
  Reconnecting: 'reconnecting',
  Reconnected: 'reconnected',
  Disconnected: 'disconnected',
} as const;

/** LiveKit's DisconnectReason.DUPLICATE_IDENTITY: this account joined the call on another phone. */
export const DISCONNECT_REASON_DUPLICATE_IDENTITY = 2;

// --- Public snapshot the UI renders ----------------------------------------

export type VoiceConnectionStatus =
  | 'idle'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'error'
  | 'disconnected';

export type VoiceGridMember = {
  identity: string;
  userId: string;
  name: string;
  isLocal: boolean;
  isSpeaking: boolean;
  lang: string;
  interpretOff: boolean;
  /** The member's call mic is on. False = listen only (still in their seat). */
  micOn: boolean;
};

export type VoiceSnapshot = {
  status: VoiceConnectionStatus;
  /** The language this device joined with (token `lang`, my `tr:<lang>` lane). */
  myLang: string;
  errorKind?: string;
  conversationId: string | null;
  roomName: string | null;
  members: VoiceGridMember[]; // interpreter excluded
  participantCount: number;
  maxParticipants: number;
  micOn: boolean;
  micAvailable: boolean;
  /**
   * The media server lets this phone send its voice. False for a listener of
   * an open room, until they are put on the stage. The web also reads this
   * field's presence: an app that sends it stays connected when it goes up.
   */
  canPublish: boolean;
  interpretOn: boolean;
  /** Translations read aloud while interpreting. */
  listenOn: boolean;
  mode: InterpretVolumeMode;
  origVol: number;
  trVol: number;
  captions: CaptionLine[];
  /** The language translations are read aloud in (my language unless I picked another). */
  listenLang: string;
  /** The caption line the interpreter is reading aloud in my listen language, or null. */
  readingLineId: string | null;
};

export type VoiceControllerDeps = {
  api: VoiceApi;
  /** Factory for a connected-but-not-yet-connected LiveKit Room. */
  createRoom: (opts: Record<string, unknown>) => LkRoom;
  /** My listening/speaking language. */
  myLang: string;
  /** Local user id, used to match the local grid tile to its API participant. */
  localUserId: string;
  maxCaptions?: number;
  /**
   * The media server ended this phone's connection and it was not asked to
   * (it could not get back after losing signal, or `takenOver`: this account
   * joined the call on another phone). The call is over on this phone.
   */
  onDropped?: (info: { conversationId: string | null; takenOver: boolean }) => void;
};

const DEFAULT_MAX = 8;

export function createVoiceController(deps: VoiceControllerDeps) {
  const captionStore = createCaptionStore();
  let room: LkRoom | null = null;
  const listeners = new Set<() => void>();
  // Goes up on every connect and every leave: a connect that finds it changed
  // was left while it was still on its way, and stops.
  let session = 0;
  // The room whose microphone may be switched (connected), and whether its
  // microphone is sending now. Switches run one after another.
  let micRoom: LkRoom | null = null;
  let micLive = false;
  let micWork: Promise<void> = Promise.resolve();

  const state = {
    status: 'idle' as VoiceConnectionStatus,
    errorKind: undefined as string | undefined,
    conversationId: null as string | null,
    roomName: null as string | null,
    micOn: true,
    micAvailable: true,
    /** What this phone's mic button asks for. */
    micWanted: true,
    /** What the media server allows. */
    canPublish: true,
    interpretOn: false,
    listenOn: true,
    readingAloud: false,
    mode: 'static' as InterpretVolumeMode,
    origVol: DUCK_ORIG_STATIC,
    trVol: 1,
    callVol: 1,
    lanePlaying: false,
    listenLang: deps.myLang,
    readingLineId: null as string | null,
    maxParticipants: DEFAULT_MAX,
    apiParticipants: [] as VoiceParticipant[],
    speakingIdentities: new Set<string>(),
  };

  function emit() {
    for (const l of listeners) l();
  }

  function subscriptionState(): SubscriptionState {
    // The lane I hear is the one in my listen language.
    return { interpretOn: state.interpretOn, listenOn: state.listenOn, myLang: state.listenLang };
  }

  function volumeState(): VolumeState {
    return {
      interpretOn: state.interpretOn,
      listenOn: state.listenOn,
      myLang: deps.myLang,
      mode: state.mode,
      origVol: state.origVol,
      trVol: state.trVol,
      lanePlaying: state.lanePlaying,
      readingAloud: state.readingAloud,
      callVol: state.callVol,
    };
  }

  function toView(p: LkParticipant): VoiceParticipantView {
    return { identity: p.identity, attributes: p.attributes };
  }

  function syncSubscriptions() {
    if (!room) return;
    const sub = subscriptionState();
    for (const p of room.remoteParticipants.values()) {
      for (const pub of p.trackPublications.values()) {
        const want = shouldSubscribe(pub, toView(p), sub);
        if (pub.isSubscribed !== want) pub.setSubscribed?.(want);
      }
    }
  }

  function applyVolumes() {
    if (!room) return;
    const vol = volumeState();
    for (const p of room.remoteParticipants.values()) {
      for (const pub of p.trackPublications.values()) {
        if (pub.kind !== 'audio' || !pub.track) continue;
        pub.track.setVolume?.(volumeForTrack(toView(p), vol));
      }
    }
  }

  function updateSpeaking() {
    if (!room) return;
    state.speakingIdentities = new Set(room.activeSpeakers.map((p) => p.identity));
    emit();
  }

  function handleData(payload: Uint8Array, _p: unknown, _kind: unknown, topic?: string) {
    if (topic !== INTERPRETER_TOPIC) return;
    const msg = decodeCaptionPayload(payload);
    if (!msg) return;
    if (msg.type === 'lane') {
      if (msg.lang === state.listenLang) {
        state.lanePlaying = msg.playing;
        if (!msg.playing) state.readingLineId = null;
        applyVolumes();
        emit();
      }
      return;
    }
    const lineId = applyCaption(captionStore, msg, state.listenLang);
    // A piece of a line starts playing in my language: that bubble is being read.
    if (msg.type === 'play' && lineId) state.readingLineId = lineId;
    emit();
  }

  /** The media server lets this phone send its voice. No word from it: as the token says by default, yes. */
  function readCanPublish(r: LkRoom): boolean {
    return r.localParticipant.permissions?.canPublish !== false;
  }

  /**
   * Makes the microphone what this phone wants and the media server allows.
   * A listener's microphone is never opened: opening it asks for the
   * microphone permission and switches the phone's audio for nothing.
   * `announce`: tell the others (their panel shows this seat's mic).
   */
  function applyMic(r: LkRoom, announce = true): Promise<void> {
    micWork = micWork.then(async () => {
      let changed = false;
      // Again while the wish changed during a switch; a failed switch is not
      // tried again by itself.
      for (let round = 0; round < 3; round += 1) {
        if (room !== r || micRoom !== r) return;
        const want = state.micWanted && state.canPublish;
        if (want === micLive) break;
        if (want) {
          let ok = true;
          try {
            await r.localParticipant.setMicrophoneEnabled?.(true);
          } catch {
            ok = false;
          }
          if (room !== r) return;
          state.micAvailable = ok;
          if (!ok) {
            // Denied, or the microphone could not be opened: shown as off.
            state.micOn = false;
            emit();
            break;
          }
          micLive = true;
        } else {
          await r.localParticipant.setMicrophoneEnabled?.(false).catch(() => undefined);
          if (room !== r) return;
          micLive = false;
        }
        changed = true;
      }
      if (room !== r) return;
      if (state.micAvailable) state.micOn = micLive;
      emit();
      // A microphone that would not open is told too: the seat is silent.
      if ((changed && announce) || !state.micAvailable) {
        await r.localParticipant.setAttributes?.({ mic: micLive ? 'on' : 'off' }).catch(() => undefined);
      }
    });
    return micWork;
  }

  /** The stage put this phone on (it may talk now) or took it off. */
  function syncPublishRight(r: LkRoom) {
    if (room !== r) return;
    const can = readCanPublish(r);
    if (can === state.canPublish) return;
    state.canPublish = can;
    // Taken off the stage: the media server dropped the voice already.
    state.micOn = can && state.micWanted;
    emit();
    void applyMic(r);
  }

  function wireEvents(r: LkRoom) {
    r.on(ROOM_EVENTS.TrackPublished, () => syncSubscriptions())
      .on(ROOM_EVENTS.ParticipantConnected, () => {
        syncSubscriptions();
        emit();
      })
      .on(ROOM_EVENTS.ParticipantDisconnected, () => emit())
      .on(ROOM_EVENTS.ParticipantAttributesChanged, () => {
        applyVolumes();
        emit();
      })
      .on(ROOM_EVENTS.ParticipantPermissionsChanged, () => syncPublishRight(r))
      .on(ROOM_EVENTS.ActiveSpeakersChanged, () => updateSpeaking())
      .on(ROOM_EVENTS.TrackSubscribed, (track: unknown) => {
        if ((track as LkTrack)?.kind === 'audio') applyVolumes();
      })
      .on(ROOM_EVENTS.TrackUnsubscribed, () => {})
      .on(ROOM_EVENTS.DataReceived, (payload: unknown, p: unknown, kind: unknown, topic: unknown) =>
        handleData(payload as Uint8Array, p, kind, topic as string | undefined),
      )
      // The signal is gone and LiveKit is getting the call back: no sound
      // for now, and the panel says so instead of looking fine.
      .on(ROOM_EVENTS.Reconnecting, () => {
        if (room !== r || state.status !== 'connected') return;
        state.status = 'reconnecting';
        emit();
      })
      .on(ROOM_EVENTS.Reconnected, () => {
        if (room !== r || state.status !== 'reconnecting') return;
        state.status = 'connected';
        // A call that had to be joined again comes back with new tracks.
        syncSubscriptions();
        applyVolumes();
        updateSpeaking();
      })
      .on(ROOM_EVENTS.Disconnected, (reason: unknown) => {
        // Left on purpose (leave, or a connect that failed): already handled.
        if (room !== r) return;
        room = null;
        const wasIn = state.status === 'connected' || state.status === 'reconnecting';
        // Still connecting: connect() sees the room is gone and fails.
        if (!wasIn) return;
        session += 1;
        micRoom = null;
        micLive = false;
        state.status = 'disconnected';
        state.micOn = false;
        const conversationId = state.conversationId;
        const takenOver = reason === DISCONNECT_REASON_DUPLICATE_IDENTITY;
        // The seat on the server goes too. Not when this account's other
        // phone took the call over: the seat is that phone's now.
        if (!takenOver && conversationId) void deps.api.leave(conversationId).catch(() => undefined);
        // The host lets go before the listeners hear of it, so no "in the
        // call, disconnected" picture is ever drawn.
        deps.onDropped?.({ conversationId, takenOver });
        emit();
      });
  }

  /**
   * Joins the call. True once this phone is in it; false when it was left
   * (`leave`) while still on its way, with nothing kept on the server or the
   * media server. Throws when the call could not be joined.
   */
  async function connect(conversationId: string): Promise<boolean> {
    if (state.status === 'connecting' || state.status === 'connected' || state.status === 'reconnecting') {
      return state.status !== 'connecting';
    }
    session += 1;
    const mine = session;
    const leftMeanwhile = () => mine !== session;
    state.status = 'connecting';
    state.errorKind = undefined;
    state.conversationId = conversationId;
    emit();
    let gotToken = false;
    let r: LkRoom | null = null;
    try {
      const tokenRes = await deps.api.requestToken(conversationId, {
        lang: deps.myLang,
        interpret: state.interpretOn,
      });
      gotToken = true;
      if (leftMeanwhile()) {
        // Left before the seat was given: hand it back and stay out. Without
        // this the phone went on to join a call nothing on screen could end.
        await deps.api.leave(conversationId).catch(() => undefined);
        return false;
      }
      state.roomName = tokenRes.room;
      applyCall(tokenRes.call);

      r = deps.createRoom({
        adaptiveStream: false,
        dynacast: false,
        audioCaptureDefaults: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      room = r;
      wireEvents(r);
      await r.connect(tokenRes.url, tokenRes.token, { autoSubscribe: false });
      if (leftMeanwhile()) return false;
      if (room !== r) throw new Error('voice_call_dropped_while_joining');

      state.canPublish = readCanPublish(r);
      micRoom = r;
      micLive = false;
      // Not announced: a seat that says nothing has its mic on.
      await applyMic(r, false);
      if (leftMeanwhile()) return false;
      await r.startAudio?.().catch(() => undefined);
      // A listen language picked before the call connected (the token carries the speech language only).
      if (state.listenLang !== deps.myLang) {
        await r.localParticipant.setAttributes?.({ listenLang: state.listenLang }).catch(() => undefined);
      }
      if (leftMeanwhile()) return false;
      if (room !== r) throw new Error('voice_call_dropped_while_joining');

      state.status = 'connected';
      syncSubscriptions();
      applyVolumes();
      updateSpeaking();
      emit();
      return true;
    } catch (error) {
      // Left while joining: leave() has let go of the room and the seat.
      if (leftMeanwhile()) return false;
      // The token already took a seat on the server. Give it back, or the
      // room and the conversation list show this phone in the call.
      if (room === r) room = null;
      if (gotToken) {
        await r?.disconnect().catch(() => undefined);
        await deps.api.leave(conversationId).catch(() => undefined);
      }
      if (leftMeanwhile()) return false;
      state.status = 'error';
      state.errorKind = (error as { kind?: string })?.kind ?? 'error';
      emit();
      throw error;
    }
  }

  function applyCall(call: VoiceCall | null | undefined) {
    if (!call) return;
    state.apiParticipants = call.participants ?? [];
    state.maxParticipants = call.maxParticipants || DEFAULT_MAX;
  }

  async function setInterpret(on: boolean): Promise<void> {
    state.interpretOn = on;
    state.lanePlaying = false;
    syncSubscriptions();
    applyVolumes();
    emit();
    await room?.localParticipant.setAttributes?.({ interpret: on ? 'on' : 'off' }).catch(() => undefined);
  }

  /** Translations read aloud on my language's lane; off keeps captions only. */
  /** Read translations aloud in this language (the room's speaker mode pick). */
  async function setListenLang(lang: string): Promise<void> {
    const next = (lang || '').trim().toLowerCase().split('-')[0] || deps.myLang;
    if (next === state.listenLang) return;
    state.listenLang = next;
    state.lanePlaying = false;
    state.readingLineId = null;
    syncSubscriptions();
    applyVolumes();
    emit();
    await room?.localParticipant.setAttributes?.({ listenLang: next }).catch(() => undefined);
  }

  async function setListen(on: boolean): Promise<void> {
    state.listenOn = on;
    state.lanePlaying = false;
    if (!on) state.readingLineId = null;
    syncSubscriptions();
    applyVolumes();
    emit();
    // The interpreter reads aloud (and charges) only for the people listening.
    await room?.localParticipant.setAttributes?.({ listen: on ? 'on' : 'off' }).catch(() => undefined);
  }

  /**
   * The mic button. Shown at once; the microphone follows, and so do the
   * others' panels. A listener's wish is kept for when they are put on the
   * stage. After a microphone that would not open, pressing again tries again
   * (it may have been allowed in the phone's settings since).
   */
  async function setMicOn(on: boolean): Promise<void> {
    state.micWanted = on;
    state.micOn = on && state.canPublish;
    emit();
    // Not connected yet: connect() switches the microphone when it is.
    if (room && micRoom === room) await applyMic(room);
  }

  function setMode(mode: InterpretVolumeMode): void {
    state.mode = mode;
    applyVolumes();
    emit();
  }

  /** The viewer's own volume for every voice in the call (0..1). */
  function setCallVol(fraction: number): void {
    state.callVol = clampVolumeFraction(fraction);
    applyVolumes();
    emit();
  }

  function setOrigVol(fraction: number): void {
    state.origVol = clampVolumeFraction(fraction);
    applyVolumes();
    emit();
  }

  /** The room's speaker / earphone mode started or stopped reading aloud. */
  function setReadingAloud(on: boolean): void {
    if (state.readingAloud === on) return;
    state.readingAloud = on;
    applyVolumes();
  }

  function setTrVol(fraction: number): void {
    state.trVol = clampVolumeFraction(fraction);
    applyVolumes();
    emit();
  }

  async function leave(): Promise<void> {
    // A connect still on its way stops when it sees this.
    session += 1;
    const convId = state.conversationId;
    const r = room;
    // Let go first: the room's own "disconnected" is then not taken for a drop.
    room = null;
    micRoom = null;
    micLive = false;
    try {
      await r?.disconnect();
    } catch {
      /* ignore */
    }
    if (convId) {
      await deps.api.leave(convId).catch(() => undefined);
    }
    state.status = 'disconnected';
    emit();
  }

  function buildMembers(): VoiceGridMember[] {
    const members: VoiceGridMember[] = [];
    const apiById = new Map(state.apiParticipants.map((p) => [p.userId, p]));
    const pushMember = (p: LkParticipant, isLocal: boolean) => {
      if (isInterpreterParticipant(toView(p))) return;
      const api = apiById.get(p.identity);
      members.push({
        identity: p.identity,
        userId: p.identity,
        // The server's name first: canUpdateOwnMetadata lets a client rename itself in LiveKit.
        name: api?.name || p.name || p.identity,
        isLocal,
        isSpeaking: state.speakingIdentities.has(p.identity),
        lang: participantLang(toView(p)) || api?.speechLanguage || '',
        interpretOff: participantInterpretOff(toView(p)),
        // Mine is what this phone set; the others say theirs in an attribute.
        micOn: isLocal ? state.micOn : !participantMicOff(toView(p)),
      });
    };
    if (room) {
      pushMember(room.localParticipant, true);
      for (const p of room.remoteParticipants.values()) pushMember(p, false);
    } else {
      // Pre-join: show API participants so the banner/grid can preview.
      for (const api of state.apiParticipants) {
        members.push({
          identity: api.userId,
          userId: api.userId,
          name: api.name,
          isLocal: api.userId === deps.localUserId,
          isSpeaking: false,
          lang: api.speechLanguage || '',
          interpretOff: !api.interpretOn,
          micOn: true,
        });
      }
    }
    return members;
  }

  function getSnapshot(): VoiceSnapshot {
    const members = buildMembers();
    return {
      status: state.status,
      myLang: deps.myLang,
      errorKind: state.errorKind,
      conversationId: state.conversationId,
      roomName: state.roomName,
      members,
      participantCount: members.length,
      maxParticipants: state.maxParticipants,
      micOn: state.micOn,
      micAvailable: state.micAvailable,
      canPublish: state.canPublish,
      interpretOn: state.interpretOn,
      listenOn: state.listenOn,
      mode: state.mode,
      origVol: state.origVol,
      trVol: state.trVol,
      captions: captionLinesNewestFirst(captionStore, deps.maxCaptions ?? 50),
      listenLang: state.listenLang,
      readingLineId: state.readingLineId,
    };
  }

  return {
    connect,
    leave,
    setInterpret,
    setListen,
    setMicOn,
    setMode,
    setOrigVol,
    setCallVol,
    setTrVol,
    setReadingAloud,
    setListenLang,
    getSnapshot,
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    // Exposed for white-box tests of the LiveKit wiring.
    _internal: { syncSubscriptions, applyVolumes, handleData, updateSpeaking, wireEvents, getRoom: () => room },
  };
}

export type VoiceController = ReturnType<typeof createVoiceController>;

export const LANE_TRACK_PREFIX = LANE_PREFIX;
