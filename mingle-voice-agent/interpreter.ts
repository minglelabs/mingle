import {
    AudioFrame,
    AudioSource,
    AudioStream,
    LocalAudioTrack,
    Room,
    RoomEvent,
    TrackKind,
    TrackPublishOptions,
    TrackSource,
    type RemoteParticipant,
    type RemoteTrack,
} from '@livekit/rtc-node';
import { env } from './env';
import { isVoiced } from './audio';
import { findEchoOf, mayBeEcho, noteSound, provesEcho, waitsForWords, type Heard } from './echo-guard';
import { ChunkQueue } from './chunk-queue';
import { SonioxStream, type SttPartial, type SttSegment } from './soniox-stream';
import { translateUtterance, type TranslateTurn } from './translate';
import { synthesizeStream, TTS_SAMPLE_RATE } from './tts';
import { createJoinToken, INTERPRETER_ROLE } from './token';
import { addUsage, readersOf, type InterpreterUsage } from './service-logic';
import { appReportsEnabled, newLineId, reportCaption, reportPlayback, requestSpeakerStt, requestTranslate, type TailState } from './app-report';
import { buildConversationContext, buildPreviousPiece, buildRecentTurns, shouldRequestInterimFill, unspokenRest, type HistoryLine } from './tail-fill';

const LANE_SAMPLE_RATE = TTS_SAMPLE_RATE;
const FRAME_MS = 20;
const SAMPLES_PER_FRAME = (LANE_SAMPLE_RATE * FRAME_MS) / 1000;
const STT_SAMPLE_RATE = 16000;
// How long what was heard on the call is kept, to find its echo in a microphone.
const HEARD_WINDOW_MS = 12_000;
// Words are written as they are said (owner, 2026-12-31: "STT야말로 바로 바로 떠야지"):
// no microphone's audio is ever sent late. Only a phone that lately proved to
// send the others' voices back has a line begun over another voice wait, and
// at most this long, for the words it may be repeating.
const ECHO_DECIDE_MS = 400;
/** How long a phone counts as one that echoes after its last clear echo. */
const ECHOING_FOR_MS = 60_000;
const RECENT_TURNS = 4;
const PARTIAL_THROTTLE_MS = 150;
// A streamed translation is sent on at most this often (each piece holds all so far).
const TRANSLATION_THROTTLE_MS = 100;
const IDLE_LEAVE_MS = 30_000;
export const CAPTION_TOPIC = 'interpreter';
export const LANE_TRACK_PREFIX = 'tr:';

// One published track per listening language. Lines are played strictly in
// the order they were finalized; translation and TTS run ahead in parallel.
type Lane = {
    lang: string;
    source: AudioSource;
    chain: Promise<void>;
    /** What it read aloud lately. */
    heard: Heard[];
    playing: boolean;
};

type Speaker = {
    identity: string;
    name: string;
    lang: string;
    stt: SonioxStream;
    /** Their chosen translation model (the app's default when unset). */
    translationModel?: string;
    stream: AudioStream;
    /** What they said lately; the last one may still go on (`live`). */
    heard: Heard[];
    live: Heard | null;
    /** Finished lines not yet known to be theirs or an echo. */
    waiting: Heard[];
    /** How much of the live line the others' streams were told (agent text). */
    toldLength: number;
    /** When their phone last sent another's voice back for certain (0: never). */
    echoedAt: number;
    /** When the first words of the line being said came in (0: none yet). */
    partialSince: number;
    /** When their microphone had sound. */
    sounds: { startAt: number; endAt: number }[];
    partialSeq: number;
    /** The line being said: one id from its first partial to the saved room message. */
    lineId: string | null;
    /** Its clause-by-clause translation so far. */
    line: Line | null;
    lastPartialAt: number;
    stopped: boolean;
};

// A line while it is being said: like a phone's own speech, its translation
// grows clause by clause (the app's tail fill) and each new clause is read
// aloud as soon as it is fixed.
type Line = {
    id: string;
    /** When its first words were said. */
    beganAt: number;
    tail: TailState;
    lastRequestedText: string;
    /** What has been heard of it so far, and its language: asked for next. */
    heard: { text: string; lang: string };
    inflight: Promise<void> | null;
    /** Per language, the translation already queued to be read aloud. */
    spoken: Record<string, string>;
    /** Per language, what readers were last sent. */
    shown: Record<string, string>;
    lastShownAt: number;
    /** The line is finished: an interim answer still on its way is only shown, until the final one is in. */
    finished?: boolean;
    /** The final translation is in: nothing older is shown over it. */
    settled?: boolean;
};

