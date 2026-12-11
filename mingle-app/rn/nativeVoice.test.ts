import {
  createVoiceController,
  DISCONNECT_REASON_DUPLICATE_IDENTITY,
  ROOM_EVENTS,
  type LkParticipant,
  type LkPublication,
  type LkRoom,
} from './src/nativeVoice';
import type { VoiceApi, VoiceTokenResponse } from './src/voice/voiceApi';

// Jest runs on Node, which has TextEncoder; the RN tsconfig has no DOM lib.
declare const TextEncoder: { new (): { encode: (s: string) => Uint8Array } };

function pub(partial: Partial<LkPublication>): LkPublication {
  return {
    kind: 'audio',
    isSubscribed: false,
    track: { kind: 'audio', setVolume: jest.fn() },
    setSubscribed: jest.fn(function (this: LkPublication, want: boolean) {
      this.isSubscribed = want;
    }),
    ...partial,
  };
}

function participant(identity: string, attrs: Record<string, string>, pubs: LkPublication[]): LkParticipant {
  const map = new Map<string, LkPublication>();
  pubs.forEach((p, i) => map.set(`${identity}:${i}`, p));
  return {
    identity,
    name: identity,
    attributes: attrs,
    trackPublications: map,
    setMicrophoneEnabled: jest.fn().mockResolvedValue(undefined),
    setAttributes: jest.fn().mockResolvedValue(undefined),
  };
}

type Handlers = Record<string, (...args: unknown[]) => void>;

function makeFakeRoom(remote: LkParticipant[]): { room: LkRoom; handlers: Handlers } {
  const handlers: Handlers = {};
  const remoteMap = new Map<string, LkParticipant>();
  remote.forEach((p) => remoteMap.set(p.identity, p));
  const local = participant('me', { lang: 'ja', role: 'speaker' }, []);
  const room: LkRoom = {
    name: 'voice-c1',
    localParticipant: local,
    remoteParticipants: remoteMap,
    activeSpeakers: [],
    on(event, cb) {
      handlers[event] = cb;
      return room;
    },
    connect: jest.fn().mockResolvedValue(undefined),
    disconnect: jest.fn().mockResolvedValue(undefined),
    startAudio: jest.fn().mockResolvedValue(undefined),
  };
  return { room, handlers };
}

const tokenRes: VoiceTokenResponse = {
  url: 'wss://voice.minglelabs.app',
  token: 'jwt',
  room: 'voice-c1',
  identity: 'me',
  call: { id: 'call1', status: 'live', room: 'voice-c1', startedAt: 't', maxParticipants: 8, participants: [] },
};

function fakeApi(): VoiceApi {
  return {
    getStatus: jest.fn().mockResolvedValue({ call: tokenRes.call }),
    requestToken: jest.fn().mockResolvedValue(tokenRes),
    leave: jest.fn().mockResolvedValue({ ok: true, ended: false }),
  } as unknown as VoiceApi;
}

