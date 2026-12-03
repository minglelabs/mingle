// One copy of the map ("Seoul 01") and everybody in it: who is where, who
// hears whom, and the chat between people standing near each other.

import type { WebSocket } from 'ws';
import {
  CHAT_MAX,
  CHAT_RADIUS,
  CHAT_TRANSLATION_COST_SEC,
  EMOTES,
  MAX_TALK_GROUP,
  PROTOCOL_VERSION,
  TALK_JOIN_RADIUS,
  TALK_LEAVE_RADIUS,
  languageBase,
  normalizeLanguage,
  sanitizeLook,
  sanitizeName,
  type AvatarLook,
  type ChatMessage,
  type ClientMessage,
  type MoveState,
  type PlayerInfo,
  type PlayerKind,
  type ServerMessage,
  type TalkState,
} from '../shared/protocol.ts';
import { WORLD_BOUNDS, spawnPoint } from '../shared/map.ts';
import type { SeoulTicket } from './ticket.ts';
import type { AiBudget } from './ai-budget.ts';
import type { Backend } from './backend.ts';
import { BotBrain, makeBots } from './bots.ts';
import type { ServerConfig } from './config.ts';
import { TalkGroups } from './proximity.ts';

export type Player = {
  id: number;
  sub: string;
  /** The network address they came from (the daily AI ceiling per address). */
  ip: string;
  kind: PlayerKind;
  vid: string;
  name: string;
  lang: string;
  look: AvatarLook;
  x: number;
  z: number;
  r: number;
  m: MoveState;
  ws: WebSocket | null;
  /** Position changed since the last snapshot. */
  dirty: boolean;
  lastChatAt: number;
  /** The talk's LiveKit room this person holds (or is being sent) a join token for, if any. */
  voiceRoom: string | null;
  /** The talk's LiveKit room this person's interpretation is on in, if any. */
  interpretRoom: string | null;
  /** Counts join-token requests, so an answer that was overtaken is dropped. */
  grantSeq: number;
  voiceState: 'none' | 'joined' | 'failed';
  bot: BotBrain | null;
};

export type InstanceDeps = { config: ServerConfig; backend: Backend; budget: AiBudget };

const round2 = (value: number) => Math.round(value * 100) / 100;
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

export class Instance {
  readonly index: number;
  readonly players = new Map<number, Player>();
  private readonly deps: InstanceDeps;
  private readonly groups: TalkGroups;
  private nextId = 1;
  private chatSeq = 0;
  private tickCount = 0;
  private secondCount = 0;
  /** Fresh per process, so a talk's room name is never reused after a restart. */
  private readonly roomTag = Math.random().toString(36).slice(2, 7);

  constructor(index: number, deps: InstanceDeps) {
    this.index = index;
    this.deps = deps;
    let groupSeq = 0;
    this.groups = new TalkGroups({
      joinRadius: TALK_JOIN_RADIUS,
      leaveRadius: TALK_LEAVE_RADIUS,
      maxSize: MAX_TALK_GROUP,
      newId: () => `${this.roomTag}${(++groupSeq).toString(36)}`,
    });
    for (const bot of makeBots(deps.config.bots, index)) {
      const id = this.nextId++;
      const start = bot.start();
      this.players.set(id, {
        id,
        sub: `bot-${index}-${id}`,
        ip: '',
        kind: 'bot',
        vid: `bot-${index}-${id}`,
        name: bot.name,
        lang: bot.lang,
        look: bot.look,
        x: start.x,
        z: start.z,
        r: 0,
        m: 0,
        ws: null,
        dirty: true,
        lastChatAt: 0,
        voiceRoom: null,
        interpretRoom: null,
        grantSeq: 0,
        voiceState: 'none',
        bot,
      });
    }
  }

  /** People here, not counting the demo bots. */
  get people(): number {
    let count = 0;
    for (const player of this.players.values()) if (player.kind !== 'bot') count++;
    return count;
  }

  private roomName(groupId: string): string {
    // "voice-" is what HashChat's interpreter watches for (mingle-voice-agent/service.ts).
    return `voice-seoul-${this.index}-${groupId}`;
  }

