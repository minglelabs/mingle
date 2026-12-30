// The AI passers-by (SEOUL_BOTS=n, off by default): each has a name and a home
// country, strolls all over the square on their own, says hello in a few words to
// whoever comes close, and stops and faces whoever talks to them. What they answer
// comes from GPT-6 Luna through HashChat (server/npc-talk.ts), else from a few stock lines.
// Everything they say is as short as a real stranger's text (the owner: "ㅎㅇ, 안녕,
// 난 '홍길동'이야, 어디서왔어? 이정도"). A visitor with their microphone on who stands by one is in a voice talk with them (instance.ts): what the visitor says aloud is answered aloud.

import { WALK_SPEED, type AvatarLook, type MoveState } from '../shared/protocol.ts';
import { freePointNear, mulberry32, resolveMove } from '../shared/map.ts';
import type { NpcTurn } from './npc-talk.ts';

/** `voice`: the Gemini voice they speak with in a voice talk. */
type Persona = { name: string; lang: string; country: string; home: string; voice: string; look: AvatarLook };

const PERSONAS: Persona[] = [
  { name: 'Yuki', lang: 'ja', country: 'JP', home: 'Osaka, Japan', voice: 'Leda', look: { fur: 1, top: 2, bottom: 5, hat: 3 } },
  { name: 'Emma', lang: 'en', country: 'US', home: 'Seattle, USA', voice: 'Aoede', look: { fur: 0, top: 4, bottom: 1, hat: 0 } },
  { name: 'Carlos', lang: 'es', country: 'MX', home: 'Mexico City, Mexico', voice: 'Puck', look: { fur: 3, top: 0, bottom: 3, hat: 1 } },
  { name: '小明', lang: 'zh-CN', country: 'CN', home: 'Chengdu, China', voice: 'Fenrir', look: { fur: 2, top: 6, bottom: 2, hat: 4 } },
  { name: '민지', lang: 'ko', country: 'KR', home: 'Seoul, Korea', voice: 'Kore', look: { fur: 4, top: 1, bottom: 6, hat: 2 } },
  { name: 'Linh', lang: 'vi', country: 'VN', home: 'Da Nang, Vietnam', voice: 'Leda', look: { fur: 5, top: 3, bottom: 4, hat: 3 } },
  { name: 'Léa', lang: 'fr', country: 'FR', home: 'Lyon, France', voice: 'Aoede', look: { fur: 0, top: 5, bottom: 2, hat: 1 } },
  { name: '준호', lang: 'ko', country: 'KR', home: 'Busan, Korea', voice: 'Orus', look: { fur: 2, top: 3, bottom: 0, hat: 0 } },
  { name: 'Aiko', lang: 'ja', country: 'JP', home: 'Fukuoka, Japan', voice: 'Kore', look: { fur: 3, top: 6, bottom: 4, hat: 2 } },
  { name: 'Noah', lang: 'en', country: 'AU', home: 'Melbourne, Australia', voice: 'Charon', look: { fur: 5, top: 1, bottom: 3, hat: 4 } },
  { name: '家豪', lang: 'zh-TW', country: 'TW', home: 'Taipei, Taiwan', voice: 'Puck', look: { fur: 1, top: 0, bottom: 6, hat: 1 } },
  { name: 'Mai', lang: 'th', country: 'TH', home: 'Chiang Mai, Thailand', voice: 'Leda', look: { fur: 4, top: 4, bottom: 5, hat: 3 } },
  { name: 'Lukas', lang: 'de', country: 'DE', home: 'Hamburg, Germany', voice: 'Fenrir', look: { fur: 2, top: 2, bottom: 1, hat: 0 } },
  { name: '서연', lang: 'ko', country: 'KR', home: 'Jeju, Korea', voice: 'Aoede', look: { fur: 0, top: 6, bottom: 3, hat: 4 } },
  { name: 'Putri', lang: 'id', country: 'ID', home: 'Bandung, Indonesia', voice: 'Kore', look: { fur: 5, top: 5, bottom: 0, hat: 2 } },
  { name: 'Olivia', lang: 'en', country: 'GB', home: 'Manchester, UK', voice: 'Leda', look: { fur: 3, top: 3, bottom: 2, hat: 1 } },
  { name: 'Hiro', lang: 'ja', country: 'JP', home: 'Sapporo, Japan', voice: 'Orus', look: { fur: 4, top: 0, bottom: 4, hat: 0 } },
  { name: 'Sofía', lang: 'es', country: 'ES', home: 'Valencia, Spain', voice: 'Aoede', look: { fur: 1, top: 4, bottom: 6, hat: 3 } },
  { name: 'Anh', lang: 'vi', country: 'VN', home: 'Hanoi, Vietnam', voice: 'Kore', look: { fur: 2, top: 1, bottom: 5, hat: 2 } },
  { name: '도윤', lang: 'ko', country: 'KR', home: 'Daegu, Korea', voice: 'Charon', look: { fur: 5, top: 2, bottom: 1, hat: 4 } },
  { name: 'Mia', lang: 'en', country: 'CA', home: 'Vancouver, Canada', voice: 'Aoede', look: { fur: 2, top: 1, bottom: 3, hat: 1 } },
  { name: 'Haruto', lang: 'ja', country: 'JP', home: 'Nagoya, Japan', voice: 'Puck', look: { fur: 1, top: 4, bottom: 0, hat: 3 } },
  { name: '지우', lang: 'ko', country: 'KR', home: 'Incheon, Korea', voice: 'Kore', look: { fur: 0, top: 0, bottom: 4, hat: 0 } },
  { name: 'Lucas', lang: 'pt', country: 'BR', home: 'São Paulo, Brazil', voice: 'Fenrir', look: { fur: 5, top: 3, bottom: 1, hat: 2 } },
  { name: '欣怡', lang: 'zh-CN', country: 'CN', home: 'Shanghai, China', voice: 'Leda', look: { fur: 4, top: 6, bottom: 5, hat: 4 } },
  { name: 'Chloé', lang: 'fr', country: 'FR', home: 'Paris, France', voice: 'Kore', look: { fur: 3, top: 2, bottom: 2, hat: 1 } },
  { name: 'Arjun', lang: 'hi', country: 'IN', home: 'Mumbai, India', voice: 'Orus', look: { fur: 2, top: 5, bottom: 6, hat: 3 } },
  { name: 'Sakura', lang: 'ja', country: 'JP', home: 'Kyoto, Japan', voice: 'Aoede', look: { fur: 1, top: 1, bottom: 3, hat: 0 } },
  { name: 'Ethan', lang: 'en', country: 'US', home: 'Austin, USA', voice: 'Charon', look: { fur: 0, top: 4, bottom: 0, hat: 2 } },
  { name: '민준', lang: 'ko', country: 'KR', home: 'Gwangju, Korea', voice: 'Puck', look: { fur: 5, top: 0, bottom: 4, hat: 4 } },
  { name: 'Giulia', lang: 'it', country: 'IT', home: 'Milan, Italy', voice: 'Leda', look: { fur: 4, top: 3, bottom: 1, hat: 1 } },
  { name: 'Somchai', lang: 'th', country: 'TH', home: 'Bangkok, Thailand', voice: 'Orus', look: { fur: 3, top: 6, bottom: 5, hat: 3 } },
  { name: '雅婷', lang: 'zh-TW', country: 'TW', home: 'Kaohsiung, Taiwan', voice: 'Kore', look: { fur: 2, top: 2, bottom: 2, hat: 0 } },
  { name: 'Diego', lang: 'es', country: 'AR', home: 'Buenos Aires, Argentina', voice: 'Fenrir', look: { fur: 1, top: 5, bottom: 6, hat: 2 } },
  { name: 'Emily', lang: 'en', country: 'NZ', home: 'Auckland, New Zealand', voice: 'Aoede', look: { fur: 0, top: 1, bottom: 3, hat: 4 } },
  { name: '하은', lang: 'ko', country: 'KR', home: 'Suwon, Korea', voice: 'Leda', look: { fur: 5, top: 4, bottom: 0, hat: 1 } },
  { name: 'Minh', lang: 'vi', country: 'VN', home: 'Ho Chi Minh City, Vietnam', voice: 'Puck', look: { fur: 4, top: 0, bottom: 4, hat: 3 } },
  { name: 'Anna', lang: 'pl', country: 'PL', home: 'Kraków, Poland', voice: 'Kore', look: { fur: 3, top: 3, bottom: 1, hat: 0 } },
  { name: 'Ren', lang: 'ja', country: 'JP', home: 'Yokohama, Japan', voice: 'Charon', look: { fur: 2, top: 6, bottom: 5, hat: 2 } },
  { name: 'Omar', lang: 'ar', country: 'EG', home: 'Cairo, Egypt', voice: 'Orus', look: { fur: 1, top: 2, bottom: 2, hat: 4 } },
  { name: 'Isabella', lang: 'pt', country: 'PT', home: 'Porto, Portugal', voice: 'Aoede', look: { fur: 0, top: 5, bottom: 6, hat: 1 } },
  { name: '浩然', lang: 'zh-CN', country: 'CN', home: 'Beijing, China', voice: 'Fenrir', look: { fur: 5, top: 1, bottom: 3, hat: 3 } },
  { name: 'Liam', lang: 'en', country: 'IE', home: 'Dublin, Ireland', voice: 'Puck', look: { fur: 4, top: 4, bottom: 0, hat: 0 } },
  { name: 'Sari', lang: 'id', country: 'ID', home: 'Yogyakarta, Indonesia', voice: 'Leda', look: { fur: 3, top: 0, bottom: 4, hat: 2 } },
  { name: 'Elif', lang: 'tr', country: 'TR', home: 'Istanbul, Türkiye', voice: 'Kore', look: { fur: 2, top: 3, bottom: 1, hat: 4 } },
  { name: 'Jack', lang: 'en', country: 'SG', home: 'Singapore', voice: 'Charon', look: { fur: 1, top: 6, bottom: 5, hat: 1 } },
  { name: '유나', lang: 'ko', country: 'KR', home: 'Daejeon, Korea', voice: 'Aoede', look: { fur: 0, top: 2, bottom: 2, hat: 3 } },
  { name: 'Sven', lang: 'sv', country: 'SE', home: 'Gothenburg, Sweden', voice: 'Orus', look: { fur: 5, top: 5, bottom: 6, hat: 0 } },
  { name: 'Maria', lang: 'tl', country: 'PH', home: 'Cebu, Philippines', voice: 'Leda', look: { fur: 4, top: 1, bottom: 3, hat: 2 } },
  { name: 'Daan', lang: 'nl', country: 'NL', home: 'Utrecht, Netherlands', voice: 'Fenrir', look: { fur: 3, top: 4, bottom: 0, hat: 4 } },
  { name: 'Nanami', lang: 'ja', country: 'JP', home: 'Okinawa, Japan', voice: 'Kore', look: { fur: 2, top: 0, bottom: 4, hat: 1 } },
  { name: 'Mateo', lang: 'es', country: 'CO', home: 'Medellín, Colombia', voice: 'Puck', look: { fur: 1, top: 3, bottom: 1, hat: 3 } },
  { name: 'Zoe', lang: 'en', country: 'ZA', home: 'Cape Town, South Africa', voice: 'Aoede', look: { fur: 0, top: 6, bottom: 5, hat: 0 } },
  { name: 'Nikos', lang: 'el', country: 'GR', home: 'Athens, Greece', voice: 'Charon', look: { fur: 5, top: 2, bottom: 2, hat: 2 } },
  { name: 'Aisha', lang: 'ms', country: 'MY', home: 'Kuala Lumpur, Malaysia', voice: 'Leda', look: { fur: 4, top: 5, bottom: 6, hat: 4 } },
  { name: '시우', lang: 'ko', country: 'KR', home: 'Ulsan, Korea', voice: 'Orus', look: { fur: 3, top: 1, bottom: 3, hat: 1 } },
  { name: 'Hanna', lang: 'de', country: 'AT', home: 'Vienna, Austria', voice: 'Kore', look: { fur: 2, top: 4, bottom: 0, hat: 3 } },
  { name: 'Tom', lang: 'en', country: 'AU', home: 'Sydney, Australia', voice: 'Fenrir', look: { fur: 1, top: 0, bottom: 4, hat: 0 } },
  { name: 'Camille', lang: 'fr', country: 'BE', home: 'Brussels, Belgium', voice: 'Aoede', look: { fur: 0, top: 3, bottom: 1, hat: 2 } },
  { name: 'Kenji', lang: 'ja', country: 'JP', home: 'Hiroshima, Japan', voice: 'Puck', look: { fur: 5, top: 6, bottom: 5, hat: 4 } },
];

