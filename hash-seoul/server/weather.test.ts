import { describe, expect, it } from 'vitest';
import { SeoulWeather, readForecast } from './weather.ts';

const NOW = Date.parse('2026-12-12T05:10:00Z');

function forecast(symbol: string, cloud: number, mm: number, temp: number) {
  return {
    properties: {
      timeseries: [
        { time: '2026-12-12T04:00:00Z', data: { instant: { details: { cloud_area_fraction: 10, air_temperature: 1 } }, next_1_hours: { summary: { symbol_code: 'clearsky_day' }, details: { precipitation_amount: 0 } } } },
        { time: '2026-12-12T05:00:00Z', data: { instant: { details: { cloud_area_fraction: cloud, air_temperature: temp } }, next_1_hours: { summary: { symbol_code: symbol }, details: { precipitation_amount: mm } } } },
        { time: '2026-12-12T06:00:00Z', data: { instant: { details: { cloud_area_fraction: 0, air_temperature: 9 } }, next_1_hours: { summary: { symbol_code: 'clearsky_day' }, details: { precipitation_amount: 0 } } } },
      ],
    },
  };
}

function reply(status: number, body: unknown, headers: Record<string, string> = {}) {
  return { status, headers: { get: (name: string) => headers[name.toLowerCase()] ?? null }, json: async () => body };
}

describe('Seoul weather', () => {
  it('reads the hour now from a forecast', () => {
    expect(readForecast(forecast('lightsnow', 100, 0.4, -2), NOW)).toMatchObject({ kind: 'snow', temp: -2 });
    expect(readForecast({ properties: {} }, NOW)).toBeNull();
    expect(readForecast('nonsense', NOW)).toBeNull();
  });

  it('asks the service with its own name, remembers the answer and tells the pages once', async () => {
    const asked: Array<Record<string, string>> = [];
    const answers = [
      reply(200, forecast('rain', 100, 2, 4), { 'last-modified': 'Sat, 12 Dec 2026 05:00:00 GMT', expires: new Date(NOW + 30 * 60_000).toUTCString() }),
      reply(304, null),
    ];
    const weather = new SeoulWeather('met', 'test-agent/1.0', async (_url, init) => {
      asked.push(init.headers);
      return answers.shift()!;
    }, () => NOW);
    const told: string[] = [];
    weather.onChange = (reading) => told.push(reading.kind);
    expect(weather.current.kind).toBe('clear');
    const wait = await weather.refresh();
    expect(wait).toBeGreaterThanOrEqual(29 * 60_000);
    expect(weather.current).toMatchObject({ kind: 'rain', temp: 4 });
    await weather.refresh();
    expect(asked[0]['User-Agent']).toBe('test-agent/1.0');
    expect(asked[1]['If-Modified-Since']).toBe('Sat, 12 Dec 2026 05:00:00 GMT');
    expect(told).toEqual(['rain']);
  });

  it('keeps a clear sky when the service fails, and drops a stale reading', async () => {
    let now = NOW;
    let fail = false;
    const weather = new SeoulWeather('met', 'ua', async () => {
      if (fail) throw new Error('offline');
      return reply(200, forecast('heavyrain', 100, 8, 3));
    }, () => now);
    await weather.refresh();
    expect(weather.current.kind).toBe('rain');
    fail = true;
    expect(await weather.refresh()).toBe(10 * 60_000);
    expect(weather.current.kind).toBe('rain');
    now += 4 * 3600_000;
    expect(weather.current.kind).toBe('clear');
  });

  it('can be fixed for a preview, or switched off', async () => {
    let calls = 0;
    const fetcher = async () => {
      calls++;
      return reply(200, forecast('rain', 100, 2, 4));
    };
    expect(new SeoulWeather('snow', 'ua', fetcher).current).toMatchObject({ kind: 'snow', precip: 0.7 });
    const off = new SeoulWeather('off', 'ua', fetcher);
    off.start();
    expect(off.current.kind).toBe('clear');
    expect(calls).toBe(0);
  });
});
