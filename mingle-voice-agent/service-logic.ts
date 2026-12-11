// Pure helpers for the production interpreter service. No LiveKit imports, so
// they can be unit tested without the native rtc-node module.

export const VOICE_ROOM_PREFIX = 'voice-';
export const INTERPRETER_IDENTITY_PREFIX = 'interpreter-';

// Which rooms on the LiveKit server are this interpreter's. Production has no
// scope and takes "voice-...". A devbox shares that LiveKit server, so
// scripts/devbox.sh gives its app and this service a VOICE_ROOM_SCOPE of their
// own: the app names its rooms "<scope>-voice-..." and this service takes only
// those. Without it a devbox interpreter would join production calls (and the
// production one a devbox's): both use the identity "interpreter-<room>", so
// each throws the other out of the room every few seconds. The same rule is in
// mingle-app/src/server/voice/voice-calls.ts.
const VOICE_ROOM_SCOPE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function voiceRoomPrefix(env: Record<string, string | undefined> = process.env): string {
    const scope = (env.VOICE_ROOM_SCOPE || '').trim();
    if (!scope) return VOICE_ROOM_PREFIX;
    // No "voice" part: a scoped name must never start with "voice-", nor with
    // another scope's whole prefix.
    if (scope.length > 32 || !VOICE_ROOM_SCOPE.test(scope) || scope.split('-').includes('voice')) {
        throw new Error('VOICE_ROOM_SCOPE must be lowercase letters and digits joined by single dashes (at most 32 characters), without a "voice" part');
    }
    return `${scope}-${VOICE_ROOM_PREFIX}`;
}

// Interpreted audio actually played, for billing. byListener credits every
// listener who had that language lane on (interpret not "off") when it played.
export type InterpreterUsage = {
    totalMs: number;
    byLang: Record<string, number>;
    byListener: Record<string, number>;
};

export function addUsage(usage: InterpreterUsage, lang: string, listeners: string[], audioMs: number): void {
    if (!(audioMs > 0)) return;
    usage.totalMs += audioMs;
    usage.byLang[lang] = (usage.byLang[lang] || 0) + audioMs;
    for (const listener of listeners) usage.byListener[listener] = (usage.byListener[listener] || 0) + audioMs;
}

export type RoomSnapshot = {
    name: string;
    participantIdentities: string[];
    /** Identities with interpretation on (attribute `interpret` = "on"). Left out by older callers. */
    interpretingIdentities?: string[];
};

export function isHumanIdentity(identity: string): boolean {
    return !!identity && !identity.startsWith(INTERPRETER_IDENTITY_PREFIX);
}

// Rooms that need an interpreter: this deployment's voice rooms (`prefix`,
// from voiceRoomPrefix) where a human has interpretation on. Nobody reading
// means nothing is written down or paid.
export function roomsNeedingInterpreter(rooms: RoomSnapshot[], prefix: string = VOICE_ROOM_PREFIX): string[] {
    return rooms
        .filter((room) => room.name.startsWith(prefix))
        .filter((room) => (room.interpretingIdentities ?? []).some(isHumanIdentity))
        .map((room) => room.name);
}

/** Readers of a line: the humans with interpretation on, other than the one who said it. */
export function readersOf(input: { speaker: string; interpreting: string[] }): string[] {
    // The speaker counts too: with interpretation on they read their own
    // lines (and pay for them), as in a room with speech-to-text.
    return input.interpreting.filter((identity) => isHumanIdentity(identity));
}

export type UsageReport = {
    room: string;
    startedAt: string;
    endedAt: string;
    interpretedMs: number;
    byLang: Record<string, number>;
    byListener: Record<string, number>;
    stats: { segments: number; interpreted: number; echoSuppressed: number; errors: number };
};

export function buildUsageReport(input: {
    room: string;
    startedAtMs: number;
    endedAtMs: number;
    usage: InterpreterUsage;
    stats: UsageReport['stats'];
}): UsageReport {
    return {
        room: input.room,
        startedAt: new Date(input.startedAtMs).toISOString(),
        endedAt: new Date(input.endedAtMs).toISOString(),
        interpretedMs: input.usage.totalMs,
        byLang: { ...input.usage.byLang },
        byListener: { ...input.usage.byListener },
        stats: { ...input.stats },
    };
}

// LiveKit's RoomServiceClient talks HTTP(S); the agent config holds ws(s).
export function toHttpUrl(livekitUrl: string): string {
    return livekitUrl.replace(/^ws(s?):\/\//i, 'http$1://');
}