/** Hello, in the language of whoever came close: `{name}` is the passer-by's own. */
const GREETINGS: Record<string, string[]> = {
  ko: ['ㅎㅇ', '안녕!', '안녕, 난 {name}야', 'ㅎㅇ 어디서 왔어?', '안녕 ㅎㅎ 난 {name}'],
  en: ['hi!', 'hey', "hi, I'm {name}", 'hey, where are you from?', 'hi :) {name} here'],
  ja: ['やあ', 'こんにちは！', 'やあ、{name}だよ', 'どこから来たの？', 'こんにちは、{name}です'],
  'zh-CN': ['嗨', '你好！', '嗨，我是{name}', '你从哪儿来？', '你好呀，我叫{name}'],
  'zh-TW': ['嗨', '你好！', '嗨，我是{name}', '你從哪裡來？', '你好呀，我叫{name}'],
};

/** What they say back when the model has no line for them. */
const STOCK: Record<string, string[]> = {
  ko: ['ㅇㅇ', 'ㅋㅋ 그래?', '오 좋네', '너는 어디서 왔어?', '나도 ㅎㅎ'],
  en: ['yeah', 'haha really?', 'oh nice', 'where are you from?', 'same here'],
  ja: ['うん', 'へえ、そうなんだ', 'いいね', 'どこから来たの？', 'わたしも'],
  'zh-CN': ['嗯嗯', '哈哈真的吗', '不错呀', '你从哪儿来？', '我也是'],
  'zh-TW': ['嗯嗯', '哈哈真的嗎', '不錯呀', '你從哪裡來？', '我也是'],
};

