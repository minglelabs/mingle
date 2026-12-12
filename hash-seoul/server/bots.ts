// Demo visitors (SEOUL_BOTS=n, off by default): they stroll around the square,
// greet whoever walks up to them in their own language and answer a message.
// With them one person can see proximity chat and its translation without a
// second device. They never join a voice talk.

import { christmasSeason } from '../shared/seoul.ts';
import { WALK_SPEED, type AvatarLook, type MoveState } from '../shared/protocol.ts';
import { freePointNear, mulberry32, resolveMove } from '../shared/map.ts';

type Persona = { name: string; lang: string; look: AvatarLook; greet: string[]; reply: string[] };

const PERSONAS: Persona[] = [
  {
    name: 'Yuki',
    lang: 'ja',
    look: { fur: 1, top: 2, bottom: 5, hat: 3 },
    greet: ['こんにちは！どこから来ましたか？', '景福宮は初めてなんです。きれいですね！'],
    reply: ['そうなんですね！', 'いいですね、一緒に歩きませんか？', 'ありがとうございます！'],
  },
  {
    name: 'Emma',
    lang: 'en',
    look: { fur: 0, top: 4, bottom: 1, hat: 0 },
    greet: ['Hi there! Is this your first time in Seoul?', 'The palace looks amazing at sunset, right?'],
    reply: ['Oh nice, tell me more!', 'Haha, I love that.', 'Do you know the way to Gyeonghoeru?'],
  },
  {
    name: 'Carlos',
    lang: 'es',
    look: { fur: 3, top: 0, bottom: 3, hat: 1 },
    greet: ['¡Hola! ¿De dónde eres?', 'Me encanta este lugar, es precioso.'],
    reply: ['¡Qué bien!', 'Yo también acabo de llegar.', '¿Vamos juntos a la puerta?'],
  },
  {
    name: '小明',
    lang: 'zh-CN',
    look: { fur: 2, top: 6, bottom: 2, hat: 4 },
    greet: ['你好！你也是来旅游的吗？', '这里的樱花真漂亮。'],
    reply: ['真的吗？太好了！', '哈哈，我也是。', '我们一起去看看宫殿吧。'],
  },
  {
    name: '민지',
    lang: 'ko',
    look: { fur: 4, top: 1, bottom: 6, hat: 2 },
    greet: ['안녕하세요! 어디서 오셨어요?', '한복 입고 걸으니까 기분 좋네요.'],
    reply: ['오, 그렇군요!', '저도 방금 왔어요.', '근정전 같이 가 볼래요?'],
  },
  {
    name: 'Linh',
    lang: 'vi',
    look: { fur: 5, top: 3, bottom: 4, hat: 3 },
    greet: ['Xin chào! Bạn đến từ đâu vậy?', 'Cung điện đẹp quá nhỉ!'],
    reply: ['Thật à? Tuyệt quá!', 'Mình cũng mới tới thôi.', 'Cảm ơn bạn nhé!'],
  },
];

type Body = { x: number; z: number; r: number; m: MoveState; kind: string };

export class BotBrain {
  readonly name: string;
  readonly lang: string;
  readonly look: AvatarLook;
  private readonly persona: Persona;
  private readonly random: () => number;
  private target: { x: number; z: number } | null = null;
  private pauseUntil = 0;
  private greetAfter = 0;
  private replyAt = 0;
  private line = 0;

  constructor(persona: Persona, seed: number) {
    this.persona = persona;
    this.name = persona.name;
    this.lang = persona.lang;
    // In the Christmas season the demo visitors are dressed as Santa too.
    this.look = christmasSeason(Date.now()) ? { ...persona.look, hat: 5, suit: 1 } : persona.look;
    this.random = mulberry32(seed);
  }

  start(): { x: number; z: number } {
    return freePointNear(8 * (this.random() - 0.5) * 4, 236 + (this.random() - 0.5) * 60, 10, this.random);
  }

  /** Somebody near typed something: answer in a moment. */
  heard(now: number): void {
    if (!this.replyAt) this.replyAt = now + 1400 + this.random() * 1600;
  }

  step(dtSec: number, now: number, self: Body, everyone: Iterable<Body>): { moved: boolean; say?: string } {
    let nearest: Body | null = null;
    let nearestD2 = Infinity;
    for (const other of everyone) {
      if (other === self || other.kind === 'bot') continue;
      const d2 = (other.x - self.x) ** 2 + (other.z - self.z) ** 2;
      if (d2 < nearestD2) {
        nearest = other;
        nearestD2 = d2;
      }
    }

    let say: string | undefined;
    if (this.replyAt && now >= this.replyAt) {
      this.replyAt = 0;
      say = this.persona.reply[this.line++ % this.persona.reply.length];
      this.greetAfter = now + 45_000;
    } else if (nearest && nearestD2 < 5.5 * 5.5 && now >= this.greetAfter) {
      say = this.persona.greet[this.line++ % this.persona.greet.length];
      this.greetAfter = now + 45_000;
    }

    // With somebody right here: stop and face them.
    if (nearest && nearestD2 < 6 * 6) {
      const facing = Math.atan2(-(nearest.x - self.x), -(nearest.z - self.z));
      const turned = Math.abs(facing - self.r) > 0.05 || self.m !== 0;
      self.r = facing;
      self.m = 0;
      this.pauseUntil = now + 2500;
      return { moved: turned, say };
    }

    if (now < this.pauseUntil) {
      const stopped = self.m !== 0;
      self.m = 0;
      return { moved: stopped, say };
    }
    if (!this.target) {
      // Mostly around the King Sejong statue, where newcomers arrive.
      const far = this.random() < 0.2;
      this.target = freePointNear((this.random() - 0.5) * (far ? 50 : 40), far ? 90 + this.random() * 220 : 205 + this.random() * 70, 6, this.random);
    }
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
