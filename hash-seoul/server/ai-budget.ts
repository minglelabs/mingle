// A guest's free AI minutes (speech-to-text + translation are the paid part
// of HashChat). Counted per ticket subject, which HashChat derives from the
// visitor's device id, so leaving and coming back does not refill it. A
// signed-in member has no free allowance to run out here.
//
// A device id is only what the browser says it is, so clearing it would
// start the minutes over. Each network address therefore has a daily ceiling
// too (several guests' worth: a home or a cafe shares one address).

import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { AiState } from '../shared/protocol.ts';

export class AiBudget {
  private readonly used = new Map<string, number>();
  private readonly limitSec: number;
  private readonly ipLimitSec: number;
  private readonly ipUsed = new Map<string, { day: string; sec: number }>();
  private readonly file: string;
  private dirty = false;

  /** `ipFactor`: how many guests' allowances one address may use in a day; 0 = no ceiling. */
  constructor(limitSec: number, dataDir = '', ipFactor = 6) {
    this.limitSec = limitSec;
    this.ipLimitSec = ipFactor > 0 ? limitSec * ipFactor : 0;
    this.file = dataDir ? join(dataDir, 'guest-ai-usage.json') : '';
    if (this.file) {
      try {
        const saved = JSON.parse(readFileSync(this.file, 'utf8')) as Record<string, number>;
        for (const [key, value] of Object.entries(saved)) {
          if (typeof value === 'number' && value > 0) this.used.set(key, value);
        }
      } catch {
        // First run, or an unreadable file: start from nothing.
      }
    }
  }

  usedSec(sub: string): number {
    return Math.min(this.limitSec, Math.floor(this.used.get(sub) ?? 0));
  }

  private today(): string {
    return new Date(this.now()).toISOString().slice(0, 10);
  }

  /** Replaced in tests to move the clock. */
  now: () => number = Date.now;

  private ipSpent(ip: string): number {
    if (!this.ipLimitSec || !ip || isLoopback(ip)) return 0;
    const entry = this.ipUsed.get(ip);
    return entry && entry.day === this.today() ? entry.sec : 0;
  }

  private ipExhausted(ip: string): boolean {
    return this.ipLimitSec > 0 && this.ipSpent(ip) >= this.ipLimitSec;
  }

  /** Members are never limited here; a guest is once their seconds (or their address's for the day) are spent. */
  exhausted(sub: string, kind: 'guest' | 'member' | 'bot', ip = ''): boolean {
    return kind === 'guest' && ((this.used.get(sub) ?? 0) >= this.limitSec || this.ipExhausted(ip));
  }

  /** Adds used seconds; true when this is what used the allowance up. */
  add(sub: string, kind: 'guest' | 'member' | 'bot', seconds: number, ip = ''): boolean {
    if (kind !== 'guest' || !(seconds > 0)) return false;
    if (this.exhausted(sub, kind, ip)) return false;
    this.used.set(sub, (this.used.get(sub) ?? 0) + seconds);
    this.dirty = true;
    if (this.ipLimitSec && ip && !isLoopback(ip)) {
      // Addresses are kept in memory only, and only for the day.
      const day = this.today();
      if (this.ipUsed.size > 50_000) this.ipUsed.clear();
      this.ipUsed.set(ip, { day, sec: this.ipSpent(ip) + seconds });
    }
    return this.exhausted(sub, kind, ip);
  }

  state(sub: string, kind: 'guest' | 'member' | 'bot', available: boolean, ip = ''): AiState {
    if (kind !== 'guest') return { available, limitSec: null, usedSec: 0, exhausted: false };
    const exhausted = this.exhausted(sub, kind, ip);
    return { available, limitSec: this.limitSec, usedSec: exhausted ? this.limitSec : this.usedSec(sub), exhausted };
  }

  /** Writes the counts out if they changed (called on a timer and at shutdown). */
  flush(): void {
    if (!this.file || !this.dirty) return;
    this.dirty = false;
    try {
      mkdirSync(join(this.file, '..'), { recursive: true });
      const temporary = `${this.file}.tmp`;
      writeFileSync(temporary, JSON.stringify(Object.fromEntries(this.used)));
      renameSync(temporary, this.file);
    } catch (error) {
      console.warn(`[ai-budget] could not save: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
}

function isLoopback(ip: string): boolean {
  return ip === '::1' || ip.startsWith('127.') || ip.startsWith('::ffff:127.');
}
