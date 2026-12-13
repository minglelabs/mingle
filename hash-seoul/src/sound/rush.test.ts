import { describe, expect, it } from 'vitest';
import { FALL_SEC, arrivalPose, cloudiness } from '../world/arrival.ts';
import { passMix, rushMix } from './rush.ts';

/** The dive as it goes when the server answers at once: the mix at each thirtieth of a second. */
const dive = () => {
  const steps = [];
  for (let t = 0; t < FALL_SEC; t += 1 / 30) {
    const pose = arrivalPose(t, 0, 1);
    steps.push({ t, cloud: cloudiness(pose.y + 3), mix: rushMix(t, cloudiness(pose.y + 3), pose.twirl) });
  }
  return steps;
};

describe('the rush of air of a dive', () => {
  it('is heard from the tap on, not only near the ground', () => {
    expect(rushMix(0).level).toBe(0);
    expect(rushMix(0.25).level).toBeGreaterThan(0.4);
    expect(rushMix(1).level).toBeGreaterThan(0.35);
  });

  it('grows louder, higher and airier as the ground comes up', () => {
    const early = rushMix(1.2);
    const late = rushMix(4.8);
    expect(late.level).toBeGreaterThan(early.level * 1.6);
    expect(late.bodyHz).toBeGreaterThan(early.bodyHz * 1.6);
    expect(late.whistleHz).toBeGreaterThan(early.whistleHz * 1.8);
    expect(late.air).toBeGreaterThan(early.air * 2);
    expect(late.whistle).toBeGreaterThan(early.whistle * 2);
    // In the clear, second by second, it never falls back.
    for (let t = 1; t < 4.9; t += 0.1) expect(rushMix(t + 0.1).whistleHz).toBeGreaterThan(rushMix(t).whistleHz);
  });

  it('is muffled inside the clouds and wide open under them', () => {
    const clear = rushMix(2.3, 0);
    const inside = rushMix(2.3, 1);
    expect(clear.openHz).toBeGreaterThan(10_000);
    expect(inside.openHz).toBeLessThan(800);
    expect(inside.level).toBeLessThan(clear.level);
    expect(inside.level).toBeGreaterThan(0.25);
    // The real dive goes through the deck in its third second and is out of it well before the ground.
    const steps = dive();
    const deepest = steps.reduce((most, step) => (step.cloud > most.cloud ? step : most));
    expect(deepest.cloud).toBeGreaterThan(0.95);
    expect(deepest.t).toBeGreaterThan(1.8);
    expect(deepest.t).toBeLessThan(2.9);
    expect(steps.filter((step) => step.t > 3.6).every((step) => step.mix.openHz > 9000)).toBe(true);
  });

  it('sweeps from ear to ear with the roll, and stays in the middle otherwise', () => {
    const pans = dive().map((step) => step.mix.pan);
    expect(Math.max(...pans)).toBeGreaterThan(0.5);
    expect(Math.min(...pans)).toBeLessThan(-0.5);
    expect(Math.abs(rushMix(1).pan)).toBeLessThan(0.15);
    expect(Math.abs(rushMix(4.5).pan)).toBeLessThan(0.15);
  });

  it('keeps every number where a filter and a loudspeaker can take it', () => {
    for (let t = -0.5; t <= FALL_SEC + 1; t += 0.05) {
      for (const cloud of [0, 0.5, 1]) {
        for (const twirl of [0, Math.PI / 2, Math.PI, Math.PI * 1.5, Math.PI * 2]) {
          const mix = rushMix(t, cloud, twirl);
          for (const value of Object.values(mix)) expect(Number.isFinite(value)).toBe(true);
          expect(mix.level).toBeGreaterThanOrEqual(0);
          expect(mix.level).toBeLessThanOrEqual(1);
          expect(mix.air).toBeLessThanOrEqual(1);
          expect(mix.whistle).toBeLessThanOrEqual(1);
          expect(mix.bodyHz).toBeGreaterThan(300);
          expect(mix.whistleHz).toBeLessThan(4000);
          expect(mix.openHz).toBeGreaterThan(500);
          expect(Math.abs(mix.pan)).toBeLessThanOrEqual(1);
        }
      }
    }
  });

  it('waits in the clouds as the same soft wind, however long the server takes', () => {
    // The clock of a dive that waits stands still: the same numbers in, the same sound out.
    expect(rushMix(2.3, 1, 0)).toEqual(rushMix(2.3, 1, 0));
    expect(rushMix(2.3, 1, 0).flutter).toBeGreaterThan(0.1);
  });
});

describe("somebody else's comet, heard from the ground", () => {
  it('comes out of nothing, rises as it nears and is softer the farther it lands', () => {
    expect(passMix(0, 1).level).toBe(0);
    expect(passMix(1, 1).level).toBeGreaterThan(passMix(0.5, 1).level * 3);
    expect(passMix(1, 1).whistleHz).toBeGreaterThan(passMix(0, 1).whistleHz * 2);
    expect(passMix(1, 0.2).level).toBeLessThan(passMix(1, 0.8).level / 3);
    expect(passMix(1, 5).level).toBeLessThanOrEqual(0.85);
  });
});
