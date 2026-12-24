import assert from 'node:assert/strict';
import { test } from 'node:test';
import { beganOver, echoShare, findEchoOf, mayBeEcho, noteSound, waitsForWords } from './echo-guard';

const heard = [{ text: '저는 어제 친구랑 같이 영화를 보고 저녁도 먹었어요.', startAt: 10_000, endAt: 13_900 }];

test('the other person\'s line is an echo, also when it was heard a little differently or only in part', () => {
    assert.ok(findEchoOf({ text: '저는 어제 친구랑 같이 영화를 보고 저녁도 먹었어요.', startAt: 10_400, endAt: 14_300 }, heard));
    assert.ok(findEchoOf({ text: '전 어재 친구랑 가치 영화를 보고 전역도 먹었어', startAt: 10_400, endAt: 14_300 }, heard));
    assert.ok(findEchoOf({ text: '영화를 보고 저녁도', startAt: 12_000, endAt: 13_500 }, heard));
});

test('one line that holds two of theirs is an echo', () => {
    const two = [{ text: '오늘 너무 춥다.', startAt: 0, endAt: 1_500 }, { text: '집에 있고 싶어.', startAt: 2_000, endAt: 3_500 }];
    assert.ok(findEchoOf({ text: '오늘 너무 춥다. 집에 있고 싶어.', startAt: 400, endAt: 3_900 }, two));
});

test('what the speaker says is kept: other words, or the same words said back later', () => {
    assert.equal(findEchoOf({ text: '무슨 영화 봤어요?', startAt: 13_000, endAt: 14_500 }, heard), null);
    assert.equal(findEchoOf({ text: '저는 어제 친구랑 같이 영화를 보고 저녁도 먹었어요.', startAt: 15_000, endAt: 19_000 }, heard), null);
});

test('the first to say it is not taken for the echo of its own echo', () => {
    const echo = [{ text: '진짜 너무 웃겨요.', startAt: 5_400, endAt: 6_600 }];
    assert.equal(findEchoOf({ text: '진짜 너무 웃겨요.', startAt: 5_000, endAt: 6_200 }, echo), null);
});

test('a short word is an echo only right after the same short word', () => {
    const yes = [{ text: '네.', startAt: 1_000, endAt: 1_300 }];
    assert.ok(findEchoOf({ text: '네.', startAt: 1_400, endAt: 1_700 }, yes));
    assert.equal(findEchoOf({ text: '네.', startAt: 1_900, endAt: 2_200 }, yes), null);
    // Said while the other goes on talking.
    assert.equal(findEchoOf({ text: '네.', startAt: 12_000, endAt: 12_300 }, heard), null);
});

test('the first letters of a line begun over another voice wait', () => {
    assert.equal(mayBeEcho({ text: '저는', startAt: 10_400 }, heard), true);
    assert.equal(mayBeEcho({ text: '저는', startAt: 20_000 }, heard), false);
    assert.equal(mayBeEcho({ text: '무슨 영화 봤', startAt: 10_400 }, heard), false);
});

test('other languages are compared by their letters too', () => {
    assert.ok(echoShare('See you tomorrow', 'see you tomorrow!') === 1);
    assert.ok(echoShare('What movie did you see?', 'I am going home early today') < 0.6);
    assert.ok(echoShare('明日また会いましょう', '明日また会いましょうね') === 1);
});

test('whose sound came first decides: the echo waits for the original\'s words, never the other way round', () => {
    const original = { stretches: [{ startAt: 1_000, endAt: 3_000 }], texts: [] };
    const echo = { stretches: [{ startAt: 1_350, endAt: 3_350 }], texts: [] };
    assert.equal(waitsForWords({ startAt: 1_400, endAt: 3_300 }, [original]), true);
    assert.equal(waitsForWords({ startAt: 1_050, endAt: 2_950 }, [echo]), false);
    const known = { ...original, texts: [{ text: '무슨 영화 봤어요?', startAt: 1_050, endAt: 2_950 }] };
    assert.equal(waitsForWords({ startAt: 1_400, endAt: 3_300 }, [known]), false);
    // Nobody else made a sound.
    assert.equal(waitsForWords({ startAt: 9_000, endAt: 9_500 }, [original]), false);
});

test('a piece of a longer line is its echo, letter for letter', () => {
    assert.ok(findEchoOf({ text: '영화를', startAt: 11_800, endAt: 12_200 }, heard));
});

test('sound is kept in stretches, and one begun over another voice is told apart', () => {
    const sounds: { startAt: number; endAt: number }[] = [];
    for (const at of [0, 20, 300, 1_500, 1_520]) noteSound(sounds, at);
    assert.deepEqual(sounds, [{ startAt: 0, endAt: 300 }, { startAt: 1_500, endAt: 1_520 }]);
    assert.equal(beganOver({ startAt: 350 }, sounds.slice(0, 1)), true);
    assert.equal(beganOver({ startAt: 0 }, [{ startAt: 350, endAt: 900 }]), false);
});
