import { describe, expect, it } from 'vitest';
import { NAME_MAX, sanitizeName } from '../shared/protocol.ts';
import { NAME_ANIMALS, NAME_MOODS, randomName } from './names.ts';

describe('the name a newcomer starts with', () => {
  it('has a hundred moods and a hundred animals, none twice', () => {
    for (const list of [NAME_MOODS, NAME_ANIMALS]) {
      expect(list.length).toBe(100);
      for (const side of [0, 1]) expect(new Set(list.map((entry) => entry[side])).size).toBe(100);
    }
  });

  it('is a mood and an animal, Korean for Korean and English for the rest, and fits', () => {
    for (let index = 0; index < 500; index++) {
      for (const lang of ['ko', 'en', 'ja']) {
        const name = randomName(lang);
        expect([...name].length).toBeLessThanOrEqual(NAME_MAX);
        expect(sanitizeName(name, '')).toBe(name);
        expect(/[가-힣]/.test(name)).toBe(lang === 'ko');
      }
    }
  });
});
