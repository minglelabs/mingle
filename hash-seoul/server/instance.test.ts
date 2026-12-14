import { Pastries } from './pastries.ts';
import { EventEmitter } from 'node:events';
import { CAROUSEL, openMarket } from '../shared/map.ts';
import { describe, expect, it, vi } from 'vitest';
import type { WebSocket } from 'ws';
import { NOTE_BOARD_BY_PLACE, SPOTS, SPOT_RADIUS } from '../shared/map.ts';
import { CHAT_TRANSLATION_COST_SEC, MAX_PARTY, PARTY_HOLD_MS, PHOTO_COUNTDOWN_MS, PHOTO_NOTE_MS, PHOTO_RADIUS, PROTOCOL_VERSION, languageBase, type ClientMessage, type ServerMessage } from '../shared/protocol.ts';
import { AiBudget } from './ai-budget.ts';
import type { Backend, BackendStatus } from './backend.ts';
import type { ServerConfig } from './config.ts';
import { Instance } from './instance.ts';
import { YouTube } from './youtube.ts';
import { KPOP_BY_ID, KPOP_VIDEOS } from '../shared/kpop.ts';
import { Friends } from './friends.ts';
import { Notes } from './notes.ts';
import type { SeoulTicket } from './ticket.ts';

class FakeSocket extends EventEmitter {
  readonly OPEN = 1;
  readyState = 1;
  bufferedAmount = 0;
  sent: ServerMessage[] = [];
  send(data: string): void {
    this.sent.push(JSON.parse(data) as ServerMessage);
  }
  close(code?: number): void {
    this.readyState = 3;
    this.emit('close', code);
  }
  say(message: ClientMessage): void {
    this.emit('message', Buffer.from(JSON.stringify(message)), false);
  }
  of<T extends ServerMessage['t']>(type: T): Array<Extract<ServerMessage, { t: T }>> {
    return this.sent.filter((message): message is Extract<ServerMessage, { t: T }> => message.t === type);
  }
  last<T extends ServerMessage['t']>(type: T): Extract<ServerMessage, { t: T }> | undefined {
    return this.of(type).at(-1);
  }
}

class FakeBackend {
  status: BackendStatus = { voice: true, ai: true };
  tokens: Array<{ room: string; identity: string; lang: string; listenLang?: string; interpret: boolean }> = [];
  switches: Array<{ room: string; identity: string; on: boolean }> = [];
  translations: Array<{ text: string; sourceLanguage: string; targetLanguages: string[] }> = [];
  /** What the next setInterpret answers (false = "not in the room yet"). */
  switchOk = true;
  get current(): BackendStatus {
    return this.status;
  }
  async voiceToken(request: { room: string; identity: string; name: string; lang: string; listenLang?: string; interpret: boolean }) {
    this.tokens.push(request);
    return { url: 'ws://livekit.test', token: `token-${this.tokens.length}` };
  }
  async setInterpret(request: { room: string; identity: string; on: boolean }) {
    this.switches.push(request);
    return this.switchOk;
  }
  /** False: answers 'auto' as an older HashChat does (refused). */
  detects = true;
  async translate(request: { text: string; sourceLanguage: string; targetLanguages: string[] }) {
    this.translations.push(request);
    if (request.sourceLanguage === 'auto' && !this.detects) return null;
    const translations = Object.fromEntries(request.targetLanguages.map((language) => [language, `[${language}] ${request.text}`]));
    if (request.sourceLanguage !== 'auto') return { translations };
    // HashChat finds the language (here by its letters), and writes the text in it too.
    const found = /[가-힣]/.test(request.text) ? 'ko' : /[\u3040-\u30ff]/.test(request.text) ? 'ja' : /[\u4e00-\u9fff]/.test(request.text) ? 'zh-CN' : 'en';
    for (const language of request.targetLanguages) if (languageBase(language) === languageBase(found)) translations[language] = request.text;
    return { translations, sourceLanguage: found };
  }
}

const config = { bots: 0, capacity: 50 } as ServerConfig;
const flush = () => new Promise((done) => setTimeout(done, 0));

function world(limitSec = 600, more: { bots?: number; pastries?: Pastries } = {}) {
  const backend = new FakeBackend();
  const budget = new AiBudget(limitSec);
  const notes = new Notes();
  const instance = new Instance(0, { config: { ...config, bots: more.bots ?? 0 }, backend: backend as unknown as Backend, budget, notes, friends: new Friends(), pastries: more.pastries });
  if (more.pastries) more.pastries.onReply = (gift, reply) => instance.pastryReplied(gift, reply);
  notes.onCount = (place, count) => instance.noteCount(place, count);
  let guests = 0;
  const enter = (lang: string, options: { kind?: SeoulTicket['kind']; name?: string; sub?: string; auto?: boolean; fall?: number; back?: { x: number; z: number; r: number }; join?: string; near?: { x: number; z: number } } = {}) => {
    const socket = new FakeSocket();
    const kind = options.kind ?? 'guest';
    const sub = options.sub ?? `${kind}-${String(++guests).padStart(8, '0')}`;
    instance.accept(socket as unknown as WebSocket, { sub, kind, name: kind === 'member' ? (options.name ?? '') : '', exp: 0 }, '');
    socket.say({ t: 'hello', v: PROTOCOL_VERSION, interpret:true, name: options.name ?? `P${guests}`, lang, look: { fur: 0, top: 0, bottom: 0, hat: 0 }, ...(options.auto === undefined ? {} : { auto: options.auto }), ...(options.fall === undefined ? {} : { fall: options.fall }), ...(options.back ? { at: options.back } : {}), ...(options.join ? { join: options.join } : {}), ...(options.near ? { near: options.near } : {}) });
    const welcome = socket.last('welcome')!;
    const at = (x: number, z: number) => socket.say({ t: 'pos', x, z, r: 0, m: 0 });
    const joined = () => socket.say({ t: 'voice', state: 'joined', room: socket.last('talk')?.talk?.room ?? '' });
    return { socket, id: welcome.id, welcome, at, joined };
  }
  const settle = async () => {
    instance.proximity();
    await flush();
    await flush();
  };
  return { instance, backend, budget, notes, enter, settle };
}

