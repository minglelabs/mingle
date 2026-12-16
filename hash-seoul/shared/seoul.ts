// Seoul's clock, sun and sky, shared by the world server (which fetches the
// weather) and the page (which paints it). Everything here is plain maths on a
// moment in time, so it runs the same anywhere: the visitor's own time zone
// never matters, only Seoul's.

/** Gwanghwamun, to four decimals (what the weather service accepts). */
export const SEOUL = { lat: 37.5759, lon: 126.9768 };
export const SEOUL_OFFSET_MS = 9 * 3600_000; // KST, no daylight saving

/** The wall clock in Seoul at this moment. */
export function seoulClock(ms: number): { year: number; month: number; day: number; hour: number; minute: number } {
  const date = new Date(ms + SEOUL_OFFSET_MS);
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate(), hour: date.getUTCHours(), minute: date.getUTCMinutes() };
}

/** The moment it is hh:mm today in Seoul (for previews such as ?time=21:30). */
export function seoulTimeToday(ms: number, hour: number, minute: number): number {
  const clock = seoulClock(ms);
  return Date.UTC(clock.year, clock.month - 1, clock.day, hour, minute) - SEOUL_OFFSET_MS;
}

/**
 * Where the sun stands over Gwanghwamun: altitude above the horizon and
 * azimuth from north toward east, both in degrees (NOAA's low-precision
 * formulas: well under a degree off, plenty for a sky).
 */
export function sunPosition(ms: number, lat = SEOUL.lat, lon = SEOUL.lon): { altitude: number; azimuth: number } {
  const rad = Math.PI / 180;
  const days = ms / 86_400_000 + 2440587.5 - 2451545.0; // days since J2000
  const meanLongitude = (280.46 + 0.9856474 * days) % 360;
  const meanAnomaly = ((357.528 + 0.9856003 * days) % 360) * rad;
  const eclipticLongitude = (meanLongitude + 1.915 * Math.sin(meanAnomaly) + 0.02 * Math.sin(2 * meanAnomaly)) * rad;
  const obliquity = (23.439 - 0.0000004 * days) * rad;
  const declination = Math.asin(Math.sin(obliquity) * Math.sin(eclipticLongitude));
  const rightAscension = Math.atan2(Math.cos(obliquity) * Math.sin(eclipticLongitude), Math.cos(eclipticLongitude));
  const siderealDeg = (280.46061837 + 360.98564736629 * days + lon) % 360;
  const hourAngle = siderealDeg * rad - rightAscension;
  const latRad = lat * rad;
  const altitude = Math.asin(Math.sin(latRad) * Math.sin(declination) + Math.cos(latRad) * Math.cos(declination) * Math.cos(hourAngle));
  const azimuth = Math.atan2(-Math.sin(hourAngle), Math.tan(declination) * Math.cos(latRad) - Math.sin(latRad) * Math.cos(hourAngle));
  return { altitude: altitude / rad, azimuth: ((azimuth / rad) % 360 + 360) % 360 };
}

/**
 * Gwanghwamun's royal gate guard, as the palace keeps it: guards stand watch
 * at the gate from 09:30 to 16:30, and the changing of the guard is at 10:00
 * and 14:00 (20 minutes). The palace closes on Tuesdays, and so does the guard.
 */
export const GUARD_CEREMONY = { starts: [10, 14], seconds: 20 * 60, watch: { from: 9.5, to: 16.5 } };

export function guardDuty(ms: number): { watch: boolean; ceremony: number | null; next: number | null } {
  const date = new Date(ms + SEOUL_OFFSET_MS);
  if (date.getUTCDay() === 2) return { watch: false, ceremony: null, next: null };
  const seconds = date.getUTCHours() * 3600 + date.getUTCMinutes() * 60 + date.getUTCSeconds() + date.getUTCMilliseconds() / 1000;
  let ceremony: number | null = null;
  let next: number | null = null;
  for (const hour of GUARD_CEREMONY.starts) {
    const since = seconds - hour * 3600;
    if (since >= 0 && since < GUARD_CEREMONY.seconds) ceremony = since;
    if (since < 0 && next === null) next = hour;
  }
  const watch = seconds >= GUARD_CEREMONY.watch.from * 3600 && seconds < GUARD_CEREMONY.watch.to * 3600;
  return { watch, ceremony, next };
}