describe('voice controller LiveKit wiring', () => {
  it('subscribes only to my interpreter lane + all humans, and applies the volume mix', async () => {
    const humanKo = participant('u_ko', { lang: 'ko' }, [pub({ trackName: 'mic' })]);
    const agent = participant('interpreter-voice-c1', { role: 'interpreter' }, [
      pub({ trackName: 'tr:ja' }),
      pub({ trackName: 'tr:en' }),
    ]);
    const { room } = makeFakeRoom([humanKo, agent]);

    const controller = createVoiceController({
      api: fakeApi(),
      createRoom: () => room,
      myLang: 'ja',
      localUserId: 'me',
    });
    await controller.connect('c1');
    // The interpreter is retired and off by default; this checks its lane wiring.
    await controller.setInterpret(true);

    // Human mic subscribed; tr:ja subscribed; tr:en NOT subscribed.
    const humanPub = Array.from(humanKo.trackPublications.values())[0];
    const [trJa, trEn] = Array.from(agent.trackPublications.values());
    expect(humanPub.isSubscribed).toBe(true);
    expect(trJa.isSubscribed).toBe(true);
    expect(trEn.isSubscribed).toBe(false);

    // Volume: the ko human stays full while nothing is read aloud, agent lane at 1.0.
    expect(humanPub.track!.setVolume).toHaveBeenCalledWith(1);
    expect(trJa.track!.setVolume).toHaveBeenCalledWith(1);

    const snap = controller.getSnapshot();
    expect(snap.status).toBe('connected');
    // Interpreter excluded from the grid; local + ko human shown.
    expect(snap.members.map((m) => m.identity).sort()).toEqual(['me', 'u_ko']);
    expect(snap.participantCount).toBe(2);
  });

  it('interpret OFF unsubscribes the lane and restores full original volume', async () => {
    const humanKo = participant('u_ko', { lang: 'ko' }, [pub({ trackName: 'mic', isSubscribed: true })]);
    const agent = participant('interpreter-voice-c1', { role: 'interpreter' }, [pub({ trackName: 'tr:ja', isSubscribed: true })]);
    const { room } = makeFakeRoom([humanKo, agent]);
    const controller = createVoiceController({ api: fakeApi(), createRoom: () => room, myLang: 'ja', localUserId: 'me' });
    await controller.connect('c1');

    await controller.setInterpret(false);
    const trJa = Array.from(agent.trackPublications.values())[0];
    const humanPub = Array.from(humanKo.trackPublications.values())[0];
    expect(trJa.isSubscribed).toBe(false);
    // Original restored to full.
    expect(humanPub.track!.setVolume).toHaveBeenLastCalledWith(1);
    expect(controller.getSnapshot().interpretOn).toBe(false);
  });

  it('routes interpreter caption data into the snapshot and lane ducking in dynamic mode', async () => {
    const humanKo = participant('u_ko', { lang: 'ko' }, [pub({ trackName: 'mic' })]);
    const { room, handlers } = makeFakeRoom([humanKo]);
    const controller = createVoiceController({ api: fakeApi(), createRoom: () => room, myLang: 'ja', localUserId: 'me' });
    await controller.connect('c1');
    await controller.setInterpret(true);
    controller.setMode('dynamic');

    const send = (obj: unknown) =>
      handlers[ROOM_EVENTS.DataReceived](new TextEncoder().encode(JSON.stringify(obj)), humanKo, 0, 'interpreter');

    send({ type: 'final', id: 'f1', text: '안녕', lang: 'ko', speakerName: 'KoUser' });
    send({ type: 'translation', id: 'f1', lang: 'ja', text: 'こんにちは' });
    const snap = controller.getSnapshot();
    expect(snap.captions[0]).toMatchObject({ original: '안녕', translations: { ja: 'こんにちは' } });

    // lane playing -> ko human ducked to 0.15 in dynamic mode.
    const humanPub = Array.from(humanKo.trackPublications.values())[0];
    send({ type: 'lane', lang: 'ja', playing: true });
    expect(humanPub.track!.setVolume).toHaveBeenLastCalledWith(0.15);
  });

  it('tells which line is being read aloud in my listen language, until that lane stops', async () => {
    const humanKo = participant('u_ko', { lang: 'ko' }, [pub({ trackName: 'mic' })]);
    const { room, handlers } = makeFakeRoom([humanKo]);
    const controller = createVoiceController({ api: fakeApi(), createRoom: () => room, myLang: 'ja', localUserId: 'me' });
    await controller.connect('c1');
    await controller.setInterpret(true);
    const send = (obj: unknown) =>
      handlers[ROOM_EVENTS.DataReceived](new TextEncoder().encode(JSON.stringify(obj)), humanKo, 0, 'interpreter');

    send({ type: 'final', id: 'f1', text: '안녕', lang: 'ko', speakerName: 'KoUser' });
    send({ type: 'play', id: 'f1', lang: 'en' });
    expect(controller.getSnapshot().readingLineId).toBeNull();
    send({ type: 'play', id: 'f1', lang: 'ja' });
    expect(controller.getSnapshot().readingLineId).toBe('f1');
    send({ type: 'lane', lang: 'ja', playing: false });
    expect(controller.getSnapshot().readingLineId).toBeNull();
  });

  it('reads aloud in a picked listen language and tells the interpreter', async () => {
    const { room, handlers } = makeFakeRoom([]);
    const controller = createVoiceController({ api: fakeApi(), createRoom: () => room, myLang: 'ko', localUserId: 'me' });
    await controller.setListenLang('en-US');
    await controller.connect('c1');
    expect(room.localParticipant.setAttributes).toHaveBeenCalledWith({ listenLang: 'en' });
    expect(controller.getSnapshot().listenLang).toBe('en');
    await controller.setInterpret(true);
    const send = (obj: unknown) =>
      handlers[ROOM_EVENTS.DataReceived](new TextEncoder().encode(JSON.stringify(obj)), room.localParticipant, 0, 'interpreter');
    send({ type: 'final', id: 'f2', text: 'hi', lang: 'ja', speakerName: 'Ja' });
    send({ type: 'play', id: 'f2', lang: 'en' });
    expect(controller.getSnapshot().readingLineId).toBe('f2');
  });

  it('carries original voices only and quiets them while the room reads aloud', async () => {
    const humanKo = participant('u_ko', { lang: 'ko' }, [pub({ trackName: 'mic' })]);
    const humanJa = participant('u_ja', { lang: 'ja' }, [pub({ trackName: 'mic' })]);
    const agent = participant('interpreter-voice-c1', { role: 'interpreter' }, [pub({ trackName: 'tr:ja' })]);
    const { room } = makeFakeRoom([humanKo, humanJa, agent]);
    const controller = createVoiceController({ api: fakeApi(), createRoom: () => room, myLang: 'ja', localUserId: 'me' });
    await controller.connect('c1');

    const koPub = Array.from(humanKo.trackPublications.values())[0];
    const jaPub = Array.from(humanJa.trackPublications.values())[0];
    const lanePub = Array.from(agent.trackPublications.values())[0];
    expect(controller.getSnapshot().interpretOn).toBe(false);
    expect(lanePub.isSubscribed).toBe(false);
    expect(koPub.isSubscribed).toBe(true);

    controller._internal.applyVolumes();
    expect(koPub.track!.setVolume).toHaveBeenLastCalledWith(1);

    controller.setReadingAloud(true);
    expect(koPub.track!.setVolume).toHaveBeenLastCalledWith(0.25);
    expect(jaPub.track!.setVolume).toHaveBeenLastCalledWith(1);

    controller.setReadingAloud(false);
    expect(koPub.track!.setVolume).toHaveBeenLastCalledWith(1);
  });

  it('ignores data on other topics', async () => {
    const { room, handlers } = makeFakeRoom([]);
    const controller = createVoiceController({ api: fakeApi(), createRoom: () => room, myLang: 'ja', localUserId: 'me' });
    await controller.connect('c1');
    handlers[ROOM_EVENTS.DataReceived](new TextEncoder().encode('{"type":"final","id":"x","text":"y"}'), null, 0, 'chat');
    expect(controller.getSnapshot().captions).toHaveLength(0);
  });

  it('shows who has their call mic off, and tells the others when mine goes off', async () => {
    const listening = participant('u_ko', { lang: 'ko', mic: 'off' }, [pub({ trackName: 'mic' })]);
    const talking = participant('u_en', { lang: 'en' }, [pub({ trackName: 'mic' })]);
    const { room } = makeFakeRoom([listening, talking]);
    room.localParticipant.setAttributes = jest.fn().mockResolvedValue(undefined);
    const controller = createVoiceController({ api: fakeApi(), createRoom: () => room, myLang: 'ja', localUserId: 'me' });
    await controller.connect('c1');

    const byId = () => Object.fromEntries(controller.getSnapshot().members.map((m) => [m.identity, m.micOn]));
    expect(byId().u_ko).toBe(false);
    expect(byId().u_en).toBe(true);
    const me = controller.getSnapshot().members.find((m) => m.isLocal)!;
    expect(me.micOn).toBe(true);

    await controller.setMicOn(false);
    expect(controller.getSnapshot().members.find((m) => m.isLocal)!.micOn).toBe(false);
    expect(room.localParticipant.setAttributes).toHaveBeenLastCalledWith({ mic: 'off' });

    await controller.setMicOn(true);
    expect(room.localParticipant.setAttributes).toHaveBeenLastCalledWith({ mic: 'on' });
  });

  it('falls back to listener-only when the mic is denied', async () => {
    const { room } = makeFakeRoom([]);
    (room.localParticipant.setMicrophoneEnabled as jest.Mock).mockRejectedValueOnce(new Error('denied'));
    const controller = createVoiceController({ api: fakeApi(), createRoom: () => room, myLang: 'ja', localUserId: 'me' });
    await controller.connect('c1');
    const snap = controller.getSnapshot();
    expect(snap.micAvailable).toBe(false);
    expect(snap.micOn).toBe(false);
  });

  it('surfaces a typed connect error', async () => {
    const api = fakeApi();
    (api.requestToken as jest.Mock).mockRejectedValueOnce(Object.assign(new Error('full'), { kind: 'voice_room_full' }));
    const { room } = makeFakeRoom([]);
    const controller = createVoiceController({ api, createRoom: () => room, myLang: 'ja', localUserId: 'me' });
    await expect(controller.connect('c1')).rejects.toBeDefined();
    expect(controller.getSnapshot()).toMatchObject({ status: 'error', errorKind: 'voice_room_full' });
  });

  it('a room it could not get a seat in has nothing to give back', async () => {
    const api = fakeApi();
    (api.requestToken as jest.Mock).mockRejectedValueOnce(Object.assign(new Error('full'), { kind: 'voice_room_full' }));
    const { room } = makeFakeRoom([]);
    const controller = createVoiceController({ api, createRoom: () => room, myLang: 'ja', localUserId: 'me' });
    await expect(controller.connect('c1')).rejects.toBeDefined();
    expect(api.leave).not.toHaveBeenCalled();
  });

  it('gives its seat back when LiveKit cannot be reached after the token', async () => {
    const api = fakeApi();
    const { room } = makeFakeRoom([]);
    (room.connect as jest.Mock).mockRejectedValueOnce(new Error('could not establish pc connection'));
    const controller = createVoiceController({ api, createRoom: () => room, myLang: 'ja', localUserId: 'me' });
    await expect(controller.connect('c1')).rejects.toBeDefined();
    expect(room.disconnect).toHaveBeenCalled();
    expect(api.leave).toHaveBeenCalledWith('c1');
    expect(controller.getSnapshot().status).toBe('error');
  });

  it('leave disconnects the room and calls the API', async () => {
    const api = fakeApi();
    const { room } = makeFakeRoom([]);
    const controller = createVoiceController({ api, createRoom: () => room, myLang: 'ja', localUserId: 'me' });
    await controller.connect('c1');
    await controller.leave();
    expect(room.disconnect).toHaveBeenCalled();
    expect(api.leave).toHaveBeenCalledWith('c1');
    expect(controller.getSnapshot().status).toBe('disconnected');
  });
});

