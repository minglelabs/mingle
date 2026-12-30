// Words are on the screens as they are said (owner, 2026-12-31).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Interpreter } from './interpreter';
import { SonioxStream } from './soniox-stream';

const LINE = '오늘 뭐 했어요';

function call() {
    const interpreter = new Interpreter('voice-test');
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const inside = interpreter as any;
    const sent: { type: string; text: string }[] = [];
    inside.send = (payload: { type: string; text: string }) => sent.push(payload);
    inside.maybeFillLine = () => undefined;
    const person = (identity: string) => ({
        identity, name: identity, lang: 'ko', heard: [], live: null, waiting: [], toldLength: 0, echoedAt: 0, partialSince: 0,
        sounds: [] as { startAt: number; endAt: number }[], partialSeq: 0, lineId: null, line: null, lastPartialAt: 0, stopped: false,
        stt: { sendAgentText: () => undefined },
    });
    const me = person('me');
    const other = person('other');
    inside.speakers.set('me', me);
    inside.speakers.set('other', other);
    // Noise in the other person's microphone, with no words in it, all the time.
    const noise = () => { other.sounds = [{ startAt: Date.now() - 10_000, endAt: Date.now() }]; };
    const say = (text: string, saidForMs = 300) => {
        noise();
        inside.onPartial(me, { text, lang: 'ko', speechStartAt: Date.now() - saidForMs, speechEndAt: Date.now() });
    };
    return { me, other, sent, say };
}

test('audio goes to the recognizer the moment it is heard', () => {
    const stream = new SonioxStream('ko', 'me');
    const sent: unknown[] = [];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    Object.assign(stream as any, { ws: { send: (data: unknown) => sent.push(data) }, ready: true });
    stream.write(new Int16Array(320));
    assert.equal(sent.length, 1);
});

test('the first words are shown at once, whatever sounds the others make', () => {
    const { sent, say } = call();
    say('오');
    assert.deepEqual(sent.map((line) => line.text), ['오']);
});

test('a word said right after the same word of another does not make the lines after it wait', () => {
    const { me, other, sent, say } = call();
    other.heard = [{ text: '네네네', startAt: Date.now() - 500, endAt: Date.now() - 200 }] as never;
    say('네네네');
    assert.equal(sent.length, 0);
    assert.equal(me.echoedAt, 0);
    other.heard = [];
    say(LINE);
    assert.deepEqual(sent.map((line) => line.text), [LINE]);
});

test('on a phone that does echo, a line begun over another sound waits a moment, not until it is over', async () => {
    const { me, sent, say } = call();
    me.echoedAt = Date.now();
    say(LINE, 1_500);
    assert.equal(sent.length, 0);
    await new Promise((resolve) => setTimeout(resolve, 450));
    say(`${LINE} 저는`, 1_950);
    assert.equal(sent.length, 1);
});
