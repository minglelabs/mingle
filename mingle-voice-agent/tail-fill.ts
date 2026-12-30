// When to ask for the next piece of a line being said: the same rule as a
// phone's own speech (mingle-app `src/lib/bubble-tail.ts`,
// `shouldRequestInterimFill`, and `shouldTriggerPartialTranslate` for the
// first words), copied here because this service is built on its own. Keep the
// two in step: this copy once stayed on an older, rarer rule, and a voice
// talk's translation then came only after each sentence was over (2026-12-30).

/** New characters (spaces included) that trigger the next interim request. */
export const INTERIM_FILL_STEP_CHARS = 10;

/** The first words are asked for at once, then every few new characters. */
export function shouldRequestInterimFill(currentText: string, lastRequestedText: string): boolean {
    const current = (currentText || '').trim();
    const last = (lastRequestedText || '').trim();
    if (!current || current === last) return false;
    if (!last) return true;
    return current.length - last.length >= INTERIM_FILL_STEP_CHARS;
}

// ===== The app's streamed answer (translate-finalize-handler, NDJSON) =====
// `partial` lines carry the translations so far, the `final` line the status
// and the body a plain JSON answer would have.

export type StreamedAnswer = { status: number; body: Record<string, unknown> };

/** Reads one line; the finished answer when this line is it. */
export function readStreamedLine(line: string, onPartial: (translations: Record<string, string>) => void): StreamedAnswer | null {
    if (!line.trim()) return null;
    let parsed: Record<string, unknown>;
    try {
        parsed = JSON.parse(line) as Record<string, unknown>;
    } catch {
        return null;
    }
    const record = (value: unknown) => (value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {});
    if (parsed.type === 'partial') {
        const translations = Object.fromEntries(Object.entries(record(parsed.translations))
            .filter((entry): entry is [string, string] => typeof entry[1] === 'string' && !!entry[1]));
        if (Object.keys(translations).length > 0) onPartial(translations);
        return null;
    }
    if (parsed.type !== 'final') return null;
    return { status: typeof parsed.status === 'number' ? parsed.status : 500, body: record(parsed.body) };
}