function newLine(id: string, beganAt: number): Line {
    return { id, beganAt, tail: { translatedSource: '', translations: {} }, lastRequestedText: '', heard: { text: '', lang: '' }, inflight: null, spoken: {}, shown: {}, lastShownAt: 0 };
}

export type InterpreterStats ={ segments: number; interpreted: number; echoSuppressed: number; errors: number };



export function normalizeLang(value: string | null | undefined): string | null {
    const base = (value || '').trim().toLowerCase().replace(/_/g, '-').split('-')[0];
    return base || null;
}

function isInterpreter(participant: RemoteParticipant): boolean {
    return participant.attributes.role === INTERPRETER_ROLE;
}

/** The app sets `interpret` to "on" only for a person who turned interpretation on. */
function isInterpreting(participant: RemoteParticipant): boolean {
    return participant.attributes.interpret === 'on';
}

/** Interpreting and hearing translations read aloud (`listen` is "off" for captions only). */
/**
 * The language a person hears translations in: their pick (`listenLang`, the
 * room's speaker / earphone mode language) or else the language they speak.
 */
function listenLangOf(participant: RemoteParticipant): string | null {
    return normalizeLang(participant.attributes.listenLang) || normalizeLang(participant.attributes.lang);
}

function isListening(participant: RemoteParticipant): boolean {
    return isInterpreting(participant) && participant.attributes.listen !== 'off';
}

function pruneHeard(list: Heard[], now: number): void {
    while (list.length && now - list[0].endAt > HEARD_WINDOW_MS) list.shift();
}

export class Interpreter {
    readonly room = new Room();
    readonly stats: InterpreterStats = { segments: 0, interpreted: 0, echoSuppressed: 0, errors: 0 };
    readonly usage: InterpreterUsage = { totalMs: 0, byLang: {}, byListener: {} };
    readonly startedAt = Date.now();
    private lanes = new Map<string, Lane>();
    private speakers = new Map<string, Speaker>();
    private turns: TranslateTurn[] = [];
    /** The call's finished lines, for the context each translation is sent with. */
    private history: HistoryLine[] = [];
    private segmentSeq = 0;
    private idleTimer: NodeJS.Timeout | null = null;
    private closed = false;
    onClose: (() => void) | null = null;

    constructor(readonly roomName: string) {}

    async start(): Promise<void> {
        const token = await createJoinToken({
            room: this.roomName,
            identity: `interpreter-${this.roomName}`,
            name: '통역',
            attributes: { role: INTERPRETER_ROLE },
            agent: true,
        });
        this.room
            .on(RoomEvent.TrackSubscribed, (track, _publication, participant) => this.onTrackSubscribed(track, participant))
            .on(RoomEvent.TrackUnsubscribed, (_track, _publication, participant) => this.stopSpeaker(participant.identity))
            .on(RoomEvent.ParticipantConnected, () => this.refreshParticipants())
            .on(RoomEvent.ParticipantDisconnected, (participant) => {
                this.stopSpeaker(participant.identity);
                this.refreshParticipants();
            })
            .on(RoomEvent.ParticipantAttributesChanged, (_changed, participant) => {
                const speaker = this.speakers.get(participant.identity);
                const lang = normalizeLang(participant.attributes.lang);
                if (speaker && lang) speaker.lang = lang;
                this.refreshParticipants();
            })
            .on(RoomEvent.Disconnected, () => this.close());
        await this.room.connect(env.livekitUrl, token, { autoSubscribe: true, dynacast: false });
        console.log(`[interpreter:${this.roomName}] joined`);
        this.refreshParticipants();
    }

    async close(): Promise<void> {
        if (this.closed) return;
        this.closed = true;
        if (this.idleTimer) clearTimeout(this.idleTimer);
        for (const identity of [...this.speakers.keys()]) this.stopSpeaker(identity);
        for (const lane of this.lanes.values()) await lane.source.close().catch(() => undefined);
        await this.room.disconnect().catch(() => undefined);
        console.log(`[interpreter:${this.roomName}] left ${JSON.stringify(this.stats)}`);
        this.onClose?.();
    }