  private info(player: Player): PlayerInfo {
    return {
      id: player.id,
      vid: player.vid,
      name: player.name,
      lang: player.lang,
      kind: player.kind,
      look: player.look,
      x: round2(player.x),
      z: round2(player.z),
      r: round2(player.r),
      m: player.m,
    };
  }

  private send(player: Player, message: ServerMessage): void {
    const ws = player.ws;
    if (!ws || ws.readyState !== ws.OPEN) return;
    // A phone that fell behind gets the next snapshot instead of a backlog.
    if (message.t === 'state' && ws.bufferedAmount > 64 * 1024) return;
    ws.send(JSON.stringify(message));
  }

  private broadcast(message: ServerMessage, except?: Player): void {
    const data = JSON.stringify(message);
    for (const player of this.players.values()) {
      if (player === except || !player.ws || player.ws.readyState !== player.ws.OPEN) continue;
      player.ws.send(data);
    }
  }

  /** A new connection: nothing is shown of them until their hello arrives. */
  accept(ws: WebSocket, ticket: SeoulTicket, ip = ''): void {
    let player: Player | null = null;
    let windowStart = Date.now();
    let windowCount = 0;
    const helloTimer = setTimeout(() => {
      if (!player) ws.close(4000, 'no hello');
    }, 10_000);

    ws.on('message', (raw, isBinary) => {
      if (isBinary) return;
      const now = Date.now();
      if (now - windowStart > 1000) {
        windowStart = now;
        windowCount = 0;
      }
      if (++windowCount > 60) {
        ws.send(JSON.stringify({ t: 'nope', code: 'rate' } satisfies ServerMessage));
        ws.close(4008, 'rate');
        return;
      }
      let message: ClientMessage;
      try {
        message = JSON.parse(String(raw)) as ClientMessage;
      } catch {
        return;
      }
      if (!message || typeof message !== 'object') return;
      if (!player) {
        if (message.t !== 'hello') return;
        if (message.v !== PROTOCOL_VERSION) {
          ws.send(JSON.stringify({ t: 'nope', code: 'version' } satisfies ServerMessage));
          ws.close(4001, 'version');
          return;
        }
        clearTimeout(helloTimer);
        player = this.join(ws, ticket, ip, message);
        return;
      }
      this.onMessage(player, message, now);
    });

    ws.on('close', () => {
      clearTimeout(helloTimer);
      if (!player) return;
      this.players.delete(player.id);
      this.broadcast({ t: 'leave', id: player.id });
      console.log(`[seoul ${this.index}] - ${player.name} (${player.kind}), ${this.people} here`);
    });
    ws.on('error', () => undefined);
  }

  private join(ws: WebSocket, ticket: SeoulTicket, ip: string, hello: Extract<ClientMessage, { t: 'hello' }>): Player {
    const id = this.nextId++;
    const spawn = spawnPoint();
    const fallback = `Guest${100 + Math.floor(Math.random() * 900)}`;
    const player: Player = {
      id,
      sub: ticket.sub,
      ip,
      kind: ticket.kind,
      // One LiveKit identity per connection: the same person in two tabs must not kick themselves.
      vid: `${ticket.sub}~${this.index}.${id}`,
      // A member walks around under their HashChat name; a guest under the one they typed.
      name: ticket.kind === 'member' && ticket.name ? sanitizeName(ticket.name, fallback) : sanitizeName(hello.name, fallback),
      lang: normalizeLanguage(hello.lang),
      look: sanitizeLook(hello.look),
      x: spawn.x,
      z: spawn.z,
      r: spawn.r,
      m: 0,
      ws,
      dirty: true,
      lastChatAt: 0,
      voiceRoom: null,
      interpretRoom: null,
      grantSeq: 0,
      voiceState: 'none',
      bot: null,
    };
    const status = this.deps.backend.current;
    this.send(player, {
      t: 'welcome',
      v: PROTOCOL_VERSION,
      id,
      instance: this.index,
      kind: player.kind,
      name: player.name,
      lang: player.lang,
      spawn,
      players: [...this.players.values()].map((other) => this.info(other)),
      ai: this.deps.budget.state(player.sub, player.kind, status.ai, player.ip),
      voice: status.voice,
    });
    this.players.set(id, player);
    this.broadcast({ t: 'join', p: this.info(player) }, player);
    console.log(`[seoul ${this.index}] + ${player.name} (${player.kind}, ${player.lang}), ${this.people} here`);
    return player;
  }