export const STOCK_LANGS: ReadonlySet<string> = new Set(Object.keys(STOCK));

/** What an AI passer-by says when handed a Boong-Uh-Pang, in the giver's language. */
const PASTRY_THANKS: Record<string, string[]> = {
  ko: ['와 붕어빵! 고마워 🐟', '헐 따끈하다 ㅎㅎ 고마워!', '붕어빵 최고 ㅠㅠ 잘 먹을게'],
  en: ['omg a Boong-Uh-Pang! thank you 🐟', "it's still warm, thanks!!", 'yum, thank you so much'],
  ja: ['わあ、プンオパン！ありがとう 🐟', 'あったかい！ありがとう', 'おいしい〜ありがとう！'],
  'zh-CN': ['哇，鲫鱼饼！谢谢你 🐟', '还是热的，谢谢！', '好好吃，谢谢你'],
  'zh-TW': ['哇，鯽魚餅！謝謝你 🐟', '還是熱的，謝謝！', '好好吃，謝謝你'],
};

export function pastryThanks(lang: string, random: () => number = Math.random): string {
  const choices = lines(PASTRY_THANKS, lang);
  return choices[Math.floor(random() * choices.length)];
}

const lines = (table: Record<string, string[]>, lang: string): string[] => table[lang] ?? table.en;