    private humans(): RemoteParticipant[] {
        return [...this.room.remoteParticipants.values()].filter((participant) => !isInterpreter(participant));
    }

    // Lanes are published as soon as a language is present, so the first
    // translated line doesn't wait for a track negotiation.
    // Only the languages someone listens in get a lane; the interpreter
    // leaves a while after the last person turned interpretation off.
    private refreshParticipants(): void {
        const readers = this.humans().filter(isInterpreting);
        for (const participant of readers) {
            const lang = listenLangOf(participant);
            if (lang) void this.ensureLane(lang);
        }
        if (readers.length === 0 && !this.idleTimer) {
            this.idleTimer = setTimeout(() => void this.close(), IDLE_LEAVE_MS);
        } else if (readers.length > 0 && this.idleTimer) {
            clearTimeout(this.idleTimer);
            this.idleTimer = null;
        }
    }

    private ensureLane(lang: string): Lane {
        const existing = this.lanes.get(lang);
        if (existing) return existing;
        const source = new AudioSource(LANE_SAMPLE_RATE, 1, 1000);
        const lane: Lane = { lang, source, chain: Promise.resolve(), heard: [], playing: false };
        this.lanes.set(lang, lane);
        const track = LocalAudioTrack.createAudioTrack(`${LANE_TRACK_PREFIX}${lang}`, source);
        const options = new TrackPublishOptions({ source: TrackSource.SOURCE_MICROPHONE });
        this.room.localParticipant?.publishTrack(track, options)
            .then(() => console.log(`[interpreter:${this.roomName}] lane ${lang} published`))
            .catch((error) => console.warn(`[interpreter:${this.roomName}] lane ${lang} publish failed`, error));
        return lane;
    }

    private onTrackSubscribed(track: RemoteTrack, participant: RemoteParticipant): void {
        if (track.kind !== TrackKind.KIND_AUDIO || isInterpreter(participant)) return;
        this.stopSpeaker(participant.identity);
        const lang = normalizeLang(participant.attributes.lang) || 'en';
        const stream = new AudioStream(track, { sampleRate: STT_SAMPLE_RATE, numChannels: 1 });
        const stt = new SonioxStream(lang, participant.identity);
        const speaker: Speaker = {
            identity: participant.identity,
            name: participant.name || participant.identity,
            lang,
            stt,
            stream,
            heard: [],
            live: null,
            waiting: [],
            toldLength: 0,
            echoedAt: 0,
            partialSince: 0,
            sounds: [],
            partialSeq: 0,
            lineId: null,
            line: null,
            lastPartialAt: 0,
            stopped: false,
        };
        this.speakers.set(participant.identity, speaker);
        stt.on('partial', (partial: SttPartial) => this.onPartial(speaker, partial));
        stt.on('segment', (segment: SttSegment) => this.onSegment(speaker, segment));
        // Lines are cut the way this speaker set it in the app (auto-detect
        // step or silence); audio heard meanwhile waits in the stream.
        void requestSpeakerStt(this.roomName, participant.identity).then((settings) => {
            if (settings) stt.configure(settings);
            if (settings?.translationModel) speaker.translationModel = settings.translationModel;
            stt.start();
            console.log(`[interpreter:${this.roomName}] listening to ${speaker.name} (${lang}) split=${settings ? `${settings.mode} step=${settings.tuningStep} delay=${settings.maxDelayMs} silence=${settings.silenceMs}` : 'default'}`);
        });
        void (async () => {
            try {
                // Breaking out releases the reader and cancels the stream.
                for await (const frame of stream) {
                    if (speaker.stopped) break;
                    this.hear(speaker, frame.data);
                }
            } catch (error) {
                if (!speaker.stopped) console.warn(`[interpreter] audio stream ended`, error);
            }
        })();
    }

    private hear(speaker: Speaker, samples: Int16Array): void {
        if (isVoiced(samples)) noteSound(speaker.sounds, Date.now());
        speaker.stt.write(samples);
    }

    private stopSpeaker(identity: string): void {
        const speaker = this.speakers.get(identity);
        if (!speaker) return;
        this.speakers.delete(identity);
        speaker.stopped = true;
        speaker.stt.stop();
    }

