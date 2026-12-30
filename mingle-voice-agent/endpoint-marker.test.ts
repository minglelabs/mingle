// "<end>" and half letters never reach a screen (owner, 2026-12-31: "STT <end>절대 뜨면 안되는데").
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SonioxStream, type SttPartial, type SttSegment } from './soniox-stream';

type Token = { text: string; is_final?: boolean; language?: string; start_ms?: number; end_ms?: number };

function stream() {
    const stt = new SonioxStream('ko', 'me');
    const shown: string[] = [];
    const lines: SttSegment[] = [];
    stt.on('partial', (partial: SttPartial) => shown.push(partial.text));
    stt.on('segment', (segment: SttSegment) => lines.push(segment));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const hear = (...tokens: Token[]) => (stt as any).onMessage(JSON.stringify({ tokens }));
    return { shown, lines, hear };
}
const said = (text: string, start_ms = 0, end_ms = 100): Token => ({ text, is_final: true, language: 'ko', start_ms, end_ms });
const clean = (texts: string[]) => texts.every((text) => !/[<>\uFFFD]|end|fin/i.test(text));

test('the marker on its own closes the line', () => {
    const { shown, lines, hear } = stream();
    hear(said('안녕'), said('하세요', 100, 300), { text: '<end>', is_final: true });
    assert.deepEqual(lines.map((line) => line.text), ['안녕하세요']);
    assert.equal(lines[0].durationMs, 300);
    assert.ok(clean(shown));
});

test('the marker glued to a broken letter closes the line too, and what follows is the next line', () => {
    const { shown, lines, hear } = stream();
    hear(said('그래서'), said('\uFFFD<end>', 100, 200));
    hear(said('다음 문장', 900, 1500));
    assert.deepEqual(lines.map((line) => line.text), ['그래서']);
    hear({ text: '<end>', is_final: true });
    assert.deepEqual(lines.map((line) => line.text), ['그래서', '다음 문장']);
    assert.equal(lines[1].durationMs, 600);
    assert.ok(clean(shown));
});

test('a marker between words, in capitals, or in pieces', () => {
    const one = stream();
    one.hear(said('앞<END>뒤'));
    one.hear({ text: '<fin>', is_final: true });
    assert.deepEqual(one.lines.map((line) => line.text), ['앞', '뒤']);
    const two = stream();
    two.hear(said('앞'), said('<en'), said('d>'), said('뒤'), { text: '<end>', is_final: true });
    assert.deepEqual(two.lines.map((line) => line.text), ['앞', '뒤']);
});

test('words still being said show neither', () => {
    const { shown, lines, hear } = stream();
    hear({ text: '좋아\uFFFD', language: 'ko' }, { text: '<end>' });
    assert.deepEqual(shown, ['좋아']);
    assert.equal(lines.length, 0);
    hear({ text: '\uFFFD' }, { text: '<end>', is_final: true });
    assert.deepEqual(shown, ['좋아']);
    assert.equal(lines.length, 0);
});