  private onMessage(player: Player, message: ClientMessage, now: number): void {
    switch (message.t) {
      case 'pos': {
        const x = Number(message.x);
        const z = Number(message.z);
        const r = Number(message.r);
        if (!Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(r)) return;
        player.x = clamp(x, WORLD_BOUNDS.x0, WORLD_BOUNDS.x1);
        player.z = clamp(z, WORLD_BOUNDS.z0, WORLD_BOUNDS.z1);
        player.r = r;
        player.m = message.m === 1 || message.m === 2 ? message.m : 0;
        player.dirty = true;
        return;
      }
      case 'chat':
        this.onChat(player, typeof message.text === 'string' ? message.text : '', typeof message.cid === 'string' ? message.cid.slice(0, 40) : undefined, now);
        return;
      case 'emote':
        if (EMOTES.includes(message.e)) this.broadcast({ t: 'emote', id: player.id, e: message.e });
        return;
      case 'profile': {
        const lang = message.lang === undefined ? player.lang : normalizeLanguage(message.lang, player.lang);
        const languageChanged = lang !== player.lang;
        if (message.name !== undefined && player.kind !== 'member') player.name = sanitizeName(message.name, player.name);
        if (message.look !== undefined) player.look = sanitizeLook(message.look);
        player.lang = lang;
        this.broadcast({ t: 'profile', id: player.id, name: player.name, lang: player.lang, look: player.look });
        const groupId = this.groups.groupIdOf(player.id);
        if (languageChanged && groupId) {
          // The interpreter reads a speaker's language from their join token: issue a new one.
          this.sendTalk(player, true);
          // And the others may need interpretation now, or no longer.
          for (const id of this.groups.membersOf(groupId)) {
            const other = this.players.get(id);
            if (other && other !== player) this.sendTalk(other, false);
          }
        }
        return;
      }
      case 'voice':
        player.voiceState = message.state === 'joined' ? 'joined' : message.state === 'failed' ? 'failed' : 'none';
        return;
      case 'ping':
        this.send(player, { t: 'pong', ts: Number(message.ts) || 0 });
        return;
      default:
        return;
    }
  }

  // ---- chat ----

  private onChat(sender: Player, rawText: string, cid: string | undefined, now: number): void {
    const text = [...rawText.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim()].slice(0, CHAT_MAX).join('');
    if (!text) return;
    if (now - sender.lastChatAt < 700) {
      this.send(sender, { t: 'nope', code: 'rate' });
      return;
    }
    sender.lastChatAt = now;
    this.say(sender, text, cid);
    for (const other of this.players.values()) {
      if (other.bot && this.near(sender, other, CHAT_RADIUS)) other.bot.heard(now);
    }
  }

  private near(a: Player, b: Player, radius: number): boolean {
    return (a.x - b.x) ** 2 + (a.z - b.z) ** 2 <= radius * radius;
  }

  /** A message from somebody to everyone standing near them, then its translations as they arrive. */
  say(sender: Player, text: string, cid?: string): void {
    const message: ChatMessage = {
      id: `${this.index}-${(++this.chatSeq).toString(36)}`,
      from: sender.id,
      name: sender.name,
      lang: sender.lang,
      text,
      ts: Date.now(),
    };
    const readers: Player[] = [];
    for (const other of this.players.values()) {
      if (!other.ws || !this.near(sender, other, CHAT_RADIUS)) continue;
      this.send(other, { t: 'chat', m: message, ...(other === sender && cid ? { cid } : {}) });
      if (other !== sender) readers.push(other);
    }
    const { backend, budget } = this.deps;
    if (!backend.current.ai) return;
    const sourceBase = languageBase(sender.lang);
    const wanting = readers.filter((reader) => languageBase(reader.lang) !== sourceBase && !budget.exhausted(reader.sub, reader.kind, reader.ip));
    const targetLanguages = [...new Set(wanting.map((reader) => reader.lang))];
    if (targetLanguages.length === 0) return;
    void backend.translate({ text, sourceLanguage: sender.lang, targetLanguages }).then((translations) => {
      if (!translations) return;
      for (const reader of wanting) {
        if (!this.players.has(reader.id)) continue;
        const translated = translations[reader.lang] ?? translations[languageBase(reader.lang)];
        if (!translated || translated.trim() === text) continue;
        this.send(reader, { t: 'chat_tr', id: message.id, lang: reader.lang, text: translated });
        // What a demo bot says is free: it is there to show the feature.
        if (sender.kind !== 'bot') this.spend(reader, CHAT_TRANSLATION_COST_SEC, true);
      }
    });
  }

