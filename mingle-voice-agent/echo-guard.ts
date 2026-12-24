// Tells a line that is only the call's own sound, picked up again by a
// microphone, from what its speaker says. The echo of a line starts when the
// line does (plus the way through the phone), so what is compared is what was
// said at the same time; and it is compared by sound (Korean by its letters),
// because an echo is often heard a little differently.

/** What came out of the others' phones: a person's words or a translation read aloud. */
export type Heard = { text: string; startAt: number; endAt: number };

/** An echo starts at most this long after the sound it repeats (network, playback, the way back). */
export const ECHO_MAX_DELAY_MS = 700;
/** Clock slack: word times come from two streams. */
const ECHO_EARLY_MS = 150;
const ECHO_SHARE = 0.6;
/** Up to here a line is a word like "네", which people also say themselves while the other talks. */
const SHORT_LETTERS = 6;

export function echoLetters(text: string): string {
    return text.toLowerCase().normalize('NFD').replace(/[^\p{L}\p{N}]/gu, '');
}

/** Length of the longest common subsequence. */
function commonLength(a: string, b: string): number {
    const row = new Uint16Array(b.length + 1);
    for (let i = 0; i < a.length; i++) {
        let diagonal = 0;
        for (let j = 0; j < b.length; j++) {
            const above = row[j + 1];
            row[j + 1] = a[i] === b[j] ? diagonal + 1 : Math.max(above, row[j]);
            diagonal = above;
        }
    }
    return row[b.length];
}

/** How much of `text` (0 to 1) is found, in order, in one stretch of `source` of about its length. */
export function echoShare(text: string, source: string): number {
    const a = echoLetters(text);
    const b = echoLetters(source);
    if (!a || !b) return 0;
    const width = Math.ceil(a.length * 1.2);
    let best = 0;
    const step = Math.max(1, Math.floor(a.length / 6));
    for (let from = 0; ; from += step) {
        best = Math.max(best, commonLength(a, b.slice(from, from + width)));
        if (from + width >= b.length) break;
    }
    return best / a.length;
}

function startsWithin(startAt: number, sound: Heard): boolean {
    return startAt >= sound.startAt - ECHO_EARLY_MS && startAt <= sound.endAt + ECHO_MAX_DELAY_MS;
}

/** The words this line repeats, or null when its speaker said it. */
export function findEchoOf(line: { text: string; startAt: number; endAt: number }, heard: readonly Heard[]): string | null {
    const letters = echoLetters(line.text).length;
    if (!letters) return null;
    if (letters <= SHORT_LETTERS) {
        // Only the echo of a word as short, begun right after it.
        const sound = heard.find((entry) => startsWithin(line.startAt, entry)
            && line.startAt <= entry.startAt + ECHO_MAX_DELAY_MS
            && echoLetters(entry.text).length <= letters * 2
            && echoShare(line.text, entry.text) >= 0.8);
        if (sound) return sound.text;
        // Or a piece of a longer line, two syllables at least, letter for letter.
        const own = echoLetters(line.text);
        const around = heard.find((entry) => letters >= 4 && startsWithin(line.startAt, entry) && echoLetters(entry.text).includes(own));
        return around ? around.text : null;
    }
    if (!heard.some((sound) => startsWithin(line.startAt, sound))) return null;
    // One line here may hold two of theirs, or a part of one.
    const source = heard
        .filter((sound) => sound.startAt <= line.endAt && sound.endAt + ECHO_MAX_DELAY_MS >= line.startAt)
        .sort((a, b) => a.startAt - b.startAt)
        .map((sound) => sound.text)
        .join(' ');
    return echoShare(line.text, source) >= ECHO_SHARE ? source : null;
}

/** Too few words yet to tell, begun while another sound was heard: not shown until more is said or it ends. */
export function mayBeEcho(line: { text: string; startAt: number }, heard: readonly Heard[]): boolean {
    return echoLetters(line.text).length <= SHORT_LETTERS && heard.some((sound) => startsWithin(line.startAt, sound));
}

/** A stretch of sound from one person's microphone, and what it was heard to say so far. */
export type Voice = { stretches: readonly { startAt: number; endAt: number }[]; texts: readonly Heard[] };

/** An echo comes at least this long after its sound. */
const ECHO_MIN_DELAY_MS = 80;

/** The stretch of another voice this moment may repeat: it began first and was still heard. */
function repeats(at: number, voice: Voice) {
    return voice.stretches.find((stretch) => stretch.startAt + ECHO_MIN_DELAY_MS <= at && at <= stretch.endAt + ECHO_MAX_DELAY_MS);
}

/**
 * The line began over another voice whose words are not known up to there yet.
 * The echo's words can come before the original's, so what counts is whose
 * sound was first, not whose text.
 */
export function waitsForWords(line: { startAt: number; endAt: number }, voices: readonly Voice[]): boolean {
    return voices.some((voice) => {
        const stretch = repeats(line.startAt, voice);
        if (!stretch) return false;
        const until = Math.min(line.endAt - ECHO_MAX_DELAY_MS / 2, stretch.endAt - 800);
        return !voice.texts.some((text) => text.endAt >= until && text.startAt <= line.endAt);
    });
}

/** Sound stretches are joined over pauses this short. */
const STRETCH_GAP_MS = 400;

export function noteSound(stretches: { startAt: number; endAt: number }[], now: number): void {
    const last = stretches.at(-1);
    if (last && now - last.endAt <= STRETCH_GAP_MS) last.endAt = now;
    else stretches.push({ startAt: now, endAt: now });
    while (stretches.length > 20) stretches.shift();
}

/** The stretch began while `original` was heard: an echoing phone's sound then is most likely that voice. */
export function beganOver(stretch: { startAt: number }, original: readonly { startAt: number; endAt: number }[]): boolean {
    return original.some((own) => own.startAt + ECHO_MIN_DELAY_MS <= stretch.startAt && stretch.startAt <= own.endAt + ECHO_MAX_DELAY_MS);
}