/** Null when the answer broke off before it was finished. */
export async function readStreamedAnswer(chunks: AsyncIterable<Uint8Array>, onPartial: (translations: Record<string, string>) => void): Promise<StreamedAnswer | null> {
    const decoder = new TextDecoder();
    let answer: StreamedAnswer | null = null;
    let buffer = '';
    for await (const chunk of chunks) {
        buffer += decoder.decode(chunk, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        for (const line of lines) answer = readStreamedLine(line, onPartial) ?? answer;
    }
    buffer += decoder.decode();
    return readStreamedLine(buffer, onPartial) ?? answer;
}

/**
 * What the final translation adds after the clauses already read aloud: the
 * translation minus its already-spoken start ('' when it does not start with
 * it, i.e. the model rewrote the start; then nothing more is read).
 */
export function unspokenRest(full: string, spoken: string): string {
    const text = (full || '').trim();
    const said = (spoken || '').trim();
    if (!said) return text;
    return text.startsWith(said) ? text.slice(said.length).trim() : '';
}

// ===== Context sent with each translation (mingle-app use-realtime-stt) =====
// The same context a phone sends with its own speech: the speaker's lines of
// the last 10 s (buildRecentTurnContextPayload); while the line has nothing
// fixed yet, their previous line's last piece (buildPreviousBubblePiece); and
// what everybody said just before (buildConversationContextLines). A sentence
// is only ever finished by whoever began it, so the first two are the
// speaker's own. A line counts from the moment it is over, with the translation
// it has by then: the next one often begins before its final translation is in
// (owner, 2026-12-31: "그 직전 메시지 꼬리까지 합쳐야지").

export const RECENT_TURN_CONTEXT_WINDOW_MS = 10_000;
export const PREVIOUS_BUBBLE_PIECE_WINDOW_MS = 10_000;

export type HistoryLine = {
    id: string;
    /** Who said it. */
    speaker: string;
    lang: string;
    text: string;
    translations: Record<string, string>;
    /** Its final translation is in. */
    settled: boolean;
    startedAt: number;
    endedAt: number;
    tail: { translatedSource: string; translations: Record<string, string>; contextSource?: string; contextTranslations?: Record<string, string> } | null;
};

export type RecentTurn = {
    sourceLanguage: string;
    sourceText: string;
    translations: Record<string, string>;
    occurredAtMs: number;
    ageMs: number;
    isFinalized: boolean;
};

const withoutSource = (translations: Record<string, string>, lang: string) =>
    Object.fromEntries(Object.entries(translations).filter(([key, text]) => key !== lang && !!text));

/** The speaker's lines that ended shortly before the current one began (`beganAt`), however long they were. */
export function buildRecentTurns(history: readonly HistoryLine[], speaker: string, beganAt: number, excludeId?: string): RecentTurn[] {
    const turns: RecentTurn[] = [];
    for (const line of history) {
        if (line.speaker !== speaker || line.id === excludeId || !line.text.trim()) continue;
        if (beganAt - line.endedAt > RECENT_TURN_CONTEXT_WINDOW_MS) continue;
        const translations = withoutSource(line.translations, line.lang || 'unknown');
        turns.push({
            sourceLanguage: line.lang || 'unknown',
            sourceText: line.text.trim(),
            translations,
            occurredAtMs: line.startedAt,
            ageMs: Math.max(0, beganAt - line.endedAt),
            isFinalized: line.settled && Object.keys(translations).length > 0,
        });
    }
    return turns.sort((a, b) => a.occurredAtMs - b.occurredAtMs);
}

export const CONVERSATION_CONTEXT_WINDOW_MS = 10 * 60_000;
export const CONVERSATION_CONTEXT_MAX_LINES = 4;
export const CONVERSATION_CONTEXT_MAX_CHARS = 200;

export type ContextLine = { speaker: 'self' | 'other'; sourceLanguage: string; text: string };

/** What was said just before, by anybody: what the speaker answers. A long line keeps its end. */
export function buildConversationContext(history: readonly HistoryLine[], speaker: string, now: number, excludeId?: string): ContextLine[] {
    const lines: ContextLine[] = [];
    for (const line of history) {
        const text = line.text.replace(/\s+/g, ' ').trim();
        if (line.id === excludeId || !text || now - line.startedAt > CONVERSATION_CONTEXT_WINDOW_MS) continue;
        lines.push({
            speaker: line.speaker === speaker ? 'self' : 'other',
            sourceLanguage: line.lang,
            text: text.length > CONVERSATION_CONTEXT_MAX_CHARS ? `…${text.slice(1 - CONVERSATION_CONTEXT_MAX_CHARS).replace(/^[\uDC00-\uDFFF]/, '')}` : text,
        });
    }
    return lines.slice(-CONVERSATION_CONTEXT_MAX_LINES);
}

export function buildPreviousPiece(history: readonly HistoryLine[], speaker: string, now: number, excludeId: string):
    { previousSource: string; previousSourceLanguage?: string; previousTranslations: Record<string, string> } | null {
    let previous: HistoryLine | null = null;
    for (const line of history) {
        if (line.speaker !== speaker || line.id === excludeId || !line.text.trim()) continue;
        if (now - line.endedAt > PREVIOUS_BUBBLE_PIECE_WINDOW_MS || line.endedAt > now) continue;
        previous = line;
    }
    if (!previous) return null;
    const sourceLanguage = (previous.lang || '').trim();
    const sourceText = previous.text.trim();
    const translations = withoutSource(previous.translations, sourceLanguage || 'unknown');
    const tail = previous.tail;
    let pieceSource = sourceText;
    let pieceTranslations: Record<string, string> = translations;
    if (tail?.translatedSource && sourceText.startsWith(tail.translatedSource)) {
        const rest = sourceText.slice(tail.translatedSource.length).trim();
        if (rest) {
            pieceSource = rest;
            pieceTranslations = {};
            for (const [language, text] of Object.entries(translations)) {
                const fixed = tail.translations[language] || '';
                if (fixed && text.startsWith(fixed) && text.slice(fixed.length).trim()) pieceTranslations[language] = text.slice(fixed.length).trim();
            }
        } else if (tail.contextSource) {
            pieceSource = tail.contextSource;
            pieceTranslations = tail.contextTranslations || {};
        }
    }
    return {
        previousSource: pieceSource,
        ...(sourceLanguage ? { previousSourceLanguage: sourceLanguage } : {}),
        previousTranslations: pieceTranslations,
    };
}