type Body = { id: number; x: number; z: number; r: number; m: MoveState; kind: string; lang: string };

/** Nobody is greeted by one passer-by after another: when each person was last said hello to. */
const greeted = new WeakMap<Body, number>();
const GREET_SAME_PERSON_MS = 40_000;
/** How long a passer-by stands with somebody after the last word between them. */
const TALK_HOLD_MS = 25_000;
const GREET_HOLD_MS = 9_000;

export class BotBrain {
  readonly name: string;
  readonly lang: string;
  readonly country: string;
  readonly home: string;
  readonly voice: string;
  readonly look: AvatarLook;
  private readonly random: () => number;
  private target: { x: number; z: number } | null = null;
  private pauseUntil = 0;
  private greetAfter = 0;
  private line = 0;
  /** Whom they are talking with (a player's id), and until when they stand with them. */
  private partner = 0;
  private talkUntil = 0;
  private turns: NpcTurn[] = [];
  /** An answer is on its way: one at a time. */
  busy = false;

  constructor(persona: Persona, seed: number) {
    this.name = persona.name;
    this.lang = persona.lang;
    this.country = persona.country;
    this.home = persona.home;
    this.voice = persona.voice;
    // Each in their own clothes, the whole year: a square where everybody is Santa is a square of one person.
    this.look = persona.look;
    this.random = mulberry32(seed);
  }

