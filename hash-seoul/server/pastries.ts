// Boong-Uh-Pang given from hand to hand in the square, kept so that both can
// look back on them (the owner: "붕어빵 선물주고받으면 … 내역을 볼 수 있게"), and
// what the one who got it did with it: a bite, all of it, a thank-you; each
// reply reaches the giver at once (index.ts finds them in any copy of the map).
// One small file in SEOUL_DATA_DIR keeps the latest few thousand.

import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PastryReply, PastryRow } from '../shared/protocol.ts';

const KEPT = 5000;
/** One person's log: their latest gifts, sent and got. */
const LOG_ROWS = 60;

type Hand = { sub: string; name: string };
export type Gift = { id: number; at: number; cream: boolean; from: Hand; to: Hand & { ai: boolean }; replies: PastryReply[] };
type Saved = { v: 1; seq: number; gifts: Gift[] };

export const PASTRY_REPLIES: readonly PastryReply[] = ['bite', 'ate', 'thanks'];

export class Pastries {
  private gifts: Gift[] = [];
  private seq = 0;
  private readonly file: string;
  private dirty = false;
  /** Replaced in tests to move the clock. */
  now: () => number = Date.now;
  /** Somebody replied to a gift: tell its giver, wherever they are. */
  onReply: ((gift: Gift, reply: PastryReply) => void) | null = null;

  constructor(dataDir = '') {
    this.file = dataDir ? join(dataDir, 'pastries.json') : '';
    if (!this.file) return;
    try {
      const saved = JSON.parse(readFileSync(this.file, 'utf8')) as Partial<Saved>;
      if (Array.isArray(saved.gifts)) this.gifts = saved.gifts.filter((gift) => gift && typeof gift.id === 'number').slice(-KEPT);
      this.seq = Math.max(Number(saved.seq) || 0, ...this.gifts.map((gift) => gift.id));
    } catch {
      // no file yet
    }
  }

  give(from: Hand, to: Hand & { ai: boolean }, cream: boolean): Gift {
    const gift: Gift = { id: ++this.seq, at: this.now(), cream, from: { ...from }, to: { ...to }, replies: [] };
    this.gifts.push(gift);
    if (this.gifts.length > KEPT) this.gifts.splice(0, this.gifts.length - KEPT);
    this.dirty = true;
    this.flush();
    return gift;
  }

  /** The one who got it replies (each kind once; all of it is a bite too). null: not theirs, or said already. */
  reply(id: number, sub: string, reply: PastryReply): Gift | null {
    if (!PASTRY_REPLIES.includes(reply)) return null;
    const gift = this.gifts.find((one) => one.id === id);
    if (!gift || gift.to.sub !== sub || gift.replies.includes(reply)) return null;
    if (reply === 'ate' && !gift.replies.includes('bite')) gift.replies.push('bite');
    gift.replies.push(reply);
    this.dirty = true;
    this.flush();
    this.onReply?.(gift, reply);
    return gift;
  }

  /** This person's gifts, newest first: whom they gave to and who gave to them, and what became of each. */
  log(sub: string): PastryRow[] {
    const rows: PastryRow[] = [];
    for (let index = this.gifts.length - 1; index >= 0 && rows.length < LOG_ROWS; index--) {
      const gift = this.gifts[index];
      const sent = gift.from.sub === sub;
      if (!sent && gift.to.sub !== sub) continue;
      rows.push({ id: gift.id, at: gift.at, cream: gift.cream, sent, name: sent ? gift.to.name : gift.from.name, ai: sent && gift.to.ai, replies: [...gift.replies] });
    }
    return rows;
  }

  /** Writes the file if anything changed (on a timer and at shutdown). */
  flush(): void {
    if (!this.file || !this.dirty) return;
    this.dirty = false;
    try {
      mkdirSync(join(this.file, '..'), { recursive: true });
      const temporary = `${this.file}.tmp`;
      const saved: Saved = { v: 1, seq: this.seq, gifts: this.gifts };
      writeFileSync(temporary, JSON.stringify(saved));
      renameSync(temporary, this.file);
    } catch (error) {
      this.dirty = true;
      console.error('[seoul] could not save the pastries', error);
    }
  }
}
