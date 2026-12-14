import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Pastries } from './pastries.ts';

describe('the log of pastries', () => {
  it('keeps who gave whom which, and what became of it, across a restart', () => {
    const dir = mkdtempSync(join(tmpdir(), 'seoul-pastries-'));
    const one = new Pastries(dir);
    const gift = one.give({ sub: 'a', name: '하늘' }, { sub: 'b', name: 'Emma', ai: false }, true);
    one.give({ sub: 'c', name: 'Joon' }, { sub: 'a', name: '하늘', ai: false }, false);
    // A stranger's reply counts for nothing; all of it counts as a bite too.
    expect(one.reply(gift.id, 'c', 'ate')).toBeNull();
    expect(one.reply(gift.id, 'b', 'ate')?.replies).toEqual(['bite', 'ate']);
    expect(one.reply(gift.id, 'b', 'bite')).toBeNull();
    // No save needed: a gift and a reply are on disk at once.
    const two = new Pastries(dir);
    expect(two.log('a').map((row) => [row.sent, row.name, row.cream, row.replies])).toEqual([
      [false, 'Joon', false, []],
      [true, 'Emma', true, ['bite', 'ate']],
    ]);
    expect(two.log('b')).toHaveLength(1);
    expect(two.log('nobody')).toEqual([]);
    expect(two.give({ sub: 'a', name: '하늘' }, { sub: 'b', name: 'Emma', ai: false }, true).id).toBeGreaterThan(gift.id + 1);
  });
});
