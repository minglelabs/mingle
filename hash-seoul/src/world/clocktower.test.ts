import { describe, expect, it } from 'vitest';
import { CLOCK_TOWER, isFree } from '../../shared/map.ts';
import { handTurns, seoulTime } from './clocktower.ts';

describe('the clock tower', () => {
  it("tells Seoul's time, whatever the visitor's own time zone", () => {
    const at = Date.UTC(2026, 11, 13, 12, 30, 15);
    expect(seoulTime(at)).toEqual({ hour: 21, minute: 30, second: 15 });
    const turns = handTurns(at);
    // Half past nine on the face: the hour hand between 9 and 10, the minute hand at 6.
    expect(turns.hour).toBeCloseTo(9.5 / 12, 5);
    expect(turns.minute).toBeCloseTo(30.25 / 60, 5);
    expect(turns.second).toBeCloseTo(15 / 60, 5);
    // Midnight in Seoul (15:00 UTC) points straight up.
    expect(handTurns(Date.UTC(2026, 11, 13, 15, 0, 0))).toEqual({ hour: 0, minute: 0, second: 0 });
  });

  it('stands where nobody walks through it', () => {
    expect(isFree(CLOCK_TOWER.x, CLOCK_TOWER.z)).toBe(false);
    expect(isFree(CLOCK_TOWER.x - CLOCK_TOWER.half - 0.6, CLOCK_TOWER.z)).toBe(true);
  });
});
