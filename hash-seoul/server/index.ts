// The Hash Seoul world server: one process, a few copies of the map
// ("Seoul 01", "Seoul 02", ...) held in memory, one WebSocket per visitor.
//
//   GET  /health      for the host's health check
//   GET  /instances   who is where, for the server picker
//   GET  /debug       talks and positions (only when SEOUL_DEBUG=1; used by qa/)
//   GET  /internal/notes              every guestbook note, hidden and reported ones too
//   POST /internal/notes/<id>/<hide|show|delete>
//                     both for the operator, with header x-seoul-internal-secret
//   WS   /world?instance=auto|<n>&ticket=<HashChat ticket>
//   POST /share/photo, GET /photo/<id>.jpg, /p/<id>, /b   links to send outside (server/shares.ts)
//   GET  /*           the built page, when SEOUL_STATIC_DIR names it
//
// It must stay one replica: instances live in memory.

import { SeoulWeather } from './weather.ts';
import { Attendance, attendanceCsv, seoulDate } from './attendance.ts';
import { Hearts } from './hearts.ts';
import { Pastries } from './pastries.ts';
import { YouTube } from './youtube.ts';
import { openMarket } from '../shared/map.ts';
import { christmasSeason } from '../shared/seoul.ts';
import { createHash, timingSafeEqual } from 'node:crypto';
import http from 'node:http';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { WebSocketServer } from 'ws';
import { PARTY_HOLD_MS, PROTOCOL_VERSION, TICK_HZ, type InstanceInfo, type ServerMessage } from '../shared/protocol.ts';
import { verifySeoulTicket, type SeoulTicket } from './ticket.ts';
import { AiBudget } from './ai-budget.ts';
import { Backend } from './backend.ts';
import { readConfig } from './config.ts';
import { Instance } from './instance.ts';
import { Notes } from './notes.ts';
import { serveStatic } from './static.ts';
import { Shares } from './shares.ts';
import { normalizeCountry } from '../shared/country.ts';
import { Friends } from './friends.ts';

const config = readConfig();
const backend = new Backend(config);
const budget = new AiBudget(config.guestAiLimitSec, config.dataDir, config.guestAiIpFactor);
const notes = new Notes(config.dataDir);
const weather = new SeoulWeather(config.weather, config.weatherUserAgent);
weather.onChange = (reading) => {
  for (const instance of instances) instance.weatherChanged(reading);
};
weather.start();
// The Christmas market's stalls stand in the season (newcomers and the demo visitors walk round them).
const marketSeason = () => openMarket(christmasSeason(Date.now()));
marketSeason();
setInterval(marketSeason, 10 * 60_000).unref();
const hearts = new Hearts(config.dataDir);
const pastries = new Pastries(config.dataDir);
const youtube = new YouTube(config.youtubeSearch);
const shares = new Shares(config.dataDir);
const friends = new Friends(config.dataDir);
shares.note = (id) => {
  const note = notes.get(id);
  return note && !note.hidden ? { name: note.name, text: note.text } : null;
};
shares.hearts = () => hearts.total;
let attendance: Attendance | undefined;
if (config.dataDir && config.backendSecret) {
  try { attendance = new Attendance(config.dataDir, config.backendSecret); }
  catch { console.error('[attendance] unable to open persistent store'); }
}
// The parties of before a restart (a deploy) wait for their people: read once, then gone.
const PARTIES_FILE = config.dataDir ? join(config.dataDir, 'parties.json') : '';
const bootAt = Date.now();
let keptParties: Record<string, Array<{ sub: string; party: string }>> = {};
if (PARTIES_FILE) {
  try {
    const saved = JSON.parse(readFileSync(PARTIES_FILE, 'utf8')) as { at?: number; rolls?: typeof keptParties };
    if (saved.rolls && typeof saved.at === 'number' && Date.now() - saved.at < PARTY_HOLD_MS) keptParties = saved.rolls;
    rmSync(PARTIES_FILE, { force: true });
  } catch {
    // no parties to carry over
  }
}
function makeInstance(index: number): Instance {
  const instance = new Instance(index, { config, backend, budget, notes, weather, hearts, attendance, friends, pastries, youtube });
  if (Date.now() - bootAt < PARTY_HOLD_MS) instance.keepParties(keptParties[String(index)] ?? []);
  return instance;
}
const instances: Instance[] = [makeInstance(0)];
pastries.onReply = (gift, reply) => {
  for (const instance of instances) instance.pastryReplied(gift, reply);
};
hearts.onChange = (total) => {
  for (const instance of instances) instance.heartsChanged(total);
};
// The guestbook is one for every copy of the map.
notes.onCount = (place, count) => {
  for (const instance of instances) instance.noteCount(place, count);
};
const debugEnabled = (process.env.SEOUL_DEBUG || '').trim() === '1';

