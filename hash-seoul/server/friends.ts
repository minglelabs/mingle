// Who is whose friend: made when somebody walks in by another's invitation
// link. Friends need no asking to be in a party together. Kept by who people
// are (their ticket's subject), in one small file in SEOUL_DATA_DIR.

import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** Friends one person keeps (the oldest make way). */
const FRIENDS_MAX = 200;

export class Friends {
  private readonly of = new Map<string, Set<string>>();
  private readonly file: string;

  constructor(dataDir = '') {
    this.file = dataDir ? join(dataDir, 'friends.json') : '';
    if (!this.file) return;
    try {
      const saved = JSON.parse(readFileSync(this.file, 'utf8')) as { pairs?: unknown };
      for (const pair of Array.isArray(saved.pairs) ? saved.pairs : []) {
        if (Array.isArray(pair) && typeof pair[0] === 'string' && typeof pair[1] === 'string') this.link(pair[0], pair[1]);
      }
    } catch {
      // no file yet
    }
  }

  private link(a: string, b: string): void {
    for (const [one, other] of [[a, b], [b, a]]) {
      let set = this.of.get(one);
      if (!set) this.of.set(one, (set = new Set()));
      set.add(other);
      if (set.size > FRIENDS_MAX) {
        const oldest = set.values().next().value as string;
        set.delete(oldest);
        this.of.get(oldest)?.delete(one);
      }
    }
  }

  are(a: string, b: string): boolean {
    return this.of.get(a)?.has(b) === true;
  }

  /** Makes two people friends. False: they already were (or are one person). */
  add(a: string, b: string): boolean {
    if (!a || !b || a === b || this.are(a, b)) return false;
    this.link(a, b);
    this.flush();
    return true;
  }

  private flush(): void {
    if (!this.file) return;
    try {
      const pairs: Array<[string, string]> = [];
      for (const [one, set] of this.of) for (const other of set) if (one < other) pairs.push([one, other]);
      mkdirSync(join(this.file, '..'), { recursive: true });
      writeFileSync(`${this.file}.tmp`, JSON.stringify({ v: 1, pairs }));
      renameSync(`${this.file}.tmp`, this.file);
    } catch {
      // kept in memory until the next change
    }
  }
}