describe('a copy of the map', () => {
  it('welcomes a newcomer with who is already there, and tells the others', () => {
    const { enter } = world();
    const a = enter('ko', { name: '하늘' });
    const b = enter('en', { name: 'Emma' });
    expect(a.welcome.players).toEqual([]);
    expect(b.welcome.players.map((player) => player.name)).toEqual(['하늘']);
    expect(b.welcome.ai).toEqual({ available: true, limitSec: 600, usedSec: 0, exhausted: false });
    expect(b.welcome.voice).toBe(true);
    expect(a.socket.last('join')?.p.name).toBe('Emma');
    b.socket.close();
    expect(a.socket.last('leave')?.id).toBe(b.id);
  });

  it('tells who is still on the way down out of the sky, and for how long, so that those who walk in together fall together', () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(1_000_000);
      const { enter } = world();
      const old = enter('ko', { name: '하늘' });
      // A dive 0.4 of its seconds in when the connection was up: 0.2 s on the clock (it is played at twice its pace).
      const first = enter('en', { name: 'Emma', fall: 0.4 });
      expect(old.socket.last('join')?.p.air).toBe(200);
      vi.setSystemTime(1_001_500);
      const second = enter('ja', { name: 'ハル', fall: 99 });
      const there = Object.fromEntries(second.welcome.players.map((player) => [player.name, player.air]));
      // Emma is 1.7 s into her dive; whoever did not dive in is not in the air.
      expect(there).toEqual({ 하늘: undefined, Emma: 1700 });
      // However long the page says it waited, a dive holds in the clouds at 2.3 of its seconds: 1.15 s.
      expect(first.socket.last('join')?.p.air).toBe(1150);
      vi.setSystemTime(1_002_000);
      const third = enter('en', { name: 'Third' });
      expect(Object.fromEntries(third.welcome.players.map((player) => [player.name, player.air]))).toEqual({ 하늘: undefined, Emma: 2200, ハル: 1650 });
      // Whoever came in without diving (less motion asked for, or back after a dropped connection) is not in the air.
      expect(first.socket.last('join')?.p.air).toBeUndefined();
      // Two and a half seconds after it began, a dive is over.
      vi.setSystemTime(1_004_700);
      const late = enter('en', { name: 'Late' });
      expect(late.welcome.players.map((player) => player.air)).toEqual([undefined, undefined, undefined, undefined]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('gives a member their HashChat name and no limit', () => {
    const { enter } = world();
    const member = enter('ko', { kind: 'member', name: '민지', sub: 'user_12345' });
    expect(member.welcome.kind).toBe('member');
    expect(member.welcome.name).toBe('민지');
    expect(member.welcome.ai.limitSec).toBeNull();
    // A member cannot rename themselves here.
    member.socket.say({ t: 'profile', name: 'Somebody else' });
    expect(member.socket.last('profile')?.name).toBe('민지');
  });

  it('refuses a client that speaks another version', () => {
    const { instance } = world();
    const socket = new FakeSocket();
    instance.accept(socket as unknown as WebSocket, { sub: 'guest-00000001', kind: 'guest', name: '', exp: 0 }, '');
    socket.say({ t: 'hello', v: 999, name: 'x', lang: 'en', look: { fur: 0, top: 0, bottom: 0, hat: 0 } });
    expect(socket.last('nope')?.code).toBe('version');
    expect(instance.people).toBe(0);
  });

  it('shows everybody where the others are', () => {
    const { instance, enter } = world();
    const a = enter('ko');
    const b = enter('en');
    a.at(12, 300);
    instance.tick(0.1);
    const state = b.socket.last('state')!;
    expect(state.p).toContainEqual([a.id, 12, 300, 0, 0]);
    // Nobody is sent their own position back.
    expect(a.socket.last('state')?.p.some((entry) => entry[0] === a.id) ?? false).toBe(false);
  });
});

describe('talking to people nearby', () => {
  it('puts two people who walk up to each other in one voice room, with a join token each', async () => {
    const { enter, settle, backend } = world();
    const a = enter('ko');
    const b = enter('en');
    a.at(0, 300);
    b.at(40, 300);
    await settle();
    expect(a.socket.last('talk')).toBeUndefined();
    b.at(4, 300);
    await settle();
    const talkA = a.socket.last('talk')!;
    const talkB = b.socket.last('talk')!;
    expect(talkA.talk?.members.sort()).toEqual([a.id, b.id].sort());
    expect(talkA.talk?.room).toMatch(/^voice-seoul-0-[a-z0-9]+$/);
    expect(talkB.talk?.room).toBe(talkA.talk?.room);
    expect(talkA.grant?.token).toBeTruthy();
    expect(talkB.grant?.url).toBe('ws://livekit.test');
    // Different languages: both are interpreted.
    expect(talkA.grant?.interpret).toBe(true);
    expect(backend.tokens.map((token) => token.lang).sort()).toEqual(['en', 'ko']);
    expect(new Set(backend.tokens.map((token) => token.identity)).size).toBe(2);
    // Walking away ends it.
    b.at(40, 300);
    await settle();
    expect(a.socket.last('talk')?.talk).toBeNull();
    expect(b.socket.last('talk')?.talk).toBeNull();
  });

  it('interprets a talk between people with the same language too: every line gets a second language', async () => {
    const { instance, enter, settle, backend, budget } = world();
    const a = enter('ko');
    const b = enter('ko-KR');
    a.at(0, 300);
    b.at(3, 300);
    await settle();
    expect(a.socket.last('talk')?.grant?.interpret).toBe(true);
    // Korean speakers' words also go into English; everybody else's into Korean.
    expect(backend.tokens.map((token) => [token.lang, token.listenLang, token.interpret])).toEqual([
      ['ko', 'en', true],
      ['ko', 'en', true],
    ]);
    a.joined();
    b.joined();
    for (let second = 0; second < 5; second++) instance.second();
    expect(budget.state('guest-00000001', 'guest', true).usedSec).toBe(5);

    const c = enter('en');
    c.at(1, 303);
    await settle();
    // The newcomer joins with interpretation on; nothing to switch for the two already inside.
    expect(c.socket.last('talk')?.grant?.interpret).toBe(true);
    expect(backend.tokens.at(-1)).toMatchObject({ lang: 'en', listenLang: 'ko' });
    expect(backend.switches).toEqual([]);
    expect(a.socket.of('talk').filter((message) => message.grant).length).toBe(1);
  });

  it('sends a new token when interpretation could not be switched on in place', async () => {
    const { enter, settle, backend } = world();
    // No AI at first: the talk starts without interpretation.
    backend.status = { voice: true, ai: false };
    const a = enter('ko');
    const b = enter('ko');
    a.at(0, 300);
    b.at(3, 300);
    await settle();
    expect(a.socket.last('talk')?.grant?.interpret).toBe(false);
    backend.status = { voice: true, ai: true };
    backend.switchOk = false;
    const c = enter('ja');
    c.at(1, 303);
    await settle();
    await flush();
    const grants = a.socket.of('talk').filter((message) => message.grant);
    expect(grants.length).toBe(2);
    expect(grants[1].grant?.interpret).toBe(true);
  });

  it('issues a new token when somebody changes their language in a talk', async () => {
    const { enter, settle, backend } = world();
    const a = enter('ko');
    const b = enter('ko');
    a.at(0, 300);
    b.at(3, 300);
    await settle();
    expect(a.socket.last('talk')?.grant?.interpret).toBe(true);
    b.socket.say({ t: 'profile', lang: 'en' });
    await flush();
    await flush();
    expect(b.socket.last('talk')?.grant?.interpret).toBe(true);
    expect(backend.tokens.at(-1)).toMatchObject({ lang: 'en', listenLang: 'ko', interpret: true });
    expect(backend.switches).toEqual([]);
  });

  it('offers a talk without voice when HashChat has no voice server', async () => {
    const { enter, settle, backend } = world();
    backend.status = { voice: false, ai: true };
    const a = enter('ko');
    const b = enter('en');
    a.at(0, 300);
    b.at(3, 300);
    await settle();
    expect(a.welcome.voice).toBe(false);
    expect(a.socket.last('talk')?.talk?.members.length).toBe(2);
    expect(a.socket.of('talk').some((message) => message.grant)).toBe(false);
    expect(backend.tokens).toEqual([]);
  });
});

describe('auto voice off (quiet)', () => {
  it('keeps somebody who turned it off out of every talk, shows it to the others, and still carries their chat', async () => {
    const { enter, settle } = world();
    const a = enter('ko', { auto: false });
    const b = enter('en');
    expect(b.welcome.players[0].quiet).toBe(true);
    a.at(0, 300);
    b.at(3, 300);
    await settle();
    expect(a.socket.last('talk')).toBeUndefined();
    expect(b.socket.last('talk')).toBeUndefined();
    // Typed chat still reaches whoever stands near.
    a.socket.say({ t: 'chat', text: '안녕하세요' });
    await settle();
    expect(b.socket.last('chat')?.m.text).toBe('안녕하세요');
    // On again: a talk with whoever is near.
    a.socket.say({ t: 'voice_auto', on: true });
    await settle();
    expect(b.socket.last('quiet')).toEqual({ t: 'quiet', id: a.id, quiet: false });
    expect(a.socket.last('talk')?.talk?.members.sort()).toEqual([a.id, b.id].sort());
    // Off in the middle of a talk: out of it at once, for both.
    a.socket.say({ t: 'voice_auto', on: false });
    expect(a.socket.last('talk')?.talk).toBeNull();
    expect(b.socket.last('talk')?.talk).toBeNull();
    expect(b.socket.last('quiet')?.quiet).toBe(true);
    const c = enter('ja');
    expect(c.welcome.players.find((player) => player.id === a.id)?.quiet).toBe(true);
    expect(c.welcome.players.find((player) => player.id === b.id)?.quiet).toBeUndefined();
  });
});

describe('a pinned voice talk (a party)', () => {
  it('is carried over a restart of the server: the roll of one process seats the people of the next', async () => {
    const before = world();
    const a = before.enter('ko', { sub: 'guest-aaaaaaaa' });
    const b = before.enter('en', { sub: 'guest-bbbbbbbb' });
    a.at(-20, 292);
    b.at(-18, 292);
    await before.settle();
    a.socket.say({ t: 'pin' });
    await before.settle();
    const roll = before.instance.partyRoll();
    expect(roll.map((entry) => entry.sub).sort()).toEqual(['guest-aaaaaaaa', 'guest-bbbbbbbb']);
    const after = world();
    after.instance.keepParties(roll);
    const a2 = after.enter('ko', { sub: 'guest-aaaaaaaa', back: { x: -20, z: 292, r: 0 } });
    const b2 = after.enter('en', { sub: 'guest-bbbbbbbb', back: { x: -20, z: 340, r: 0 } });
    await after.settle();
    expect(a2.socket.last('talk')?.talk?.party).toEqual([a2.id, b2.id]);
    expect(b2.socket.last('talk')?.talk?.party).toEqual([a2.id, b2.id]);
  });

  it('an invitation lands a friend beside whoever sent it, in their party; with them gone, where they stood', async () => {
    const { enter, settle } = world();
    const a = enter('ko');
    a.at(-20, 340);
    await settle();
    expect(a.welcome.invite).toMatch(/^[\w-]{8}$/);
    const friend = enter('en', { join: a.welcome.invite, near: { x: -20, z: 292 } });
    expect(Math.hypot(friend.welcome.spawn.x + 20, friend.welcome.spawn.z - 340)).toBeLessThan(4);
    await settle();
    expect(a.socket.last('talk')?.talk?.party).toEqual([a.id, friend.id]);
    expect(friend.socket.last('talk')?.talk?.party).toEqual([a.id, friend.id]);
    // Friends from now on: both are told, and an invitation between them is a party with no yes.
    expect(a.socket.last('friends')?.ids).toEqual([friend.id]);
    expect(friend.socket.last('friends')?.ids).toEqual([a.id]);
    friend.socket.say({ t: 'unpin' });
    await settle();
    expect(a.socket.last('talk')?.talk?.party).toBeUndefined();
    friend.socket.say({ t: 'invite', id: a.id });
    await settle();
    expect(a.socket.last('talk')?.talk?.party?.sort()).toEqual([a.id, friend.id].sort());
    // A code nobody has: no party, and the place the link names.
    const late = enter('en', { join: 'nobody-1', near: { x: -20, z: 292 } });
    expect(Math.hypot(late.welcome.spawn.x + 20, late.welcome.spawn.z - 292)).toBeLessThan(4);
    await settle();
    expect(late.socket.last('talk')?.talk?.party ?? null).toBeNull();
  });

  it('keeps the place of somebody who reloads: back in the party, where they stood', async () => {
    const { enter, settle, instance } = world();
    const a = enter('ko', { sub: 'guest-aaaaaaaa' });
    const b = enter('en', { sub: 'guest-bbbbbbbb' });
    a.at(-20, 292);
    b.at(-18, 292);
    await settle();
    a.socket.say({ t: 'pin' });
    await settle();
    b.at(-20, 340);
    await settle();
    expect(b.socket.last('talk')?.talk?.party).toEqual([a.id, b.id]);
    // The page reloads: the other is alone for now, and told the party is only waiting.
    b.socket.close(1001);
    await settle();
    expect(a.socket.last('talk')).toMatchObject({ talk: null, held: true });
    const again = enter('en', { sub: 'guest-bbbbbbbb', back: { x: -20, z: 340, r: 1 } });
    expect(again.welcome.spawn).toEqual({ x: -20, z: 340, r: 1 });
    expect(again.welcome.players.find((player) => player.id === again.id)?.air ?? null).toBeNull();
    await settle();
    expect(a.socket.last('talk')?.talk?.party).toEqual([a.id, again.id]);
    expect(again.socket.last('talk')?.talk?.party).toEqual([a.id, again.id]);
    // Inside a wall or off the map: the usual place instead.
    const lost = enter('en', { back: { x: 99999, z: 0, r: 0 } });
    expect(lost.welcome.spawn.x).not.toBe(99999);
    // Walking out on purpose is leaving the party; and a kept place runs out.
    again.socket.close(1000);
    await settle();
    expect(a.socket.last('talk')).toEqual({ t: 'talk', talk: null });
    const c = enter('ko', { sub: 'guest-cccccccc' });
    a.at(-20, 292);
    c.at(-18, 292);
    await settle();
    a.socket.say({ t: 'pin' });
    await settle();
    c.socket.close(1001);
    await settle();
    vi.useFakeTimers({ now: Date.now() + PARTY_HOLD_MS + 1000 });
    try {
      instance.second();
    } finally {
      vi.useRealTimers();
    }
    const late = enter('ko', { sub: 'guest-cccccccc' });
    late.at(-20, 340);
    await settle();
    expect(late.socket.last('talk')?.talk ?? null).toBeNull();
    a.at(-20, 292);
    await settle();
    expect(a.socket.last('talk')?.talk ?? null).toBeNull();
  });

  it('stays one talk however far apart its people walk, lets strangers join, and ends when one is left', async () => {
    const { enter, settle } = world();
    const a = enter('ko');
    const b = enter('en');
    const c = enter('ja');
    a.at(0, 300);
    b.at(3, 300);
    c.at(100, 300);
    await settle();
    const room = a.socket.last('talk')!.talk!.room;
    // Nothing to pin alone.
    c.socket.say({ t: 'pin' });
    expect(c.socket.last('talk')).toBeUndefined();
    a.socket.say({ t: 'pin' });
    await settle();
    expect(a.socket.last('talk')?.talk?.party).toEqual([a.id, b.id]);
    expect(b.socket.last('talk')?.talk?.party).toEqual([a.id, b.id]);
    // Far apart: the same talk, the same room.
    b.at(200, 300);
    await settle();
    expect(b.socket.last('talk')?.talk?.room).toBe(room);
    expect(a.socket.last('talk')?.talk?.members.sort()).toEqual([a.id, b.id].sort());
    // A stranger who walks up to one of them joins the talk, not the party.
    c.at(203, 300);
    await settle();
    expect(c.socket.last('talk')?.talk?.room).toBe(room);
    expect(c.socket.last('talk')?.talk?.party).toBeUndefined();
    expect(a.socket.last('talk')?.talk?.members.length).toBe(3);
    // b leaves the party: alone in it, a's ends too; b and c stay a talk where they stand, a is alone.
    b.socket.say({ t: 'unpin' });
    await settle();
    expect(a.socket.last('talk')?.talk).toBeNull();
    expect(b.socket.last('talk')?.talk?.members.sort()).toEqual([b.id, c.id].sort());
    expect(b.socket.last('talk')?.talk?.party).toBeUndefined();
  });

  it('ends for whoever leaves the world or turns auto voice off, and holds up to its limit', async () => {
    const { enter, settle } = world();
    const spot = SPOTS[0];
    const people = Array.from({ length: MAX_PARTY + 2 }, (_, index) => enter(index % 2 ? 'en' : 'ko'));
    people.forEach((person, index) => person.at(spot.x + (index % 5) - 2, spot.z + Math.floor(index / 5) - 0.5));
    await settle();
    expect(people[0].socket.last('talk')?.talk?.members.length).toBe(MAX_PARTY + 2);
    const pinner = people[9];
    pinner.socket.say({ t: 'pin' });
    await settle();
    const party = pinner.socket.last('talk')!.talk!.party!;
    expect(party.length).toBe(MAX_PARTY);
    expect(party[0]).toBe(pinner.id);
    const outside = people.find((person) => !party.includes(person.id))!;
    expect(outside.socket.last('talk')?.talk?.party).toBeUndefined();
    // Everybody but two walks off the spot and away: the party holds, the rest is alone.
    const [first, second] = party.map((id) => people.find((person) => person.id === id)!);
    people.forEach((person, index) => {
      if (person !== first && person !== second) person.at(-150 + index * 20, 100);
    });
    await settle();
    expect(first.socket.last('talk')?.talk?.members.length).toBe(MAX_PARTY);
    // Turning auto voice off takes you out of the party; leaving the world too.
    const party2 = party.slice(2).map((id) => people.find((person) => person.id === id)!);
    party2[0].socket.say({ t: 'voice_auto', on: false });
    expect(party2[0].socket.last('talk')?.talk).toBeNull();
    expect(first.socket.last('talk')?.talk?.party).not.toContain(party2[0].id);
    for (const person of party2.slice(1)) person.socket.close();
    await settle();
    expect(first.socket.last('talk')?.talk?.party?.sort()).toEqual([first.id, second.id].sort());
    second.socket.close();
    await settle();
    expect(first.socket.last('talk')?.talk).toBeNull();
  });
});

describe('chat', () => {
  it('reaches the people standing near, in their language, and nobody further away', async () => {
    const { enter, backend } = world();
    const a = enter('ko', { name: '하늘' });
    const b = enter('en');
    const c = enter('ko');
    const far = enter('en');
    a.at(0, 300);
    b.at(10, 300);
    c.at(0, 310);
    far.at(0, 330);
    a.socket.say({ t: 'chat', text: '  안녕하세요  ', cid: 'c1' });
    await flush();
    const own = a.socket.last('chat')!;
    expect(own.m.text).toBe('안녕하세요');
    expect(own.cid).toBe('c1');
    expect(b.socket.last('chat')?.m).toMatchObject({ from: a.id, name: '하늘', lang: 'ko', text: '안녕하세요' });
    expect(b.socket.last('chat')?.cid).toBeUndefined();
    expect(far.socket.last('chat')?.m.text).toBe('안녕하세요');
    // One request covers every reader's language, and Korean and English.
    expect(backend.translations).toEqual([{ text: '안녕하세요', sourceLanguage: 'auto', targetLanguages: ['ko', 'en'] }]);
    // Korean: the English reader gets English, and so do the Korean readers (the sender too) as its second language.
    for (const reader of [a, b, c]) expect(reader.socket.last('chat_tr')).toMatchObject({ id: own.m.id, lang: 'en', text: '[en] 안녕하세요', src: 'ko' });
    expect(far.socket.last('chat_tr')?.id).toBe(own.m.id);
    // Each reader is told what it cost of their free allowance; the sender's own is free.
    expect(b.socket.last('ai')?.ai.usedSec).toBe(CHAT_TRANSLATION_COST_SEC);
    expect(c.socket.last('ai')?.ai.usedSec).toBe(CHAT_TRANSLATION_COST_SEC);
    expect(a.socket.last('ai')).toBeUndefined();
  });

  it('translates a message from the language it is written in, not the sender\'s setting', async () => {
    const { enter, backend } = world();
    // Somebody with English set types Korean.
    const a = enter('en', { name: 'Sky' });
    const b = enter('ko');
    const c = enter('en');
    a.at(0, 300);
    b.at(5, 300);
    c.at(0, 305);
    a.socket.say({ t: 'chat', text: '안녕하세요 반가워요', cid: 'c1' });
    await flush();
    await flush();
    const id = a.socket.last('chat')!.m.id;
    expect(backend.translations).toEqual([{ text: '안녕하세요 반가워요', sourceLanguage: 'auto', targetLanguages: ['en', 'ko'] }]);
    // It is Korean: the English readers (the sender too) get English, and the Korean reader English as its second language.
    expect(a.socket.last('chat_tr')).toMatchObject({ id, lang: 'en', text: '[en] 안녕하세요 반가워요', src: 'ko' });
    expect(b.socket.last('chat_tr')).toMatchObject({ id, lang: 'en', src: 'ko' });
    expect(c.socket.last('chat_tr')).toMatchObject({ id, lang: 'en', src: 'ko' });
    expect(c.socket.last('chat_src')).toBeUndefined();
  });

  it('gives a message in the reader\'s own language a second one: Korean, or English for Korean', async () => {
    const { enter, backend } = world();
    const a = enter('en');
    const b = enter('en');
    a.at(0, 300);
    b.at(5, 300);
    a.socket.say({ t: 'chat', text: 'Nice to meet you', cid: 'c1' });
    await flush();
    expect(backend.translations).toEqual([{ text: 'Nice to meet you', sourceLanguage: 'auto', targetLanguages: ['en', 'ko'] }]);
    expect(a.socket.last('chat_tr')).toMatchObject({ lang: 'ko', text: '[ko] Nice to meet you' });
    expect(b.socket.last('chat_tr')).toMatchObject({ lang: 'ko', text: '[ko] Nice to meet you' });
    // English from somebody with Korean set: everybody, the English reader too, gets Korean.
    const k = enter('ko');
    const e = enter('en');
    const r = enter('ko');
    k.at(0, 600);
    e.at(5, 600);
    r.at(0, 605);
    k.socket.say({ t: 'chat', text: 'Is this your first time here?', cid: 'c2' });
    await flush();
    await flush();
    for (const reader of [k, e, r]) expect(reader.socket.last('chat_tr')).toMatchObject({ lang: 'ko', text: '[ko] Is this your first time here?', src: 'en' });
  });

  it('translates from the sender\'s language as before when HashChat cannot find the language', async () => {
    const { enter, backend } = world();
    backend.detects = false;
    const a = enter('ko');
    const b = enter('en');
    a.at(0, 300);
    b.at(5, 300);
    a.socket.say({ t: 'chat', text: '안녕하세요', cid: 'c1' });
    await flush();
    await flush();
    expect(backend.translations.map((call) => [call.sourceLanguage, call.targetLanguages])).toEqual([
      ['auto', ['ko', 'en']],
      ['ko', ['en']],
    ]);
    expect(b.socket.last('chat_tr')?.text).toBe('[en] 안녕하세요');
    expect(a.socket.last('chat_tr')?.text).toBe('[en] 안녕하세요');
    expect(b.socket.last('chat_src')).toBeUndefined();
  });

  it('drops empty messages, cuts long ones and slows a flood down', async () => {
    const { enter } = world();
    const a = enter('ko');
    a.socket.say({ t: 'chat', text: '   ', cid: 'c0' });
    expect(a.socket.last('chat')).toBeUndefined();
    a.socket.say({ t: 'chat', text: '가'.repeat(1000), cid: 'c1' });
    expect([...a.socket.last('chat')!.m.text].length).toBe(280);
    a.socket.say({ t: 'chat', text: 'again', cid: 'c2' });
    expect(a.socket.last('nope')?.code).toBe('rate');
    expect(a.socket.of('chat').length).toBe(1);
  });

  it('shows a gesture to everybody', () => {
    const { enter } = world();
    const a = enter('ko');
    const b = enter('en');
    a.socket.say({ t: 'emote', e: 'heart' });
    expect(b.socket.last('emote')).toEqual({ t: 'emote', id: a.id, e: 'heart' });
    a.socket.say({ t: 'emote', e: 'explode' as never });
    expect(b.socket.of('emote').length).toBe(1);
  });
});

describe("a guest's free AI minutes", () => {
  it('asks a guest to sign in once chat translations used them up, and stops translating for them', async () => {
    const { enter, backend } = world(CHAT_TRANSLATION_COST_SEC * 2);
    const a = enter('ko');
    const b = enter('en');
    a.at(0, 300);
    b.at(5, 300);
    const send = async (text: string, cid: string) => {
      // The flood guard is per second: move the clock by waiting it out through the socket's own timestamp.
      await new Promise((done) => setTimeout(done, 720));
      a.socket.say({ t: 'chat', text, cid });
      await flush();
    };
    await send('하나', 'c1');
    expect(b.socket.last('gate')).toBeUndefined();
    await send('둘', 'c2');
    expect(b.socket.last('gate')).toEqual({ t: 'gate', reason: 'ai_limit' });
    expect(b.socket.last('ai')?.ai).toEqual({ available: true, limitSec: 6, usedSec: 6, exhausted: true });
    await send('셋', 'c3');
    // The message still arrives; its translation does not.
    expect(b.socket.last('chat')?.m.text).toBe('셋');
    expect(b.socket.of('chat_tr').length).toBe(2);
    // The sender still gets their own words' second language (free for them).
    expect(backend.translations.length).toBe(3);
    expect(a.socket.of('chat_tr').length).toBe(3);
    expect(b.socket.of('gate').length).toBe(1);
  });

  it('keeps a remote invitation in one voice room and pauses guest usage independently', async()=>{
    const {enter,instance,settle}=world(60);
    const a=enter('ko'), b=enter('en');
    a.at(0,300);b.at(12,596);await settle();
    a.socket.say({t:'invite',id:b.id});
    expect(b.socket.last('invited')?.id).toBe(a.id);
    b.socket.say({t:'accept',id:a.id});await settle();
    expect(a.socket.last('talk')?.talk?.party).toEqual([a.id,b.id]);
    a.joined();b.joined();
    const room=a.socket.last('talk')?.talk?.room;
    instance.second();
    a.socket.say({t:'interpret',on:false});await flush();
    expect(a.socket.last('ai')?.ai.usedSec).toBe(1);
    b.socket.say({t:'chat',text:'hello'});
    a.at(14,493);await settle();
    for(let i=0;i<6;i++)instance.second();
    a.socket.say({t:'interpret',on:true});await flush();
    expect(a.socket.last('ai')?.ai.usedSec).toBe(1);
    expect(a.socket.last('talk')?.talk?.room).toBe(room);
    instance.second();
    a.socket.say({t:'interpret',on:false});await flush();
    expect(a.socket.last('ai')?.ai.usedSec).toBe(2);
  });
  it('counts a second for every second in an interpreted talk, then switches interpretation off', async () => {
    const { instance, enter, settle, backend } = world(5);
    const a = enter('ko');
    const b = enter('en');
    a.at(0, 300);
    b.at(3, 300);
    await settle();
    // Not connected to the voice room yet: nothing is interpreted, nothing counted.
    instance.second();
    expect(a.socket.last('ai')).toBeUndefined();
    a.joined();
    b.joined();
    for (let second = 0; second < 5; second++) instance.second();
    await flush();
    expect(a.socket.last('gate')).toEqual({ t: 'gate', reason: 'ai_limit' });
    expect(a.socket.last('ai')?.ai.exhausted).toBe(true);
    expect(backend.switches.filter((entry) => !entry.on).length).toBe(2);
    expect(a.socket.last('talk')?.interpret).toBe(false);
    // They stay in the talk and keep hearing each other.
    expect(a.socket.last('talk')?.talk?.members.length).toBe(2);
    for (let second = 0; second < 5; second++) instance.second();
    expect(a.socket.of('gate').length).toBe(1);
  });

  it('comes back with the same count after leaving and entering again', async () => {
    const { enter } = world(CHAT_TRANSLATION_COST_SEC * 10);
    const a = enter('ko');
    const b = enter('en', { sub: 'guest-aaaaaaaa' });
    a.at(0, 300);
    b.at(5, 300);
    a.socket.say({ t: 'chat', text: '안녕', cid: 'c1' });
    await flush();
    b.socket.close();
    const again = enter('en', { sub: 'guest-aaaaaaaa' });
    expect(again.welcome.ai.usedSec).toBe(CHAT_TRANSLATION_COST_SEC);
  });

  it('never counts for a member', async () => {
    const { instance, enter, settle } = world(3);
    const a = enter('ko', { kind: 'member', name: '민지', sub: 'user_12345' });
    const b = enter('en');
    a.at(0, 300);
    b.at(3, 300);
    await settle();
    a.joined();
    b.joined();
    for (let second = 0; second < 10; second++) instance.second();
    expect(a.socket.last('gate')).toBeUndefined();
    expect(b.socket.last('gate')).toBeDefined();
  });
});

describe('the guestbook', () => {
  const board = NOTE_BOARD_BY_PLACE.sejong;

  it('takes a note from somebody at the board and shows it to a later reader in their language', async () => {
    const { enter, backend } = world();
    const writer = enter('ko', { name: '하늘' });
    const reader = enter('en', { name: 'Emma' });
    expect(writer.welcome.notes).toEqual({});
    writer.at(board.x + 3, board.z + 3);
    writer.socket.say({ t: 'note_add', place: 'sejong', text: '  광화문 야경\n최고예요  ' });
    const added = writer.socket.last('note_added')!;
    expect(added.note).toMatchObject({ place: 'sejong', name: '하늘', lang: 'ko', text: '광화문 야경 최고예요', mine: true });
    expect(added.note.tr).toBeUndefined();
    // One a day per place.
    expect(added.canAdd).toBe('place');
    // Everybody's board shows the new count, wherever they stand.
    expect(reader.socket.last('note_count')).toEqual({ t: 'note_count', place: 'sejong', n: 1 });
    await flush();
    await flush();
    // One request puts it into what most readers use.
    expect(backend.translations).toEqual([{ text: '광화문 야경 최고예요', sourceLanguage: 'ko', targetLanguages: ['en', 'ja', 'zh-CN', 'zh-TW'] }]);
    reader.socket.say({ t: 'notes', place: 'sejong' });
    const list = reader.socket.last('notes')!;
    expect(list).toMatchObject({ place: 'sejong', total: 1, canAdd: 'ok' });
    expect(list.notes).toEqual([{ id: added.note.id, place: 'sejong', name: '하늘', lang: 'ko', text: '광화문 야경 최고예요', tr: '[en] 광화문 야경 최고예요', ts: added.note.ts, mine: false }]);
    // Somebody who reads Korean gets it as written.
    const korean = enter('ko');
    expect(korean.welcome.notes).toEqual({ sejong: 1 });
    korean.socket.say({ t: 'notes', place: 'sejong' });
    expect(korean.socket.last('notes')!.notes[0].tr).toBeUndefined();
    expect(backend.translations.length).toBe(1);
  });

  it('puts a note into a less common language when its first reader comes, once, and at no cost to them', async () => {
    const { enter, backend, budget } = world();
    const writer = enter('en');
    writer.at(board.x, board.z + 4);
    writer.socket.say({ t: 'note_add', place: 'sejong', text: 'Worth the long flight' });
    await flush();
    await flush();
    const german = enter('de', { sub: 'guest-german01' });
    german.socket.say({ t: 'notes', place: 'sejong' });
    // The list comes at once, as written; the translation follows.
    expect(german.socket.last('notes')!.notes[0].tr).toBeUndefined();
    await flush();
    await flush();
    const id = german.socket.last('notes')!.notes[0].id;
    expect(german.socket.last('note_tr')).toEqual({ t: 'note_tr', id, text: '[de] Worth the long flight' });
    expect(backend.translations.at(-1)).toEqual({ text: 'Worth the long flight', sourceLanguage: 'en', targetLanguages: ['de'] });
    const asked = backend.translations.length;
    const another = enter('de');
    another.socket.say({ t: 'notes', place: 'sejong' });
    expect(another.socket.last('notes')!.notes[0].tr).toBe('[de] Worth the long flight');
    await flush();
    expect(backend.translations.length).toBe(asked);
    expect(budget.usedSec('guest-german01')).toBe(0);
    expect(german.socket.last('ai')).toBeUndefined();
  });

  it('shows notes as written when HashChat cannot translate', async () => {
    const { enter, backend } = world();
    backend.status = { voice: false, ai: false };
    const writer = enter('ko');
    writer.at(board.x, board.z + 4);
    writer.socket.say({ t: 'note_add', place: 'sejong', text: '다녀갑니다' });
    const reader = enter('en');
    reader.socket.say({ t: 'notes', place: 'sejong' });
    await flush();
    expect(reader.socket.last('notes')!.notes.map((note) => [note.text, note.tr])).toEqual([['다녀갑니다', undefined]]);
    expect(backend.translations).toEqual([]);
  });

  it('refuses a note from across the map, a link, and a second one at the same place', () => {
    const { enter, notes } = world();
    const visitor = enter('en');
    visitor.at(board.x + 60, board.z);
    visitor.socket.say({ t: 'note_add', place: 'sejong', text: 'Hello from far away' });
    expect(visitor.socket.last('note_no')).toEqual({ t: 'note_no', code: 'far' });
    visitor.at(board.x + 2, board.z + 2);
    visitor.socket.say({ t: 'note_add', place: 'sejong', text: 'visit www.example.com' });
    expect(visitor.socket.last('note_no')).toEqual({ t: 'note_no', code: 'link' });
    visitor.socket.say({ t: 'note_add', place: 'nowhere', text: 'Hello there' });
    expect(visitor.socket.last('note_no')).toEqual({ t: 'note_no', code: 'far' });
    visitor.socket.say({ t: 'note_add', place: 'sejong', text: 'Hello there' });
    expect(visitor.socket.of('note_added').length).toBe(1);
    visitor.socket.say({ t: 'note_add', place: 'sejong', text: 'Hello again' });
    expect(visitor.socket.last('note_no')).toEqual({ t: 'note_no', code: 'place' });
    expect(notes.count('sejong')).toBe(1);
  });

  it('lets the writer take a note back and somebody else report it', () => {
    const { enter, notes } = world();
    const writer = enter('en');
    const other = enter('en');
    writer.at(board.x + 2, board.z + 2);
    writer.socket.say({ t: 'note_add', place: 'sejong', text: 'First one here' });
    const id = writer.socket.last('note_added')!.note.id;
    // Somebody else cannot delete it, and the writer cannot report it.
    other.socket.say({ t: 'note_del', id });
    writer.socket.say({ t: 'note_report', id });
    expect(other.socket.last('note_gone')).toBeUndefined();
    expect(writer.socket.last('note_gone')).toBeUndefined();
    // A report takes it off the reporter's list, and only theirs.
    other.socket.say({ t: 'note_report', id });
    expect(other.socket.last('note_gone')).toEqual({ t: 'note_gone', id, place: 'sejong', canAdd: 'ok' });
    other.socket.say({ t: 'notes', place: 'sejong' });
    expect(other.socket.last('notes')!.notes).toEqual([]);
    writer.socket.say({ t: 'notes', place: 'sejong' });
    expect(writer.socket.last('notes')!.notes.map((note) => note.id)).toEqual([id]);
    writer.socket.say({ t: 'note_del', id });
    expect(writer.socket.last('note_gone')).toEqual({ t: 'note_gone', id, place: 'sejong', canAdd: 'place' });
    expect(notes.count('sejong')).toBe(0);
    expect(other.socket.last('note_count')).toEqual({ t: 'note_count', place: 'sejong', n: 0 });
  });
});

describe('a photo together', () => {
  // By the Lights of Gratitude, some 70 m from the nearest guestbook (King Sejong's).
  const here = { x: -14, z: 308 };
  const view = { cam: [-8, 2.4, 308] as [number, number, number], look: [-18, 1.6, 308] as [number, number, number], fov: 52.4 };

  it('counts down for everybody near the photographer, themselves too, and for nobody further off', () => {
    const { enter } = world();
    const a = enter('ko', { name: '하늘' });
    const b = enter('en', { name: 'Emma' });
    const far = enter('ja', { name: 'Yuki' });
    a.at(here.x, here.z);
    b.at(here.x + 2, here.z + 3);
    far.at(here.x + PHOTO_RADIUS + 6, here.z);
    a.socket.say({ t: 'photo', ...view });
    const shot = a.socket.last('photo')!;
    expect(shot).toEqual({ t: 'photo', id: a.id, in: PHOTO_COUNTDOWN_MS, with: [a.id, b.id], place: 'sejong', ...view });
    expect(b.socket.last('photo')).toEqual(shot);
    expect(far.socket.last('photo')).toBeUndefined();
  });

  it('takes one picture at a time from a person, and no view that is not theirs', () => {
    const { enter } = world();
    const a = enter('ko');
    a.at(here.x, here.z);
    a.socket.say({ t: 'photo', ...view });
    a.socket.say({ t: 'photo', ...view });
    expect(a.socket.of('photo').length).toBe(1);
    expect(a.socket.last('nope')).toEqual({ t: 'nope', code: 'rate' });
    const b = enter('en');
    b.at(here.x, here.z);
    b.socket.say({ t: 'photo', ...view, cam: [400, 2, 308] });
    b.socket.say({ t: 'photo', ...view, fov: Number.NaN });
    b.socket.say({ t: 'photo', cam: [1, 2], look: view.look, fov: 50 } as never);
    expect(b.socket.of('photo').length).toBe(0);
  });

  it('lets the people of a picture write in the nearest guestbook from where they stand, marked as a photo note, for ten minutes', () => {
    const { enter } = world();
    const a = enter('ko', { name: '하늘' });
    const b = enter('en', { name: 'Emma' });
    const stranger = enter('ja');
    a.at(here.x, here.z);
    b.at(here.x + 2, here.z + 3);
    stranger.at(here.x + 40, here.z);
    // Too far from the board, and no picture: refused, whatever the page says.
    a.socket.say({ t: 'note_add', place: 'sejong', text: '감사의 빛 앞에서', photo: true });
    expect(a.socket.last('note_no')).toEqual({ t: 'note_no', code: 'far' });
    a.socket.say({ t: 'photo', ...view });
    a.socket.say({ t: 'note_add', place: 'sejong', text: '감사의 빛 앞에서', photo: true });
    expect(a.socket.last('note_added')!.note).toMatchObject({ place: 'sejong', text: '감사의 빛 앞에서', photo: true, mine: true });
    // Only the guestbook nearest to the picture.
    b.socket.say({ t: 'note_add', place: 'gwanghwamun', text: 'From the photo', photo: true });
    expect(b.socket.last('note_no')).toEqual({ t: 'note_no', code: 'far' });
    // Somebody who was not in it has to walk to the board as before.
    stranger.socket.say({ t: 'note_add', place: 'sejong', text: 'こんにちは', photo: true });
    expect(stranger.socket.last('note_no')).toEqual({ t: 'note_no', code: 'far' });
    // The reader sees which notes came with a picture.
    stranger.socket.say({ t: 'notes', place: 'sejong' });
    expect(stranger.socket.last('notes')!.notes.map((note) => note.photo)).toEqual([true]);
    // Ten minutes on, the board is a walk away again.
    const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + PHOTO_NOTE_MS + PHOTO_COUNTDOWN_MS + 1000);
    b.socket.say({ t: 'note_add', place: 'sejong', text: 'A bit late', photo: true });
    clock.mockRestore();
    expect(b.socket.last('note_no')).toEqual({ t: 'note_no', code: 'far' });
    expect(b.socket.of('note_added').length).toBe(0);
  });
});

describe('the gathering spots', () => {
  const spot = SPOTS[0];
  const other = SPOTS[1];

  it('put everybody inside a spot in one voice room, even at opposite ends of it', async () => {
    const { enter, settle, instance } = world();
    const a = enter('ko');
    const b = enter('en');
    const c = enter('ja');
    a.at(spot.x - SPOT_RADIUS + 0.4, spot.z);
    b.at(spot.x + SPOT_RADIUS - 0.4, spot.z);
    await settle();
    const talk = a.socket.last('talk')!.talk!;
    expect(talk.members.sort()).toEqual([a.id, b.id].sort());
    expect(b.socket.last('talk')!.talk!.room).toBe(talk.room);
    expect(a.socket.last('talk')!.grant?.token).toBeTruthy();
    // A third walks in at yet another edge: the same room, nobody reconnects.
    const tokens = a.socket.of('talk').filter((message) => message.grant).length;
    c.at(spot.x, spot.z + SPOT_RADIUS - 0.4);
    await settle();
    expect(c.socket.last('talk')!.talk!.room).toBe(talk.room);
    expect(a.socket.last('talk')!.talk!.members.sort()).toEqual([a.id, b.id, c.id].sort());
    expect(a.socket.of('talk').filter((message) => message.grant).length).toBe(tokens);
    const seen = instance.debug() as { players: Array<{ id: number; spot: string | null }> };
    expect(seen.players.map((player) => player.spot)).toEqual([spot.id, spot.id, spot.id]);
  });

  it('start no talk for somebody alone in a spot, nor with people in another spot', async () => {
    const { enter, settle } = world();
    const a = enter('ko');
    const b = enter('en');
    a.at(spot.x, spot.z + 3);
    b.at(other.x, other.z + 3);
    await settle();
    expect(a.socket.last('talk')).toBeUndefined();
    expect(b.socket.last('talk')).toBeUndefined();
  });

  it('end the talk for whoever walks out, and keep it for the rest', async () => {
    const { enter, settle } = world();
    const a = enter('ko');
    const b = enter('en');
    const c = enter('ja');
    a.at(spot.x - 5, spot.z);
    b.at(spot.x + 5, spot.z);
    c.at(spot.x, spot.z + 5);
    await settle();
    const room = a.socket.last('talk')!.talk!.room;
    c.at(spot.x, spot.z + SPOT_RADIUS + 25);
    await settle();
    expect(c.socket.last('talk')!.talk).toBeNull();
    expect(a.socket.last('talk')!.talk!.room).toBe(room);
    expect(a.socket.last('talk')!.talk!.members.sort()).toEqual([a.id, b.id].sort());
  });

  it('carry chat from one end of a spot to the other, translated, and to a passer-by outside', async () => {
    const { enter, settle } = world();
    const a = enter('ko');
    const b = enter('en');
    const outside = enter('en');
    a.at(spot.x - SPOT_RADIUS + 0.2, spot.z);
    b.at(spot.x + SPOT_RADIUS - 0.2, spot.z);
    // Stepped a little past the ring after sitting inside: still of the spot.
    await settle();
    b.at(spot.x + SPOT_RADIUS + 0.6, spot.z);
    outside.at(spot.x + SPOT_RADIUS + 12, spot.z);
    await settle();
    a.socket.say({ t: 'chat', text: '여기 앉으세요', cid: 'c1' });
    await flush();
    await flush();
    expect(b.socket.last('chat')?.m.text).toBe('여기 앉으세요');
    expect(b.socket.last('chat_tr')?.text).toBe('[en] 여기 앉으세요');
    expect(outside.socket.last('chat')?.m.text).toBe('여기 앉으세요');
  });

  it('show who sits: the sitting state reaches the others', async () => {
    const { instance, enter } = world();
    const a = enter('ko');
    const b = enter('en');
    const seat = spot.seats[0];
    a.socket.say({ t: 'pos', x: seat.x, z: seat.z, r: seat.r, m: 3 });
    instance.tick(0.1);
    const entry = b.socket.last('state')!.p.find((row) => row[0] === a.id)!;
    expect(entry[4]).toBe(3);
    // Anything else is taken for standing.
    a.socket.say({ t: 'pos', x: seat.x, z: seat.z, r: seat.r, m: 9 as never });
    instance.tick(0.1);
    expect(b.socket.last('state')!.p.find((row) => row[0] === a.id)![4]).toBe(0);
  });
});

describe('the guestbook under load', () => {
  it('asks for a language of a note once, however many readers arrive while it is on its way', async () => {
    const { enter, backend } = world();
    const board = NOTE_BOARD_BY_PLACE.sejong;
    const writer = enter('ko');
    writer.at(board.x, board.z + 4);
    writer.socket.say({ t: 'note_add', place: 'sejong', text: '다녀갑니다' });
    // Readers come before the first translation is back: English is already on its way, German is not.
    const english = enter('en');
    const germans = [enter('de'), enter('de')];
    for (const reader of [english, ...germans]) reader.socket.say({ t: 'notes', place: 'sejong' });
    await flush();
    await flush();
    await flush();
    expect(backend.translations.map((call) => call.targetLanguages)).toEqual([['en', 'ja', 'zh-CN', 'zh-TW'], ['de']]);
    expect(english.socket.last('note_tr')?.text).toBe('[en] 다녀갑니다');
    for (const reader of germans) expect(reader.socket.last('note_tr')?.text).toBe('[de] 다녀갑니다');
  });

  it('shows a note as written when the translation fails, and asks again for the next reader', async () => {
    const { enter, backend } = world();
    const board = NOTE_BOARD_BY_PLACE.sejong;
    const translate = backend.translate.bind(backend);
    let broken = true;
    backend.translate = async (request) => {
      if (broken) throw new Error('backend down');
      return translate(request);
    };
    const writer = enter('ko');
    writer.at(board.x, board.z + 4);
    writer.socket.say({ t: 'note_add', place: 'sejong', text: '다녀갑니다' });
    const first = enter('en');
    first.socket.say({ t: 'notes', place: 'sejong' });
    await flush();
    await flush();
    expect(first.socket.last('notes')!.notes[0].text).toBe('다녀갑니다');
    expect(first.socket.last('note_tr')).toBeUndefined();
    broken = false;
    const second = enter('en');
    second.socket.say({ t: 'notes', place: 'sejong' });
    await flush();
    await flush();
    expect(second.socket.last('note_tr')?.text).toBe('[en] 다녀갑니다');
  });
});

describe('reindeer carousel', () => {
  it('assigns exclusive seats, follows the ride, syncs new arrivals and frees seats on exit', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-24T11:00:00Z'));
    openMarket(true);
    try {
      const { enter, instance } = world();
      const riders = Array.from({length:9}, () => enter('ko'));
      const first = riders[0];
      const board = { t:'ride', board:true } as const;
      first.socket.say(board);
      expect(first.socket.last('ride_error')?.reason).toBe('away');
      for (const visitor of riders) {
        visitor.at(CAROUSEL.x+7, CAROUSEL.z);
        visitor.socket.say(board);
      }
      const late = enter('en');
      instance.proximity();
      expect(first.socket.last('talk')?.talk?.members.slice().sort()).toEqual(riders.slice(0,8).map(p=>p.id).sort());
      const seats = late.socket.of('ride');
      expect(seats).toHaveLength(8);
      expect(new Set(seats.map(s => s.slot)).size).toBe(8);
      expect(riders[8].socket.last('ride_error')?.reason).toBe('full');
      first.at(0,0);
      instance.tick(.1);
      const player = instance.players.get(first.id)!;
      const x = player.x;
      expect(Math.hypot(player.x-CAROUSEL.x,player.z-CAROUSEL.z)).toBeCloseTo(3.35);
      vi.setSystemTime(Date.now()+3000);
      instance.tick(.1);
      expect(player.x).not.toBeCloseTo(x);
      first.socket.say({t:'ride',board:false});
      expect(player.x).toBe(CAROUSEL.x+7);
      expect(late.socket.last('ride')?.slot).toBeNull();
      riders[8].socket.say(board);
      expect(instance.players.get(riders[8].id)?.ride).toBeDefined();
      riders[1].socket.close();
      first.socket.say(board);
      expect(player.ride).toBeDefined();
      vi.setSystemTime(new Date('2027-02-01T00:00:00Z'));
      instance.tick(.1);
      expect(player.ride).toBeUndefined();
      first.socket.say(board);
      expect(first.socket.last('ride_error')?.reason).toBe('away');
    } finally {
      openMarket(false);
      vi.useRealTimers();
    }
  });
});