if (process.env.NODE_ENV === 'production' && !config.ticketSecret) {
  console.error('[seoul] SEOUL_TICKET_SECRET is required in production');
  process.exit(1);
}

function instanceList(): InstanceInfo[] {
  return instances.map((instance) => ({ index: instance.index, people: instance.people, capacity: config.capacity }));
}

/** The instance a newcomer goes to: the fullest one that still has room, so people meet. */
function pickInstance(wanted: string | null): Instance | null {
  if (wanted && wanted !== 'auto') {
    const index = Number(wanted);
    if (!Number.isInteger(index) || index < 0 || index >= config.maxInstances) return null;
    while (instances.length <= index) instances.push(makeInstance(instances.length));
    return instances[index].people < config.capacity ? instances[index] : null;
  }
  const open = instances.filter((instance) => instance.people < config.capacity).sort((a, b) => b.people - a.people || a.index - b.index);
  if (open.length) return open[0];
  if (instances.length >= config.maxInstances) return null;
  const created = makeInstance(instances.length);
  instances.push(created);
  return created;
}

function originAllowed(origin: string | undefined): boolean {
  if (config.allowedOrigins.length === 0) return true;
  return !!origin && config.allowedOrigins.includes(origin);
}

function corsHeaders(origin: string | undefined): Record<string, string> {
  const allow = config.allowedOrigins.length === 0 ? '*' : origin && config.allowedOrigins.includes(origin) ? origin : '';
  return allow ? { 'access-control-allow-origin': allow, vary: 'origin' } : {};
}

/** Without a ticket secret (local development): everybody is a guest named by their own device id. */
function devTicket(guest: string | null): SeoulTicket {
  const seed = guest && guest.length >= 8 ? guest : `${Date.now()}-${Math.random()}`;
  return {
    sub: `guest-${createHash('sha256').update(seed).digest('hex').slice(0, 20)}`,
    kind: 'guest',
    name: '',
    exp: Math.floor(Date.now() / 1000) + 6 * 60 * 60,
  };
}

/** The operator's requests carry the secret this server shares with HashChat. */
function isOperator(request: http.IncomingMessage): boolean {
  const given = Buffer.from(String(request.headers['x-seoul-internal-secret'] || ''));
  const wanted = Buffer.from(config.backendSecret);
  return wanted.length > 0 && given.length === wanted.length && timingSafeEqual(given, wanted);
}

const server = http.createServer((request, response) => {
  const url = new URL(request.url || '/', 'http://localhost');
  const origin = request.headers.origin;
  const json = (status: number, body: unknown) => {
    response.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', ...corsHeaders(origin) });
    response.end(JSON.stringify(body));
  };
  if (request.method === 'OPTIONS') {
    response.writeHead(204, { ...corsHeaders(origin), 'access-control-allow-methods': 'GET, POST', 'access-control-allow-headers': 'content-type', 'access-control-max-age': '600' });
    response.end();
    return;
  }
  if (url.pathname === '/internal/attendance') {
    if (!isOperator(request)) return json(401, {error:'unauthorized'});
    if (request.method !== 'GET') return json(405, {error:'method'});
    if (!attendance) return json(503, {error:'unavailable'});
    const instance=url.searchParams.get('instance');
    if (instance!==null && !/^\d{1,5}$/.test(instance)) return json(400,{error:'instance'});
    try {
      const report=attendance.report(url.searchParams.get('date')??seoulDate(Date.now()),instance===null?undefined:Number(instance));
      if (!report) return json(400,{error:'date'});
      if (url.searchParams.get('format')!=='csv') return json(200,report);
      response.writeHead(200,{'content-type':'text/csv; charset=utf-8','cache-control':'no-store',
        'content-disposition':'attachment; filename="attendance-'+report.date+'.csv"'});
      return response.end(attendanceCsv(report));
    } catch { return json(503,{error:'unavailable'}); }
  }
  // Where the visitor connects from, as the tunnel in front of this server says (Cloudflare's country header):
  // the entry screen has that country picked already. Nothing is looked up or kept.
  if (url.pathname === '/geo') {
    const header = request.headers['cf-ipcountry'];
    return json(200, { country: normalizeCountry(Array.isArray(header) ? header[0] : header) });
  }
  if (url.pathname === '/health') return json(200, { ok: true, attendance: attendance?.healthy ?? false, v: PROTOCOL_VERSION, instances: instances.length, people: instances.reduce((sum, instance) => sum + instance.people, 0), weather: weather.current.kind });
  if (url.pathname === '/instances') return json(200, { instances: instanceList(), backend: backend.current });
  if (url.pathname === '/debug' && debugEnabled) return json(200, { backend: backend.current, instances: instances.map((instance) => instance.debug()) });
  if (url.pathname.startsWith('/internal/notes')) {
    if (!isOperator(request)) return json(401, { error: 'unauthorized' });
    if (request.method === 'GET' && url.pathname === '/internal/notes') return json(200, { notes: notes.all() });
    const action = /^\/internal\/notes\/([^/]+)\/(hide|show|delete)$/.exec(url.pathname);
    if (request.method === 'POST' && action) {
      const done = notes.moderate(decodeURIComponent(action[1]), action[2] as 'hide' | 'show' | 'delete');
      if (done) notes.flush();
      return json(done ? 200 : 404, done ? { ok: true } : { error: 'not_found' });
    }
    return json(404, { error: 'not_found' });
  }
  const forwarded = String(request.headers['x-forwarded-for'] || '').split(',')[0].trim();
  if (shares.handle(request, response, url, forwarded || request.socket.remoteAddress || '', corsHeaders(origin))) return;
  if (config.staticDir && serveStatic(config.staticDir, url.pathname, request.method, response)) return;
  return json(404, { error: 'not_found' });
});

