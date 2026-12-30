import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readStreamedAnswer, shouldRequestInterimFill, unspokenRest } from './tail-fill';

test('the first words are asked for at once, then every ten new characters, as a phone does', () => {
    assert.equal(shouldRequestInterimFill('안녕', ''), true);
    assert.equal(shouldRequestInterimFill('안녕하세요', '안녕'), false);
    assert.equal(shouldRequestInterimFill('안녕하세요 반가워요 오늘', '안녕'), true);
    assert.equal(shouldRequestInterimFill('안녕하세요 반가워요', '안녕하세요 반가워요'), false);
    assert.equal(shouldRequestInterimFill('  ', ''), false);
});

test("the app's streamed answer: pieces as they come, then the finished one", async () => {
    const encoder = new TextEncoder();
    const whole = encoder.encode([
        JSON.stringify({ type: 'partial', translations: { en: 'Hel' } }),
        JSON.stringify({ type: 'partial', translations: { en: 'Hello 你' } }),
        'not json',
        JSON.stringify({ type: 'final', status: 200, body: { translations: { en: 'Hello there' } } }),
    ].join('\n') + '\n');
    async function* pieces() { for (let at = 0; at < whole.length; at += 7) yield whole.slice(at, at + 7); }
    const seen: string[] = [];
    const answer = await readStreamedAnswer(pieces(), (translations) => seen.push(translations.en));
    assert.deepEqual(seen, ['Hel', 'Hello 你']);
    assert.deepEqual(answer, { status: 200, body: { translations: { en: 'Hello there' } } });
    async function* cut() { yield encoder.encode(JSON.stringify({ type: 'partial', translations: { en: 'Hel' } })); }
    assert.equal(await readStreamedAnswer(cut(), () => undefined), null);
});

test('the final reads aloud only what the clauses did not', () => {
    assert.equal(unspokenRest('Hello, nice to meet you.', 'Hello,'), 'nice to meet you.');
    assert.equal(unspokenRest('Hello there.', ''), 'Hello there.');
    // The model rewrote the start: nothing more is read rather than repeating it.
    assert.equal(unspokenRest('Hi, nice to meet you.', 'Hello,'), '');
});

test("a speaker's own split setting becomes the Soniox config, as on their phone", async () => {
    const { sonioxSegmentationConfig } = await import('./soniox-stream');
    assert.deepEqual(sonioxSegmentationConfig({ mode: 'end', tuningStep: 4, maxDelayMs: 3000, silenceMs: 1000 }), {
        enable_endpoint_detection: true, endpoint_latency_adjustment_level: 0, endpoint_sensitivity: -1, max_endpoint_delay_ms: 3000,
    });
    assert.deepEqual(sonioxSegmentationConfig({ mode: 'fin', tuningStep: 2, maxDelayMs: 3000, silenceMs: 3000 }), { enable_endpoint_detection: false });
});
