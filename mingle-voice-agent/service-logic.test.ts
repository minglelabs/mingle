import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addUsage, buildUsageReport, readersOf, roomsNeedingInterpreter, toHttpUrl, voiceRoomPrefix, type InterpreterUsage } from './service-logic';

test('only voice rooms where a human has interpretation on get an interpreter', () => {
    const picked = roomsNeedingInterpreter([
        { name: 'voice-chan-1-abc', participantIdentities: ['user-1'], interpretingIdentities: ['user-1'] },
        { name: 'voice-chan-2-abc', participantIdentities: ['interpreter-voice-chan-2-abc'], interpretingIdentities: ['interpreter-voice-chan-2-abc'] },
        { name: 'voice-chan-3-abc', participantIdentities: ['user-3'], interpretingIdentities: [] },
        { name: 'poc', participantIdentities: ['user-2'], interpretingIdentities: ['user-2'] },
        { name: 'voice-chan-4-abc', participantIdentities: ['interpreter-voice-chan-4-abc', 'user-4'], interpretingIdentities: ['user-4'] },
        { name: 'voice-chan-5-abc', participantIdentities: ['user-5'] },
    ]);
    assert.deepEqual(picked, ['voice-chan-1-abc', 'voice-chan-4-abc']);
});

test('a devbox interpreter takes only its own rooms, and production none of a devbox', () => {
    const rooms = [
        { name: 'voice-chan-1-abc', participantIdentities: ['user-1'], interpretingIdentities: ['user-1'] },
        { name: 'voice-seoul-0-g1', participantIdentities: ['guest-1'], interpretingIdentities: ['guest-1'] },
        { name: 'dev-ab12cd34-voice-chan-1-abc', participantIdentities: ['user-2'], interpretingIdentities: ['user-2'] },
        { name: 'dev-ffff0000-voice-chan-1-abc', participantIdentities: ['user-3'], interpretingIdentities: ['user-3'] },
        { name: 'dev-ab12cd34-voice-chan-2-abc', participantIdentities: ['user-4'], interpretingIdentities: [] },
    ];
    // Production: no scope.
    assert.equal(voiceRoomPrefix({}), 'voice-');
    assert.deepEqual(roomsNeedingInterpreter(rooms, voiceRoomPrefix({})), ['voice-chan-1-abc', 'voice-seoul-0-g1']);
    // A devbox: its own scope only, never production's calls or another devbox's.
    const mine = voiceRoomPrefix({ VOICE_ROOM_SCOPE: 'dev-ab12cd34' });
    assert.equal(mine, 'dev-ab12cd34-voice-');
    assert.deepEqual(roomsNeedingInterpreter(rooms, mine), ['dev-ab12cd34-voice-chan-1-abc']);
});

test('a scope that could land on production\'s room names or another scope\'s is refused', () => {
    for (const scope of ['voice', 'voice-dev', 'dev-voice', 'dev-voice-2', 'Dev', 'dev_1', 'dev--1', '-dev', 'dev-', 'dev 1', 'a'.repeat(33)]) {
        assert.throws(() => voiceRoomPrefix({ VOICE_ROOM_SCOPE: scope }), /VOICE_ROOM_SCOPE/, scope);
    }
    const prefixes = ['dev', 'dev-1', 'dev-ab12cd34', 'dev-ab12cd34-2', 'voicemail'].map((scope) => voiceRoomPrefix({ VOICE_ROOM_SCOPE: scope }));
    for (const prefix of prefixes) {
        assert.equal(prefix.startsWith('voice-'), false);
        assert.deepEqual(prefixes.filter((other) => other.startsWith(prefix)), [prefix]);
    }
});

test('a line is read by the humans with interpretation on, never by the one who said it', () => {
    assert.deepEqual(readersOf({ speaker: 'a', interpreting: ['a', 'b', 'interpreter-x'] }), ['a', 'b']);
    assert.deepEqual(readersOf({ speaker: 'a', interpreting: ['a'] }), ['a']);
    assert.deepEqual(readersOf({ speaker: 'a', interpreting: ['b'] }), ['b']);
    assert.deepEqual(readersOf({ speaker: 'a', interpreting: [] }), []);
});

test('usage adds per language and per listener, and ignores empty plays', () => {
    const usage: InterpreterUsage = { totalMs: 0, byLang: {}, byListener: {} };
    addUsage(usage, 'ja', ['user-2', 'user-3'], 1200);
    addUsage(usage, 'en', ['user-4'], 800);
    addUsage(usage, 'ja', ['user-2'], 500);
    addUsage(usage, 'ja', ['user-2'], 0);
    assert.deepEqual(usage, {
        totalMs: 2500,
        byLang: { ja: 1700, en: 800 },
        byListener: { 'user-2': 1700, 'user-3': 1200, 'user-4': 800 },
    });
});

test('usage report copies numbers and stamps ISO times', () => {
    const usage: InterpreterUsage = { totalMs: 900, byLang: { ko: 900 }, byListener: { 'user-1': 900 } };
    const report = buildUsageReport({
        room: 'voice-chan-1-abc',
        startedAtMs: Date.UTC(2026, 9, 31, 12, 0, 0),
        endedAtMs: Date.UTC(2026, 9, 31, 12, 5, 0),
        usage,
        stats: { segments: 3, interpreted: 2, echoSuppressed: 1, errors: 0 },
    });
    usage.byLang.ko = 0;
    assert.equal(report.interpretedMs, 900);
    assert.deepEqual(report.byLang, { ko: 900 });
    assert.equal(report.startedAt, '2026-10-31T12:00:00.000Z');
    assert.equal(report.endedAt, '2026-10-31T12:05:00.000Z');
});

test('LiveKit ws urls become http urls for the room service', () => {
    assert.equal(toHttpUrl('wss://voice.minglelabs.app'), 'https://voice.minglelabs.app');
    assert.equal(toHttpUrl('ws://127.0.0.1:7880'), 'http://127.0.0.1:7880');
});