    /**
     * A Hash Seoul talk ("voice-seoul-...") is not a call of a chat room, so
     * the app cannot look its languages up: the readers' languages go along
     * with each translate request. Empty for every other room.
     */
    private readerHint(speaker: Speaker, sourceLang: string): { readerLanguages?: string[] } {
        if (!this.roomName.startsWith('voice-seoul-')) return {};
        return { readerLanguages: this.targetsFor(speaker.identity, sourceLang) };
    }

    private targetsFor(speakerIdentity: string, sourceLang: string): string[] {
        const targets = new Set<string>();
        for (const participant of this.humans()) {
            if (!isInterpreting(participant)) continue;
            // The speaker reads their own line in the language they listen in.
            const langs = participant.identity === speakerIdentity
                ? [listenLangOf(participant)]
                : [normalizeLang(participant.attributes.lang), listenLangOf(participant)];
            for (const lang of new Set(langs)) {
                if (lang && lang !== sourceLang) targets.add(lang);
            }
        }
        return [...targets];
    }

    private listenersFor(lang: string): string[] {
        return this.humans()
            .filter((participant) => isListening(participant) && listenLangOf(participant) === lang)
            .map((participant) => participant.identity);
    }

    /** The lanes this person's phone plays. */
    private lanesHeardBy(speaker: Speaker): Lane[] {
        const participant = this.room.remoteParticipants.get(speaker.identity);
        const lang = participant && isListening(participant) ? listenLangOf(participant) : null;
        const lane = lang ? this.lanes.get(lang) : undefined;
        return lane ? [lane] : [];
    }

    /** All this person was heard to say, decided or not: an echo is told by its later start. */
    private wordsOf(speaker: Speaker): Heard[] {
        return [...speaker.heard, ...speaker.waiting, ...(speaker.live ? [speaker.live] : [])];
    }

    /** What came out of this person's phone lately: the others and the translations read to them. */
    private heardBy(speaker: Speaker): Heard[] {
        const now = Date.now();
        const heard: Heard[] = [];
        for (const lane of this.lanesHeardBy(speaker)) {
            pruneHeard(lane.heard, now);
            heard.push(...lane.heard);
        }
        for (const other of this.speakers.values()) {
            if (other === speaker) continue;
            pruneHeard(other.heard, now);
            heard.push(...this.wordsOf(other));
        }
        return heard;
    }

    private echoes(speaker: Speaker): boolean {
        return speaker.echoedAt > 0 && Date.now() - speaker.echoedAt < ECHOING_FOR_MS;
    }

    /** The line of an echoing phone may be another's voice whose words are still on their way; asked since `since`. */
    private undecided(speaker: Speaker, said: Heard, since: number): boolean {
        if (!this.echoes(speaker) || Date.now() - since > ECHO_DECIDE_MS) return false;
        const others = [...this.speakers.values()].filter((other) => other !== speaker);
        return waitsForWords(said, others.map((other) => ({
            stretches: other.sounds,
            texts: this.wordsOf(other),
        })));
    }

    /**
     * Tells the others' streams what they are hearing this person say, as it
     * grows. Only a phone that echoes: on one that does not, Soniox left out a
     * real "네" said right after the other's.
     */
    private tellOthers(speaker: Speaker, text: string, ended: boolean): void {
        const added = text.slice(speaker.toldLength);
        const told = speaker.toldLength > 0;
        speaker.toldLength = ended ? 0 : Math.max(speaker.toldLength, text.length);
        if (!added && !(ended && told)) return;
        for (const other of this.speakers.values()) {
            if (other !== speaker && this.echoes(other)) other.stt.sendAgentText(added, ended);
        }
    }

