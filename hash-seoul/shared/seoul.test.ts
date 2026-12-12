import { describe, expect, it } from 'vitest';
import { christmasSeason, parseWeather, seoulClock, seoulTimeToday, sunPosition, weatherFromSymbol } from './seoul.ts';

const kst = (iso: string) => Date.parse(`${iso}+09:00`);

describe('Seoul time and sun', () => {
  it('reads the clock in Seoul whatever the machine says', () => {
    expect(seoulClock(Date.parse('2026-12-11T16:30:00Z'))).toMatchObject({ month: 12, day: 12, hour: 1, minute: 30 });
    expect(seoulTimeToday(kst('2026-12-12T08:00:00'), 21, 30)).toBe(kst('2026-12-12T21:30:00'));
  });

  it('puts the sun high in the south at midsummer noon and low at midwinter noon', () => {
    const summer = sunPosition(kst('2026-06-21T12:34:00'));
    expect(summer.altitude).toBeGreaterThan(74.5);
    expect(summer.altitude).toBeLessThan(77);
    expect(Math.abs(summer.azimuth - 180)).toBeLessThan(10);
    const winter = sunPosition(kst('2026-12-21T12:40:00'));
    expect(winter.altitude).toBeGreaterThan(28);
    expect(winter.altitude).toBeLessThan(30);
  });

  it('has it rise in the east in the morning, set in the west, and be down at night', () => {
    expect(sunPosition(kst('2026-12-12T07:00:00')).altitude).toBeLessThan(0);
    const morning = sunPosition(kst('2026-12-12T09:00:00'));
    expect(morning.altitude).toBeGreaterThan(0);
    expect(morning.azimuth).toBeGreaterThan(100);
    expect(morning.azimuth).toBeLessThan(160);
    expect(sunPosition(kst('2026-12-12T16:30:00')).azimuth).toBeGreaterThan(200);
    expect(sunPosition(kst('2026-12-12T23:00:00')).altitude).toBeLessThan(-30);
  });

  it('keeps the tree up from late November to the first week of January, Seoul time', () => {
    expect(christmasSeason(kst('2026-11-24T23:59:00'))).toBe(false);
    expect(christmasSeason(kst('2026-11-25T00:01:00'))).toBe(true);
    expect(christmasSeason(kst('2026-12-12T12:00:00'))).toBe(true);
    expect(christmasSeason(kst('2027-01-06T22:00:00'))).toBe(true);
    expect(christmasSeason(kst('2027-01-10T23:59:00'))).toBe(true);
    expect(christmasSeason(kst('2027-01-11T00:01:00'))).toBe(false);
    expect(christmasSeason(kst('2026-07-01T12:00:00'))).toBe(false);
  });
});

describe('weather', () => {
  it('maps the service symbols to the sky kinds', () => {
    const kind = (symbol: string) => weatherFromSymbol(symbol, null, null, null, 0).kind;
    expect(kind('clearsky_night')).toBe('clear');
    expect(kind('fair_day')).toBe('partly');
    expect(kind('partlycloudy_polartwilight')).toBe('partly');
    expect(kind('cloudy')).toBe('cloudy');
    expect(kind('fog')).toBe('fog');
    expect(kind('lightrainshowers_day')).toBe('rain');
    expect(kind('heavyrainandthunder')).toBe('storm');
    expect(kind('sleetshowers_night')).toBe('sleet');
    expect(kind('lightsnow')).toBe('snow');
  });

  it('rains harder with heavier symbols and more water, and is dry when it is not wet', () => {
    expect(weatherFromSymbol('lightrain', 90, null, 4, 0).precip).toBeLessThan(weatherFromSymbol('heavyrain', 90, null, 4, 0).precip);
    expect(weatherFromSymbol('rain', 100, 6, 4, 0).precip).toBe(1);
    expect(weatherFromSymbol('cloudy', 100, 0, 4, 0).precip).toBe(0);
    const snow = weatherFromSymbol('snow', 20, 0.8, -3.26, 5);
    expect(snow).toMatchObject({ kind: 'snow', temp: -3.3, at: 5 });
    expect(snow.cloud).toBeGreaterThanOrEqual(0.8);
  });

  it('keeps the royal guard hours: watch 09:30 to 16:30, the changing at 10:00 and 14:00, nothing on Tuesdays', async () => {
    const { guardDuty } = await import('./seoul.ts');
    // 2026-12-12 is a Saturday; Seoul is UTC+9.
    const seoul = (day: number, hour: number, minute: number, second = 0) => Date.UTC(2026, 11, day, hour - 9, minute, second);
    expect(guardDuty(seoul(12, 9, 0))).toEqual({ watch: false, ceremony: null, next: 10 });
    expect(guardDuty(seoul(12, 9, 45))).toEqual({ watch: true, ceremony: null, next: 10 });
    expect(guardDuty(seoul(12, 10, 5, 30))).toEqual({ watch: true, ceremony: 330, next: 14 });
    expect(guardDuty(seoul(12, 10, 20))).toEqual({ watch: true, ceremony: null, next: 14 });
    expect(guardDuty(seoul(12, 14, 19, 59)).ceremony).toBe(1199);
    expect(guardDuty(seoul(12, 17, 0))).toEqual({ watch: false, ceremony: null, next: null });
    // Tuesday the 15th: the palace is closed.
    expect(guardDuty(seoul(15, 10, 5))).toEqual({ watch: false, ceremony: null, next: null });
  });

  it('checks what comes over the network', () => {
    expect(parseWeather({ kind: 'rain', cloud: 0.9, precip: 0.5, temp: 3, at: 1 })).toEqual({ kind: 'rain', cloud: 0.9, precip: 0.5, temp: 3, at: 1 });
    expect(parseWeather({ kind: 'hail', cloud: 0.9, precip: 0.5, temp: 3, at: 1 })).toBeNull();
    expect(parseWeather({ kind: 'rain', cloud: '0.9', precip: 0.5, at: 1 })).toBeNull();
    expect(parseWeather({ kind: 'snow', cloud: 4, precip: -1, temp: 999, at: 1 })).toEqual({ kind: 'snow', cloud: 1, precip: 0, temp: 60, at: 1 });
    expect(parseWeather(null)).toBeNull();
  });
});
