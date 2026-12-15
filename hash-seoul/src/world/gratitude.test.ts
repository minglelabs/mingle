import { describe, expect, it } from 'vitest';
import { GRATITUDE_PILLARS, GRATITUDE_PLAQUE, GRATITUDE_STONE, TREES, isFree } from '../../shared/map.ts';
import { GRATITUDE_FLAGS } from './flags.ts';
import { BEAMS_MEET, GRATITUDE_FLAG, THANKS_EN, THANKS_KO, gratitudeLightsOn } from './gratitude.ts';
import { LAMP_ACROSS_X, SQUARE_LAMPS } from './square.ts';

describe('the Lights of Gratitude', () => {
  it('carries the 22 countries in the order they came, then Korea, from the south end to the north', () => {
    expect(GRATITUDE_FLAGS).toEqual([
      'us', 'gb', 'ca', 'au', 'nz', 'fr', 'nl', 'be', 'lu', 'gr', 'tr', 'ph', 'th', 'co', 'za', 'et',
      'no', 'se', 'dk', 'it', 'in', 'de',
      'kr',
    ]);
    expect(GRATITUDE_PILLARS.length).toBe(GRATITUDE_FLAGS.length);
    // North is toward the palace: smaller z. The United States stands southmost, Korea northmost.
    for (let index = 1; index < GRATITUDE_PILLARS.length; index++) expect(GRATITUDE_PILLARS[index].z).toBeLessThan(GRATITUDE_PILLARS[index - 1].z);
  });

  it('flies a big flag toward the square from every stone: clear of its neighbours, of the blade behind it and of heads', () => {
    expect(GRATITUDE_FLAG.height / GRATITUDE_FLAG.width).toBeCloseTo(2 / 3, 5);
    // Big enough to tell from across the square, and still a gap to the next one.
    expect(GRATITUDE_FLAG.width).toBeGreaterThanOrEqual(1);
    expect(GRATITUDE_FLAG.width).toBeLessThan(GRATITUDE_STONE.spacing - 0.1);
    // The blade's east face is 0.62 m from its west edge at its widest: the cloth never swings into it.
    expect(GRATITUDE_FLAG.x - GRATITUDE_FLAG.sway * 1.35).toBeGreaterThan(0.62);
    // People walk in between the stones, under the flags.
    expect(GRATITUDE_FLAG.y - GRATITUDE_FLAG.height / 2).toBeGreaterThan(2);
  });

  it('has no lamp post between the square and the row', () => {
    const [south, north] = [GRATITUDE_PILLARS[0].z, GRATITUDE_PILLARS[GRATITUDE_PILLARS.length - 1].z];
    expect(SQUARE_LAMPS.filter((lamp) => lamp.x < 0 && lamp.z > north - 2 && lamp.z < south + 2)).toEqual([]);
    // The walk still has its lamps on either side of the row.
    expect(SQUARE_LAMPS.some((lamp) => lamp.x < 0 && lamp.z > south + 2 && lamp.z < south + 24)).toBe(true);
    expect(SQUARE_LAMPS.some((lamp) => lamp.x < 0 && lamp.z < north - 2 && lamp.z > north - 24)).toBe(true);
  });

  it('has no lamp post on the avenue curb abreast of the row either: zoomed all the way out, the camera stands there', () => {
    const [south, north] = [GRATITUDE_PILLARS[0].z, GRATITUDE_PILLARS[GRATITUDE_PILLARS.length - 1].z];
    expect(SQUARE_LAMPS.filter((lamp) => lamp.x > 0 && lamp.x < LAMP_ACROSS_X && lamp.z > north - 10 && lamp.z < south + 10)).toEqual([]);
    // They stand across the avenue instead: the light along it is the same.
    expect(SQUARE_LAMPS.filter((lamp) => lamp.x === LAMP_ACROSS_X).length).toBeGreaterThan(0);
    const across = SQUARE_LAMPS.filter((lamp) => lamp.x === LAMP_ACROSS_X);
    expect(across.every((lamp) => lamp.z > north - 12 && lamp.z < south + 20)).toBe(true);
    // Not inside one of the far sidewalk's trees.
    expect(across.filter((lamp) => TREES.some((tree) => Math.hypot(tree.x - lamp.x, tree.z - lamp.z) < 3))).toEqual([]);
  });

  it('shines from 19:00 to 07:00 Seoul time, the 23 beams meeting in one point over the row', () => {
    expect([18, 19, 23, 0, 3, 6, 7, 12].map(gratitudeLightsOn)).toEqual([false, true, true, true, true, true, false, false]);
    expect(BEAMS_MEET.y).toBeGreaterThan(GRATITUDE_STONE.height * 5);
    expect(BEAMS_MEET.z).toBeLessThan(GRATITUDE_PILLARS[0].z);
    expect(BEAMS_MEET.z).toBeGreaterThan(GRATITUDE_PILLARS[GRATITUDE_PILLARS.length - 1].z);
  });

  it('lets people walk in between the stones but not through them, and the plaque stands in front', () => {
    const [a, b] = [GRATITUDE_PILLARS[5], GRATITUDE_PILLARS[6]];
    expect(isFree(a.x + 2, (a.z + b.z) / 2, 0.3)).toBe(true);
    expect(isFree(a.x + 2, a.z, 0.3)).toBe(false);
    expect(isFree(a.x + 0.2, a.z, 0.3)).toBe(false);
    expect(isFree((GRATITUDE_PLAQUE.x0 + GRATITUDE_PLAQUE.x1) / 2, (GRATITUDE_PLAQUE.z0 + GRATITUDE_PLAQUE.z1) / 2, 0.3)).toBe(false);
    // In front of it, on the square's side, there is room to stand and read.
    expect(isFree(GRATITUDE_PLAQUE.x1 + 1.5, (GRATITUDE_PLAQUE.z0 + GRATITUDE_PLAQUE.z1) / 2, 0.3)).toBe(true);
    expect(GRATITUDE_PLAQUE.x0).toBeGreaterThan(GRATITUDE_PILLARS[0].x + GRATITUDE_STONE.length);
  });

  it('thanks them in English and, beside it, in Korean', () => {
    expect(THANKS_EN).toBe('Thank You for Your Service');
    expect(THANKS_KO).toBe('대한민국을 위해 헌신해 주셔서 감사합니다');
  });
});
