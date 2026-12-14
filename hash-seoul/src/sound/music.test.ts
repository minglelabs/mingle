import { describe, expect, it } from 'vitest';
import { musicStyleAt, shuffled } from './music.ts';

describe('the background music', () => {
  it('plays every carol once before any comes again, and never one twice in a row', () => {
    let seed = 7;
    const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    let last: number | null = null;
    for (let round = 0; round < 50; round++) {
      const order = shuffled(16, last, random);
      expect([...order].sort((a, b) => a - b)).toEqual(Array.from({ length: 16 }, (_, index) => index));
      expect(order[0]).not.toBe(last);
      last = order[order.length - 1];
    }
  });

  it('is a gayageum inside the palace, bright on the square, a fairground organ on the carousel', () => {
    expect(musicStyleAt(300, false)).toBe('square');
    expect(musicStyleAt(-80, false)).toBe('palace');
    expect(musicStyleAt(419, true)).toBe('fair');
  });
});