/**
 * When people meet on purpose: every night at 21:00 Seoul time for an hour, and on New Year's Eve from 23:30 to
 * 00:30 for the countdown, at the Wishing Ribbon Tree in front of King Sejong (`MEETUP.spot`). A few visitors a day
 * only meet when they come at the same time; the entry screen and the map sheet say when.
 */
export const MEETUP = { spot: 'tree', nightly: { hour: 21, minute: 0, minutes: 60 }, newYear: { hour: 23, minute: 30, minutes: 60 }, xmas: { hour: 23, minute: 30, minutes: 60 } };

export type Meetup = { kind: 'nightly' | 'newyear' | 'xmas'; on: boolean; startsAt: number; endsAt: number };

/** The meetup going on now, else the next one. */
export function meetup(ms: number): Meetup {
  const today = seoulClock(ms);
  const found: Meetup[] = [];
  for (let offset = -1; offset <= 1; offset++) {
    const day = Date.UTC(today.year, today.month - 1, today.day + offset) - SEOUL_OFFSET_MS;
    const date = new Date(day + SEOUL_OFFSET_MS);
    const add = (kind: Meetup['kind'], at: { hour: number; minute: number; minutes: number }) => {
      const startsAt = day + (at.hour * 60 + at.minute) * 60_000;
      const endsAt = startsAt + at.minutes * 60_000;
      if (endsAt > ms) found.push({ kind, on: startsAt <= ms, startsAt, endsAt });
    };
    add('nightly', MEETUP.nightly);
    if (date.getUTCMonth() === 11 && date.getUTCDate() === 31) add('newyear', MEETUP.newYear);
    if (date.getUTCMonth() === 11 && date.getUTCDate() === 24) add('xmas', MEETUP.xmas);
  }
  found.sort((a, b) => (a.on !== b.on ? (a.on ? -1 : 1) : a.startsAt - b.startsAt));
  return found[0];
}

export type Moment = { kind: 'newyear' | 'xmas'; left: number } | { kind: 'newyear'; year: number } | { kind: 'xmas'; merry: true };

/**
 * Around Seoul's midnight into Christmas Day and into the new year: seconds left in the last minute (`left`),
 * then the first 90 s after it (the year, or Merry Christmas).
 */
export function holidayMoment(ms: number): Moment | null {
  const { year } = seoulClock(ms);
  const midnight = (y: number, month: number, day: number) => Date.UTC(y, month - 1, day) - SEOUL_OFFSET_MS;
  const newYear = midnight(year, 1, 1);
  if (ms >= newYear && ms - newYear < 90_000) return { kind: 'newyear', year };
  const xmas = midnight(year, 12, 25);
  if (ms >= xmas && ms - xmas < 90_000) return { kind: 'xmas', merry: true };
  for (const [kind, at] of [['newyear', midnight(year + 1, 1, 1)], ['xmas', xmas]] as const) {
    const left = (at - ms) / 1000;
    if (left > 0 && left <= 60) return { kind, left: Math.ceil(left) };
  }
  return null;
}

/** Christmas Eve evening to the end of Christmas Day (Seoul time): it always snows on the square, whatever Seoul's sky does. */
export function whiteChristmas(ms: number): boolean {
  const { month, day, hour } = seoulClock(ms);
  return month === 12 && ((day === 24 && hour >= 18) || day === 25);
}

/** The weather the square shows: Seoul's reading, turned to snow for a white Christmas. */
export function squareWeather(weather: Weather, ms: number): Weather {
  if (!whiteChristmas(ms)) return weather;
  const snowing = weather.kind === 'snow';
  return { ...weather, kind: 'snow', cloud: Math.max(0.7, weather.cloud), precip: snowing ? Math.max(0.35, weather.precip) : 0.45 };
}