    private onPartial(speaker: Speaker, partial: SttPartial): void {
        const now = Date.now();
        const said = { text: partial.text, startAt: partial.speechStartAt, endAt: partial.speechEndAt };
        if (!speaker.partialSince) speaker.partialSince = now;
        const heard = this.heardBy(speaker);
        // The call's own sound in this microphone: not shown, and not told to
        // the others' streams (it is their words, which would then be left out).
        if (findEchoOf(said, heard)) {
            if (provesEcho(said.text)) speaker.echoedAt = now;
            speaker.live = null;
            return;
        }
        speaker.live = said;
        if ((this.echoes(speaker) && now - speaker.partialSince <= ECHO_DECIDE_MS && mayBeEcho(said, heard)) || this.undecided(speaker, said, speaker.partialSince)) return;
        this.tellOthers(speaker, partial.text, false);
        if (now - speaker.lastPartialAt < PARTIAL_THROTTLE_MS) return;
        speaker.lastPartialAt = now;
        // The same id as the line's room message (app-report.ts), so a reader's
        // live bubble turns into the saved one in its place.
        if (!speaker.lineId) speaker.lineId = newLineId(this.roomName);
        const lang = normalizeLang(partial.lang) || speaker.lang;
        this.send({
            type: 'partial',
            id: speaker.lineId,
            speaker: speaker.identity,
            speakerName: speaker.name,
            lang,
            text: partial.text,
        }, false);
        this.maybeFillLine(speaker, partial.text, lang);
    }

    private hasReaders(speaker: Speaker): boolean {
        return readersOf({
            speaker: speaker.identity,
            interpreting: this.humans().filter(isInterpreting).map((participant) => participant.identity),
        }).length > 0;
    }

    /** Languages a line is read aloud in: those someone other than its speaker listens in. */
    private spokenLanguages(speaker: Speaker, sourceLang: string): string[] {
        const langs = new Set<string>();
        for (const participant of this.humans()) {
            if (participant.identity === speaker.identity || !isListening(participant)) continue;
            const lang = listenLangOf(participant);
            if (lang && lang !== sourceLang) langs.add(lang);
        }
        return [...langs];
    }

    // While the line is said: translated as a phone does its own speech. The
    // first words are asked for at once, then every few new characters, one
    // request at a time (what was heard meanwhile is asked for as soon as the
    // answer is in). Each answer is shown as it is written; only its finished
    // sentences are fixed and read aloud.
    private maybeFillLine(speaker: Speaker, text: string, sourceLang: string): void {
        if (!appReportsEnabled() || !speaker.lineId || !this.hasReaders(speaker)) return;
        if (!speaker.line || speaker.line.id !== speaker.lineId) speaker.line = newLine(speaker.lineId, speaker.live?.startAt ?? Date.now());
        const line = speaker.line;
        line.heard = { text, lang: sourceLang };
        if (line.inflight || !shouldRequestInterimFill(text, line.lastRequestedText)) return;
        const previousState = this.previousStateOf(line, sourceLang);
        line.lastRequestedText = text;
        line.inflight = requestTranslate(
            { room: this.roomName, ...this.contextFor(speaker, line), ...this.readerHint(speaker, sourceLang), text, sourceLanguage: sourceLang, isFinal: false, ...(previousState ? { currentTurnPreviousState: previousState } : {}) },
            (translations) => {
                if (line.settled || Date.now() - line.lastShownAt < TRANSLATION_THROTTLE_MS) return;
                line.lastShownAt = Date.now();
                this.showTranslations(line, translations);
            },
        )
            .then((reply) => {
                if (!reply || line.settled) return;
                this.showTranslations(line, reply.translations, reply.provider);
                if (!reply.tailFill || line.finished) return;
                line.tail = reply.tailFill;
                for (const lang of this.spokenLanguages(speaker, sourceLang)) {
                    const piece = (reply.tailFill.contextTranslations[lang] || '').trim();
                    if (!piece) continue;
                    line.spoken[lang] = reply.tailFill.translations[lang] || piece;
                    this.speak(line.id, lang, piece);
                }
            })
            .finally(() => {
                line.inflight = null;
                if (!line.finished && speaker.line === line) this.maybeFillLine(speaker, line.heard.text, line.heard.lang);
            });
    }

    /** The context a phone sends with a request: its tail (or the speaker's previous line's last piece), their recent lines, what the others said, model. */
    private contextFor(speaker: Speaker, line: Line) {
        const now = Date.now();
        const previous = line.tail.translatedSource ? null : buildPreviousPiece(this.history, speaker.identity, now, line.id);
        return {
            bubbleTail: previous ? { ...line.tail, ...previous } : line.tail,
            recentTurns: buildRecentTurns(this.history, speaker.identity, line.beganAt, line.id),
            conversationContext: buildConversationContext(this.history, speaker.identity, now, line.id),
            ...(speaker.translationModel ? { translationModel: speaker.translationModel } : {}),
        };
    }

