import { describe, expect, it } from 'vitest';
import { isFree } from '../../shared/map.ts';
import { handTurns, seoulTime, marketClock } from './clocktower.ts';

describe('the market clock', () => {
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

  it('clears the former tower and updates all three market hands',()=>{
    expect(isFree(16,385)).toBe(true);
    const clock=marketClock();
    clock.update(Date.UTC(2026,11,14,0,30,15));
    expect(clock.group.getObjectByName('clock-hour')?.rotation.z).toBeCloseTo(-Math.PI*9.5/6);
    expect(clock.group.getObjectByName('clock-minute')?.rotation.z).toBeCloseTo(-Math.PI*30.25/30);
    clock.update(Date.UTC(2026,11,14,0,30,16));
    expect(clock.group.getObjectByName('clock-second')?.rotation.z).toBeCloseTo(-Math.PI*16/30);
  });
});