// Lets the controller's own promises run (a switch of the microphone is not awaited by an event).
const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('a listener of an open room, and the stage', () => {
  function listenerRoom() {
    const made = makeFakeRoom([]);
    made.room.localParticipant.permissions = { canPublish: false };
    return made;
  }

  it('never opens the microphone of someone who may only listen', async () => {
    const { room } = listenerRoom();
    const controller = createVoiceController({ api: fakeApi(), createRoom: () => room, myLang: 'ja', localUserId: 'me' });
    await expect(controller.connect('c1')).resolves.toBe(true);
    // Opening it asks for the microphone permission and switches the phone's audio for nothing.
    expect(room.localParticipant.setMicrophoneEnabled).not.toHaveBeenCalled();
    expect(controller.getSnapshot()).toMatchObject({ status: 'connected', micOn: false, micAvailable: true, canPublish: false });
  });

  it('talks on the connection it has once it is put on the stage', async () => {
    const api = fakeApi();
    const { room, handlers } = listenerRoom();
    const controller = createVoiceController({ api, createRoom: () => room, myLang: 'ja', localUserId: 'me' });
    await controller.connect('c1');

    room.localParticipant.permissions = { canPublish: true };
    handlers[ROOM_EVENTS.ParticipantPermissionsChanged]({ canPublish: false }, room.localParticipant);
    await settle();

    expect(room.localParticipant.setMicrophoneEnabled).toHaveBeenCalledTimes(1);
    expect(room.localParticipant.setMicrophoneEnabled).toHaveBeenCalledWith(true);
    expect(controller.getSnapshot()).toMatchObject({ status: 'connected', micOn: true, canPublish: true });
    expect(room.localParticipant.setAttributes).toHaveBeenLastCalledWith({ mic: 'on' });
    // Not joined again: one seat asked for, one connection, never dropped.
    expect(api.requestToken).toHaveBeenCalledTimes(1);
    expect(room.connect).toHaveBeenCalledTimes(1);
    expect(room.disconnect).not.toHaveBeenCalled();
    expect(api.leave).not.toHaveBeenCalled();
  });

  it('goes quiet when it is taken off the stage', async () => {
    const { room, handlers } = makeFakeRoom([]);
    room.localParticipant.permissions = { canPublish: true };
    const controller = createVoiceController({ api: fakeApi(), createRoom: () => room, myLang: 'ja', localUserId: 'me' });
    await controller.connect('c1');
    expect(controller.getSnapshot()).toMatchObject({ micOn: true, canPublish: true });

    room.localParticipant.permissions = { canPublish: false };
    handlers[ROOM_EVENTS.ParticipantPermissionsChanged]({ canPublish: true }, room.localParticipant);
    await settle();

    expect(room.localParticipant.setMicrophoneEnabled).toHaveBeenLastCalledWith(false);
    expect(controller.getSnapshot()).toMatchObject({ micOn: false, canPublish: false });
    expect(room.localParticipant.setAttributes).toHaveBeenLastCalledWith({ mic: 'off' });
  });

  it('stays muted on the stage when its mic button was off, until the button is pressed', async () => {
    const { room, handlers } = listenerRoom();
    const controller = createVoiceController({ api: fakeApi(), createRoom: () => room, myLang: 'ja', localUserId: 'me' });
    await controller.connect('c1');
    await controller.setMicOn(false);

    room.localParticipant.permissions = { canPublish: true };
    handlers[ROOM_EVENTS.ParticipantPermissionsChanged]({ canPublish: false }, room.localParticipant);
    await settle();
    expect(room.localParticipant.setMicrophoneEnabled).not.toHaveBeenCalled();
    expect(controller.getSnapshot()).toMatchObject({ micOn: false, canPublish: true });

    await controller.setMicOn(true);
    expect(room.localParticipant.setMicrophoneEnabled).toHaveBeenLastCalledWith(true);
    expect(controller.getSnapshot().micOn).toBe(true);
  });

  it('a mic button pressed by a listener waits for the stage instead of failing', async () => {
    const { room, handlers } = listenerRoom();
    const controller = createVoiceController({ api: fakeApi(), createRoom: () => room, myLang: 'ja', localUserId: 'me' });
    await controller.connect('c1');
    await controller.setMicOn(true);
    expect(room.localParticipant.setMicrophoneEnabled).not.toHaveBeenCalled();
    expect(controller.getSnapshot()).toMatchObject({ micOn: false, micAvailable: true });

    room.localParticipant.permissions = { canPublish: true };
    handlers[ROOM_EVENTS.ParticipantPermissionsChanged]({ canPublish: false }, room.localParticipant);
    await settle();
    expect(controller.getSnapshot().micOn).toBe(true);
  });

  it('tries a microphone that would not open again when the button is pressed', async () => {
    const { room } = makeFakeRoom([]);
    (room.localParticipant.setMicrophoneEnabled as jest.Mock).mockRejectedValueOnce(new Error('denied'));
    const controller = createVoiceController({ api: fakeApi(), createRoom: () => room, myLang: 'ja', localUserId: 'me' });
    await controller.connect('c1');
    expect(controller.getSnapshot()).toMatchObject({ micOn: false, micAvailable: false });
    // The others are told: the seat is silent.
    expect(room.localParticipant.setAttributes).toHaveBeenLastCalledWith({ mic: 'off' });

    // Allowed in the phone's settings since.
    await controller.setMicOn(true);
    expect(room.localParticipant.setMicrophoneEnabled).toHaveBeenCalledTimes(2);
    expect(controller.getSnapshot()).toMatchObject({ micOn: true, micAvailable: true });
    expect(room.localParticipant.setAttributes).toHaveBeenLastCalledWith({ mic: 'on' });
  });
});

