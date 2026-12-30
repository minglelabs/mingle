// One copy of the map ("Seoul 01") and everybody in it: who is where, who
// hears whom, and the chat between people standing near each other.

import { randomBytes } from 'node:crypto';
import type { WebSocket } from 'ws';
import {
  CHAT_MAX,
  CHAT_RADIUS,
  CHAT_TRANSLATION_COST_SEC,
  EMOTES,
  MAX_PARTY,
  PARTY_HOLD_MS,
  MAX_TALK_GROUP,
  NOTE_REACH,
  PHOTO_COUNTDOWN_MS,
  DIVE_HOLD_SEC,
  DIVE_RATE,
  DIVE_SEC,
  PHOTO_EVERY_MS,
  PHOTO_NOTE_MS,
  PHOTO_RADIUS,
  PROTOCOL_VERSION,
  SPOT_TALK_MAX,
  TALK_JOIN_RADIUS,
  TALK_LEAVE_RADIUS,
  companionLanguage,
  languageBase,
  normalizeLanguage,
  sanitizeLook,
  sanitizeName,
  type AvatarLook,
  type ChatMessage,
  type ClientMessage,
  type MoveState,
  type PhotoView,
  type PlaceNote,
  type PlayerInfo,
  type PlayerKind,
  type ServerMessage,
  type TalkState,
  voiceListenLanguage, entryRef, entryVia } from '../shared/protocol.ts';
import { NOTE_BOARD_BY_PLACE, WORLD_BOUNDS, freePointNear, nearestBoard, spawnPoint, spotAt } from '../shared/map.ts';
import type { Weather } from '../shared/seoul.ts';
import type { SeoulTicket } from './ticket.ts';
import type { AiBudget } from './ai-budget.ts';
import type { Backend } from './backend.ts';
import { BotBrain, STOCK_LANGS, makeBots, pastryThanks } from './bots.ts';
import { npcLine } from './npc-talk.ts';
import type { Gift, Pastries } from './pastries.ts';
import { youtubeId } from '../shared/youtube.ts';
import type { ServerConfig } from './config.ts';
import type { Attendance } from './attendance.ts';
import { Activity } from './activity.ts';
import type { Hearts } from './hearts.ts';
import { normalizeCountry } from '../shared/country.ts';
import type { Friends } from './friends.ts';
import type { Notes, StoredNote } from './notes.ts';
import { TalkGroups } from './proximity.ts';

import { BREAD_STALL, BUSKING, CAROUSEL, isFree } from '../shared/map.ts';
import { HORSES, REACH, ridePose } from '../shared/carousel.ts';
import { KPOP_BY_ID, KPOP_VIDEOS } from '../shared/kpop.ts';
import type { YouTube } from './youtube.ts';
import { christmasSeason } from '../shared/seoul.ts';

export type Player = {
  /** Their last YouTube search for the stage's screen (ms). */
  searchedAt?: number;
  /** When their dive out of the sky began (server clock, ms), if they came in diving. */
  diveAt?: number;
  nextGift?: number;
  /** Their code for invitation links. */
  inviteCode?: string;
  hasGift?: boolean;
  ride?: { slot: number; x: number; z: number };
  /** What this visit did, for the operator's report (people only, not the passers-by). */
  activity?: Activity;
  id: number;
  sub: string;
  /** The network address they came from (the daily AI ceiling per address). */
  ip: string;
  kind: PlayerKind;
  vid: string;
  name: string;
  lang: string;
  country?: string;
  look: AvatarLook;
  x: number;
  z: number;
  r: number;
  m: MoveState;
  /** The gathering spot they are in, if any: its people are one talk. */
  spot: string | null;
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
  /** When the last join token was sent (0: none since): how long joining took goes in the log. */
  grantAt: number;
  /** Turned off joining voice talks with whoever is near: in no talk, heard by nobody. */
  translating?:boolean;
  switching?:Promise<void>;
  invitation?:{from:number;until:number};
  lastInvite?:number;
  quiet: boolean;
  /** Their microphone is on (humans; they say so). */
  mic?: boolean;
  /** The AI passer-by (their id) this visitor is in a voice talk with, if any. */
  npc?: number | null;
  /** No new talk with a passer-by before this (the last one went quiet). */
  npcAfter?: number;
  /** Their last spoken line reached a passer-by at this time (one at a time, not too fast). */
  lastNpcSayAt?: number;
  /** The pinned talk ("party") they are in: its people stay one talk however far apart they walk. */
  party: string | null;
  /** When they last pressed the shutter (0: never). */
  lastPhotoAt: number;
  /** The last picture they were in: when, and the guestbook its people may write in from where they stood. */
  photo: { at: number; place: string } | null;
  bot: BotBrain | null;
};

export type InstanceDeps = { youtube?: YouTube; config: ServerConfig; backend: Backend; budget: AiBudget; notes: Notes; weather?: { readonly current: Weather }; hearts?: Hearts; attendance?: Attendance; friends?: Friends; pastries?: Pastries };

/** A new note is put into these at once, in one request: what most readers use. Any other language is made when its first reader comes. */
const NOTE_FIRST_LANGUAGES = ['ko', 'en', 'ja', 'zh-CN', 'zh-TW'];
/** Note translations asked of HashChat at the same time. */
const NOTE_TRANSLATIONS_AT_ONCE = 4;