    /** The line's translation as last shown (the phone's currentTurnPreviousState). */
    private previousStateOf(line: Line, sourceLang: string) {
        const translations = Object.fromEntries(Object.entries(line.shown).filter(([lang]) => lang !== sourceLang));
        if (!line.lastRequestedText || Object.keys(translations).length === 0) return null;
        return { sourceLanguage: sourceLang, sourceText: line.lastRequestedText, translations };
    }

    private showTranslations(line: Line, translations: Record<string, string>, provider?: string): void {
        for (const [lang, text] of Object.entries(translations)) {
            if (!text || line.shown[lang] === text) continue;
            line.shown[lang] = text;
            this.send({ type: 'translation', id: line.id, lang, text, provider });
        }
    }

    private onSegment(speaker: Speaker, segment: SttSegment): void {
        speaker.partialSeq++;
        ++this.segmentSeq;
        const shown = speaker.lineId !== null;
        const id = speaker.lineId ?? newLineId(this.roomName);
        const said = { text: segment.text, startAt: segment.speechStartAt, endAt: segment.speechEndAt };
        speaker.live = null;
        speaker.partialSince = 0;
        const line: Line = speaker.line && speaker.line.id === id ? speaker.line : newLine(id, segment.speechStartAt);
        speaker.lineId = null;
        speaker.line = null;
        speaker.waiting.push(said);
        const decide = () => {
            if (!speaker.stopped && this.undecided(speaker, said, segment.finalizedAt)) setTimeout(decide, 50);
            else {
                speaker.waiting.splice(speaker.waiting.indexOf(said), 1);
                this.finishLine(speaker, segment, said, line, shown);
            }
        };
        decide();
    }

    private finishLine(speaker: Speaker, segment: SttSegment, said: Heard, line: Line, shown: boolean): void {
        const { id } = line;
        const partialId = id;
        const echo = findEchoOf(said, this.heardBy(speaker));
        if (echo) {
            if (provesEcho(said.text)) speaker.echoedAt = Date.now();
            this.tellOthers(speaker, '', true);
        } else {
            speaker.heard.push(said);
            this.tellOthers(speaker, segment.text, true);
        }
        // Written down only for someone who reads it (the speaker included): a
        // line nobody has interpretation on for is dropped (not saved, not paid).
        if (!this.hasReaders(speaker)) return;
        const sourceLang = normalizeLang(segment.lang) || speaker.lang;
        this.stats.segments++;
        if (echo) {
            this.stats.echoSuppressed++;
            console.log(`[interpreter:${this.roomName}] echo suppressed from ${speaker.name}: ${segment.text.length}ch, shown=${shown}`);
            // Taken back only where it was shown while it was said.
            if (shown) this.send({ type: 'echo', id, partialId, speaker: speaker.identity, speakerName: speaker.name, lang: sourceLang, text: segment.text, matched: echo });
            return;
        }
        const recentTurns = this.turns.slice(-RECENT_TURNS);
        this.turns.push({ text: segment.text, lang: sourceLang });
        if (this.turns.length > 20) this.turns.shift();
        console.log(`[interpreter:${this.roomName}] ${speaker.name} [${sourceLang}] "${segment.text}" fixed=${line.tail.translatedSource.length}ch endpoint=${segment.finalizedAt - segment.speechEndAt}ms`);
        this.send({
            type: 'final',
            id,
            partialId,
            speaker: speaker.identity,
            speakerName: speaker.name,
            lang: sourceLang,
            text: segment.text,
            targets: this.targetsFor(speaker.identity, sourceLang),
            speechEndAt: segment.speechEndAt,
            finalizedAt: segment.finalizedAt,
        });
        void (async () => {
            // Not held up by a clause request still running (it cost up to a second
            // after every short line): the final translates all it had not fixed.
            line.finished = true;
            const context = this.contextFor(speaker, line);
            const previousState = this.previousStateOf(line, sourceLang);
            // The next line may begin before this one's final translation is in, and be the rest of its sentence.
            const past: HistoryLine = {
                id, speaker: speaker.identity, lang: sourceLang, text: segment.text, translations: { ...line.shown }, settled: false,
                startedAt: segment.speechStartAt, endedAt: segment.finalizedAt, tail: line.tail,
            };
            this.history.push(past);
            if (this.history.length > 30) this.history.shift();
            const reply = await requestTranslate({
                room: this.roomName,
                text: segment.text,
                sourceLanguage: sourceLang,
                isFinal: true,
                // As a phone's final: the tail only once something is fixed.
                ...(line.tail.translatedSource ? { bubbleTail: line.tail } : {}),
                recentTurns: context.recentTurns,
                conversationContext: context.conversationContext,
                ...(previousState ? { currentTurnPreviousState: previousState } : {}),
                ...(segment.languages.length ? { sttLanguages: segment.languages } : {}),
                ...(context.translationModel ? { translationModel: context.translationModel } : {}),
                ...this.readerHint(speaker, sourceLang),
            });
            const translations = reply ? reply.translations : await this.translateDirect(segment, sourceLang, recentTurns);
            line.settled = true;
            past.settled = true;
            if (Object.keys(translations).length > 0) past.translations = translations;
            this.showTranslations(line, translations, reply?.provider);
            // The rest after the clauses already read aloud.
            for (const lang of this.spokenLanguages(speaker, sourceLang)) {
                const rest = unspokenRest(translations[lang] || '', line.spoken[lang] || '');
                if (rest) this.speak(id, lang, rest, segment);
            }
            await reportCaption({
                room: this.roomName,
                id,
                speaker: speaker.identity,
                lang: sourceLang,
                text: segment.text,
                translations: Object.fromEntries(Object.entries(translations).filter(([lang, text]) => !!text && lang !== sourceLang)),
                durationMs: segment.durationMs,
                startedAt: segment.speechEndAt - segment.durationMs,
            });
        })().catch((error) => {
            this.stats.errors++;
            console.warn(`[interpreter:${this.roomName}] ${id} failed: ${error instanceof Error ? error.message : String(error)}`);
        });
    }

