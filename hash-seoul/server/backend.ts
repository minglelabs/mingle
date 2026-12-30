// What the world server asks HashChat for (mingle-app, /api/internal/seoul/*,
// header x-seoul-internal-secret): a LiveKit join token for a talk, a chat
// message's translation, what an AI passer-by says and its voice, and switching one person's interpretation off when
// their free minutes are up. HashChat keeps the LiveKit and model keys; this
// server only holds the shared secret.
//
// Local development without HashChat: with LIVEKIT_* set on this server it
// mints the token itself (no interpreter, no translation).

import { createHmac } from 'node:crypto';
import type { ServerConfig } from './config.ts';
import type { NpcLineRequest } from './npc-talk.ts';

/** A translation reply: the text in each language asked for, and what it turned out to be written in (when asked to find out). */
export type Translated = { translations: Record<string, string>; sourceLanguage?: string };

export type VoiceTokenRequest = {
  room: string;
  identity: string;
  name: string;
  lang: string;
  /** The interpreter also translates into this (the second language of the person's own words). Older HashChat ignores it. */
  listenLang?: string;
  interpret: boolean;
};
export type BackendStatus = { voice: boolean; ai: boolean };

const b64url = (input: Buffer | string) => Buffer.from(input).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');

function signHs256(payload: Record<string, unknown>, secret: string): string {
  const header = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = b64url(JSON.stringify(payload));
  return `${header}.${body}.${b64url(createHmac('sha256', secret).update(`${header}.${body}`).digest())}`;
}

export class Backend {
  private readonly config: ServerConfig;
  private status: BackendStatus = { voice: false, ai: false };
  private timer: NodeJS.Timeout | null = null;
  onStatus: ((status: BackendStatus) => void) | null = null;

  constructor(config: ServerConfig) {
    this.config = config;
    if (!this.remote && config.livekit) this.status = { voice: true, ai: false };
  }

  private get remote(): boolean {
    return !!this.config.backendUrl && !!this.config.backendSecret;
  }

  get current(): BackendStatus {
    return this.status;
  }

  /** Asks HashChat now and every 20 s what it can offer; a HashChat that is down just means no voice or translation. */
  start(): void {
    if (!this.remote) return;
    const check = async () => {
      const reply = await this.post<{ voice?: boolean; translate?: boolean }>('/api/internal/seoul/status', {}, 4000);
      const next = { voice: reply?.voice === true, ai: reply?.translate === true };
      if (next.voice !== this.status.voice || next.ai !== this.status.ai) {
        this.status = next;
        console.log(`[backend] voice=${next.voice} ai=${next.ai}`);
        this.onStatus?.(next);
      }
    };
    void check();
    this.timer = setInterval(() => void check(), 20_000);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
  }

  private async post<T>(path: string, body: unknown, timeoutMs: number): Promise<T | null> {
    try {
      const response = await fetch(`${this.config.backendUrl}${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-seoul-internal-secret': this.config.backendSecret },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!response.ok) {
        console.warn(`[backend] ${path} -> HTTP ${response.status}`);
        return null;
      }
      return (await response.json()) as T;
    } catch (error) {
      console.warn(`[backend] ${path} failed: ${error instanceof Error ? error.message : String(error)}`);
      return null;
    }
  }

  async voiceToken(request: VoiceTokenRequest): Promise<{ url: string; token: string } | null> {
    if (this.remote) {
      const reply = await this.post<{ url?: string; token?: string }>('/api/internal/seoul/voice-token', request, 5000);
      return reply?.url && reply.token ? { url: reply.url, token: reply.token } : null;
    }
    const livekit = this.config.livekit;
    if (!livekit) return null;
    const nowSec = Math.floor(Date.now() / 1000);
    const token = signHs256(
      {
        iss: livekit.apiKey,
        sub: request.identity,
        nbf: nowSec,
        exp: nowSec + 2 * 60 * 60,
        name: request.name,
        attributes: { lang: request.lang, interpret: 'off', listen: 'off', role: 'speaker' },
        video: { room: request.room, roomJoin: true, canPublish: true, canSubscribe: true, canPublishData: true, canUpdateOwnMetadata: false },
      },
      livekit.apiSecret,
    );
    return { url: livekit.url, token };
  }

  /** A person's interpretation on or off in the talk they are in (their free minutes ran out). */
  async setInterpret(request: { room: string; identity: string; on: boolean }): Promise<boolean> {
    if (!this.remote) return false;
    const reply = await this.post<{ ok?: boolean }>('/api/internal/seoul/voice-interpret', request, 4000);
    return reply?.ok === true;
  }

  /** What a passer-by answers, one short line; null when it cannot be had (an older HashChat, no key). */
  async npcLine(request: NpcLineRequest): Promise<string | null> {
    if (!this.remote) return null;
    const reply = await this.post<{ line?: unknown }>('/api/internal/seoul/npc-line', request, 9000);
    const line = typeof reply?.line === 'string' ? reply.line.split('\n').map((part) => part.trim()).filter(Boolean)[0] : undefined;
    return line ? [...line].slice(0, 80).join('') : null;
  }

  /** A passer-by's line, spoken (Gemini TTS at HashChat): a whole clip; null when it cannot be had (an older HashChat, no key). */
  async npcSpeech(request: { text: string; lang: string; voice: string }): Promise<{ audio: string; mime: string } | null> {
    if (!this.remote || !this.status.ai) return null;
    const reply = await this.post<{ audio?: string; mime?: string }>('/api/internal/seoul/npc-tts', request, 10_000);
    return reply?.audio && reply.mime ? { audio: reply.audio, mime: reply.mime } : null;
  }

  /**
   * A typed message into each target language; null when it could not be
   * translated. sourceLanguage 'auto' has HashChat find out what the text is
   * written in and say so (`sourceLanguage` of the reply); an older HashChat
   * refuses 'auto' (null).
   */
  async translate(request: { text: string; sourceLanguage: string; targetLanguages: string[] }): Promise<Translated | null> {
    if (!this.remote || !this.status.ai || request.targetLanguages.length === 0) return null;
    const reply = await this.post<{ translations?: Record<string, string>; sourceLanguage?: unknown }>('/api/internal/seoul/translate', request, 12_000);
    if (!reply?.translations || typeof reply.translations !== 'object') return null;
    const detected = typeof reply.sourceLanguage === 'string' && reply.sourceLanguage.trim() ? reply.sourceLanguage.trim() : undefined;
    return { translations: reply.translations, ...(detected ? { sourceLanguage: detected } : {}) };
  }
}
