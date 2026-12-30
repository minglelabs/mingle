// A sentence cut in two is translated with its first half (owner, 2026-12-31:
// "그 직전 메시지 꼬리까지 합쳐야지"), and nobody finishes another's sentence.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createServer, type Server } from 'node:http';
import { sonioxNameContext } from './soniox-names';
import { buildConversationContext, buildPreviousPiece, buildRecentTurns, type HistoryLine } from './tail-fill';

const past = (patch: Partial<HistoryLine>): HistoryLine => ({
    id: 'a', speaker: 'me', lang: 'ko', text: '어제 만난 그 친구.', translations: { en: 'The friend I met yesterday.' },
    settled: true, startedAt: 1_000, endedAt: 9_000, tail: null, ...patch,
});

test('a long line that ran straight into the next one counts from its end', () => {
    const turns = buildRecentTurns([past({ startedAt: 1_000, endedAt: 20_000 })], 'me', 20_300);
    assert.equal(turns[0].ageMs, 300);
    assert.equal(buildRecentTurns([past({ endedAt: 5_000 })], 'me', 20_300).length, 0);
});

test("the first half is the speaker's own line, not what another said in between", () => {
    const history = [past({}), past({ id: 'b', speaker: 'you', text: '응 그래', translations: { en: 'Yeah' }, endedAt: 9_500 })];
    assert.equal(buildPreviousPiece(history, 'me', 9_800, 'c')?.previousSource, '어제 만난 그 친구.');
    assert.equal(buildPreviousPiece(history, 'you', 9_800, 'c')?.previousSource, '응 그래');
    assert.deepEqual(buildRecentTurns(history, 'me', 9_800).map((turn) => turn.sourceText), ['어제 만난 그 친구.']);
    // Both are what was said before.
    assert.deepEqual(buildConversationContext(history, 'me', 9_800).map((line) => [line.speaker, line.text]), [['self', '어제 만난 그 친구.'], ['other', '응 그래']]);
});

let server: Server;
const asked: Record<string, unknown>[] = [];
let answers: (() => void)[] = [];
before(async () => {
    server = createServer((request, response) => {
        let body = '';
        request.on('data', (chunk) => { body += chunk; }).on('end', () => {
            if (!request.url?.endsWith('/translate')) return void response.end('{}');
            asked.push(JSON.parse(body));
            answers.push(() => response.setHeader('content-type', 'application/json').end(JSON.stringify({ translations: { en: 'The friend I met yesterday.' }, targetLanguages: ['en'] })));
        });
    });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    process.env.APP_INTERNAL_URL = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    process.env.VOICE_INTERNAL_SECRET = 'test';
});
after(() => { server.closeAllConnections(); server.close(); });

test('the next line is sent with the one before it while that one is still being translated', async () => {
    const { Interpreter } = await import('./interpreter');
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const inside = new Interpreter('voice-test') as any;
    inside.send = () => undefined;
    inside.hasReaders = () => true;
    const speaker = {
        identity: 'me', name: 'me', lang: 'ko', heard: [], live: null, waiting: [], toldLength: 0, echoedAt: 0, partialSince: 0,
        sounds: [], partialSeq: 0, lineId: null, line: null, lastPartialAt: 0, stopped: false, stt: { sendAgentText: () => undefined },
    };
    inside.speakers.set('me', speaker);
    const wait = async (count: number) => { for (let i = 0; i < 200 && asked.length < count; i++) await new Promise((r) => setTimeout(r, 5)); };
    const end = Date.now();
    inside.onSegment(speaker, { text: '어제 만난 그 친구.', lang: 'ko', speechStartAt: end - 8_000, speechEndAt: end - 200, finalizedAt: end, durationMs: 7_800, languages: ['ko'] });
    await wait(1);
    // The first answer is not in yet.
    inside.onPartial(speaker, { text: '가 한국', lang: 'ko', speechStartAt: end + 1, speechEndAt: Date.now() });
    await wait(2);
    const interim = asked[1] as { bubbleTail: { previousSource?: string } };
    assert.equal(interim.bubbleTail.previousSource, '어제 만난 그 친구.');
    inside.onSegment(speaker, { text: '가 한국 사람이라고요?', lang: 'ko', speechStartAt: end + 1, speechEndAt: Date.now(), finalizedAt: Date.now(), durationMs: 900, languages: ['ko'] });
    await wait(3);
    const final = asked[2] as { isFinal: boolean; recentTurns: { sourceText: string; ageMs: number }[] };
    assert.equal(final.isFinal, true);
    assert.deepEqual(final.recentTurns.map((turn) => turn.sourceText), ['어제 만난 그 친구.']);
    assert.ok(final.recentTurns[0].ageMs < 5_000);
    for (const answer of answers) answer();
    answers = [];
    await new Promise((r) => setTimeout(r, 50));
    assert.deepEqual(inside.history.map((line: HistoryLine) => [line.text, line.settled]), [['어제 만난 그 친구.', true], ['가 한국 사람이라고요?', true]]);
});

test('Soniox is told how HashChat is written in the languages spoken, two at most', () => {
    assert.deepEqual(sonioxNameContext(['ko']), { terms: ['HashChat', '해시챗'] });
    assert.deepEqual(sonioxNameContext(['ko', 'en', 'zh-CN', 'ja', 'th']), { terms: ['HashChat', '해시챗', 'ハッシュチャット'] });
    assert.deepEqual(sonioxNameContext(['es', null]), { terms: ['HashChat'] });
});
