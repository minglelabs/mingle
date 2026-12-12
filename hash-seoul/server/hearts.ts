// The square's hearts: each visitor may add one a Seoul day to a count that
// every copy of the map shows (the giving berries, see shared/giving.ts).
// One small file in SEOUL_DATA_DIR keeps the count and today's givers.
//
// A guest ticket is easy to get again, so a network address may add only so
// many a day too (a home or a cafe shares one).

import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { seoulDay } from '../shared/protocol.ts';

const ADDRESS_HEARTS_PER_DAY = 12;

type Saved = { v: 1; total: number; day: number; givers: string[]; addresses: Record<string, number> };

export class Hearts {
  private totalCount = 0;
  private day = 0;
  private readonly givers = new Set<string>();
  private readonly addresses = new Map<string, number>();
  private readonly file: string;
  private dirty = false;
  /** Replaced in tests to move the clock. */
  now: () => number = Date.now;
  /** The count went up (to everybody, in every copy of the map). */
  onChange: ((total: number) => void) | null = null;

  constructor(dataDir = '') {
    this.file = dataDir ? join(dataDir, 'hearts.json') : '';
    this.day = seoulDay(this.now());
    if (!this.file) return;
    try {
      const saved = JSON.parse(readFileSync(this.file, 'utf8')) as Partial<Saved>;
      this.totalCount = Number.isFinite(saved.total) ? Math.max(0, Math.floor(saved.total as number)) : 0;
      if (saved.day === this.day) {
        for (const giver of Array.isArray(saved.givers) ? saved.givers : []) if (typeof giver === 'string') this.givers.add(giver);
        for (const [address, count] of Object.entries(saved.addresses ?? {})) if (Number.isFinite(count)) this.addresses.set(address, count);
      }
    } catch {
      // no file yet
    }
  }

  get total(): number {
    return this.totalCount;
  }

  private today(): void {
    const day = seoulDay(this.now());
    if (day === this.day) return;
    this.day = day;
    this.givers.clear();
    this.addresses.clear();
    this.dirty = true;
  }

  /** Has this visitor (ticket subject) added theirs today? */
  given(sub: string): boolean {
    this.today();
    return this.givers.has(sub);
  }

  /** Adds this visitor's heart for today. false if they already did, or their address is at its ceiling. */
  give(sub: string, address: string): boolean {
    this.today();
    if (!sub || this.givers.has(sub)) return false;
    const fromAddress = this.addresses.get(address) ?? 0;
    if (address && fromAddress >= ADDRESS_HEARTS_PER_DAY) return false;
    this.givers.add(sub);
    if (address) this.addresses.set(address, fromAddress + 1);
    this.totalCount++;
    this.dirty = true;
    this.onChange?.(this.totalCount);
    return true;
  }

  /** Writes the file if anything changed (on a timer and at shutdown). */
  flush(): void {
    if (!this.file || !this.dirty) return;
    this.dirty = false;
    try {
      mkdirSync(join(this.file, '..'), { recursive: true });
      const temporary = `${this.file}.tmp`;
      const saved: Saved = { v: 1, total: this.totalCount, day: this.day, givers: [...this.givers], addresses: Object.fromEntries(this.addresses) };
      writeFileSync(temporary, JSON.stringify(saved));
      renameSync(temporary, this.file);
    } catch (error) {
      this.dirty = true;
      console.error('[seoul] could not save the hearts', error);
    }
  }
}
