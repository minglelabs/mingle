import { describe, expect, it } from 'vitest';
import { FrameJudge, guessTier, lowerTier, tierSpec } from './quality.ts';

const run = (judge: FrameJudge, ms: number, seconds: number, jitter = 0) => {
  let down = 0;
  for (let t = 0, k = 0; t < seconds * 1000; k++) {
    const frame = ms + (k % 2 ? jitter : -jitter);
    t += frame;
    if (judge.frame(frame)) down++;
  }
  return down;
};

describe('drawing quality', () => {
  it('guesses a tier from what the browser tells', () => {
    const phone = { maxTexture: 8192, coarse: true };
    expect(guessTier({ ...phone, gpu: 'Apple GPU' })).toBe('high');
    expect(guessTier({ ...phone, gpu: 'Adreno (TM) 740', memoryGb: 8, cores: 8 })).toBe('high');
    expect(guessTier({ ...phone, gpu: 'Mali-G52', memoryGb: 4, cores: 8 })).toBe('low');
    expect(guessTier({ ...phone, gpu: 'Adreno (TM) 619', memoryGb: 4, cores: 8 })).toBe('low');
    expect(guessTier({ ...phone, gpu: 'Mali-G68', memoryGb: 6, cores: 8 })).toBe('medium');
    expect(guessTier({ ...phone, gpu: 'Apple GPU', saveData: true })).toBe('low');
    expect(guessTier({ ...phone, effectiveType: '2g' })).toBe('low');
    expect(guessTier({ maxTexture: 16384, coarse: false, gpu: 'ANGLE (Apple, ANGLE Metal Renderer: Apple M2)' })).toBe('high');
    expect(guessTier({ maxTexture: 16384, coarse: false, gpu: 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device))' })).toBe('low');
    expect(guessTier({ maxTexture: 2048, coarse: false })).toBe('low');
  });

  it('draws fewer pixels and particles on lower tiers', () => {
    expect(tierSpec('high', 3, true).pixelRatio).toBe(1.75);
    expect(tierSpec('high', 2, false).pixelRatio).toBe(2);
    expect(tierSpec('medium', 3, true).pixelRatio).toBe(1.35);
    expect(tierSpec('low', 3, true)).toEqual({ pixelRatio: 1, particles: 0.3, extras: false });
    expect(lowerTier('high')).toBe('medium');
    expect(lowerTier('low')).toBe('low');
  });

  it('steps down only when frames stay slow, not for a capped 30 or a hidden tab', () => {
    expect(run(new FrameJudge(), 16.7, 20)).toBe(0);
    // 20 frames a second: down after settling and one window (5.5 s), and again after settling and a window more (11 s).
    expect(run(new FrameJudge(), 50, 12)).toBe(2);
    // Low-power mode: a steady 30.
    expect(run(new FrameJudge(), 33.3, 20, 0.5)).toBe(0);
    // An uneven 30 is a slow device.
    expect(run(new FrameJudge(), 33.3, 9, 12)).toBeGreaterThan(0);
    // Long gaps (a hidden tab) are skipped.
    const judge = new FrameJudge();
    for (let index = 0; index < 50; index++) expect(judge.frame(1000)).toBe(false);
  });
});
