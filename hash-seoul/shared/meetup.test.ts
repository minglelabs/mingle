import { describe, expect, it } from 'vitest';
import { meetup, holidayMoment, SEOUL_OFFSET_MS, squareWeather, CLEAR_WEATHER } from './seoul.ts';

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
    expect(holidayMoment(kst(2026, 12, 31, 23, 59, 50))).toEqual({ kind: 'newyear', left: 10 });
    expect(holidayMoment(kst(2027, 1, 1, 0, 0, 30))).toEqual({ kind: 'newyear', year: 2027 });
    expect(holidayMoment(kst(2026, 12, 31, 23, 58))).toBeNull();
  });

  it('does the same into Christmas Day, with snow from Christmas Eve evening', () => {
    expect(meetup(kst(2026, 12, 24, 23, 40))).toMatchObject({ kind: 'xmas', on: true });
    expect(holidayMoment(kst(2026, 12, 24, 23, 59, 55))).toEqual({ kind: 'xmas', left: 5 });
    expect(holidayMoment(kst(2026, 12, 25, 0, 1))).toEqual({ kind: 'xmas', merry: true });
    expect(squareWeather(CLEAR_WEATHER, kst(2026, 12, 24, 19)).kind).toBe('snow');
    expect(squareWeather(CLEAR_WEATHER, kst(2026, 12, 26, 1)).kind).toBe('clear');
  });
});