/** The year-end season in Seoul: the square puts up its Christmas tree late November and takes it down after the first week of January. */
export function christmasSeason(ms: number): boolean {
  const { year, month, day } = seoulClock(ms);
  if (year === 2027 && month === 1) return day <= 10;
  return (month === 11 && day >= 25) || month === 12 || (month === 1 && day <= 6);
}

// ---------------------------------------------------------------- weather

export type WeatherKind = 'clear' | 'partly' | 'cloudy' | 'fog' | 'rain' | 'storm' | 'sleet' | 'snow';
export const WEATHER_KINDS: ReadonlyArray<WeatherKind> = ['clear', 'partly', 'cloudy', 'fog', 'rain', 'storm', 'sleet', 'snow'];

export type Weather = {
  kind: WeatherKind;
  /** 0..1: how much of the sky is cloud. */
  cloud: number;
  /** 0..1: how hard it rains or snows (0 when dry). */
  precip: number;
  /** Air temperature in °C, when known. */
  temp: number | null;
  /** When the reading was taken (ms). */
  at: number;
};

/** What the page shows before (or without) a reading: a clear sky. */
export const CLEAR_WEATHER: Weather = { kind: 'clear', cloud: 0.1, precip: 0, temp: null, at: 0 };

/**
 * A weather service symbol (MET Norway's, such as "lightrainshowers_night" or
 * "heavysnow") to the few kinds the sky knows. Amount in mm over the next hour.
 */
export function weatherFromSymbol(symbol: string, cloudPercent: number | null, rainMm: number | null, temp: number | null, at: number): Weather {
  const code = symbol.replace(/_(day|night|polartwilight)$/, '');
  const strength = code.startsWith('light') ? 0.35 : code.startsWith('heavy') ? 1 : 0.65;
  const fromAmount = rainMm === null ? null : Math.min(1, Math.max(0.2, rainMm / 4));
  const precip = fromAmount === null ? strength : Math.max(strength * 0.6, fromAmount);
  let kind: WeatherKind;
  if (code.includes('snow')) kind = 'snow';
  else if (code.includes('sleet')) kind = 'sleet';
  else if (code.includes('thunder')) kind = 'storm';
  else if (code.includes('rain')) kind = 'rain';
  else if (code === 'fog') kind = 'fog';
  else if (code === 'cloudy') kind = 'cloudy';
  else if (code === 'partlycloudy' || code === 'fair') kind = 'partly';
  else kind = 'clear';
  const wet = kind === 'rain' || kind === 'storm' || kind === 'sleet' || kind === 'snow';
  const cloudDefault = kind === 'clear' ? 0.08 : kind === 'partly' ? 0.4 : 0.95;
  const cloud = cloudPercent === null ? cloudDefault : Math.min(1, Math.max(wet || kind === 'cloudy' || kind === 'fog' ? 0.8 : 0, cloudPercent / 100));
  return { kind, cloud: round2(cloud), precip: wet ? round2(precip) : 0, temp: temp === null ? null : Math.round(temp * 10) / 10, at };
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/** A weather report from the network, checked field by field (it comes from outside). */
export function parseWeather(value: unknown): Weather | null {
  if (!value || typeof value !== 'object') return null;
  const record = value as Record<string, unknown>;
  if (!WEATHER_KINDS.includes(record.kind as WeatherKind)) return null;
  const number = (field: unknown, min: number, max: number) => (typeof field === 'number' && Number.isFinite(field) ? Math.min(max, Math.max(min, field)) : null);
  const cloud = number(record.cloud, 0, 1);
  const precip = number(record.precip, 0, 1);
  const at = number(record.at, 0, Number.MAX_SAFE_INTEGER);
  if (cloud === null || precip === null || at === null) return null;
  return { kind: record.kind as WeatherKind, cloud, precip, temp: number(record.temp, -60, 60), at };
}