it('shares one pastry at a time, only from the stall',()=>{
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-24T11:00:00Z'));
  try {
    const {enter}=world();
    const a=enter('ko'),b=enter('en');
    const give={t:'pastry_send',id:b.id,cream:true} as const;
    a.at(0,20);
    a.socket.say(give);
    expect(a.socket.last('pastry_result')?.result).toBe('away');
    a.at(-10,406);
    a.socket.say(give);
    expect(b.socket.last('pastry')?.cream).toBe(true);
    vi.advanceTimersByTime(2000);
    a.socket.say(give);
    expect(a.socket.last('pastry_result')?.result).toBe('busy');
    b.socket.say({t:'pastry_take'});
    a.socket.say({...give,cream:false});
    expect(b.socket.of('pastry')).toHaveLength(2);
    expect(b.socket.last('pastry')?.cream).toBe(false);
  } finally {vi.useRealTimers()}
});

describe('Boong-Uh-Pang from hand to hand', () => {
  it('a visitor who got one takes a bite, eats it all and says thanks: the giver hears each, and both find it in their log', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-24T11:00:00Z'));
    try {
      const pastries = new Pastries();
      const { enter } = world(600, { pastries });
      const a = enter('ko', { name: '하늘' });
      const b = enter('en', { name: 'Emma' });
      a.at(-10, 406);
      a.socket.say({ t: 'pastry_send', id: b.id, cream: true });
      const got = b.socket.last('pastry')!;
      expect(got).toMatchObject({ name: '하늘', cream: true });
      expect(got.gid).toBeGreaterThan(0);
      // Only the one who got it replies.
      a.socket.say({ t: 'pastry_reply', gid: got.gid!, reply: 'thanks' });
      expect(a.socket.of('pastry_replied')).toHaveLength(0);
      b.socket.say({ t: 'pastry_reply', gid: got.gid!, reply: 'bite' });
      b.socket.say({ t: 'pastry_reply', gid: got.gid!, reply: 'bite' });
      b.socket.say({ t: 'pastry_reply', gid: got.gid!, reply: 'ate' });
      b.socket.say({ t: 'pastry_reply', gid: got.gid!, reply: 'thanks' });
      expect(a.socket.of('pastry_replied').map((message) => message.reply)).toEqual(['bite', 'ate', 'thanks']);
      expect(a.socket.last('pastry_replied')?.name).toBe('Emma');
      a.socket.say({ t: 'pastry_log' });
      expect(a.socket.last('pastry_log')?.rows).toEqual([expect.objectContaining({ sent: true, name: 'Emma', cream: true, ai: false, replies: ['bite', 'ate', 'thanks'] })]);
      b.socket.say({ t: 'pastry_log' });
      expect(b.socket.last('pastry_log')?.rows).toEqual([expect.objectContaining({ sent: false, name: '하늘', replies: ['bite', 'ate', 'thanks'] })]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('an AI passer-by takes one too: a bite and a thank-you in the giver\'s language, then all of it', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-24T11:00:00Z'));
    try {
      const pastries = new Pastries();
      const { enter, instance } = world(600, { bots: 1, pastries });
      const a = enter('ko', { name: '하늘' });
      const bot = a.welcome.players.find((player) => player.kind === 'bot')!;
      expect(bot).toBeDefined();
      a.at(-10, 406);
      a.socket.say({ t: 'pastry_send', id: bot.id, cream: false });
      expect(a.socket.last('pastry_result')?.result).toBe('sent');
      // Another for them straight after is fine: they never have their hands full.
      vi.advanceTimersByTime(1700);
      a.socket.say({ t: 'pastry_send', id: bot.id, cream: true });
      expect(a.socket.last('pastry_result')?.result).toBe('sent');
      for (let step = 0; step < 100; step++) {
        vi.advanceTimersByTime(100);
        instance.tick(0.1);
      }
      // The two overlap: each is answered in turn.
      expect(a.socket.of('pastry_replied').filter((message) => message.name === bot.name).map((message) => message.reply).sort()).toEqual(['ate', 'ate', 'bite', 'bite', 'thanks', 'thanks']);
      expect(a.socket.of('chat').some((message) => message.m.from === bot.id && /붕어빵|고마워/.test(message.m.text))).toBe(true);
      a.socket.say({ t: 'pastry_log' });
      const rows = a.socket.last('pastry_log')!.rows;
      expect(rows.map((row) => [row.cream, row.ai, row.replies])).toEqual([[true, true, ['bite', 'ate', 'thanks']], [false, true, ['bite', 'ate', 'thanks']]]);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('the busking stage', () => {
  it('the busking stage\'s screen: the stage\'s own K-pop plays shuffled, one after another; a link or a pick from somebody before the stage is on for everybody', () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(5_000_000);
      const { enter, instance } = world();
      const one = enter('ko', { name: '하늘' });
      const two = enter('en', { name: 'Emma' });
      // Nobody has put anything on: the stage's playlist is on, for whoever comes.
      const first = one.socket.last('screen')!;
      expect(first.by).toBe('');
      expect(KPOP_BY_ID[first.video!]?.title).toBe(first.title);
      expect(two.socket.last('screen')).toMatchObject({ video: first.video, by: '' });
      // When it is over (its length and a breath), the next one: a different video.
      vi.setSystemTime(5_000_000 + (KPOP_BY_ID[first.video!].sec + 4) * 1000);
      instance.second();
      const next = two.socket.last('screen')!;
      expect(next.video).not.toBe(first.video);
      expect(next.by).toBe('');
      // Not from elsewhere on the map.
      one.socket.say({ t: 'screen', url: 'https://youtu.be/dQw4w9WgXcQ' });
      expect(two.socket.last('screen')?.video).toBe(next.video);
      one.socket.say({ t: 'pos', x: 0, z: 140, r: 0, m: 0 });
      instance.tick(0.1);
      one.socket.say({ t: 'screen', url: 'https://example.com/watch?v=dQw4w9WgXcQ' });
      expect(two.socket.last('screen')?.video).toBe(next.video);
      one.socket.say({ t: 'screen', url: 'https://youtu.be/dQw4w9WgXcQ' });
      expect(two.socket.last('screen')).toMatchObject({ video: 'dQw4w9WgXcQ', by: '하늘', title: '' });
      const late = enter('ja', { name: 'ハル' });
      expect(late.socket.last('screen')).toMatchObject({ video: 'dQw4w9WgXcQ' });
      // Its length nobody knew: the first page whose player knows tells it, and the screen moves on after it.
      one.socket.say({ t: 'screen_len', video: 'dQw4w9WgXcQ', sec: 212.4 });
      one.socket.say({ t: 'screen_len', video: 'dQw4w9WgXcQ', sec: 9999 });
      vi.advanceTimersByTime(214_000);
      instance.second();
      expect(two.socket.last('screen')?.video).toBe('dQw4w9WgXcQ');
      vi.advanceTimersByTime(2_000);
      instance.second();
      expect(two.socket.last('screen')).toMatchObject({ by: '' });
      // A pick from the list keeps its title; '' skips back to the playlist.
      const pick = KPOP_VIDEOS[7];
      vi.advanceTimersByTime(3_000);
      one.socket.say({ t: 'screen', url: pick.id });
      expect(two.socket.last('screen')).toMatchObject({ video: pick.id, by: '하늘', title: pick.title });
      vi.advanceTimersByTime(3_000);
      one.socket.say({ t: 'screen', url: '' });
      expect(two.socket.last('screen')).toMatchObject({ by: '' });
      expect(two.socket.last('screen')?.video).not.toBe(pick.id);
    } finally {
      vi.useRealTimers();
    }
  });

  it('a whole shuffle of the stage\'s playlist plays every video once before any comes again', () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(9_000_000);
      const { enter, instance } = world();
      const one = enter('ko', { name: '하늘' });
      const seen: string[] = [one.socket.last('screen')!.video!];
      for (let i = 1; i < KPOP_VIDEOS.length; i++) {
        vi.advanceTimersByTime((KPOP_BY_ID[seen[seen.length - 1]].sec + 4) * 1000);
        instance.second();
        seen.push(one.socket.last('screen')!.video!);
      }
      expect(new Set(seen).size).toBe(KPOP_VIDEOS.length);
    } finally {
      vi.useRealTimers();
    }
  });

  it('a YouTube search before the stage: what YouTube finds, kept a while, and its lengths known when one is picked', async () => {
    const pages: string[] = [];
    const page = (q: string) => `<script>var ytInitialData = ${JSON.stringify({ a: [{ videoRenderer: { videoId: 'qqqqqqqqqq1', title: { runs: [{ text: `${q} one` }] }, ownerText: { runs: [{ text: 'Ch' }] }, lengthText: { simpleText: '4:01' }, viewCountText: { simpleText: '2,000,000 views' } } }, { videoRenderer: { videoId: 'qqqqqqqqqq2', title: { runs: [{ text: 'live' }] } } }] })};</script>`;
    const youtube = new YouTube('https://yt.test/results', async (url) => {
      pages.push(url);
      return { ok: true, text: async () => page(new URL(url).searchParams.get('search_query') ?? '') };
    });
    expect(await youtube.search('NewJeans')).toEqual([{ id: 'qqqqqqqqqq1', title: 'NewJeans one', channel: 'Ch', sec: 241, views: 2_000_000 }]);
    expect(await youtube.search(' newjeans ')).toHaveLength(1);
    expect(pages).toHaveLength(1);
    expect(pages[0]).toContain('search_query=NewJeans');
    expect(youtube.known('qqqqqqqqqq1')?.sec).toBe(241);
    const down = new YouTube('https://yt.test/results', async () => ({ ok: false, text: async () => '' }));
    expect(await down.search('x')).toBeNull();
  });
});