describe('a call that loses its connection', () => {
  it('says it is reconnecting while LiveKit gets the call back, and hears the new tracks after', async () => {
    const { room, handlers } = makeFakeRoom([]);
    const controller = createVoiceController({ api: fakeApi(), createRoom: () => room, myLang: 'ja', localUserId: 'me' });
    await controller.connect('c1');

    handlers[ROOM_EVENTS.Reconnecting]();
    expect(controller.getSnapshot().status).toBe('reconnecting');

    // Joined again by LiveKit: the others come back with new publications.
    const back = pub({ trackName: 'mic' });
    room.remoteParticipants.set('u_ko', participant('u_ko', { lang: 'ko' }, [back]));
    handlers[ROOM_EVENTS.Reconnected]();
    expect(controller.getSnapshot().status).toBe('connected');
    expect(back.setSubscribed).toHaveBeenCalledWith(true);
  });

  it('is over when the media server gives up on it: the seat goes back and the host is told', async () => {
    const api = fakeApi();
    const onDropped = jest.fn();
    const { room, handlers } = makeFakeRoom([]);
    const controller = createVoiceController({ api, createRoom: () => room, myLang: 'ja', localUserId: 'me', onDropped });
    await controller.connect('c1');

    handlers[ROOM_EVENTS.Disconnected](undefined);

    expect(onDropped).toHaveBeenCalledWith({ conversationId: 'c1', takenOver: false });
    expect(api.leave).toHaveBeenCalledWith('c1');
    expect(controller.getSnapshot()).toMatchObject({ status: 'disconnected', micOn: false });
    expect(controller._internal.getRoom()).toBeNull();
  });

  it('keeps the seat when this account took the call over on another phone', async () => {
    const api = fakeApi();
    const onDropped = jest.fn();
    const { room, handlers } = makeFakeRoom([]);
    const controller = createVoiceController({ api, createRoom: () => room, myLang: 'ja', localUserId: 'me', onDropped });
    await controller.connect('c1');

    handlers[ROOM_EVENTS.Disconnected](DISCONNECT_REASON_DUPLICATE_IDENTITY);

    expect(onDropped).toHaveBeenCalledWith({ conversationId: 'c1', takenOver: true });
    // The seat is the other phone's now.
    expect(api.leave).not.toHaveBeenCalled();
  });

  it('is not "lost" when this phone left it', async () => {
    const api = fakeApi();
    const onDropped = jest.fn();
    const { room, handlers } = makeFakeRoom([]);
    // LiveKit says "disconnected" for a leave too.
    (room.disconnect as jest.Mock).mockImplementation(async () => handlers[ROOM_EVENTS.Disconnected](1));
    const controller = createVoiceController({ api, createRoom: () => room, myLang: 'ja', localUserId: 'me', onDropped });
    await controller.connect('c1');
    await controller.leave();

    expect(onDropped).not.toHaveBeenCalled();
    expect(api.leave).toHaveBeenCalledTimes(1);
  });
});

