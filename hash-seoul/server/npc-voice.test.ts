import { EventEmitter } from 'node:events';
import { describe, expect, it, vi } from 'vitest';
import type { WebSocket } from 'ws';
import { PROTOCOL_VERSION, type ClientMessage, type ServerMessage } from '../shared/protocol.ts';
import { AiBudget } from './ai-budget.ts';
import type { Backend, BackendStatus } from './backend.ts';
import type { ServerConfig } from './config.ts';
import { Instance } from './instance.ts';
import { Friends } from './friends.ts';
import { Notes } from './notes.ts';

vi.mock('./npc-talk.ts', () => ({ npcLine: async () => 'nice to meet you' }));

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
  tokens: Array<{ room: string; interpret: boolean }> = [];
  spoken: Array<{ text: string; lang: string; voice: string }> = [];
  get current(): BackendStatus {
    return this.status;
  }
  async voiceToken(request: { room: string; interpret: boolean }) {
    this.tokens.push(request);
    return { url: 'ws://livekit.test', token: `token-${this.tokens.length}` };
  }
  async setInterpret() {
    return true;
  }
  async translate() {
    return null;
  }
  async npcSpeech(request: { text: string; lang: string; voice: string }) {
    this.spoken.push(request);
    return { audio: 'UklGRg==', mime: 'audio/wav' };
  }
}

const flush = () => new Promise((done) => setTimeout(done, 0));

function world() {
  const backend = new FakeBackend();
  const budget = new AiBudget(600);
  const instance = new Instance(0, { config: { bots: 1, capacity: 50 } as ServerConfig, backend: backend as unknown as Backend, budget, notes: new Notes(), friends: new Friends() });
  const bot = (instance.debug() as { players: Array<{ id: number; kind: string; x: number; z: number }> }).players.find((player) => player.kind === 'bot')!;
  let guests = 0;
  const enter = (lang: string, mic = true) => {
    const socket = new FakeSocket();
    instance.accept(socket as unknown as WebSocket, { sub: `guest-${String(++guests).padStart(8, '0')}`, kind: 'guest', name: '', exp: 0 }, '');
    socket.say({ t: 'hello', v: PROTOCOL_VERSION, interpret: true, name: `P${guests}`, lang, look: { fur: 0, top: 0, bottom: 0, hat: 0 } });
    if (mic) socket.say({ t: 'mic', on: true });
    const at = (x: number, z: number) => socket.say({ t: 'pos', x, z, r: 0, m: 0 });
    return { socket, id: socket.last('welcome')!.id, at };
  };
  const settle = async () => {
    instance.proximity();
    await flush();
    await flush();
  };
  return { instance, backend, budget, bot, enter, settle };
}

describe('a voice talk with an AI passer-by', () => {
  it('begins for a visitor with their microphone on who stands by one: a room of their own that is interpreted, and a hello aloud', async () => {
    const { backend, bot, enter, settle } = world();
    const ann = enter('en');
    ann.at(bot.x + 1.5, bot.z);
    await settle();
    const talk = ann.socket.last('talk')!;
    expect(talk.talk?.npc).toBe(bot.id);
    expect(talk.talk?.members).toEqual([ann.id, bot.id]);
    expect(talk.talk?.room).toMatch(/^voice-seoul-0-npc\d+$/);
    expect(talk.grant?.interpret).toBe(true);
    expect(backend.tokens.at(-1)).toMatchObject({ room: talk.talk!.room, interpret: true });
    // The passer-by says hello, written and aloud, in the visitor's language.
    const hello = ann.socket.of('chat').find((message) => message.m.from === bot.id)!;
    expect(hello.m.lang).toBe('en');
    expect(backend.spoken).toEqual([{ text: hello.m.text, lang: 'en', voice: expect.any(String) }]);
    expect(ann.socket.last('npc_voice')).toMatchObject({ from: bot.id, mime: 'audio/wav' });
  });

  it('answers what the visitor says aloud, written and aloud', async () => {
    const { backend, bot, enter, settle } = world();
    const ann = enter('en');
    ann.at(bot.x + 1.5, bot.z);
    await settle();
    ann.socket.say({ t: 'npc_say', text: 'where are you from?' });
    await flush();
    await flush();
    expect(ann.socket.of('chat').at(-1)?.m).toMatchObject({ from: bot.id, text: 'nice to meet you', lang: 'en' });
    expect(backend.spoken.at(-1)).toMatchObject({ text: 'nice to meet you', lang: 'en' });
    expect(ann.socket.of('npc_voice')).toHaveLength(2);
  });

  it('is not for a visitor whose microphone is off, and what such a visitor "says" is not answered', async () => {
    const { backend, bot, enter, settle } = world();
    const ann = enter('en', false);
    ann.at(bot.x + 1.5, bot.z);
    await settle();
    expect(ann.socket.last('talk')?.talk ?? null).toBeNull();
    ann.socket.say({ t: 'npc_say', text: 'hello?' });
    await flush();
    expect(backend.spoken).toHaveLength(0);
    // The microphone goes on: now it begins.
    ann.socket.say({ t: 'mic', on: true });
    await settle();
    expect(ann.socket.last('talk')?.talk?.npc).toBe(bot.id);
  });

  it('ends when the visitor walks off, and gives way to a talk with people', async () => {
    const { bot, enter, settle } = world();
    const ann = enter('en');
    ann.at(bot.x + 1.5, bot.z);
    await settle();
    expect(ann.socket.last('talk')?.talk?.npc).toBe(bot.id);
    ann.at(bot.x + 40, bot.z);
    await settle();
    expect(ann.socket.last('talk')?.talk).toBeNull();
    // Walking past begins nothing: only somebody who stands there.
    ann.socket.say({ t: 'pos', x: bot.x + 1.5, z: bot.z, r: 0, m: 1 });
    await settle();
    expect(ann.socket.last('talk')?.talk).toBeNull();
    ann.at(bot.x + 1.5, bot.z);
    await settle();
    expect(ann.socket.last('talk')?.talk?.npc).toBe(bot.id);
    const ben = enter('ko');
    ben.at(bot.x + 2.5, bot.z);
    await settle();
    const talk = ann.socket.last('talk')!.talk!;
    expect(talk.npc).toBeUndefined();
    expect([...talk.members].sort()).toEqual([ann.id, ben.id].sort());
    // And nothing the passer-by would have said aloud reaches them now.
    const before = ann.socket.of('npc_voice').length;
    ann.socket.say({ t: 'npc_say', text: 'still there?' });
    await flush();
    await flush();
    expect(ann.socket.of('npc_voice')).toHaveLength(before);
  });

  it("a guest's free minutes count only while they are really talking with the passer-by", async () => {
    const { instance, budget, bot, enter, settle } = world();
    const ann = enter('en');
    ann.at(bot.x + 1.5, bot.z);
    await settle();
    ann.socket.say({ t: 'voice', state: 'joined', room: ann.socket.last('talk')!.talk!.room });
    // The passer-by only stopped by them: nothing is counted until the visitor says something.
    const before = budget.state('guest-00000001', 'guest', true, '').usedSec;
    for (let second = 0; second < 3; second++) instance.second();
    expect(budget.state('guest-00000001', 'guest', true, '').usedSec).toBe(before);
    ann.socket.say({ t: 'npc_say', text: 'hi there' });
    for (let second = 0; second < 4; second++) instance.second();
    expect(budget.state('guest-00000001', 'guest', true, '').usedSec).toBe(before + 4);
  });
});
