import { entryRef, entryVia } from '../shared/protocol.ts';
// Where the client finds its servers, and the few names and links the whole
// app shares. The service name lives here alone, so renaming it is one edit.

import { WEATHER_KINDS, seoulTimeToday, type Weather, type WeatherKind } from '../shared/seoul.ts';
import { QUALITY_SETTINGS, type QualitySetting } from './world/quality.ts';

export const SERVICE_NAME = 'Hash Seoul';
export const PARENT_APP_NAME = 'HashChat';

export const STORE_URL = {
  ios: 'https://apps.apple.com/app/id6759795134',
  android: 'https://play.google.com/store/apps/details?id=com.minglelabs.mingle.rn&referrer=utm_source%3Dhash-seoul',
};
/** Opens the HashChat app when it is installed (the lounge tab will host this world). */
export const APP_DEEP_LINK = 'mingle://seoul';

type Env = { VITE_SEOUL_SERVER?: string; VITE_HASHCHAT_API?: string; DEV?: boolean };
const env = (import.meta as unknown as { env: Env }).env ?? {};

const query = new URLSearchParams(typeof location === 'undefined' ? '' : location.search);
const fragment = new URLSearchParams(typeof location === 'undefined' ? '' : location.hash.replace(/^#/, ''));
const hostname = typeof location === 'undefined' ? 'localhost' : location.hostname;
const host = typeof location === 'undefined' ? 'localhost' : location.host;
const secure = typeof location !== 'undefined' && location.protocol === 'https:';

/**
 * A link may point this page at another server only on a developer's own
 * machine: on the real site a crafted link could otherwise send a visitor's
 * microphone to somebody else's server.
 */
const local = hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]' || hostname.endsWith('.localhost') || !!env.DEV;
const override = (name: string) => (local ? query.get(name) : null);

function trimSlash(value: string): string {
  return value.replace(/\/+$/, '');
}

export const config = {
  /**
   * The world server (WebSocket). On a developer's machine it is the same host
   * on port 4311; deployed, it is the address the page itself came from (the
   * world server serves the page), unless the build names another.
   */
  serverUrl: trimSlash(override('server') || env.VITE_SEOUL_SERVER || (local ? `${secure ? 'wss' : 'ws'}://${hostname}:4311` : `${secure ? 'wss' : 'ws'}://${host}`)),
  /** The HashChat backend that signs tickets. Empty = none (a local world server lets guests in without one). */
  apiUrl: trimSlash(override('api') || env.VITE_HASHCHAT_API || ''),
  /** A ticket handed over by HashChat itself (in-app: the visitor is already signed in). Kept in the fragment, so it never reaches a server log. */
  ticket: fragment.get('ticket') ?? '',
  /** Shown inside the HashChat app: no app download; sign-in and what follows leaving are the app's job. */
  embed: query.get('embed') === '1',
  /** Which copy of the map to join, when a link names one. */
  instance: query.get('i'),
  local,
  /**
   * How this visit came in (for the counts only): the link's own tag (`via`, or `utm_source` on a link posted
   * elsewhere; an invitation is 'invite'), and the site it came from (`ref` from one of our link pages, else the
   * browser's referrer when it is another site). Only a host is kept, never a whole address.
   */
  entry: (() => {
    const via = entryVia(query.get('via')) ?? entryVia(query.get('utm_source')) ?? (query.get('join') || query.get('near') ? 'invite' : null);
    let referrer: string | null = null;
    try {
      const from = typeof document !== 'undefined' && document.referrer ? new URL(document.referrer).host : '';
      referrer = from && from !== host ? from : null;
    } catch {
      // no referrer
    }
    return { via, ref: entryRef(query.get('ref')) ?? entryRef(referrer) };
  })(),
  /** The visitor came by somebody's invitation link (`/i` on the world server leads here): that person's code, and where they stood. */
  invited: (() => {
    const code = (query.get('join') ?? '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 16);
    const [x, z] = (query.get('near') ?? '').split(',').map(Number);
    const near = Number.isFinite(x) && Number.isFinite(z) ? { x, z } : null;
    return code || near ? { code, near } : null;
  })(),
  /** The link that brought the visitor carried a fish pastry (`/b` on the world server leads here): its filling and who sent it. */
  gift: query.get('gift') === 'c' || query.get('gift') === 'r' ? { cream: query.get('gift') === 'c', from: (query.get('from') ?? '').replace(/[\u0000-\u001f<>]/g, '').slice(0, 16) } : null,
  /** QA: skip the entry screen. */
  auto: local && query.get('auto') === '1',
  /** Newcomers come down out of the sky like a comet. On a developer's machine `?intro=0` has them simply stand there (QA walks at once). */
  intro: override('intro') !== '0',
  /** Previews on a developer's machine: `?time=21:30` (Seoul), `?weather=rain`, `?season=xmas|none`. */
  sky: skyPreview(),
  /** QA on a developer's machine: `?palace=open` keeps the palace open through the night. */
  palaceHours: override('palace') !== 'open',
  /** QA on a developer's machine: `?quality=low` draws on that tier whatever the visitor picked. */
  quality: QUALITY_SETTINGS.includes(override('quality') as QualitySetting) ? (override('quality') as QualitySetting) : null,
};

function skyPreview(): { at?: number; weather?: Weather; christmas?: boolean } {
  const preview: { at?: number; weather?: Weather; christmas?: boolean } = {};
  const time = /^(\d{1,2}):(\d{2})$/.exec(override('time') ?? '');
  if (time) preview.at = seoulTimeToday(Date.now(), Number(time[1]), Number(time[2]));
  const kind = override('weather');
  if (kind && WEATHER_KINDS.includes(kind as WeatherKind)) {
    const wet = kind === 'rain' || kind === 'storm' || kind === 'sleet' || kind === 'snow';
    preview.weather = { kind: kind as WeatherKind, cloud: kind === 'clear' ? 0.05 : kind === 'partly' ? 0.4 : 0.95, precip: wet ? 0.75 : 0, temp: kind === 'snow' ? -2 : 6, at: Date.now() };
  }
  const season = override('season');
  if (season === 'xmas' || season === 'none') preview.christmas = season === 'xmas';
  return preview;
}

/** Where the links to send outside live: the world server answers them (the same address as the page, once deployed). */
export function siteUrl(): string {
  return serverHttpUrl();
}

export function serverHttpUrl(): string {
  return config.serverUrl.replace(/^ws/, 'http');
}

export type Platform = 'ios' | 'android' | 'desktop';

export function platform(): Platform {
  const agent = typeof navigator === 'undefined' ? '' : navigator.userAgent;
  if (/iPhone|iPad|iPod/i.test(agent) || (/Macintosh/i.test(agent) && typeof navigator !== 'undefined' && navigator.maxTouchPoints > 1)) return 'ios';
  if (/Android/i.test(agent)) return 'android';
  return 'desktop';
}

/** A stable id for this browser: the guest's identity, and what their free AI minutes are counted against. */
export function deviceId(): string {
  const key = 'hash-seoul:device';
  try {
    const saved = localStorage.getItem(key);
    if (saved && /^[a-z0-9-]{8,64}$/.test(saved)) return saved;
    const fresh = (crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`).toLowerCase();
    localStorage.setItem(key, fresh);
    return fresh;
  } catch {
    return `tmp-${Math.random().toString(36).slice(2, 12)}`;
  }
}