const wss = new WebSocketServer({ noServer: true, maxPayload: 4 * 1024 });

server.on('upgrade', (request, socket, head) => {
  const url = new URL(request.url || '/', 'http://localhost');
  const refuse = (status: number, reason: string) => {
    socket.write(`HTTP/1.1 ${status} ${reason}\r\nConnection: close\r\n\r\n`);
    socket.destroy();
  };
  if (url.pathname !== '/world') return refuse(404, 'Not Found');
  if (!originAllowed(request.headers.origin)) return refuse(403, 'Forbidden');
  const ticket = config.ticketSecret ? verifySeoulTicket(url.searchParams.get('ticket') || '', config.ticketSecret) : devTicket(url.searchParams.get('guest'));
  // Refusals after this point go over the socket, so the page can say why.
  wss.handleUpgrade(request, socket, head, (ws) => {
    const nope = (code: Extract<ServerMessage, { t: 'nope' }>['code']) => {
      ws.send(JSON.stringify({ t: 'nope', code } satisfies ServerMessage));
      ws.close(4003, code);
    };
    if (!ticket) return nope('ticket');
    const instance = pickInstance(url.searchParams.get('instance'));
    if (!instance) return nope('full');
    // Behind Railway's proxy the visitor's address is the first one forwarded.
    const forwarded = String(request.headers['x-forwarded-for'] || '').split(',')[0].trim();
    instance.accept(ws, ticket, forwarded || request.socket.remoteAddress || '');
  });
});

backend.onStatus = () => {
  for (const instance of instances) instance.backendChanged();
};
backend.start();

const tickMs = 1000 / TICK_HZ;
let lastTick = Date.now();
const timers = [
  setInterval(() => {
    const now = Date.now();
    const dtSec = Math.min(0.5, (now - lastTick) / 1000);
    lastTick = now;
    for (const instance of instances) instance.tick(dtSec);
  }, tickMs),
  setInterval(() => {
    for (const instance of instances) instance.proximity();
  }, 250),
  setInterval(() => {
    for (const instance of instances) instance.second();
  }, 1000),
  setInterval(() => {
    budget.flush();
    notes.flush();
    hearts.flush();
    pastries.flush();
    attendance?.pulse();
  }, 15_000),
];

function shutdown(signal: string): void {
  console.log(`[seoul] ${signal}: closing`);
  for (const timer of timers) clearInterval(timer);
  backend.stop();
  budget.flush();
  notes.flush();
  hearts.flush();
  pastries.flush();
  attendance?.shutdown();
  if (PARTIES_FILE) {
    try {
      const rolls = Object.fromEntries(instances.map((instance) => [String(instance.index), instance.partyRoll()]));
      writeFileSync(PARTIES_FILE, JSON.stringify({ at: Date.now(), rolls }));
    } catch {
      // the parties end with this process
    }
  }
  for (const client of wss.clients) client.close(1001, 'server closing');
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 2000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

server.listen(config.port, config.host, () => {
  console.log(
    `[seoul] world server on :${config.port}`
      + ` tickets=${config.ticketSecret ? 'checked' : 'OPEN (dev)'}`
      + ` backend=${config.backendUrl || (config.livekit ? 'local LiveKit only' : 'none')}`
      + ` guestAi=${config.guestAiLimitSec}s bots=${config.bots}${config.staticDir ? ` page=${config.staticDir}` : ''}`,
  );
});