/** A talk with an AI passer-by: how near the visitor has to stand for it to begin, and how far they may step back. */
const NPC_TALK_JOIN = 3.5;
const NPC_TALK_LEAVE = 8;
/** The passer-by waits this long for a first word, and a visitor they left in silence is not taken up again at once. */
const NPC_TALK_QUIET_MS = 20_000;
const NPC_TALK_AGAIN_MS = 30_000;
const NPC_SPEECH_PER_MIN = 40;
/** A guest's free AI counts in such a talk for this long after each thing they say. */
const NPC_TALK_PAID_MS = 30_000;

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
  /** Note translations on their way, so the same one is not asked for twice. */
  private readonly noteJobs = new Map<string, Promise<void>>();
  private noteJobsRunning = 0;
  private readonly noteJobsWaiting: Array<() => void> = [];
  /** Fresh per process, so a talk's room name is never reused after a restart. */
  private readonly roomTag = Math.random().toString(36).slice(2, 7);
  /** Pinned talks: who is in each, in the order they were pinned. */
  private readonly parties = new Map<string, Set<number>>();
  private partySeq = 0;
  /** Places kept in a party for people whose connection dropped (by who they are), until they are back or the time is up. */
  private readonly seats = new Map<string, { party: string; until: number }>();

  constructor(index: number, deps: InstanceDeps) {
    this.index = index;
    this.deps = deps;
    let groupSeq = 0;
    this.groups = new TalkGroups({
      joinRadius: TALK_JOIN_RADIUS,
      leaveRadius: TALK_LEAVE_RADIUS,
      maxSize: MAX_TALK_GROUP,
      zoneMaxSize: SPOT_TALK_MAX,
      newId: () => `${this.roomTag}${(++groupSeq).toString(36)}`,
      linked: (a, b) => {
        const party = this.players.get(a)?.party;
        return !!party && party === this.players.get(b)?.party;
      },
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
        country: bot.country,
        look: bot.look,
        x: start.x,
        z: start.z,
        r: 0,
        m: 0,
        spot: null,
        ws: null,
        dirty: true,
        lastChatAt: 0,
        lastPhotoAt: 0,
        photo: null,
        voiceRoom: null,
        interpretRoom: null,
        grantSeq: 0,
        voiceState: 'none',
        grantAt: 0,
        quiet: false,
        party: null,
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

  /** When passers-by last spoke aloud (the last minute). */
  private spoken: number[] = [];

  private roomName(groupId: string): string {
    // "voice-" is what HashChat's interpreter watches for (mingle-voice-agent/service.ts).
    return `voice-seoul-${this.index}-${groupId}`;
  }

  private info(player: Player): PlayerInfo {
    return {
      id: player.id,
      ...(player.country ? { country: player.country } : {}),
      vid: player.vid,
      name: player.name,
      lang: player.lang,
      kind: player.kind,
      look: player.look,
      x: round2(player.x),
      z: round2(player.z),
      r: round2(player.r),
      m: player.m,
      ...(player.quiet ? { quiet: true } : {}),
      ...this.air(player),
    };
  }

  /** Whoever is still on the way down out of the sky: everybody diving in at the same time falls together. */
  private air(player: Player): { air?: number } {
    if (player.diveAt === undefined) return {};
    const air = Date.now() - player.diveAt;
    return air >= 0 && air < (DIVE_SEC * 1000) / DIVE_RATE ? { air } : {};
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
    let leave: ((code:number)=>void)|undefined;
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
        const activity = (player.activity = new Activity());
        activity.moved(player.x, player.z);
        leave = this.deps.attendance?.enter(ticket, this.index, { via: entryVia(message.via) ?? (typeof message.join === 'string' || message.near ? 'invite' : null), ref: entryRef(message.ref) }, () => activity.summary());
        return;
      }
      this.onMessage(player, message, now);
    });

    ws.on('close', (code) => {
      leave?.(code);
      clearTimeout(helloTimer);
      if (!player) return;
      // Walked out on purpose (the page says bye): out of the party. Anything else may be a reload: their place is kept.
      if (code === 1000) this.unpin(player);
      else this.holdSeat(player);
      this.players.delete(player.id);
      this.broadcast({ t: 'leave', id: player.id });
      console.log(`[seoul ${this.index}] - (${player.kind}), ${this.people} here`);
    });
    ws.on('error', () => undefined);
  }

  private join(ws: WebSocket, ticket: SeoulTicket, ip: string, hello: Extract<ClientMessage, { t: 'hello' }>): Player {
    const id = this.nextId++;
    // A reloaded page stands where it stood, when that is open ground.
    const at = hello.at;
    const back = !!at && [at.x, at.z, at.r].every((value) => typeof value === 'number' && Number.isFinite(value))
      && at.x > WORLD_BOUNDS.x0 && at.x < WORLD_BOUNDS.x1 && at.z > WORLD_BOUNDS.z0 && at.z < WORLD_BOUNDS.z1 && isFree(at.x, at.z);
    // By invitation: beside whoever invited them (where that person is now; where they stood, should they be gone).
    const host = !back && typeof hello.join === 'string' ? [...this.players.values()].find((other) => other.inviteCode === hello.join && !!other.ws) : undefined;
    const near = host ? { x: host.ride?.x ?? host.x, z: host.ride?.z ?? host.z } : hello.near;
    const beside = !back && !!near && [near.x, near.z].every((value) => typeof value === 'number' && Number.isFinite(value))
      && near.x > WORLD_BOUNDS.x0 && near.x < WORLD_BOUNDS.x1 && near.z > WORLD_BOUNDS.z0 && near.z < WORLD_BOUNDS.z1 ? freePointNear(near.x, near.z, 2.5) : null;
    const spawn = back ? { x: round2(at!.x), z: round2(at!.z), r: round2(at!.r) }
      : beside && isFree(beside.x, beside.z) ? { x: round2(beside.x), z: round2(beside.z), r: round2(Math.atan2(-(near!.x - beside.x), -(near!.z - beside.z))) } : spawnPoint();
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
      country: normalizeCountry(hello.country),
      look: sanitizeLook(hello.look),
      x: spawn.x,
      z: spawn.z,
      r: spawn.r,
      m: 0,
      spot: null,
      ws,
      dirty: true,
      lastChatAt: 0,
      lastPhotoAt: 0,
      photo: null,
      voiceRoom: null,
      interpretRoom: null,
      grantSeq: 0,
      voiceState: 'none',
      grantAt: 0,
      translating:hello.interpret===true,
      quiet: hello.auto === false,
      ...(!back && typeof hello.fall === 'number' && Number.isFinite(hello.fall) ? { diveAt: Date.now() - (Math.max(0, Math.min(DIVE_HOLD_SEC, hello.fall)) * 1000) / DIVE_RATE } : {}),
      party: null,
      bot: null,
      inviteCode: randomBytes(6).toString('base64url'),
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
      invite: player.inviteCode,
      players: [...this.players.values()].map((other) => this.info(other)),
      ai: this.deps.budget.state(player.sub, player.kind, status.ai, player.ip),
      voice: status.voice,
      notes: this.deps.notes.counts(),
      weather: this.deps.weather?.current,
      hearts: this.deps.hearts ? { n: this.deps.hearts.total, given: this.deps.hearts.given(player.sub) } : undefined,
    });
    for (const other of this.players.values()) {
      if (other.ride) this.send(player, { t: 'ride', id: other.id, ts: Date.now(), ...other.ride });
    }
    this.players.set(id, player);
    this.broadcast({ t: 'join', p: this.info(player) }, player);
    console.log(`[seoul ${this.index}] + (${player.kind}), ${this.people} here`);
    this.takeSeat(player);
    // By invitation: friends from now on, and in the party at once.
    if (host) this.deps.friends?.add(host.sub, player.sub);
    this.tellFriends(player, true);
    if (host) this.partyWith(host, player);
    // What is on the stage's screen right now.
    if (this.screenOver(Date.now())) this.playNext(Date.now());
    else this.send(player, this.screenMessage(Date.now()));
    return player;
  }

  private ride(player: Player, board: boolean, now: number): void {
    if (board === !!player.ride) return;
    if (!board && player.ride) {
      const { x, z } = player.ride;
      delete player.ride;
      Object.assign(player, { x, z, m: 0, dirty: true });
      this.broadcast({ t: 'ride', id: player.id, slot: null, ts: now, x, z });
      return;
    }
    const { x, z } = player;
    if (!christmasSeason(now) || Math.hypot(x - CAROUSEL.x, z - CAROUSEL.z) > REACH + .5 || !isFree(x, z)) {
      this.send(player, { t: 'ride_error', reason: 'away' });
      return;
    }
    const occupied = new Set([...this.players.values()].map(p => p.ride?.slot));
    let slot = -1, best = Infinity;
    for (let i = 0; i < HORSES; i++) {
      if (occupied.has(i)) continue;
      const pose = ridePose(i, now);
      const distance = Math.hypot(pose.x - x, pose.z - z);
      if (distance < best) { best = distance; slot = i; }
    }
    if (slot < 0) {
      this.send(player, { t: 'ride_error', reason: 'full' });
      return;
    }
    player.ride = { slot, x, z };
    this.broadcast({ t: 'ride', id: player.id, ts: now, ...player.ride });
  }

  private onMessage(player: Player, message: ClientMessage, now: number): void {
    player.activity?.message(message.t, message.t === 'ride' ? message.board : message.t === 'mic' ? message.on : undefined);
    switch (message.t) {
      case 'ride':
        if (typeof message.board === 'boolean') this.ride(player, message.board, now);
        return;
      case 'pos': {
        if (player.ride) return;
        const x = Number(message.x);
        const z = Number(message.z);
        const r = Number(message.r);
        if (!Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(r)) return;
        player.x = clamp(x, WORLD_BOUNDS.x0, WORLD_BOUNDS.x1);
        player.z = clamp(z, WORLD_BOUNDS.z0, WORLD_BOUNDS.z1);
        player.r = r;
        player.m = message.m === 1 || message.m === 2 || message.m === 3 ? message.m : 0;
        player.dirty = true;
        player.activity?.moved(player.x, player.z);
        return;
      }
      case 'chat':
        this.onChat(player, typeof message.text === 'string' ? message.text : '', typeof message.cid === 'string' ? message.cid.slice(0, 40) : undefined, now);
        return;
      case 'jump':
        this.broadcast({ t: 'jump', id: player.id }, player);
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
        if (message.country !== undefined) player.country = normalizeCountry(message.country);
        this.broadcast({ t: 'profile', id: player.id, name: player.name, lang: player.lang, ...(player.country ? { country: player.country } : {}), look: player.look });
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
      case 'voice': {
        const state = message.state === 'joined' ? 'joined' : message.state === 'failed' ? 'failed' : 'none';
        // Joined or failed, and how long after the token: what to look at when somebody says the voice took long.
        if (state !== 'none' && state !== player.voiceState && player.grantAt) {
          console.log(`[seoul ${this.index}] ${player.name} voice ${state} ${((Date.now() - player.grantAt) / 1000).toFixed(1)}s after the token`);
          player.grantAt = 0;
        }
        player.voiceState = state;
        return;
      }
      case 'mic':
        player.mic = message.on === true;
        return;
      case 'npc_say':
        if (typeof message.text === 'string') this.onNpcSay(player, message.text, now);
        return;
      case 'voice_auto': {
        const quiet = message.on === false;
        if (quiet === player.quiet) return;
        player.quiet = quiet;
        // Out of every talk at once (and out of a pinned one), or back to whoever is near.
        if (quiet) this.unpin(player);
        this.broadcast({ t: 'quiet', id: player.id, quiet });
        this.proximity();
        return;
      }
      case 'pastry_take':
        player.hasGift = false;
        return;
      case 'pastry_send': {
        const friend = this.players.get(message.id);
        const reply = (result: 'sent'|'away'|'busy'|'left') => this.send(player,{t:'pastry_result',result});
        // To a visitor, or to an AI passer-by (who eats it then and there and says thanks).
        if (!friend || (!friend.ws && !friend.bot) || friend === player || typeof message.cream !== 'boolean') return reply('left');
        if (!christmasSeason(now) || Math.hypot(player.x-BREAD_STALL.x,player.z-BREAD_STALL.z)>6.5) return reply('away');
        if ((friend.hasGift && !friend.bot) || now < (player.nextGift ?? 0)) return reply('busy');
        player.nextGift = now + 1600;
        const gift = this.deps.pastries?.give({ sub: player.sub, name: player.name }, { sub: friend.sub, name: friend.name, ai: !!friend.bot }, message.cream);
        if (friend.bot) {
          if (gift) this.botPastries.push({ gift, bot: friend.id, lang: player.lang, at: now });
        } else {
          friend.hasGift = true;
          this.send(friend,{t:'pastry',name:player.name,cream:message.cream,...(gift ? { gid: gift.id } : {})});
        }
        return reply('sent');
      }
      case 'pastry_reply':
        if (Number.isSafeInteger(message.gid)) this.deps.pastries?.reply(message.gid, player.sub, message.reply);
        return;
      case 'pastry_log':
        this.send(player, { t: 'pastry_log', rows: this.deps.pastries?.log(player.sub) ?? [] });
        return;
      case 'heart_page': {
        const h=this.deps.hearts;
        if(h && (message.before===undefined || (Number.isSafeInteger(message.before)&&message.before>0&&message.before<=h.total)))this.send(player,{t:'heart_page',...h.page(message.before)});
        return;
      }
      case 'interpret': {
        player.translating=message.on===true;
        if(this.talkState(player))this.sendTalk(player,false);
        const {budget,backend}=this.deps;
        this.send(player,{t:'ai',ai:budget.state(player.sub,player.kind,backend.current.ai,player.ip)});
        return;
      }
      case 'invite':
      case 'accept': {
        const other=this.players.get(message.id);
        const fail=()=>this.send(player,{t:'party_error'});
        if(!other?.ws||other===player||other.quiet||player.quiet)return fail();
        const host=message.t==='invite'?player:other;
        const guest=host===player?other:player;
        const team=host.party?this.parties.get(host.party):undefined;
        if(guest.party || (team?.size??1)+(host.party?this.seatsOf(host.party):0)>=MAX_PARTY)return fail();
        // Friends need no asking: the invitation is the party.
        if(message.t==='invite'&&this.deps.friends?.are(host.sub,guest.sub))return this.partyWith(host,guest);
        if(message.t==='invite'){
          if(now-(host.lastInvite??-Infinity)<2000)return fail();
          host.lastInvite=now;
          guest.invitation={from:host.id,until:now+30000};
          this.send(guest,{t:'invited',id:host.id});
        }else{
          if(guest.invitation?.from!==host.id||guest.invitation.until<now)return fail();
          guest.invitation=undefined;
          const id=host.party??('p'+(++this.partySeq));
          const members=team??new Set([host.id]);
          members.add(guest.id);
          host.party=guest.party=id;
          this.parties.set(id,members);
          this.afterParty(members);
        }
        return;
      }
      case 'pin':
        this.pin(player);
        return;
      case 'unpin':
        this.unpin(player);
        return;
      case 'notes':
        this.onNotes(player, typeof message.place === 'string' ? message.place : '');
        return;
      case 'note_add':
        this.onNoteAdd(player, typeof message.place === 'string' ? message.place : '', typeof message.text === 'string' ? message.text : '', message.photo === true, now);
        return;
      case 'photo':
        this.onPhoto(player, message, now);
        return;
      case 'note_del':
      case 'note_report': {
        const { notes } = this.deps;
        const id = typeof message.id === 'string' ? message.id : '';
        const note = message.t === 'note_del' ? notes.remove(id, player.sub) : notes.report(id, player.sub);
        if (note) this.send(player, { t: 'note_gone', id: note.id, place: note.place, canAdd: notes.allowance(player.sub, note.place, player.ip) });
        return;
      }
      case 'screen': {
        // Only from before the stage, and not one link after another.
        const now = Date.now();
        if (spotAt(player.x, player.z, player.spot) !== BUSKING.id || now - this.screenSetAt < 3000) return;
        const video = message.url === '' ? null : youtubeId(message.url);
        if (message.url !== '' && !video) return;
        this.screenSetAt = now;
        if (!video) return this.playNext(now);
        const known = KPOP_BY_ID[video] ?? this.deps.youtube?.known(video) ?? null;
        this.screen = { video, at: now, by: player.name, title: known?.title ?? '', sec: known?.sec ?? 0 };
        this.broadcast(this.screenMessage(now));
        return;
      }
      case 'screen_search': {
        const youtube = this.deps.youtube;
        const q = typeof message.q === 'string' ? message.q.replace(/\s+/g, ' ').trim().slice(0, 60) : '';
        const now = Date.now();
        if (!youtube || !q || now - (player.searchedAt ?? 0) < 1500) return;
        player.searchedAt = now;
        void youtube.search(q).then((items) => {
          if (this.players.get(player.id) !== player) return;
          this.send(player, items ? { t: 'screen_found', q, items } : { t: 'screen_found', q, items: [], failed: true });
        });
        return;
      }
      case 'screen_len': {
        // The first page whose player knows the length of what is on tells it; the screen moves on when it is over.
        const screen = this.screen;
        const sec = Math.round(Number(message.sec));
        if (!screen || screen.sec || message.video !== screen.video || !Number.isFinite(sec) || sec < 5 || sec > 4 * 60 * 60) return;
        screen.sec = sec;
        return;
      }
      case 'heart': {
        const hearts = this.deps.hearts;
        if (!hearts) return;
        // Everybody hears of the new count from onChange; the giver also learns theirs is in.
        hearts.give(player.sub, player.ip,message.publish===true?player.name:'');
        this.send(player, { t: 'hearts', n: hearts.total, given: hearts.given(player.sub) });
        return;
      }
      case 'ping':
        this.send(player, { t: 'pong', ts: Number(message.ts) || 0 });
        return;
      default:
        return;
    }
  }

  // ---- the guestbook ----

  /** A note as one reader gets it: in their language when it has been translated, marked when it is their own. */
  private noteFor(note: StoredNote, reader: Player): PlaceNote {
    const foreign = languageBase(note.lang) !== languageBase(reader.lang);
    const translated = foreign ? note.tr[reader.lang] : undefined;
    return {
      id: note.id,
      place: note.place,
      name: note.name,
      lang: note.lang,
      text: note.text,
      ...(translated && translated !== note.text ? { tr: translated } : {}),
      ...(note.photo ? { photo: true } : {}),
      ts: note.ts,
      mine: note.sub === reader.sub,
    };
  }

  private onNotes(player: Player, place: string): void {
    if (!NOTE_BOARD_BY_PLACE[place]) return;
    const { notes, backend } = this.deps;
    const shown = notes.list(place, player.sub);
    this.send(player, { t: 'notes', place, notes: shown.map((note) => this.noteFor(note, player)), total: notes.count(place), canAdd: notes.allowance(player.sub, place, player.ip) });
    if (!backend.current.ai) return;
    // Reading costs a guest nothing: a note is translated once per language and kept, whoever reads it first.
    const lang = player.lang;
    for (const note of shown) {
      if (languageBase(note.lang) === languageBase(lang) || note.tr[lang]) continue;
      void this.translateNote(note, [lang]).then(() => {
        const translated = note.tr[lang];
        if (translated && translated !== note.text && this.players.has(player.id) && player.lang === lang) this.send(player, { t: 'note_tr', id: note.id, text: translated });
      });
    }
  }

  /**
   * The shutter: everybody within PHOTO_RADIUS of the photographer gets the countdown and the view, and
   * takes the picture on their own screen. No picture goes through this server.
   */
  private onPhoto(player: Player, view: PhotoView, now: number): void {
    const numbers = (list: unknown): list is [number, number, number] => Array.isArray(list) && list.length === 3 && list.every((value) => typeof value === 'number' && Number.isFinite(value));
    if (!numbers(view.cam) || !numbers(view.look) || typeof view.fov !== 'number' || !Number.isFinite(view.fov)) return;
    // The camera is the photographer's own view: never far from them.
    if (Math.hypot(view.cam[0] - player.x, view.cam[2] - player.z) > 60 || Math.abs(view.cam[1]) > 200) return;
    if (now - player.lastPhotoAt < PHOTO_EVERY_MS) {
      this.send(player, { t: 'nope', code: 'rate' });
      return;
    }
    player.lastPhotoAt = now;
    const round = (value: number) => Math.round(value * 100) / 100;
    const people = [...this.players.values()].filter((other) => other === player || Math.hypot(other.x - player.x, other.z - player.z) <= PHOTO_RADIUS);
    const place = nearestBoard(player.x, player.z).place;
    const message: ServerMessage = {
      t: 'photo',
      id: player.id,
      in: PHOTO_COUNTDOWN_MS,
      with: people.map((other) => other.id),
      place,
      cam: [round(view.cam[0]), round(view.cam[1]), round(view.cam[2])],
      look: [round(view.look[0]), round(view.look[1]), round(view.look[2])],
      fov: Math.min(100, Math.max(15, round(view.fov))),
      ...(view.wide === true ? { wide: true } : {}),
    };
    for (const other of people) {
      other.photo = { at: now, place };
      this.send(other, message);
    }
    console.log(`[seoul ${this.index}] photo by ${player.name} (${player.kind}) with ${people.length - 1} near ${place}`);
  }

  private onNoteAdd(player: Player, place: string, text: string, afterPhoto = false, now = Date.now()): void {
    const board = NOTE_BOARD_BY_PLACE[place];
    const { notes, backend } = this.deps;
    // The people of a picture write about it where they stand, in the guestbook nearest to it, for a while after.
    const photo = afterPhoto && !!player.photo && player.photo.place === place && now - player.photo.at <= PHOTO_NOTE_MS + PHOTO_COUNTDOWN_MS;
    // Otherwise leaving a note means having walked up to the board (with some slack: the last position may still be on its way here).
    if (!board || (!photo && Math.hypot(player.x - board.x, player.z - board.z) > NOTE_REACH + 4)) {
      this.send(player, { t: 'note_no', code: 'far' });
      return;
    }
    const result = notes.add({ place, sub: player.sub, ip: player.ip, name: player.name, lang: player.lang, text, photo });
    if ('refused' in result) {
      this.send(player, { t: 'note_no', code: result.refused });
      return;
    }
    this.send(player, { t: 'note_added', note: this.noteFor(result.note, player), canAdd: notes.allowance(player.sub, place, player.ip) });
    console.log(`[seoul ${this.index}] note at ${place} by ${player.name} (${player.kind})`);
    if (backend.current.ai) void this.translateNote(result.note, NOTE_FIRST_LANGUAGES);
  }

  /**
   * Fills in a note's translations into the languages it does not have yet:
   * a few requests at a time, and never the same language of a note twice at once.
   */
  private translateNote(note: StoredNote, languages: string[]): Promise<void> {
    const pending: Array<Promise<void>> = [];
    const fresh: string[] = [];
    for (const lang of languages) {
      if (languageBase(lang) === languageBase(note.lang) || note.tr[lang]) continue;
      const running = this.noteJobs.get(`${note.id}:${lang}`);
      if (running) pending.push(running);
      else fresh.push(lang);
    }
    if (fresh.length > 0) {
      const job = (async () => {
        if (this.noteJobsRunning >= NOTE_TRANSLATIONS_AT_ONCE) await new Promise<void>((go) => this.noteJobsWaiting.push(go));
        this.noteJobsRunning++;
        try {
          const reply = await this.deps.backend.translate({ text: note.text, sourceLanguage: note.lang, targetLanguages: fresh });
          if (reply) this.deps.notes.setTranslations(note.id, reply.translations);
        } catch {
          // No translation this time: the note shows as written, and the next reader asks again.
        } finally {
          this.noteJobsRunning--;
          for (const lang of fresh) this.noteJobs.delete(`${note.id}:${lang}`);
          this.noteJobsWaiting.shift()?.();
        }
      })();
      for (const lang of fresh) this.noteJobs.set(`${note.id}:${lang}`, job);
      pending.push(job);
    }
    return Promise.all(pending).then(() => undefined);
  }

  /** Seoul's weather changed: everybody's sky follows. */
  weatherChanged(weather: Weather): void {
    this.broadcast({ t: 'weather', w: weather });
  }

  /** Somebody, in whichever copy of the map, added a heart. */
  heartsChanged(total: number): void {
    this.broadcast({ t: 'hearts', n: total });
  }

  /** A place's guestbook grew or shrank, in whichever copy of the map: every board shows the new count. */
  noteCount(place: string, count: number): void {
    this.broadcast({ t: 'note_count', place, n: count });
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
    this.askPasserBy(sender, text, now);
  }

  /**
   * One AI passer-by answers what was said near them: whoever is already talking with the speaker, else the nearest
   * (five answers to one line would bury it). They stand and face the speaker; the line comes from HashChat (GPT), else stock.
   */
  private askPasserBy(sender: Player, text: string, now: number): void {
    if (sender.kind === 'bot') return;
    let chosen: Player | null = null;
    let best = Infinity;
    for (const other of this.players.values()) {
      if (!other.bot || !this.inChatReach(sender, other)) continue;
      const d2 = (other.x - sender.x) ** 2 + (other.z - sender.z) ** 2;
      const score = other.bot.talkingWith(sender.id, now) ? -1 : d2;
      if (d2 < 9 * 9 && score < best) {
        best = score;
        chosen = other;
      }
    }
    const brain = chosen?.bot;
    if (!chosen || !brain) return;
    const turns = brain.heard(now, sender.id, text);
    if (brain.busy) return;
    brain.busy = true;
    const speaker = chosen;
    const lang = sender.lang;
    // As fast as a person types a few words, never at once.
    const wait = new Promise((resolve) => setTimeout(resolve, 900 + Math.random() * 900));
    void Promise.all([npcLine(this.deps.backend, { name: brain.name, home: brain.home }, lang, turns, now), wait]).then(([line]) => {
      brain.busy = false;
      if (this.players.get(speaker.id) !== speaker) return;
      const answer = line ?? brain.stock(lang);
      brain.said(Date.now(), answer);
      this.say(speaker, answer, undefined, line ? lang : STOCK_LANGS.has(lang) ? lang : 'en');
    });
  }

  private near(a: Player, b: Player, radius: number): boolean {
    return (a.x - b.x) ** 2 + (a.z - b.z) ** 2 <= radius * radius;
  }

  /** Chat reaches the people standing near, and everybody of the gathering spot one is in. */
  private inChatReach(a: Player, b: Player): boolean {
    return (a.spot !== null && a.spot === b.spot) || this.near(a, b, CHAT_RADIUS);
  }

  /** A message from somebody to everyone standing near them, then its translations as they arrive. */
  /** `lang`: the language the text is in, when not the sender's own (an AI passer-by answers in the speaker's). `also`: reaches them wherever they stand. */
  say(sender: Player, text: string, cid?: string, lang?: string, also?: Player): void {
    const said = lang ?? sender.lang;
    const message: ChatMessage = {
      id: `${this.index}-${(++this.chatSeq).toString(36)}`,
      from: sender.id,
      name: sender.name,
      lang: said,
      text,
      ts: Date.now(),
    };
    const readers: Player[] = [];
    for (const other of this.players.values()) {
      if (!other.ws || (sender.bot && other !== also && !this.inChatReach(sender, other))) continue;
      this.send(other, { t: 'chat', m: message, ...(other === sender && cid ? { cid } : {}) });
      // The sender too: they read their own words in a second language as well.
      if(other.translating) readers.push(other);
    }
    const { backend, budget } = this.deps;
    if (!backend.current.ai) return;
    void this.translateChat(sender, message, readers.filter((reader) => !budget.exhausted(reader.sub, reader.kind, reader.ip))).catch((error) => {
      console.warn(`[chat] translation failed: ${error instanceof Error ? error.message : String(error)}`);
    });
  }

  /**
   * A message in a second language for everyone who reads it, the sender too
   * (companionLanguage): the reader's own when it is written in another, and
   * Korean (English for Korean) when it is written in theirs. What it is
   * written in is found from the text, not the sender's setting: somebody with
   * English set may type Korean. One request covers every language needed.
   */
  private async translateChat(sender: Player, message: ChatMessage, readers: Player[]): Promise<void> {
    if (readers.length === 0) return;
    const { backend } = this.deps;
    const text = message.text;
    const said = message.lang;
    const senderBase = languageBase(said);
    const targets = [...new Set([...readers.map((reader) => reader.lang), 'ko', 'en'])];
    let reply = await backend.translate({ text, sourceLanguage: 'auto', targetLanguages: targets });
    let source = reply?.sourceLanguage;
    if (!reply) {
      // An older HashChat refuses 'auto' (or the call failed): from the sender's language.
      const others = targets.filter((lang) => languageBase(lang) !== senderBase);
      if (others.length > 0) reply = await backend.translate({ text, sourceLanguage: said, targetLanguages: others });
      source = said;
    }
    if (!reply) return;
    const src = source ?? said;
    const translations = reply.translations;
    for (const reader of readers) {
      if (!reader.translating || !this.players.has(reader.id)) continue;
      const lang = companionLanguage(src, reader.lang);
      const translated = translations[lang] ?? translations[languageBase(lang)];
      if (translated && translated.trim() !== text) {
        this.send(reader, { t: 'chat_tr', id: message.id, lang, text: translated, src });
        // Readers pay; the sender's own second language is free, and so is what a demo bot says (it shows the feature).
        if (sender.kind !== 'bot' && reader !== sender) this.spend(reader, CHAT_TRANSLATION_COST_SEC, true);
      } else if (languageBase(src) !== senderBase) {
        // No second language for them: pages that took it for the sender's language correct the line, and stop waiting.
        this.send(reader, { t: 'chat_src', id: message.id, lang: src });
      }
    }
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

  /**
   * What the busking stage's screen shows, in this copy of the map: what somebody put on, else the stage's own
   * K-pop, shuffled, one after another. `sec` 0: the length is not known yet (a page's player tells it).
   */
  private screen: { video: string; at: number; by: string; title: string; sec: number } | null = null;
  private screenSetAt = 0;
  private playlist: string[] = [];

  /** The next of the stage's own videos (a fresh shuffle once all have been on). */
  private playNext(now: number): void {
    if (!this.playlist.length) {
      this.playlist = KPOP_VIDEOS.map((video) => video.id);
      for (let i = this.playlist.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [this.playlist[i], this.playlist[j]] = [this.playlist[j], this.playlist[i]];
      }
      // Not the same one twice in a row across shuffles.
      if (this.playlist.length > 1 && this.playlist[this.playlist.length - 1] === this.screen?.video) this.playlist.unshift(this.playlist.pop()!);
    }
    const video = KPOP_BY_ID[this.playlist.pop()!];
    this.screen = { video: video.id, at: now, by: '', title: video.title, sec: video.sec };
    this.broadcast(this.screenMessage(now));
  }

  /** Over (its length and a breath), or nothing on: the stage's playlist goes on. A length nobody told: 8 minutes. */
  private screenOver(now: number): boolean {
    const screen = this.screen;
    if (!screen) return true;
    return now - screen.at > ((screen.sec || 8 * 60) + 3) * 1000;
  }

  private screenMessage(now: number): ServerMessage {
    return this.screen
      ? { t: 'screen', video: this.screen.video, ago: now - this.screen.at, by: this.screen.by, title: this.screen.title }
      : { t: 'screen', video: null, ago: 0, by: '', title: '' };
  }

  /** Pastries given to AI passers-by: a bite after a moment, then all of it, and thanks (in the giver's language). */
  private botPastries: Array<{ gift: Gift; bot: number; lang: string; at: number }> = [];

  private feedBots(now: number): void {
    if (!this.botPastries.length) return;
    this.botPastries = this.botPastries.filter((pending) => {
      const after = now - pending.at;
      const done = pending.gift.replies;
      const answer = (reply: 'bite' | 'ate' | 'thanks') => this.deps.pastries?.reply(pending.gift.id, pending.gift.to.sub, reply);
      if (after >= 2500 && !done.includes('bite')) {
        answer('bite');
        const bot = this.players.get(pending.bot);
        const giver = [...this.players.values()].find((other) => other.kind !== 'bot' && other.sub === pending.gift.from.sub);
        if (bot) this.say(bot, pastryThanks(pending.lang), undefined, STOCK_LANGS.has(pending.lang) ? pending.lang : 'en', giver);
      }
      if (after >= 6000 && !done.includes('ate')) answer('ate');
      if (after >= 7500 && !done.includes('thanks')) answer('thanks');
      return !done.includes('thanks') && after < 60_000;
    });
  }

  /** A pastry this copy's visitor gave was replied to (from any copy of the map). */
  pastryReplied(gift: Gift, reply: 'bite' | 'ate' | 'thanks'): void {
    for (const player of this.players.values()) {
      if (player.kind !== 'bot' && player.ws && player.sub === gift.from.sub) this.send(player, { t: 'pastry_replied', name: gift.to.name, reply });
    }
  }

  /** 10 times a second: move the bots, tell everybody who moved. */
  tick(dtSec: number): void {
    this.tickCount++;
    const now = Date.now();
    this.feedBots(now);
    for (const player of this.players.values()) {
      if (player.ride) {
        if (!christmasSeason(now)) this.ride(player, false, now);
        else {
          const { x, z, r, m } = ridePose(player.ride.slot, now);
          Object.assign(player, { x, z, r, m, dirty: true });
        }
      }
      if (!player.bot) continue;
      const step = player.bot.step(dtSec, now, player, this.players.values());
      if (step.say) this.say(player, step.say.text, undefined, step.say.lang);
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
    const points = [];
    for (const player of this.players.values()) {
      if (player.kind === 'bot') continue;
      player.spot = spotAt(player.x, player.z, player.spot);
      // A quiet visitor still shares a spot's chat, but is in no voice talk at all.
      if (player.quiet) continue;
      points.push({ id: player.id, x: player.x, z: player.z, zone: player.ride ? 'carousel' : player.spot });
    }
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
    this.npcTalks(movedSet);
  }

  /**
   * A visitor with their microphone on who stands by an AI passer-by, and is in no talk with people, is in a voice
   * talk with that passer-by: the passer-by stops, turns to them and says hello aloud. It is over when they walk
   * off, when people come near (their talk wins), or when nothing has been said for a while.
   */
  private npcTalks(moved: Set<number>): void {
    const now = Date.now();
    const { backend, budget } = this.deps;
    const taken = new Set<number>();
    for (const player of this.players.values()) if (player.npc) taken.add(player.npc);
    for (const player of this.players.values()) {
      if (player.kind === 'bot') continue;
      const before = player.npc ?? null;
      const grouped = !!this.groups.groupIdOf(player.id);
      const can = !grouped && !player.quiet && player.mic === true && !player.ride && player.translating === true
        && backend.current.voice && backend.current.ai && !budget.exhausted(player.sub, player.kind, player.ip);
      let next: number | null = null;
      if (can && before) {
        const bot = this.players.get(before);
        if (bot?.bot?.talkingWith(player.id, now) && this.near(player, bot, NPC_TALK_LEAVE)) next = before;
        else if (bot && this.near(player, bot, NPC_TALK_LEAVE)) player.npcAfter = now + NPC_TALK_AGAIN_MS;
      } else if (can && player.m === 0 && now >= (player.npcAfter ?? 0)) {
        // Only somebody who stands there: walking past a passer-by begins nothing.
        let best = NPC_TALK_JOIN * NPC_TALK_JOIN;
        for (const other of this.players.values()) {
          if (!other.bot || taken.has(other.id)) continue;
          const d2 = (other.x - player.x) ** 2 + (other.z - player.z) ** 2;
          if (d2 <= best && (other.bot.talkingWith(player.id, now) || other.bot.free(now))) {
            best = d2;
            next = other.id;
          }
        }
      }
      if (next === before) continue;
      if (before) taken.delete(before);
      player.npc = next;
      // With people now: their talk was sent already.
      if (grouped) continue;
      if (next) {
        taken.add(next);
        const bot = this.players.get(next)!;
        const fresh = !bot.bot!.talkingWith(player.id, now);
        bot.bot!.attend(now, player.id, NPC_TALK_QUIET_MS);
        this.sendTalk(player, true);
        if (fresh) {
          const hello = bot.bot!.hello(player.lang);
          this.say(bot, hello.text, undefined, hello.lang);
          this.speak(player, bot, hello.text, hello.lang);
        }
      } else if (!moved.has(player.id)) this.sendTalk(player, false);
    }
  }

  /** What the visitor said aloud to the passer-by of their talk: the passer-by answers, in writing and aloud. */
  private onNpcSay(sender: Player, rawText: string, now: number): void {
    const bot = sender.npc ? this.players.get(sender.npc) : undefined;
    const brain = bot?.bot;
    if (!bot || !brain) return;
    const text = [...rawText.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim()].slice(0, CHAT_MAX).join('');
    if (!text || now - (sender.lastNpcSayAt ?? 0) < 700) return;
    sender.lastNpcSayAt = now;
    const turns = brain.heard(now, sender.id, text);
    if (brain.busy) return;
    brain.busy = true;
    const lang = sender.lang;
    void npcLine(this.deps.backend, { name: brain.name, home: brain.home }, lang, turns, now).then((line) => {
      brain.busy = false;
      if (this.players.get(bot.id) !== bot) return;
      const answer = line ?? brain.stock(lang);
      const said = line ? lang : STOCK_LANGS.has(lang) ? lang : 'en';
      brain.said(Date.now(), answer);
      this.say(bot, answer, undefined, said);
      if (this.players.get(sender.id) === sender && sender.npc === bot.id) this.speak(sender, bot, answer, said);
    });
  }

  /** A passer-by's line aloud, for the visitor in a talk with them (not more than NPC_SPEECH_PER_MIN a minute in this copy of the map). */
  private speak(listener: Player, bot: Player, text: string, lang: string): void {
    const brain = bot.bot;
    if (!brain) return;
    const now = Date.now();
    this.spoken = this.spoken.filter((at) => now - at < 60_000);
    if (this.spoken.length >= NPC_SPEECH_PER_MIN) return;
    this.spoken.push(now);
    void this.deps.backend.npcSpeech({ text, lang, voice: brain.voice }).then((clip) => {
      if (!clip || this.players.get(listener.id) !== listener || listener.npc !== bot.id) return;
      this.send(listener, { t: 'npc_voice', from: bot.id, mime: clip.mime, audio: clip.audio });
    });
  }

  private talkState(player: Player): TalkState | null {
    const groupId = this.groups.groupIdOf(player.id);
    if (!groupId) {
      // Nobody near but an AI passer-by they talk with aloud: a talk of their own, which the interpreter listens to.
      if (!player.npc) return null;
      const id = `npc${player.id}`;
      return { id, room: this.roomName(id), members: [player.id, player.npc], npc: player.npc };
    }
    const party = player.party ? this.parties.get(player.party) : undefined;
    return { id: groupId, room: this.roomName(groupId), members: this.groups.membersOf(groupId), ...(party ? { party: [...party] } : {}) };
  }

  /**
   * Pins the talk this person is in: its people (and any pinned talk one of
   * them is already in) become one party, up to MAX_PARTY, who stay one talk
   * however far apart they walk. Anybody in it can leave it on their own.
   */
  private pin(player: Player): void {
    const groupId = this.groups.groupIdOf(player.id);
    if (player.quiet || !groupId) return;
    const ids = [player.id];
    const take = (id: number) => {
      const other = this.players.get(id);
      if (other && !other.quiet && other.kind !== 'bot' && !ids.includes(id)) ids.push(id);
    };
    if (player.party) for (const id of this.parties.get(player.party) ?? []) take(id);
    const members = this.groups.membersOf(groupId);
    for (const id of members) take(id);
    for (const id of members) {
      const party = this.players.get(id)?.party;
      if (party) for (const other of this.parties.get(party) ?? []) take(other);
    }
    if (ids.length < 2) return;
    const affected = new Set<number>(ids);
    for (const id of ids) {
      const party = this.players.get(id)!.party;
      if (!party) continue;
      for (const other of this.parties.get(party) ?? []) affected.add(other);
      this.parties.delete(party);
    }
    for (const id of affected) this.players.get(id)!.party = null;
    const partyId = `p${++this.partySeq}`;
    const kept = ids.slice(0, MAX_PARTY);
    this.parties.set(partyId, new Set(kept));
    for (const id of kept) this.players.get(id)!.party = partyId;
    this.afterParty(affected);
  }

  /** Leaves the pinned talk: one person left alone in it ends it. */
  private unpin(player: Player): void {
    const partyId = player.party;
    if (!partyId) return;
    player.party = null;
    const party = this.parties.get(partyId);
    const affected = new Set<number>([player.id]);
    if (party) {
      party.delete(player.id);
      for (const id of party) affected.add(id);
      if (party.size + this.seatsOf(partyId) < 2) {
        for (const id of party) {
          const other = this.players.get(id);
          if (other) other.party = null;
        }
        this.parties.delete(partyId);
      }
    }
    this.afterParty(affected);
  }

  /** Tells a person who of the people here are their friends; `others`: and those friends that this one is here. */
  private tellFriends(player: Player, others = false): void {
    const friends = this.deps.friends;
    if (!friends) return;
    const here = [...this.players.values()].filter((other) => other !== player && other.kind !== 'bot' && friends.are(player.sub, other.sub));
    if (here.length) this.send(player, { t: 'friends', ids: here.map((other) => other.id) });
    if (others) for (const other of here) this.tellFriends(other);
  }

  /** Somebody walked in by `host`'s invitation link: they are in the host's party at once (the link is the asking and the yes). */
  private partyWith(host: Player, guest: Player): void {
    if (host === guest || host.quiet || guest.quiet || guest.party || !this.players.has(host.id)) return;
    const team = host.party ? this.parties.get(host.party) : undefined;
    if ((team?.size ?? 1) + (host.party ? this.seatsOf(host.party) : 0) >= MAX_PARTY) return;
    const id = host.party ?? `p${++this.partySeq}`;
    const members = team ?? new Set([host.id]);
    members.add(guest.id);
    host.party = guest.party = id;
    this.parties.set(id, members);
    this.afterParty(members);
  }

  /** Who is in which party (by who they are), for carrying the parties over a restart of the server. */
  partyRoll(): Array<{ sub: string; party: string }> {
    const roll: Array<{ sub: string; party: string }> = [];
    for (const player of this.players.values()) if (player.party && player.kind !== 'bot') roll.push({ sub: player.sub, party: player.party });
    for (const [sub, seat] of this.seats) if (seat.until >= Date.now()) roll.push({ sub, party: seat.party });
    return roll;
  }

  /** After a restart: the parties of before wait for their people, as for anybody whose connection dropped. */
  keepParties(roll: Array<{ sub: string; party: string }>): void {
    const until = Date.now() + PARTY_HOLD_MS;
    for (const entry of roll) {
      if (typeof entry?.sub !== 'string' || typeof entry.party !== 'string') continue;
      // A name of its own, so a party made after the restart never shares one.
      const party = `r${entry.party}`;
      if (!this.parties.has(party)) this.parties.set(party, new Set());
      this.seats.set(entry.sub, { party, until });
    }
  }

  private seatsOf(partyId: string): number {
    let count = 0;
    for (const seat of this.seats.values()) if (seat.party === partyId) count++;
    return count;
  }

  /** The connection of somebody in a party dropped: their place is kept for a while, so a reload does not end the party. */
  private holdSeat(player: Player): void {
    const partyId = player.party;
    const party = partyId ? this.parties.get(partyId) : undefined;
    if (!partyId || !party) return;
    player.party = null;
    party.delete(player.id);
    // Nobody left to wait: the party ends (unless others of it dropped too, as when a tunnel blinks).
    if (!party.size && !this.seatsOf(partyId)) {
      this.parties.delete(partyId);
      return;
    }
    this.seats.set(player.sub, { party: partyId, until: Date.now() + PARTY_HOLD_MS });
    this.players.delete(player.id);
    this.afterParty(party);
  }

  /** Back within the time: into the party again, wherever they stand. */
  private takeSeat(player: Player): void {
    const seat = this.seats.get(player.sub);
    if (!seat) return;
    this.seats.delete(player.sub);
    const party = this.parties.get(seat.party);
    if (!party || seat.until < Date.now() || player.quiet || party.size >= MAX_PARTY) return this.dropParty(seat.party);
    party.add(player.id);
    player.party = seat.party;
    this.afterParty(party);
  }

  /** A kept place is gone: a party of one with nobody to wait for ends. */
  private dropParty(partyId: string): void {
    const party = this.parties.get(partyId);
    if (!party || party.size + this.seatsOf(partyId) >= 2) return;
    for (const id of party) {
      const other = this.players.get(id);
      if (other) other.party = null;
    }
    this.parties.delete(partyId);
    this.afterParty(party);
  }

  /** Who is in which talk may change with a party, and everybody it touched gets their new state. */
  private afterParty(affected: Set<number>): void {
    this.proximity();
    for (const id of affected) {
      const player = this.players.get(id);
      if (player && this.groups.groupIdOf(id)) this.sendTalk(player, false);
    }
  }

  /**
   * Interpretation is for a talk where people speak different languages. Two
   * people with the same language need none, and use none of a guest's free
   * minutes.
   */
  private wantsInterpret(player: Player, talk: TalkState): boolean {
    const { backend, budget } = this.deps;
    if (!player.translating || !backend.current.ai || budget.exhausted(player.sub, player.kind, player.ip)) return false;
    // Every line gets a second language, even in a talk of one language (Korean gets English, the rest Korean).
    return talk.members.some((id) => id !== player.id && this.players.has(id));
  }

  /** Tells a person who their talk is with now; `needGrant` also gets them a join token for its room. */
  private sendTalk(player: Player, needGrant: boolean): void {
    const talk = this.talkState(player);
    // Alone while their party waits for somebody who dropped: not the end of the party.
    this.send(player, { t: 'talk', talk, ...(!talk && player.party ? { held: true } : {}) });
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
    void backend.voiceToken({ room: talk.room, identity: player.vid, name: player.name, lang: player.lang, listenLang: voiceListenLanguage(player.lang), interpret }).then((grant) => {
      if (seq !== player.grantSeq || !this.players.has(player.id)) return;
      const current = this.talkState(player);
      if (!current || current.room !== talk.room) return;
      if (!grant) {
        console.warn(`[seoul ${this.index}] no voice token for ${player.name}`);
        player.voiceRoom = null;
        player.interpretRoom = null;
        return;
      }
      // Somebody with another language walked up (or left) while the token was on its way: it says the wrong thing now.
      if (this.wantsInterpret(player, current) !== interpret) {
        this.sendTalk(player, true);
        return;
      }
      player.grantAt = Date.now();
      this.send(player, { t: 'talk', talk: current, grant: { ...grant, room: talk.room, interpret } });
    });
  }

  /** Interpretation on or off for somebody already in their talk's room, without making them join again. */
  private switchInterpret(player: Player, talk: TalkState, on: boolean): void {
    const room = talk.room;
    player.interpretRoom = on ? room : null;
    const seq = player.grantSeq;
    const apply=async()=>{
      if(seq!==player.grantSeq||this.talkState(player)?.room!==room)return;
      const ok=await this.deps.backend.setInterpret({ room, identity: player.vid, on }).catch(()=>false);
      if (seq !== player.grantSeq || !this.players.has(player.id)) return;
      const current = this.talkState(player);
      if (!current || current.room !== room) return;
      if (ok) this.send(player, { t: 'talk', talk: current, interpret: on });
      // Not in the room yet (still joining): a new token carries the setting instead. Switching off needs no retry: nothing is charged.
      else this.sendTalk(player, true);
    };
    player.switching=player.switching?player.switching.then(apply,apply):apply();
  }

  /** Once a second: count AI time for guests whose talk is being interpreted. */
  second(): void {
    this.secondCount++;
    const now = Date.now();
    if (this.screenOver(now)) this.playNext(now);
    for (const [sub, seat] of this.seats) {
      if (seat.until >= now) continue;
      this.seats.delete(sub);
      this.dropParty(seat.party);
    }
    const { backend, budget } = this.deps;
    for (const player of this.players.values()) {
      if (!player.translating || player.kind !== 'guest' || !player.interpretRoom) continue;
      if (!this.groups.groupIdOf(player.id) && !player.npc) {
        player.interpretRoom = null;
        continue;
      }
      // Only while they are really in the room: a visitor whose voice did not connect hears no interpretation.
      if (player.voiceState !== 'joined') continue;
      // With an AI passer-by: only while the visitor is really talking (a passer-by who stopped by them costs nothing).
      if (player.npc && !this.groups.groupIdOf(player.id) && now - (player.lastNpcSayAt ?? 0) > NPC_TALK_PAID_MS) continue;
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
      if (this.groups.groupIdOf(player.id) || player.npc) this.sendTalk(player, true);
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
        m: player.m,
        spot: player.spot,
        talk: this.groups.groupIdOf(player.id),
        interpret: !!player.interpretRoom,
        voice: player.voiceState,
      })),
      talks: this.groups.groupIds().map((groupId) => ({ id: groupId, room: this.roomName(groupId), members: this.groups.membersOf(groupId) })),
    };
  }
}
