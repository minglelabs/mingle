// The world server's settings, all from the environment (see README.md).

import { GUEST_AI_LIMIT_SEC, INSTANCE_CAPACITY, MAX_INSTANCES } from '../shared/protocol.ts';

const text = (name: string, fallback = '') => (process.env[name] || fallback).trim();
const int = (name: string, fallback: number, min: number, max: number) => {
  const value = Number(process.env[name]);
  return Number.isFinite(value) ? Math.max(min, Math.min(max, Math.floor(value))) : fallback;
};

export type ServerConfig = {
  port: number;
  host: string;
  /** Empty = any origin (local development). */
  allowedOrigins: string[];
  /** YouTube's results page, for the busking screen's search (a stand-in in QA). */
  youtubeSearch: string;
  /** Shared with HashChat. Empty = tickets are not checked and everybody is a guest (local development only). */
  ticketSecret: string;
  /** HashChat's address and the secret for its /api/internal/seoul routes. Empty = no translation, no voice. */
  backendUrl: string;
  backendSecret: string;
  /** Local development without HashChat: mint LiveKit tokens here. Never set in production. */
  livekit: { url: string; apiKey: string; apiSecret: string } | null;
  capacity: number;
  maxInstances: number;
  guestAiLimitSec: number;
  /** How many guests' free allowances one network address may use in a day (0 = no ceiling). */
  guestAiIpFactor: number;
  /** Where guests' used AI seconds are kept across restarts. Empty = memory only. */
  dataDir: string;
  /** Wandering demo visitors per instance, so one person can try chat and translation alone. */
  bots: number;
  /** The built page (`pnpm build` writes dist/): set, this server also serves it, so one process is the whole service. */
  staticDir: string;
  /** Seoul's weather for the sky: 'met' (ask MET Norway), 'off' (always clear), or a fixed kind such as 'rain'. */
  weather: string;
  /** How this server names itself to the weather service. */
  weatherUserAgent: string;
};

export function readConfig(): ServerConfig {
  const livekitUrl = text('LIVEKIT_URL');
  const livekitKey = text('LIVEKIT_API_KEY');
  const livekitSecret = text('LIVEKIT_API_SECRET');
  return {
    port: int('PORT', 4311, 1, 65535),
    host: text('HOST', '0.0.0.0'),
    allowedOrigins: text('ALLOWED_ORIGINS').split(',').map((origin) => origin.trim()).filter(Boolean),
    youtubeSearch: text('SEOUL_YOUTUBE_SEARCH', 'https://www.youtube.com/results'),
    ticketSecret: text('SEOUL_TICKET_SECRET'),
    backendUrl: text('HASHCHAT_API_URL').replace(/\/+$/, ''),
    backendSecret: text('SEOUL_INTERNAL_SECRET'),
    livekit: livekitUrl && livekitKey && livekitSecret ? { url: livekitUrl, apiKey: livekitKey, apiSecret: livekitSecret } : null,
    capacity: int('SEOUL_INSTANCE_CAPACITY', INSTANCE_CAPACITY, 2, 200),
    maxInstances: int('SEOUL_MAX_INSTANCES', MAX_INSTANCES, 1, 100),
    guestAiLimitSec: int('SEOUL_GUEST_AI_LIMIT_SEC', GUEST_AI_LIMIT_SEC, 1, 24 * 60 * 60),
    guestAiIpFactor: int('SEOUL_GUEST_AI_IP_FACTOR', 6, 0, 1000),
    dataDir: text('SEOUL_DATA_DIR'),
    bots: int('SEOUL_BOTS', 0, 0, 60),
    staticDir: text('SEOUL_STATIC_DIR'),
    weather: text('SEOUL_WEATHER', 'met').toLowerCase(),
    weatherUserAgent: text('SEOUL_WEATHER_UA', 'seoul-world-weather/1.0'),
  };
}
