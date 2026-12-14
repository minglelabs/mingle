// A stand-in for HashChat's backend, for `pnpm qa`: the routes the page and
// the world server call (mingle-app, /api/seoul/ticket and
// /api/internal/seoul/*), with no account, no provider key and no cost.
//
//   ticket      a guest ticket for the browser's device id, signed like HashChat's
//   translate   "[en] the same text": enough to see who got which language
//   voice       not offered (`pnpm qa:voice` runs the real stack for that)
//
// GET /calls lists what was asked, so the QA script can check it.

import { createHash } from 'node:crypto';
import http from 'node:http';
import { signSeoulTicket } from '../server/ticket.ts';

const port = Number(process.env.PORT) || 4420;
const ticketSecret = process.env.SEOUL_TICKET_SECRET || '';
const internalSecret = process.env.SEOUL_INTERNAL_SECRET || '';
const calls: Array<{ path: string; body: unknown; at: number }> = [];

const LOCAL_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

function readBody(request: http.IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve) => {
    let raw = '';
    request.on('data', (chunk) => (raw += chunk));
    request.on('end', () => {
      try {
        resolve(JSON.parse(raw || '{}') as Record<string, unknown>);
      } catch {
        resolve({});
      }
    });
  });
}

const server = http.createServer(async (request, response) => {
  const url = new URL(request.url || '/', 'http://localhost');
  const origin = request.headers.origin || '';
  const cors: Record<string, string> = LOCAL_ORIGIN.test(origin)
    ? { 'access-control-allow-origin': origin, 'access-control-allow-credentials': 'true', vary: 'origin' }
    : {};
  const json = (status: number, body: unknown) => {
    response.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', ...cors });
    response.end(JSON.stringify(body));
  };

  if (request.method === 'OPTIONS') {
    response.writeHead(204, { ...cors, 'access-control-allow-methods': 'POST, OPTIONS', 'access-control-allow-headers': 'content-type' });
    response.end();
    return;
  }
  if (request.method === 'GET' && url.pathname === '/calls') return json(200, { calls });
  // A stand-in for YouTube's results page (the busking screen's search): "nothing" finds nothing.
  if (request.method === 'GET' && url.pathname === '/youtube/results') {
    const query = url.searchParams.get('search_query') ?? '';
    const video = (id: string, title: string, length: string, views: string) => ({ videoRenderer: { videoId: id, title: { runs: [{ text: title }] }, ownerText: { runs: [{ text: 'QA Channel' }] }, lengthText: { simpleText: length }, viewCountText: { simpleText: views } } });
    const contents = query === 'nothing' ? [] : [video('dQw4w9WgXcQ', `${query} — the first`, '3:33', '1,234,567 views'), video('aaaaaaaaaaa', `${query} — a stream`, '', '5 watching'), video('bbbbbbbbbbb', `${query} — the second`, '4:05', '23,456,789 views')];
    response.writeHead(200, { 'content-type': 'text/html' });
    response.end(`<html><script>var ytInitialData = ${JSON.stringify({ contents: { list: contents } })};</script></html>`);
    return;
  }
  if (request.method !== 'POST') return json(404, { error: 'not_found' });

  const body = await readBody(request);
  calls.push({ path: url.pathname, body, at: Date.now() });

  if (url.pathname === '/api/seoul/ticket') {
    const deviceId = typeof body.deviceId === 'string' ? body.deviceId : '';
    if (!/^[A-Za-z0-9-]{8,64}$/.test(deviceId)) return json(400, { error: 'invalid_device' });
    const sub = `guest-${createHash('sha256').update(`${ticketSecret}:${deviceId.toLowerCase()}`).digest('hex').slice(0, 24)}`;
    const exp = Math.floor(Date.now() / 1000) + 6 * 60 * 60;
    return json(200, { ticket: signSeoulTicket({ sub, kind: 'guest', name: '', exp }, ticketSecret), exp, expiresIn: 6 * 60 * 60, kind: 'guest', name: '' });
  }

  if (!url.pathname.startsWith('/api/internal/seoul/')) return json(404, { error: 'not_found' });
  if (!internalSecret || request.headers['x-seoul-internal-secret'] !== internalSecret) return json(401, { error: 'unauthorized' });

  switch (url.pathname.slice('/api/internal/seoul/'.length)) {
    case 'status':
      return json(200, { voice: false, translate: true });
    case 'voice-token':
      return json(503, { error: 'voice_unavailable' });
    case 'voice-interpret':
      return json(200, { ok: false });
    case 'translate': {
      const text = typeof body.text === 'string' ? body.text : '';
      const targets = Array.isArray(body.targetLanguages) ? body.targetLanguages.filter((entry): entry is string => typeof entry === 'string') : [];
      // A real translation takes a moment: the page shows "translating…" meanwhile.
      await new Promise((done) => setTimeout(done, 250));
      const translations = Object.fromEntries(targets.map((language) => [language, `[${language}] ${text}`]));
      if (body.sourceLanguage !== 'auto') return json(200, { translations });
      // 'auto': HashChat finds the language (here by its letters) and writes the text in it as it is.
      const found = /[가-힣]/.test(text) ? 'ko' : /[\u3040-\u30ff]/.test(text) ? 'ja' : /[\u4e00-\u9fff]/.test(text) ? 'zh-CN' : 'en';
      for (const language of targets) if (language.split('-')[0] === found.split('-')[0]) translations[language] = text;
      return json(200, { translations, sourceLanguage: found });
    }
    case 'npc-tts':
      // A passer-by's line aloud: an empty WAV stands in for the clip.
      return json(200, { audio: 'UklGRiQAAABXQVZFZm10IBAAAAABAAEAwF0AAIC7AAACABAAZGF0YQAAAAA=', mime: 'audio/wav' });
    default:
      return json(404, { error: 'not_found' });
  }
});

server.listen(port, '127.0.0.1', () => console.log(`[fake-backend] on :${port}`));
process.on('SIGTERM', () => server.close(() => process.exit(0)));
process.on('SIGINT', () => server.close(() => process.exit(0)));