    /** Without the app (no APP_INTERNAL_URL): the line alone, into the readers' languages. */
    private async translateDirect(segment: SttSegment, sourceLang: string, recentTurns: TranslateTurn[]): Promise<Record<string, string>> {
        const targets = this.targetsFor('', sourceLang);
        const pairs = await Promise.all(targets.map(async (targetLang) => {
            const result = await translateUtterance({ text: segment.text, sourceLang, targetLang, recentTurns }).catch(() => ({ text: '' }));
            return [targetLang, result.text] as const;
        }));
        return Object.fromEntries(pairs.filter(([, text]) => !!text));
    }

    /** Reads a piece of a line aloud on its language's lane, after what the lane already has queued. */
    private speak(id: string, targetLang: string, text: string, segment?: SttSegment): void {
        const lane = this.ensureLane(targetLang);
        // TTS starts now, in parallel with whatever the lane is still playing;
        // audio is buffered until this piece's turn.
        const audio = new ChunkQueue<Int16Array>();
        const queuedAt = Date.now();
        let firstAudioAt = 0;
        synthesizeStream(text, targetLang, (samples) => {
            if (!firstAudioAt) firstAudioAt = Date.now();
            audio.push(samples);
        }).then(() => audio.end(), (error) => audio.fail(error));

        // Keep the lane's chain non-rejecting; failures are reported per piece.
        lane.chain = lane.chain.then(async () => {
            let playAt = 0;
            let played = 0;
            try {
                for await (const samples of audio) {
                    if (!playAt) {
                        playAt = Date.now();
                        const metrics = {
                            ttsFirstAudioMs: firstAudioAt - queuedAt,
                            queueMs: playAt - firstAudioAt,
                            ...(segment ? { speechEndToPlayMs: playAt - segment.speechEndAt } : {}),
                        };
                        this.stats.interpreted++;
                        lane.playing = true;
                        lane.heard.push({ text, startAt: playAt, endAt: Number.POSITIVE_INFINITY });
                        this.tellListeners(lane, text);
                        console.log(`[interpreter:${this.roomName}] ${id} -> ${targetLang} "${text}" ${JSON.stringify(metrics)}`);
                        this.send({ type: 'play', id, lang: targetLang, text, playAt, metrics });
                        this.send({ type: 'lane', lang: targetLang, playing: true });
                    }
                    played += await this.capture(lane, samples);
                }
                if (playAt) {
                    await this.capture(lane, new Int16Array(0), true);
                    await lane.source.waitForPlayout();
                }
            } catch (error) {
                this.stats.errors++;
                const message = error instanceof Error ? error.message : String(error);
                console.warn(`[interpreter:${this.roomName}] ${id} -> ${targetLang} failed: ${message}`);
                this.send({ type: 'error', id, lang: targetLang, message });
            } finally {
                if (playAt) {
                    lane.playing = false;
                    const sound = lane.heard.at(-1);
                    if (sound) sound.endAt = Date.now();
                    const audioMs = Math.round((played / LANE_SAMPLE_RATE) * 1000);
                    const listeners = this.listenersFor(targetLang);
                    addUsage(this.usage, targetLang, listeners, audioMs);
                    this.send({ type: 'lane', lang: targetLang, playing: false, audioMs });
                    // One charge per piece: the id carries the piece's start.
                    void reportPlayback({ room: this.roomName, id: `${id}:${queuedAt}`, lang: targetLang, listeners, audioMs });
                }
            }
        });
    }

