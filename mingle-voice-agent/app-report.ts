import { randomUUID } from 'crypto';
import { readStreamedAnswer } from './tail-fill';

// What the interpreter tells the mingle app (its internal API, header
// x-voice-internal-secret). Without APP_INTERNAL_URL and VOICE_INTERNAL_SECRET
// nothing is sent and the lines only show in the call.
//
//   POST /api/internal/voice/caption   a finalized line and its translations:
//        the app saves it as a room message only the readers see, and
//        charges its speech-to-text
//   POST /api/internal/voice/playback  a translation read aloud on a lane:
//        the app charges each listener of that lane

const APP_INTERNAL_URL = (process.env.APP_INTERNAL_URL || '').trim().replace(/\/$/, '');
const VOICE_INTERNAL_SECRET = (process.env.VOICE_INTERNAL_SECRET || '').trim();

export function appReportsEnabled(): boolean {
    return !!APP_INTERNAL_URL && !!VOICE_INTERNAL_SECRET;
}

export type CaptionReport = {
    room: string;
    /** Unique per line; the app keeps one message per id. */
    id: string;
    speaker: string;
    lang: string;
    text: string;
    translations: Record<string, string>;
    durationMs: number;
    /** When the line was started (ms since epoch): its place among the room's messages. */
    startedAt: number;
};

export type PlaybackReport = {
    room: string;
    id: string;
    lang: string;
    listeners: string[];
    audioMs: number;
};

async function post(path: string, body: unknown): Promise<void> {
    if (!appReportsEnabled()) return;
    try {
        const response = await fetch(`${APP_INTERNAL_URL}${path}`, {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'x-voice-internal-secret': VOICE_INTERNAL_SECRET },
            body: JSON.stringify(body),
            signal: AbortSignal.timeout(10_000),
        });
        if (!response.ok) console.warn(`[app] ${path} -> HTTP ${response.status}`);
    } catch (error) {
        console.warn(`[app] ${path} failed: ${error instanceof Error ? error.message : String(error)}`);
    }
}

export function reportCaption(report: CaptionReport): Promise<void> {
    return post('/api/internal/voice/caption', report);
}

export function reportPlayback(report: PlaybackReport): Promise<void> {
    return post('/api/internal/voice/playback', report);
}

/** What is already translated of a line said in the call (mingle-app `bubble-tail.ts`). */
export type TailState = {
    translatedSource: string;
    translations: Record<string, string>;
    contextSource?: string;
    contextTranslations?: Record<string, string>;
};

export type TranslateReply = {
    translations: Record<string, string>;
    /** Interim only: the line's translated part grew; `contextTranslations` is the piece just added. */
    tailFill?: Required<TailState>;
    targetLanguages: string[];
    provider?: string;
};

/**
 * POST /api/internal/voice/translate: the room's own translation (the request
 * a phone sends for its speech), into all of the room's languages. Null when
 * the app could not be asked. With `onPartial` (a line still being said) the
 * answer is streamed: the translations so far come as the model writes them.
 */
export async function requestTranslate(input: {
    room: string;
    text: string;
    sourceLanguage: string;
    isFinal: boolean;
    bubbleTail?: TailState & { previousSource?: string; previousSourceLanguage?: string; previousTranslations?: Record<string, string> };
    currentTurnPreviousState?: { sourceLanguage: string; sourceText: string; translations: Record<string, string> };
    recentTurns?: unknown[];
    conversationContext?: unknown[];
    sttLanguages?: string[];
    translationModel?: string;
    /** For a room the app has no call for (a Hash Seoul talk): the languages its readers read in. */
    readerLanguages?: string[];
}, onPartial?: (translations: Record<string, string>) => void): Promise<TranslateReply | null> {
    if (!appReportsEnabled()) return null;
    try {
        const response = await fetch(`${APP_INTERNAL_URL}/api/internal/voice/translate`, {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'x-voice-internal-secret': VOICE_INTERNAL_SECRET },
            body: JSON.stringify(onPartial && !input.isFinal ? { ...input, stream: true } : input),
            signal: AbortSignal.timeout(input.isFinal ? 15_000 : 8_000),
        });
        if (!response.ok) {
            console.warn(`[app] /api/internal/voice/translate -> HTTP ${response.status}`);
            return null;
        }
        let data: Partial<TranslateReply>;
        if (onPartial && response.body && (response.headers.get('content-type') || '').includes('application/x-ndjson')) {
            const answer = await readStreamedAnswer(response.body as unknown as AsyncIterable<Uint8Array>, onPartial);
            if (!answer || answer.status < 200 || answer.status >= 300) {
                console.warn(`[app] /api/internal/voice/translate -> stream ${answer ? `HTTP ${answer.status}` : 'broke off'}`);
                return null;
            }
            data = answer.body as Partial<TranslateReply>;
        } else {
            data = await response.json() as Partial<TranslateReply>;
        }
        return {
            translations: data.translations && typeof data.translations === 'object' ? data.translations : {},
            ...(data.tailFill ? { tailFill: data.tailFill } : {}),
            targetLanguages: Array.isArray(data.targetLanguages) ? data.targetLanguages : [],
            provider: typeof data.provider === 'string' ? data.provider : undefined,
        };
    } catch (error) {
        console.warn(`[app] /api/internal/voice/translate failed: ${error instanceof Error ? error.message : String(error)}`);
        return null;
    }
}

/** How one speaker's speech is split into lines: their own setting in the app (mingle-stt's modes). */
export type SpeakerStt = { mode: 'end' | 'fin'; tuningStep: number; maxDelayMs: number; silenceMs: number; translationModel?: string };

/** POST /api/internal/voice/speaker-stt; null when the app could not be asked. */
export async function requestSpeakerStt(room: string, speaker: string): Promise<SpeakerStt | null> {
    if (!appReportsEnabled()) return null;
    try {
        const response = await fetch(`${APP_INTERNAL_URL}/api/internal/voice/speaker-stt`, {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'x-voice-internal-secret': VOICE_INTERNAL_SECRET },
            body: JSON.stringify({ room, speaker }),
            signal: AbortSignal.timeout(4_000),
        });
        if (!response.ok) return null;
        const data = await response.json() as Partial<SpeakerStt>;
        if (data.mode !== 'end' && data.mode !== 'fin') return null;
        return {
            mode: data.mode,
            tuningStep: Number(data.tuningStep ?? 2),
            maxDelayMs: Number(data.maxDelayMs ?? 3000),
            silenceMs: Number(data.silenceMs ?? 1000),
            ...(typeof data.translationModel === 'string' && data.translationModel ? { translationModel: data.translationModel } : {}),
        };
    } catch {
        return null;
    }
}

/**
 * A line id that stays unique across interpreter restarts in the same room.
 * It carries the moment the line's first words were written down: every phone
 * places the line by it, while it is said and once it is saved
 * (mingle-app `voiceCaptionLineStartedAtMs`), so lines never change places.
 */
export function newLineId(room: string, now = Date.now()): string {
    return `${room}-t${now.toString(36)}-${randomUUID()}`;
}