describe('leaving a call that is still being joined', () => {
  it('never joins when it was left while the seat was being asked for', async () => {
    const api = fakeApi();
    const token = deferred<VoiceTokenResponse>();
    (api.requestToken as jest.Mock).mockReturnValueOnce(token.promise);
    const { room } = makeFakeRoom([]);
    const createRoom = jest.fn(() => room);
    const controller = createVoiceController({ api, createRoom, myLang: 'ja', localUserId: 'me' });

    const joining = controller.connect('c1');
    await controller.leave();
    token.resolve(tokenRes);

    // Before: the phone went on to join, mic on, with nothing on screen to end it.
    await expect(joining).resolves.toBe(false);
    expect(createRoom).not.toHaveBeenCalled();
    expect(room.connect).not.toHaveBeenCalled();
    // The seat the server gave after the leave is handed back.
    expect(api.leave).toHaveBeenCalledTimes(2);
    expect(controller.getSnapshot().status).toBe('disconnected');
  });

  it('is not an error when it was left while reaching the media server', async () => {
    const api = fakeApi();
    const connecting = deferred<void>();
    const { room } = makeFakeRoom([]);
    (room.connect as jest.Mock).mockReturnValueOnce(connecting.promise);
    // LiveKit ends a connect that is cut short with an error.
    (room.disconnect as jest.Mock).mockImplementation(async () => connecting.reject(new Error('Client initiated disconnect')));
    const controller = createVoiceController({ api, createRoom: () => room, myLang: 'ja', localUserId: 'me' });

    const joining = controller.connect('c1');
    await settle();
    await controller.leave();

    await expect(joining).resolves.toBe(false);
    expect(room.localParticipant.setMicrophoneEnabled).not.toHaveBeenCalled();
    expect(controller.getSnapshot().status).toBe('disconnected');
    expect(controller.getSnapshot().errorKind).toBeUndefined();
  });

  it('fails, and gives its seat back, when the media server drops it before it is in', async () => {
    const api = fakeApi();
    const onDropped = jest.fn();
    const { room, handlers } = makeFakeRoom([]);
    (room.connect as jest.Mock).mockImplementation(async () => handlers[ROOM_EVENTS.Disconnected](undefined));
    const controller = createVoiceController({ api, createRoom: () => room, myLang: 'ja', localUserId: 'me', onDropped });

    await expect(controller.connect('c1')).rejects.toBeDefined();
    expect(controller.getSnapshot().status).toBe('error');
    expect(api.leave).toHaveBeenCalledWith('c1');
    // It was never in: the failed join is reported, not a lost call.
    expect(onDropped).not.toHaveBeenCalled();
  });
});
