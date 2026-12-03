import { EventEmitter } from 'node:events';
import { describe, expect, it } from 'vitest';
import type { WebSocket } from 'ws';
import { CHAT_TRANSLATION_COST_SEC, PROTOCOL_VERSION, type ClientMessage, type ServerMessage } from '../shared/protocol.ts';
import { AiBudget } from './ai-budget.ts';
import type { Backend, BackendStatus } from './backend.ts';
import type { ServerConfig } from './config.ts';
import { Instance } from './instance.ts';
import type { SeoulTicket } from './ticket.ts';

class FakeSocket extends EventEmitter {
  readonly OPEN = 1;
  readyState = 1;
  bufferedAmount = 0;
  sent: ServerMessage[] = [];
  send(data: string): void {
    this.sent.push(JSON.parse(data) as ServerMessage);
  }
  close(): void {
    this.readyState = 3;
    this.emit('close');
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
  tokens: Array<{ room: string; identity: string; lang: string; interpret: boolean }> = [];
  switches: Array<{ room: string; identity: string; on: boolean }> = [];
  translations: Array<{ text: string; sourceLanguage: string; targetLanguages: string[] }> = [];
  /** What the next setInterpret answers (false = "not in the room yet"). */
  switchOk = true;
  get current(): BackendStatus {
    return this.status;
  }
  async voiceToken(request: { room: string; identity: string; name: string; lang: string; interpret: boolean }) {
    this.tokens.push(request);
    return { url: 'ws://livekit.test', token: `token-${this.tokens.length}` };
  }
  async setInterpret(request: { room: string; identity: string; on: boolean }) {
    this.switches.push(request);
    return this.switchOk;
  }
  async translate(request: { text: string; sourceLanguage: string; targetLanguages: string[] }) {
    this.translations.push(request);
    return Object.fromEntries(request.targetLanguages.map((language) => [language, `[${language}] ${request.text}`]));
  }
}

const config = { bots: 0, capacity: 50 } as ServerConfig;
const flush = () => new Promise((done) => setTimeout(done, 0));

function world(limitSec = 600) {
  const backend = new FakeBackend();
  const budget = new AiBudget(limitSec);
  const instance = new Instance(0, { config, backend: backend as unknown as Backend, budget });
  let guests = 0;
  const enter = (lang: string, options: { kind?: SeoulTicket['kind']; name?: string; sub?: string } = {}) => {
    const socket = new FakeSocket();
    const kind = options.kind ?? 'guest';
    const sub = options.sub ?? `${kind}-${String(++guests).padStart(8, '0')}`;
    instance.accept(socket as unknown as WebSocket, { sub, kind, name: kind === 'member' ? (options.name ?? '') : '', exp: 0 }, '');
    socket.say({ t: 'hello', v: PROTOCOL_VERSION, name: options.name ?? `P${guests}`, lang, look: { fur: 0, top: 0, bottom: 0, hat: 0 } });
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
  return { instance, backend, budget, enter, settle };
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

  it('does not interpret a talk between people with the same language, and starts when another language walks up', async () => {
    const { instance, enter, settle, backend, budget } = world();
    const a = enter('ko');
    const b = enter('ko-KR');
    a.at(0, 300);
    b.at(3, 300);
    await settle();
    expect(a.socket.last('talk')?.grant?.interpret).toBe(false);
    expect(backend.tokens.every((token) => !token.interpret)).toBe(true);
    a.joined();
    b.joined();
    for (let second = 0; second < 5; second++) instance.second();
    expect(budget.state('guest-00000001', 'guest', true).usedSec).toBe(0);

    const c = enter('en');
    c.at(1, 303);
    await settle();
    // The newcomer joins with interpretation on; the two already inside are switched on in place.
    expect(c.socket.last('talk')?.grant?.interpret).toBe(true);
    expect(backend.switches.map((entry) => entry.on)).toEqual([true, true]);
    expect(a.socket.last('talk')?.interpret).toBe(true);
    expect(a.socket.of('talk').filter((message) => message.grant).length).toBe(1);
    c.joined();
    for (let second = 0; second < 5; second++) instance.second();
    expect(budget.state('guest-00000001', 'guest', true).usedSec).toBe(5);

    // The English speaker leaves: interpretation goes off again for the two who stay.
    c.socket.close();
    await settle();
    expect(backend.switches.slice(2).map((entry) => entry.on)).toEqual([false, false]);
    expect(a.socket.last('talk')?.interpret).toBe(false);
  });

  it('sends a new token when interpretation could not be switched on in place', async () => {
    const { enter, settle, backend } = world();
    const a = enter('ko');
    const b = enter('ko');
    a.at(0, 300);
    b.at(3, 300);
    await settle();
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
    expect(a.socket.last('talk')?.grant?.interpret).toBe(false);
    b.socket.say({ t: 'profile', lang: 'en' });
    await flush();
    await flush();
    expect(b.socket.last('talk')?.grant?.interpret).toBe(true);
    expect(backend.tokens.at(-1)).toMatchObject({ lang: 'en', interpret: true });
    expect(backend.switches).toEqual([expect.objectContaining({ on: true })]);
    expect(a.socket.last('talk')?.interpret).toBe(true);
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
    expect(far.socket.last('chat')).toBeUndefined();
    // Only the English reader needs a translation; one request covers every reader of a language.
    expect(backend.translations).toEqual([{ text: '안녕하세요', sourceLanguage: 'ko', targetLanguages: ['en'] }]);
    expect(b.socket.last('chat_tr')).toMatchObject({ id: own.m.id, lang: 'en', text: '[en] 안녕하세요' });
    expect(c.socket.last('chat_tr')).toBeUndefined();
    expect(a.socket.last('chat_tr')).toBeUndefined();
    // The reader is told what it cost of their free allowance.
    expect(b.socket.last('ai')?.ai.usedSec).toBe(CHAT_TRANSLATION_COST_SEC);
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
    expect(backend.translations.length).toBe(2);
    expect(b.socket.of('gate').length).toBe(1);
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