  start(): { x: number; z: number } {
    return this.somewhere();
  }

  /** All over the square, more of them around King Sejong, where newcomers land. */
  private somewhere(): { x: number; z: number } {
    const far = this.random() < 0.45;
    return freePointNear((this.random() - 0.5) * (far ? 50 : 40), far ? 90 + this.random() * 300 : 205 + this.random() * 90, 6, this.random);
  }

  /** Whether they are in a conversation with this person right now. */
  talkingWith(id: number, now: number): boolean {
    return this.partner === id && now < this.talkUntil;
  }

  /** With nobody right now. */
  free(now: number): boolean {
    return now >= this.talkUntil;
  }

  /** A visitor with their microphone on stands by them: they stop and face them for a while, waiting for a word. False when they are with somebody else. */
  attend(now: number, from: number, holdMs: number): boolean {
    if (this.partner !== from && now < this.talkUntil) return false;
    if (this.partner !== from) this.turns = [];
    this.partner = from;
    this.talkUntil = Math.max(this.talkUntil, now + holdMs);
    return true;
  }

  /** Hello, in the visitor's language (and which language it came out in). */
  hello(lang: string): { text: string; lang: string } {
    const list = lines(GREETINGS, lang);
    const text = list[Math.floor(this.random() * list.length)].replace('{name}', this.name);
    this.turns.push({ role: 'assistant', content: text });
    return { text, lang: GREETINGS[lang] ? lang : 'en' };
  }

  /** Somebody spoke to them: they stand, face them, and remember what was said. Gives the conversation so far. */
  heard(now: number, from: number, text: string): NpcTurn[] {
    // Somebody else, or the same person after a long quiet: a new conversation.
    if (this.partner !== from || now >= this.talkUntil + 60_000) this.turns = [];
    this.partner = from;
    this.talkUntil = now + TALK_HOLD_MS;
    const last = this.turns[this.turns.length - 1];
    // Two lines in a row from the same person are one turn.
    if (last?.role === 'user') last.content += `
${text}`;
    else this.turns.push({ role: 'user', content: text });
    if (this.turns.length > 12) this.turns = this.turns.slice(-12);
    // A conversation sent to the model starts with the person's turn.
    return this.turns[0].role === 'user' ? [...this.turns] : this.turns.slice(1);
  }

