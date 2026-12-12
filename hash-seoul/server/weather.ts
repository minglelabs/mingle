// Seoul's weather for the sky over the square. The world server asks MET
// Norway's forecast service (free, CC BY 4.0: credited on the map sheet) for
// the coming hour at Gwanghwamun every ten minutes, never sooner than the
// answer says it may change, and hands every page the same reading. Pages
// never call the service themselves, so no visitor's address leaves for it.
//
// SEOUL_WEATHER: 'met' (the default) asks the service; 'off' keeps a clear
// sky; any of the sky's kinds ('rain', 'snow', ...) fixes the weather, for a
// preview. SEOUL_WEATHER_UA names this server to the service (it asks for a
// way to reach whoever runs it; set it in production).

import { CLEAR_WEATHER, SEOUL, WEATHER_KINDS, weatherFromSymbol, type Weather, type WeatherKind } from '../shared/seoul.ts';

const EVERY_MS = 10 * 60_000;
const TIMEOUT_MS = 8_000;
/** A reading older than this is dropped: better a clear sky than a stale storm. */
const STALE_MS = 3 * 3600_000;
const URL = `https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${SEOUL.lat}&lon=${SEOUL.lon}`;

type Fetch = (url: string, init: { headers: Record<string, string>; signal: AbortSignal }) => Promise<{ status: number; headers: { get(name: string): string | null }; json(): Promise<unknown> }>;

/** The reading for the hour now out of a locationforecast answer, or null when it holds none. */
export function readForecast(body: unknown, now: number): Weather | null {
  const series = (body as { properties?: { timeseries?: unknown[] } })?.properties?.timeseries;
  if (!Array.isArray(series)) return null;
  // The last entry that is not in the future (the first one is usually this hour).
  let entry: Record<string, unknown> | null = null;
  for (const item of series) {
    const time = Date.parse(String((item as { time?: unknown }).time));
    if (!Number.isFinite(time)) continue;
    if (time <= now + 30 * 60_000) entry = item as Record<string, unknown>;
    else break;
  }
  if (!entry) return null;
  const data = entry.data as { instant?: { details?: Record<string, unknown> }; next_1_hours?: { summary?: { symbol_code?: unknown }; details?: Record<string, unknown> } } | undefined;
  const symbol = data?.next_1_hours?.summary?.symbol_code;
  if (typeof symbol !== 'string') return null;
  const number = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : null);
  return weatherFromSymbol(symbol, number(data?.instant?.details?.cloud_area_fraction), number(data?.next_1_hours?.details?.precipitation_amount), number(data?.instant?.details?.air_temperature), Date.parse(String(entry.time)));
}

export class SeoulWeather {
  private reading: Weather | null = null;
  private lastModified = '';
  private timer: NodeJS.Timeout | null = null;
  /** Called whenever the reading changes. */
  onChange: (weather: Weather) => void = () => {};

  constructor(
    private readonly mode: string,
    private readonly userAgent: string,
    private readonly fetcher: Fetch = fetch as unknown as Fetch,
    private readonly clock: () => number = Date.now,
  ) {
    if (WEATHER_KINDS.includes(mode as WeatherKind)) {
      const kind = mode as WeatherKind;
      const wet = kind === 'rain' || kind === 'storm' || kind === 'sleet' || kind === 'snow';
      this.reading = { kind, cloud: kind === 'clear' ? 0.05 : kind === 'partly' ? 0.4 : 0.95, precip: wet ? 0.7 : 0, temp: null, at: clock() };
    }
  }

  /** What pages should show now. */
  get current(): Weather {
    if (!this.reading) return CLEAR_WEATHER;
    if (this.mode === 'met' && this.clock() - this.reading.at > STALE_MS) return CLEAR_WEATHER;
    return this.reading;
  }

  start(): void {
    if (this.mode !== 'met' || this.timer) return;
    const run = async () => {
      const wait = await this.refresh().catch(() => EVERY_MS);
      this.timer = setTimeout(run, wait);
      this.timer.unref?.();
    };
    void run();
  }

  stop(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  /** One request; returns how long to wait before the next. */
  async refresh(): Promise<number> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const headers: Record<string, string> = { 'User-Agent': this.userAgent, Accept: 'application/json' };
      if (this.lastModified) headers['If-Modified-Since'] = this.lastModified;
      const response = await this.fetcher(URL, { headers, signal: controller.signal });
      const expires = Date.parse(response.headers.get('expires') ?? '');
      const wait = Number.isFinite(expires) ? Math.max(EVERY_MS, expires - this.clock()) : EVERY_MS;
      if (response.status === 304) return wait;
      if (response.status !== 200) {
        console.warn(`[seoul] weather: the service answered ${response.status}`);
        return response.status === 429 || response.status === 403 ? EVERY_MS * 3 : EVERY_MS;
      }
      this.lastModified = response.headers.get('last-modified') ?? '';
      const reading = readForecast(await response.json(), this.clock());
      if (reading) this.set(reading);
      return wait;
    } catch (error) {
      console.warn('[seoul] weather: no reading', error instanceof Error ? error.message : error);
      return EVERY_MS;
    } finally {
      clearTimeout(timeout);
    }
  }

  private set(reading: Weather): void {
    const before = this.reading;
    this.reading = reading;
    if (!before || before.kind !== reading.kind || before.cloud !== reading.cloud || before.precip !== reading.precip || before.temp !== reading.temp) this.onChange(reading);
  }
}