  // ---- AI allowance ----

  /** Takes seconds off a guest's free allowance. `report` tells their page the new count now (a talk reports every few seconds instead). */
  private spend(player: Player, seconds: number, report = false): void {
    if (player.kind !== 'guest') return;
    const { backend, budget } = this.deps;
    const usedUp = budget.add(player.sub, player.kind, seconds, player.ip);
    if (usedUp || report) this.send(player, { t: 'ai', ai: budget.state(player.sub, player.kind, backend.current.ai, player.ip) });
    if (!usedUp) return;
    this.send(player, { t: 'gate', reason: 'ai_limit' });
    const talk = this.talkState(player);
    if (talk && player.interpretRoom === talk.room) this.switchInterpret(player, talk, false);
    else player.interpretRoom = null;
  }

  // ---- timers (driven by index.ts) ----

  /** 10 times a second: move the bots, tell everybody who moved. */
  tick(dtSec: number): void {
    this.tickCount++;
    const now = Date.now();
    for (const player of this.players.values()) {
      if (!player.bot) continue;
      const step = player.bot.step(dtSec, now, player, this.players.values());
      if (step.say) this.say(player, step.say);
      if (step.moved) player.dirty = true;
    }
    const full = this.tickCount % 20 === 0;
    const entries: Array<[number, number, number, number, MoveState]> = [];
    for (const player of this.players.values()) {
      if (!full && !player.dirty) continue;
      entries.push([player.id, round2(player.x), round2(player.z), round2(player.r), player.m]);
    }
    for (const player of this.players.values()) player.dirty = false;
    if (entries.length === 0) return;
    for (const player of this.players.values()) {
      if (!player.ws) continue;
      const others = entries.filter((entry) => entry[0] !== player.id);
      if (others.length) this.send(player, { t: 'state', ts: now, p: others });
    }
  }

  /** A few times a second: who is close enough to whom to talk. */
  proximity(): void {
    const points = [...this.players.values()].filter((player) => player.kind !== 'bot').map((player) => ({ id: player.id, x: player.x, z: player.z }));
    const { moved, touched } = this.groups.update(points);
    const movedSet = new Set(moved);
    for (const id of moved) {
      const player = this.players.get(id);
      if (player) this.sendTalk(player, true);
    }
    for (const groupId of touched) {
      for (const id of this.groups.membersOf(groupId)) {
        const player = this.players.get(id);
        if (player && !movedSet.has(id)) this.sendTalk(player, false);
      }
    }
  }

  private talkState(player: Player): TalkState | null {
    const groupId = this.groups.groupIdOf(player.id);
    return groupId ? { id: groupId, room: this.roomName(groupId), members: this.groups.membersOf(groupId) } : null;
  }

  /**
   * Interpretation is for a talk where people speak different languages. Two
   * people with the same language need none, and use none of a guest's free
   * minutes.
   */
  private wantsInterpret(player: Player, talk: TalkState): boolean {
    const { backend, budget } = this.deps;
    if (!backend.current.ai || budget.exhausted(player.sub, player.kind, player.ip)) return false;
    const base = languageBase(player.lang);
    return talk.members.some((id) => {
      const other = this.players.get(id);
      return !!other && other !== player && languageBase(other.lang) !== base;
    });
  }