  /** What they said (theirs or the model's), for the next answer. */
  said(now: number, text: string): void {
    this.turns.push({ role: 'assistant', content: text });
    this.talkUntil = Math.max(this.talkUntil, now + TALK_HOLD_MS);
  }

  /** A stock answer, in the language of whoever spoke. */
  stock(lang: string): string {
    const list = lines(STOCK, lang);
    return list[this.line++ % list.length];
  }

  step(dtSec: number, now: number, self: Body, everyone: Iterable<Body>): { moved: boolean; say?: { text: string; lang: string } } {
    let nearest: Body | null = null;
    let nearestD2 = Infinity;
    let partner: Body | null = null;
    for (const other of everyone) {
      if (other === self || other.kind === 'bot') continue;
      const d2 = (other.x - self.x) ** 2 + (other.z - self.z) ** 2;
      if (other.id === this.partner && d2 < 12 * 12) partner = other;
      if (d2 < nearestD2) {
        nearest = other;
        nearestD2 = d2;
      }
    }
    // They walked away, or it has been quiet a while: on with the stroll.
    if (now < this.talkUntil && !partner) this.talkUntil = 0;

    let say: { text: string; lang: string } | undefined;
    if (now >= this.talkUntil && nearest && nearestD2 < 5 * 5 && now >= this.greetAfter && now - (greeted.get(nearest) ?? -Infinity) > GREET_SAME_PERSON_MS) {
      const list = lines(GREETINGS, nearest.lang);
      const text = list[Math.floor(this.random() * list.length)].replace('{name}', this.name);
      say = { text, lang: GREETINGS[nearest.lang] ? nearest.lang : 'en' };
      greeted.set(nearest, now);
      this.greetAfter = now + 60_000;
      if (this.partner !== nearest.id) this.turns = [];
      this.partner = nearest.id;
      partner = nearest;
      this.talkUntil = now + GREET_HOLD_MS;
      this.turns.push({ role: 'assistant', content: text });
    }

    // In a conversation: stand still and look at them.
    if (now < this.talkUntil && partner) {
      const facing = Math.atan2(-(partner.x - self.x), -(partner.z - self.z));
      const turned = Math.abs(facing - self.r) > 0.05 || self.m !== 0;
      self.r = facing;
      self.m = 0;
      this.pauseUntil = now + 1500;
      return { moved: turned, say };
    }

    if (now < this.pauseUntil) {
      const stopped = self.m !== 0;
      self.m = 0;
      return { moved: stopped, say };
    }
    if (!this.target) this.target = this.somewhere();
    const dx = this.target.x - self.x;
    const dz = this.target.z - self.z;
    const distance = Math.hypot(dx, dz);
    if (distance < 0.6) {
      this.target = null;
      this.pauseUntil = now + 2000 + this.random() * 6000;
      self.m = 0;
      return { moved: true, say };
    }
    const speed = WALK_SPEED * 0.55;
    const stepLength = Math.min(distance, speed * dtSec);
    const next = resolveMove(self.x, self.z, self.x + (dx / distance) * stepLength, self.z + (dz / distance) * stepLength);
    if (next.blocked && next.x === self.x && next.z === self.z) {
      this.target = null;
      return { moved: false, say };
    }
    // Facing: 0 looks north (-z), turning toward +x is negative (matches the client's avatars).
    self.r = Math.atan2(-(next.x - self.x), -(next.z - self.z));
    self.x = next.x;
    self.z = next.z;
    self.m = 1;
    return { moved: true, say };
  }
}

export function makeBots(count: number, instanceIndex: number): BotBrain[] {
  const bots: BotBrain[] = [];
  for (let index = 0; index < count; index++) {
    bots.push(new BotBrain(PERSONAS[index % PERSONAS.length], 1000 * (instanceIndex + 1) + index));
  }
  return bots;
}