    /** The streams of those a translation is read to are told its words before it plays. */
    private tellListeners(lane: Lane, text: string): void {
        for (const speaker of this.speakers.values()) {
            if (this.echoes(speaker) && this.lanesHeardBy(speaker).includes(lane)) speaker.stt.sendAgentText(text, true);
        }
    }

    private carry = new Map<Lane, Int16Array>();

    // Feeds whole 20 ms frames; the remainder waits for the next chunk (or is
    // zero-padded on flush).
    private async capture(lane: Lane, samples: Int16Array, flush = false): Promise<number> {
        const pending = this.carry.get(lane) || new Int16Array(0);
        const joined = new Int16Array(pending.length + samples.length);
        joined.set(pending);
        joined.set(samples, pending.length);
        let offset = 0;
        for (; offset + SAMPLES_PER_FRAME <= joined.length; offset += SAMPLES_PER_FRAME) {
            await lane.source.captureFrame(new AudioFrame(joined.slice(offset, offset + SAMPLES_PER_FRAME), LANE_SAMPLE_RATE, 1, SAMPLES_PER_FRAME));
        }
        const rest = joined.slice(offset);
        if (flush && rest.length) {
            const last = new Int16Array(SAMPLES_PER_FRAME);
            last.set(rest);
            await lane.source.captureFrame(new AudioFrame(last, LANE_SAMPLE_RATE, 1, SAMPLES_PER_FRAME));
            this.carry.delete(lane);
        } else {
            this.carry.set(lane, rest);
        }
        return samples.length;
    }

    private send(payload: Record<string, unknown>, reliable = true): void {
        const participant = this.room.localParticipant;
        if (!participant || this.closed) return;
        const data = new TextEncoder().encode(JSON.stringify({ ...payload, at: Date.now() }));
        participant.publishData(data, { reliable, topic: CAPTION_TOPIC }).catch(() => undefined);
    }
}

const running = new Map<string, Promise<Interpreter>>();
const closeListeners = new Set<(interpreter: Interpreter) => void>();

// Called once per interpreter after it leaves its room (idle, kicked, or shutdown).
export function onInterpreterClosed(listener: (interpreter: Interpreter) => void): () => void {
    closeListeners.add(listener);
    return () => closeListeners.delete(listener);
}

export function runningRoomNames(): string[] {
    return [...running.keys()];
}

export async function closeAllInterpreters(): Promise<void> {
    const all = await Promise.allSettled([...running.values()]);
    await Promise.all(all.map((result) => (result.status === 'fulfilled' ? result.value.close() : undefined)));
}

// One interpreter per room, started on the first token request.
export function ensureInterpreter(roomName: string): Promise<Interpreter> {
    const existing = running.get(roomName);
    if (existing) return existing;
    const interpreter = new Interpreter(roomName);
    interpreter.onClose = () => {
        running.delete(roomName);
        for (const listener of closeListeners) {
            try {
                listener(interpreter);
            } catch (error) {
                console.warn(`[interpreter:${roomName}] close listener failed`, error);
            }
        }
    };
    const started = interpreter.start().then(() => interpreter);
    started.catch((error) => {
        console.warn(`[interpreter:${roomName}] failed to start`, error);
        running.delete(roomName);
    });
    running.set(roomName, started);
    return started;
}