  /** Tells a person who their talk is with now; `needGrant` also gets them a join token for its room. */
  private sendTalk(player: Player, needGrant: boolean): void {
    const talk = this.talkState(player);
    this.send(player, { t: 'talk', talk });
    if (!talk) {
      player.voiceRoom = null;
      player.interpretRoom = null;
      player.grantSeq++;
      return;
    }
    const { backend } = this.deps;
    if (!backend.current.voice) return;
    if (!needGrant && player.voiceRoom === talk.room) {
      // Same room, different company: only interpretation may have to change.
      const interpret = this.wantsInterpret(player, talk);
      if (interpret !== (player.interpretRoom === talk.room)) this.switchInterpret(player, talk, interpret);
      return;
    }
    const interpret = this.wantsInterpret(player, talk);
    const seq = ++player.grantSeq;
    player.voiceRoom = talk.room;
    player.interpretRoom = interpret ? talk.room : null;
    void backend.voiceToken({ room: talk.room, identity: player.vid, name: player.name, lang: player.lang, interpret }).then((grant) => {
      if (seq !== player.grantSeq || !this.players.has(player.id)) return;
      const current = this.talkState(player);
      if (!current || current.room !== talk.room) return;
      if (!grant) {
        player.voiceRoom = null;
        player.interpretRoom = null;
        return;
      }
      // Somebody with another language walked up (or left) while the token was on its way: it says the wrong thing now.
      if (this.wantsInterpret(player, current) !== interpret) {
        this.sendTalk(player, true);
        return;
      }
      this.send(player, { t: 'talk', talk: current, grant: { ...grant, room: talk.room, interpret } });
    });
  }

  /** Interpretation on or off for somebody already in their talk's room, without making them join again. */
  private switchInterpret(player: Player, talk: TalkState, on: boolean): void {
    const room = talk.room;
    player.interpretRoom = on ? room : null;
    const seq = player.grantSeq;
    void this.deps.backend.setInterpret({ room, identity: player.vid, on }).then((ok) => {
      if (seq !== player.grantSeq || !this.players.has(player.id)) return;
      const current = this.talkState(player);
      if (!current || current.room !== room) return;
      if (ok) this.send(player, { t: 'talk', talk: current, interpret: on });
      // Not in the room yet (still joining): a new token carries the setting instead. Switching off needs no retry: nothing is charged.
      else if (on) this.sendTalk(player, true);
    });
  }

  /** Once a second: count AI time for guests whose talk is being interpreted. */
  second(): void {
    this.secondCount++;
    const { backend, budget } = this.deps;
    for (const player of this.players.values()) {
      if (player.kind !== 'guest' || !player.interpretRoom) continue;
      if (!this.groups.groupIdOf(player.id)) {
        player.interpretRoom = null;
        continue;
      }
      // Only while they are really in the room: a visitor whose voice did not connect hears no interpretation.
      if (player.voiceState !== 'joined') continue;
      this.spend(player, 1);
      if (player.interpretRoom && this.secondCount % 5 === 0) {
        this.send(player, { t: 'ai', ai: budget.state(player.sub, player.kind, backend.current.ai, player.ip) });
      }
    }
  }

  /** HashChat came up or went down: tell everybody what is on offer now. */
  backendChanged(): void {
    const { backend, budget } = this.deps;
    for (const player of this.players.values()) {
      if (!player.ws) continue;
      this.send(player, { t: 'ai', ai: budget.state(player.sub, player.kind, backend.current.ai, player.ip) });
      if (this.groups.groupIdOf(player.id)) this.sendTalk(player, true);
    }
  }

  /** For /debug and the QA scripts: who is in which talk. */
  debug(): unknown {
    return {
      index: this.index,
      people: this.people,
      players: [...this.players.values()].map((player) => ({
        id: player.id,
        name: player.name,
        kind: player.kind,
        lang: player.lang,
        x: round2(player.x),
        z: round2(player.z),
        talk: this.groups.groupIdOf(player.id),
        interpret: !!player.interpretRoom,
        voice: player.voiceState,
      })),
      talks: this.groups.groupIds().map((groupId) => ({ id: groupId, room: this.roomName(groupId), members: this.groups.membersOf(groupId) })),
    };
  }
}
