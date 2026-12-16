import { describe, expect, it } from 'vitest';
import { meetup, newYearMoment, SEOUL_OFFSET_MS } from './seoul.ts';

const kst = (y: number, m: number, d: number, h: number, min = 0, s = 0) => Date.UTC(y, m - 1, d, h, min, s) - SEOUL_OFFSET_MS;

describe('meetup', () => {
  it('is on from 21:00 to 22:00, and otherwise names the next one', () => {
    expect(meetup(kst(2026, 12, 16, 21, 30))).toMatchObject({ kind: 'nightly', on: true });
    expect(meetup(kst(2026, 12, 16, 20, 0))).toMatchObject({ on: false, startsAt: kst(2026, 12, 16, 21) });
    expect(meetup(kst(2026, 12, 16, 22, 0))).toMatchObject({ on: false, startsAt: kst(2026, 12, 17, 21) });
  });

  it('holds the countdown on New Year\'s Eve, past midnight', () => {
    expect(meetup(kst(2026, 12, 31, 22, 30))).toMatchObject({ kind: 'newyear', on: false, startsAt: kst(2026, 12, 31, 23, 30) });
    expect(meetup(kst(2027, 1, 1, 0, 10))).toMatchObject({ kind: 'newyear', on: true });
  });

  it('counts the last minute of the year, then greets the new one', () => {
    expect(newYearMoment(kst(2026, 12, 31, 23, 59, 50))).toEqual({ left: 10 });
    expect(newYearMoment(kst(2027, 1, 1, 0, 0, 30))).toEqual({ year: 2027 });
    expect(newYearMoment(kst(2026, 12, 31, 23, 58))).toBeNull();
  });
});
