// `pnpm qa`: walks through Hash Seoul the way a visitor on a phone would, in
// a real Chrome at 375 x 812 with touch, against servers this script starts
// itself (the production build of the page, the world server, and a stand-in
// for HashChat's backend), and writes what it saw to qa/out/.
//
//   pnpm qa             everything but real voice (no keys, no cost, ~1 min)
//   pnpm qa:voice       the real stack (local LiveKit + HashChat + the interpreter):
//                       two visitors talk, one of them through a spoken recording
//   --headed            watch it happen
//   --only=<word>       only the checks whose name contains the word (or one of a|b|c)
//
// Nothing is played through the speakers: Chrome runs muted, and the
// "microphone" is a file.

import assert from 'node:assert/strict';
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { createWriteStream, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, type Browser, type BrowserContext, type CDPSession, type Page } from 'playwright-core';
import WebSocket from 'ws';
import { CAROUSEL, NOTE_BOARD_BY_PLACE, PLACES, ROADWAY, SPOTS, SPOT_ARRIVALS, SPOT_BY_ID, SPOT_RADIUS, heightAt } from '../shared/map.ts';
import { CHAT_RADIUS, CHAT_TRANSLATION_COST_SEC, NOTE_MAX, TALK_JOIN_RADIUS } from '../shared/protocol.ts';
import { signSeoulTicket } from '../server/ticket.ts';
import { COPY_TABLES } from '../src/i18n/copy.ts';
import { STORE_URL } from '../src/config.ts';
import { dailyQuestionKey, seoulDay } from '../src/daily.ts';

const root = fileURLToPath(new URL('..', import.meta.url));
const out = join(root, 'qa', 'out');
const shots = join(out, 'shots');
const logs = join(out, 'logs');

const flags = process.argv.slice(2);
const VOICE = flags.includes('--voice');
const HEADED = flags.includes('--headed');
const ONLY = flags.find((flag) => flag.startsWith('--only='))?.slice('--only='.length) ?? '';

// QA_PORT_BASE moves the ports along, so two worktrees can run QA at the same time (4410 by default: 4410–4421).
const PORT_BASE = Number(process.env.QA_PORT_BASE) || 4410;
const PORTS = { web: PORT_BASE, world: PORT_BASE + 1, botWorld: PORT_BASE + 2, backend: PORT_BASE + 10, agent: PORT_BASE + 11, livekit: 7990 };
const BASE = `http://localhost:${PORTS.web}`;
const WORLD = `http://127.0.0.1:${PORTS.world}`;
const TICKET_SECRET = 'qa-ticket-secret';
const INTERNAL_SECRET = 'qa-internal-secret';
/** Small, so the sign-in sheet can be reached in a test: five translated messages, or this many seconds of an interpreted talk. */
const AI_LIMIT_SEC = VOICE ? 75 : CHAT_TRANSLATION_COST_SEC * 5;

const ko = COPY_TABLES.ko as Record<string, string>;
const en = COPY_TABLES.en as Record<string, string>;

// ------------------------------------------------------------------ processes

const children: ChildProcess[] = [];

function start(name: string, command: string, args: string[], env: Record<string, string> = {}, onLine?: (line: string) => void): ChildProcess {
  const child = spawn(command, args, { cwd: root, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  child.on('error', (error) => console.error(`[qa] ${name} could not start: ${error.message}`));
  const file = createWriteStream(join(logs, `${name}.log`));
  for (const stream of [child.stdout, child.stderr]) {
    let rest = '';
    stream?.on('data', (chunk: Buffer) => {
      file.write(chunk);
      const lines = (rest + chunk.toString()).split('\n');
      rest = lines.pop() ?? '';
      for (const line of lines) onLine?.(line);
    });
  }
  child.on('exit', (code) => {
    if (!finished && code !== null && code !== 0) console.error(`[qa] ${name} exited with ${code} (see qa/out/logs/${name}.log)`);
  });
  children.push(child);
  return child;
}

let finished = false;
function stopAll(): void {
  finished = true;
  // SIGTERM: scripts/dev-stack.mjs passes it on to everything it started.
  for (const child of children) child.kill('SIGTERM');
}
process.on('SIGINT', () => {
  stopAll();
  process.exit(130);
});

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));
/** After a landing: the bounce, the clothes, the camera at rest. */
const ARRIVAL_SETTLE_MS = 2200;

async function waitHttp(url: string, timeoutMs: number, init?: RequestInit): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    try {
      const response = await fetch(url, { ...init, signal: AbortSignal.timeout(3000) });
      if (response.ok) return;
    } catch {
      // not up yet
    }
    if (Date.now() > deadline) throw new Error(`${url} did not answer in ${timeoutMs / 1000} s`);
    await sleep(300);
  }
}

async function portBusy(port: number): Promise<boolean> {
  try {
    await fetch(`http://127.0.0.1:${port}/`, { signal: AbortSignal.timeout(800) });
    return true;
  } catch (error) {
    return !/ECONNREFUSED|fetch failed/.test(String((error as Error).cause ?? error));
  }
}

const bin = (name: string) => join(root, 'node_modules', '.bin', name);

async function startCoreStack(): Promise<void> {
  console.log('[qa] building the page…');
  execFileSync(bin('vite'), ['build', '--outDir', join(out, 'dist'), '--emptyOutDir', '--logLevel', 'warn'], {
    cwd: root,
    stdio: 'inherit',
    env: { ...process.env, VITE_HASHCHAT_API: `http://localhost:${PORTS.backend}`, VITE_SEOUL_SERVER: `ws://localhost:${PORTS.world}` },
  });
  const shared = { SEOUL_YOUTUBE_SEARCH: `http://127.0.0.1:${PORTS.backend}/youtube/results`, SEOUL_TICKET_SECRET: TICKET_SECRET, SEOUL_INTERNAL_SECRET: INTERNAL_SECRET, HASHCHAT_API_URL: `http://127.0.0.1:${PORTS.backend}`, SEOUL_DEBUG: '1', SEOUL_WEATHER: 'off' };
  start('backend', bin('tsx'), ['qa/fake-backend.ts'], { PORT: String(PORTS.backend), SEOUL_TICKET_SECRET: TICKET_SECRET, SEOUL_INTERNAL_SECRET: INTERNAL_SECRET });
  start('world', bin('tsx'), ['server/index.ts'], { ...shared, PORT: String(PORTS.world), SEOUL_BOTS: '0', SEOUL_GUEST_AI_LIMIT_SEC: String(AI_LIMIT_SEC), SEOUL_DATA_DIR: join(out, 'data') });
  // A second world with the demo visitors in it, to meet one.
  start('world-bots', bin('tsx'), ['server/index.ts'], { ...shared, PORT: String(PORTS.botWorld), SEOUL_BOTS: '6', SEOUL_DATA_DIR: '', SEOUL_WEATHER: 'snow' });
  start('web', bin('vite'), ['preview', '--outDir', join(out, 'dist'), '--port', String(PORTS.web), '--strictPort']);
  await waitHttp(`http://127.0.0.1:${PORTS.backend}/calls`, 20_000);
  await waitHttp(`${WORLD}/health`, 20_000);
  await waitHttp(`http://127.0.0.1:${PORTS.botWorld}/health`, 20_000);
  await waitHttp(`${BASE}/`, 20_000);
  // The world server asks the backend what it offers when it starts; wait until it knows.
  for (const port of [PORTS.world, PORTS.botWorld]) {
    const deadline = Date.now() + 15_000;
    for (;;) {
      const status = (await (await fetch(`http://127.0.0.1:${port}/instances`)).json()) as { backend: { ai: boolean } };
      if (status.backend.ai) break;
      if (Date.now() > deadline) throw new Error('the world server never heard from the backend');
      await sleep(200);
    }
  }
}

async function startVoiceStack(): Promise<void> {
  console.log('[qa] starting the real stack (LiveKit, HashChat, interpreter): the first start compiles HashChat and can take a minute…');
  let ready: () => void = () => undefined;
  let failed: (error: Error) => void = () => undefined;
  const isReady = new Promise<void>((resolve, reject) => {
    ready = resolve;
    failed = reject;
  });
  const child = start(
    'stack',
    'node',
    ['scripts/dev-stack.mjs'],
    {
      WEB_PORT: String(PORTS.web),
      SEOUL_PORT: String(PORTS.world),
      APP_PORT: String(PORTS.backend),
      AGENT_PORT: String(PORTS.agent),
      LIVEKIT_PORT: String(PORTS.livekit),
      SEOUL_BOTS: '0',
      SEOUL_GUEST_AI_LIMIT_SEC: String(AI_LIMIT_SEC),
      SEOUL_DATA_DIR: join(out, 'data-voice'),
      SEOUL_TICKET_SECRET: TICKET_SECRET,
    },
    (line) => {
      if (line.includes('[stack] READY')) ready();
    },
  );
  child.on('exit', (code) => failed(new Error(`the stack stopped (${code}); see qa/out/logs/stack.log`)));
  const timer = setTimeout(() => failed(new Error('the stack was not ready in 5 minutes; see qa/out/logs/stack.log')), 300_000);
  await isReady;
  clearTimeout(timer);
}

/** A spoken sentence as a WAV file Chrome can use for a microphone, with silence after it so the sentence ends. */
function speechFile(name: string, voice: string, text: string): string | null {
  const raw = join(out, `${name}-raw.wav`);
  const file = join(out, `${name}.wav`);
  try {
    // `say -o` writes the file without playing anything.
    execFileSync('say', ['-v', voice, '-o', raw, '--data-format=LEI16@48000', text], { stdio: 'ignore' });
  } catch {
    return null;
  }
  const source = readFileSync(raw);
  let offset = 12;
  let data: Buffer | null = null;
  while (offset + 8 <= source.length) {
    const id = source.toString('ascii', offset, offset + 4);
    const size = source.readUInt32LE(offset + 4);
    if (id === 'data') data = source.subarray(offset + 8, Math.min(source.length, offset + 8 + size));
    offset += 8 + size + (size % 2);
  }
  if (!data) return null;
  const silence = Buffer.alloc(48_000 * 2 * 4); // 4 s
  const body = Buffer.concat([Buffer.alloc(48_000 * 2 * 1), data, silence]);
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + body.length, 4);
  header.write('WAVEfmt ', 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(48_000, 24);
  header.writeUInt32LE(96_000, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(body.length, 40);
  writeFileSync(file, Buffer.concat([header, body]));
  return file;
}

// ------------------------------------------------------------------ a visitor

type Seen = {
  phase: string;
  hit: boolean;
  me: { id: number; kind: string; instance: number } | null;
  people: number;
  ai: { available: boolean; limitSec: number | null; usedSec: number; exhausted: boolean };
  talk: { room: string; members: number[]; names: string[]; party?: number[] } | null;
  voice: string;
  voiceOffered: boolean;
  interpreting: boolean;
  micOn: boolean;
  nearbyChat: number;
  nearest: number;
  feed: Array<{ id: number; name: string; near: boolean; gone: boolean }>;
  dailyDone: boolean;
  board: string | null;
  spot: string | null;
  seated: boolean;
  spotCounts: Record<string, number>;
  noteCounts: Record<string, number>;
  notes: { place: string; loading: boolean; sending: boolean; canAdd: string; items: Array<{ id: string; name: string; lang: string; text: string; tr?: string; mine: boolean }> } | null;
  sheet: string | null;
  reconnecting: boolean;
  profile: { name: string; lang: string };
  lines: Array<{ name: string; mine: boolean; via: string; lang: string; text: string; translated?: string; pending?: boolean }>;
};

type Hook = { session: any; store: { get(): any; set(patch: Record<string, unknown>): void; subscribe(listener: () => void): () => void } };
declare global {
  interface Window {
    __seoul: Hook;
    __posted: string[];
  }
}

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const ANDROID = 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36';

/**
 * The page's microphone, replaced before the page runs: a recording played
 * into a stream (or "no microphone" for a visitor without one). The real
 * getUserMedia would open the computer's microphone and bring up the
 * system's permission prompt, which no test may answer.
 */
const MICROPHONE = String(function microphone(hasRecording: boolean) {
  let stream: Promise<MediaStream> | null = null;
  const play = async () => {
    const context = new AudioContext({ sampleRate: 48000 });
    const data = await (await fetch('/__qa/speech.wav')).arrayBuffer();
    const source = context.createBufferSource();
    source.buffer = await context.decodeAudioData(data);
    source.loop = true;
    const destination = context.createMediaStreamDestination();
    source.connect(destination);
    source.start();
    await context.resume();
    return destination.stream;
  };
  navigator.mediaDevices.getUserMedia = async (constraints?: MediaStreamConstraints) => {
    if (!hasRecording || !constraints || !constraints.audio) throw new DOMException('no microphone in this test', 'NotFoundError');
    stream ??= play();
    // A copy each time: the page stops the tracks it was given.
    return new MediaStream((await stream).getAudioTracks().map((track) => track.clone()));
  };
});

const browsers: Browser[] = [];
const problems: string[] = [];
/** WebGL contexts the GPU took away (several Chromes share this computer's GPU): noted, not failed. */
const gpuLosses: string[] = [];
const lossTimes: Array<{ label: string; at: number }> = [];
const webglErrors: Array<{ label: string; text: string; at: number }> = [];

/** three.js errors near a loss of the same visitor go with the loss; the rest are problems. */
function settleWebglErrors(): void {
  for (const error of webglErrors.splice(0)) {
    const near = lossTimes.some((loss) => loss.label === error.label && error.at - loss.at > -8000 && error.at - loss.at < 8000);
    if (near) gpuLosses.push(`${error.label}: with the loss: ${error.text.split('\n')[0]}`);
    else problems.push(`${error.label}: console error: ${error.text}`);
  }
}

type VisitorOptions = { viewport?: { width: number; height: number }; micFile?: string | null; userAgent?: string };

class Visitor {
  readonly label: string;
  page!: Page;
  context!: BrowserContext;
  private browser!: Browser;
  private cdp: CDPSession | null = null;
  /** The GPU took this browser's WebGL away: macOS may refuse it the GPU from then on, so the next check gets a fresh one. */
  gpuLost = false;
  /** A check takes WebGL away on purpose. */
  expectLoss = false;
  /** The last page opened, to open again in a fresh browser. */
  private lastPath: string | null = null;

  private constructor(label: string, private readonly options: VisitorOptions) {
    this.label = label;
  }

  private watch(page: Page): void {
    const label = this.label;
    page.on('pageerror', (error) => problems.push(`${label}: page error: ${error.message}`));
    page.on('console', (message) => {
      if (message.text().startsWith('[qa] webgl context lost')) {
        if (!this.expectLoss) this.gpuLost = true;
        lossTimes.push({ label, at: Date.now() });
        gpuLosses.push(`${label}: ${message.text()}${this.expectLoss ? ' (on purpose)' : ''} (${new Date().toISOString().slice(11, 19)})`);
        return;
      }
      if (message.type() !== 'error') return;
      const text = message.text();
      // What three.js says while a page's WebGL is going or gone (shaders that cannot link) is judged at the end:
      // part of a loss when one came within a few seconds of it (the loss event often arrives after these).
      if (/THREE\.WebGL(Program|Renderer)/.test(text)) {
        webglErrors.push({ label, text, at: Date.now() });
        return;
      }
      // A dropped connection is what the reconnect check causes on purpose.
      if (/WebSocket connection to|ERR_CONNECTION_REFUSED|favicon/.test(text)) return;
      // A missing file names itself (the console's own line does not say which).
      const where = /Failed to load resource/.test(text) ? ` (${message.location().url})` : '';
      // The fake search's made-up videos have no thumbnails on YouTube's own server: not ours to fail on.
      if (/^https:\/\/i\.ytimg\.com\//.test(message.location().url)) return;
      problems.push(`${label}: console error: ${text}${where}`);
    });
  }

  static async open(label: string, options: VisitorOptions = {}): Promise<Visitor> {
    const visitor = new Visitor(label, options);
    await visitor.launch();
    return visitor;
  }

  /** After the GPU took WebGL away: the same visitor in a fresh browser, on the page it had open. */
  async renew(): Promise<void> {
    gpuLosses.push(`${this.label}: a fresh browser after the loss (${new Date().toISOString().slice(11, 19)})`);
    const old = this.browser;
    // The same visitor: name, language and guest ticket come along.
    const storage = await this.context.storageState().catch(() => undefined);
    await this.launch(storage);
    browsers.splice(browsers.indexOf(old), 1);
    await old.close().catch(() => undefined);
    if (this.lastPath) await this.goto(this.lastPath);
  }

  private async launch(storageState?: Awaited<ReturnType<BrowserContext['storageState']>>): Promise<void> {
    const options = this.options;
    // Muted, and no capture device is ever opened (see MICROPHONE below): nothing here asks the computer for its microphone.
    // When the shared GPU takes a page's WebGL away, Chrome would refuse every later page on this address a new one:
    // the checks after it would fail for that, not for anything in the page.
    // Without site isolation: headless Chrome draws a cross-origin frame under a CSS transform (the stage's video on
    // its screen) at half its size in screenshots.
    const args = ['--mute-audio', '--autoplay-policy=no-user-gesture-required', '--disable-domain-blocking-for-3d-apis', '--disable-site-isolation-trials'];
    const browser = await chromium.launch({ channel: 'chrome', headless: !HEADED, args });
    browsers.push(browser);
    this.browser = browser;
    const context = await browser.newContext({
      viewport: options.viewport ?? { width: 375, height: 812 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
      locale: 'en-US',
      userAgent: options.userAgent ?? IPHONE,
      storageState,
    });
    if (options.micFile) {
      const file = options.micFile;
      await context.route('**/__qa/speech.wav', (route) => route.fulfill({ path: file, contentType: 'audio/wav' }));
    }
    // tsx wraps functions written for the page (here and in page.evaluate) in a helper the page does not have: give it one first.
    await context.addInitScript(`globalThis.__name = (value) => value;\n(${MICROPHONE})(${options.micFile ? 'true' : 'false'});`);
    // Say so when a page loses its WebGL context, and which canvas.
    await context.addInitScript(() => {
      addEventListener('webglcontextlost', (event) => console.warn(`[qa] webgl context lost: ${(event.target as HTMLCanvasElement).className || 'canvas'} ${location.search}`), true);
    });
    const page = await context.newPage();
    this.context = context;
    this.page = page;
    this.cdp = null;
    this.gpuLost = false;
    this.watch(page);
  }

  /** Newcomers stand there at once (`intro=0`) unless the path asks for the comet they come down as (`intro=1`): the checks walk right away. */
  async goto(path: string): Promise<void> {
    this.lastPath = path;
    const [beforeHash, hash = ''] = path.split('#');
    // The palace stays open whatever the hour (the check of its hours asks for them).
    const open = /[?&]palace=/.test(beforeHash) ? beforeHash : `${beforeHash}${beforeHash.includes('?') ? '&' : '?'}palace=open`;
    const address = /[?&]intro=/.test(open) ? `${open}${hash ? `#${hash}` : ''}` : `${open}&intro=0${hash ? `#${hash}` : ''}`;
    // The translation scenarios below opt in explicitly.
    await this.page.addInitScript(()=>localStorage.setItem('seoul.interpret','1'));
    await this.page.goto(`${BASE}${address}`, { waitUntil: 'domcontentloaded' });
    await this.page.waitForFunction(() => !!window.__seoul, undefined, { timeout: 15_000 });
  }

  /** The entry screen, the way a person fills it in. */
  async enter(name: string, lang: string, withMic = false): Promise<void> {
    await this.page.locator('.entry').waitFor({ timeout: 15_000 });
    await this.page.evaluate((lang) => window.__seoul.session.setProfile({ lang }), lang);
    await this.page.evaluate((name) => window.__seoul.session.setProfile({ name }), name);
    await this.page.getByTestId(withMic ? 'enter-mic' : 'enter-nomic').tap();
    await this.until((seen) => seen.phase === 'world', 'entering the world', 20_000);
  }

  /** The one button in the top left corner opens the list the map, the people, the invitation and the way out are in. */
  async menu(item: 'leave' | 'open-map' | 'open-servers' | 'invite-link' | 'open-pastries'): Promise<void> {
    await this.page.getByTestId('open-menu').tap();
    await this.page.getByTestId(item).tap();
  }

  async seen(): Promise<Seen> {
    return this.page.evaluate(() => {
      const state = window.__seoul.store.get();
      return {
        phase: state.phase,
        me: state.me,
        people: state.people,
        ai: state.ai,
        talk: state.talk,
        voice: state.voice,
        voiceOffered: state.voiceOffered,
        interpreting: state.interpreting,
        micOn: state.micOn,
        nearbyChat: state.nearbyChat,
        nearest: state.nearest,
        feed: state.feed.map((entry: { id: number; name: string; near: boolean; gone: boolean }) => ({ id: entry.id, name: entry.name, near: entry.near, gone: entry.gone })),
        dailyDone: state.dailyDone,
        hit: state.hit,
        board: state.board,
        spot: state.spot,
        seated: state.seated,
        spotCounts: state.spotCounts,
        noteCounts: state.noteCounts,
        notes: state.notes && {
          place: state.notes.place,
          loading: state.notes.loading,
          sending: state.notes.sending,
          canAdd: state.notes.canAdd,
          items: state.notes.items.map((note: any) => ({ id: note.id, name: note.name, lang: note.lang, text: note.text, tr: note.tr, mine: note.mine })),
        },
        sheet: state.sheet,
        reconnecting: state.reconnecting,
        profile: { name: state.profile.name, lang: state.profile.lang },
        lines: state.lines.map((line: any) => ({ name: line.name, mine: line.mine, via: line.via, lang: line.lang, text: line.text, translated: line.translated, pending: line.pending })),
      };
    });
  }

  async until(test: (seen: Seen) => boolean, what: string, timeoutMs = 8000): Promise<Seen> {
    const deadline = Date.now() + timeoutMs;
    let last: Seen | null = null;
    for (;;) {
      last = await this.seen();
      if (test(last)) return last;
      if (Date.now() > deadline) {
        const brief = { ...last, lines: last.lines.slice(-4) };
        throw new Error(`${this.label}: timed out waiting for ${what}. State: ${JSON.stringify(brief)}`);
      }
      await sleep(120);
    }
  }

  pose(): Promise<{ x: number; z: number; r: number }> {
    return this.page.evaluate(() => {
      const self = window.__seoul.session.engine.self();
      return { x: self.x, z: self.z, r: self.r };
    });
  }

  /** Puts the visitor somewhere at once (the map's landmark buttons do the same). */
  async place(x: number, z: number, r = 0): Promise<void> {
    const ok = await this.page.evaluate(([px, pz, pr]) => {
      const engine = window.__seoul.session.engine;
      if (!engine.canStand(px, pz)) return false;
      engine.teleport(px, pz, pr);
      return true;
    }, [x, z, r] as const);
    assert.ok(ok, `${this.label}: (${x}, ${z}) is not open ground`);
    await sleep(350);
  }

  /** Turns the camera (not the avatar) toward a point on the ground. */
  async lookAt(target: { x: number; z: number }): Promise<void> {
    await this.page.evaluate(([tx, tz]) => {
      const engine = window.__seoul.session.engine;
      const self = engine.self();
      // The camera sits behind the visitor along (sin yaw, cos yaw) and looks the other way.
      engine.yaw = Math.atan2(-(tx - self.x), -(tz - self.z));
    }, [target.x, target.z] as const);
    await sleep(450);
  }

  /** Waits until whatever is sliding or fading in has arrived (a sheet, the entry card). */
  async still(): Promise<void> {
    await this.page.waitForFunction(
      () => document.getAnimations().every((animation) => animation.playState !== 'running' || animation.effect?.getComputedTiming().iterations === Infinity),
      undefined,
      { timeout: 5000 },
    );
  }

  /** Back to the plain walking screen, whatever an earlier check left open. */
  /** Puts the keyboard away: the chat field keeps it after a message is sent, and the chips and the world's labels make way for it. */
  async rest(): Promise<void> {
    await this.page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await sleep(250);
  }

  async tidy(): Promise<void> {
    if (this.gpuLost) await this.renew();
    await this.page.evaluate(() => {
      const hook = window.__seoul;
      if (hook && hook.store.get().sheet) hook.session.openSheet(null);
    }).catch(() => undefined);
  }

  private async touch(): Promise<CDPSession> {
    this.cdp ??= await this.context.newCDPSession(this.page);
    return this.cdp;
  }

  /** One finger down, along the points, up. */
  async drag(points: Array<{ x: number; y: number }>, options: { holdMs?: number; stepMs?: number } = {}): Promise<void> {
    const cdp = await this.touch();
    const [first, ...rest] = points;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: first.x, y: first.y, id: 1 }] });
    for (const point of rest) {
      await sleep(options.stepMs ?? 30);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: point.x, y: point.y, id: 1 }] });
    }
    if (options.holdMs) await sleep(options.holdMs);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  }

  async pinch(center: { x: number; y: number }, fromSpan: number, toSpan: number): Promise<void> {
    const cdp = await this.touch();
    const at = (span: number) => [
      { x: center.x - span / 2, y: center.y, id: 1 },
      { x: center.x + span / 2, y: center.y, id: 2 },
    ];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(fromSpan) });
    for (let step = 1; step <= 8; step++) {
      await sleep(30);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(fromSpan + ((toSpan - fromSpan) * step) / 8) });
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  }

  async box(testId: string): Promise<{ x: number; y: number; width: number; height: number }> {
    const box = await this.page.getByTestId(testId).first().boundingBox();
    assert.ok(box, `${this.label}: ${testId} is not on the screen`);
    return box;
  }

  async say(text: string): Promise<void> {
    const input = this.page.getByTestId('chat-input');
    await input.fill(text);
    await this.page.getByTestId('chat-send').tap();
  }

  async shot(name: string): Promise<void> {
    await this.page.screenshot({ path: join(shots, `${name}.png`) });
  }

  /** A visitor opened for one check leaves again: its browser is closed. */
  async close(): Promise<void> {
    const at = browsers.indexOf(this.browser);
    if (at >= 0) browsers.splice(at, 1);
    await this.browser.close().catch(() => undefined);
  }

  camera(): Promise<{ yaw: number; pitch: number; distance: number; frames: number }> {
    return this.page.evaluate(() => {
      const engine = window.__seoul.session.engine;
      return { yaw: engine.yaw, pitch: engine.pitch, distance: engine.distance, frames: engine.frames };
    });
  }
}

// ------------------------------------------------------------------ checks

type Result = { name: string; ok: boolean; ms: number; error?: string };
const results: Result[] = [];

async function check(name: string, run: () => Promise<void>, visitors: Visitor[] = []): Promise<boolean> {
  if (ONLY && !ONLY.toLowerCase().split('|').some((word) => name.toLowerCase().includes(word))) return true;
  const startedAt = Date.now();
  const span = () => `[${new Date(startedAt).toISOString().slice(11, 19)}–${new Date().toISOString().slice(11, 19)}]`;
  let again = false;
  for (;;) {
    try {
      for (const visitor of visitors) await visitor.tidy();
      await run();
      results.push({ name, ok: true, ms: Date.now() - startedAt });
      if (again) gpuLosses.push(`${name}: passed once more in a fresh browser`);
      console.log(`  ok    ${name}${again ? ' (once more, after the GPU took WebGL away)' : ''}  ${span()}`);
      return true;
    } catch (error) {
      // The GPU taking a page's WebGL away (this computer short of memory) stalls the page first: the loss event can
      // come a few seconds after the failure. Then the check runs once more, in a fresh browser (tidy() renews it).
      if (!again && visitors.length && (await gpuLostSoon(visitors))) {
        again = true;
        console.log(`  ..    ${name}: the GPU took WebGL away; once more in a fresh browser`);
        continue;
      }
      const message = error instanceof Error ? error.message : String(error);
      results.push({ name, ok: false, ms: Date.now() - startedAt, error: message });
      console.log(`  FAIL  ${name}  ${span()}\n        ${message.split('\n').join('\n        ')}`);
      const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 60);
      for (const visitor of visitors) await visitor.shot(`FAIL-${slug}-${visitor.label}`).catch(() => undefined);
      return false;
    }
  }
}

/** Did the GPU take WebGL away from one of these visitors (now, or within a few seconds)? */
async function gpuLostSoon(visitors: Visitor[]): Promise<boolean> {
  for (let waited = 0; waited <= 6000; waited += 250) {
    if (visitors.some((visitor) => visitor.gpuLost)) return true;
    await sleep(250);
  }
  return false;
}

async function debug(port = PORTS.world): Promise<{ instances: Array<{ index: number; people: number; players: Array<{ id: number; name: string; x: number; z: number; m: number; spot: string | null; talk: string | null; interpret: boolean; voice: string }>; talks: Array<{ id: string; room: string; members: number[] }> }> }> {
  return (await fetch(`http://127.0.0.1:${port}/debug`)).json() as never;
}

/** With no share sheet in this browser a link is copied: the copy is kept where the check can read it. */
async function copiedLink(visitor: Visitor, tap: () => Promise<void>): Promise<string> {
  await visitor.page.evaluate(() => {
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (text: string) => void ((window as unknown as { qaCopied?: string }).qaCopied = text) }, configurable: true });
    (window as unknown as { qaCopied?: string }).qaCopied = undefined;
  });
  await tap();
  const handle = await visitor.page.waitForFunction(() => (window as unknown as { qaCopied?: string }).qaCopied, undefined, { timeout: 8000 });
  return String(await handle.jsonValue());
}

const distance = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

/** An open stretch of the square between the two statues, away from where newcomers arrive. */
// Open paving between the Lights of Gratitude and the monument axis' east edge: 30 m of room toward the east.
const MEET = { x: -20, z: 292 };

async function coreChecks(): Promise<void> {
  const a = await Visitor.open('A');
  const b = await Visitor.open('B');

  console.log('\nEntry screen');
  await a.goto('/');
  await check('the entry screen fits a phone and reads in the chosen language', async () => {
    await a.page.locator('.entry').waitFor();
    await a.still(); // the card slides in
    assert.equal(await a.page.locator('.entry h1').innerText(), 'Hash Seoul');
    assert.equal(await a.page.getByTestId('entry-live').count(), 0, 'an empty square must not be announced');
    await a.page.evaluate((lang) => window.__seoul.session.setProfile({ lang }), 'ko');
    await a.still();
    assert.equal((await a.page.getByTestId('enter-mic').innerText()).trim(), ko['entry.enterMic']);
    assert.equal((await a.page.getByTestId('enter-nomic').innerText()).trim(), ko['entry.enterNoMic']);
    assert.equal(await a.page.evaluate(() => document.documentElement.lang || document.querySelector('.app')?.getAttribute('data-lang')), 'ko');
    const layout = await a.page.evaluate(() => {
      const tooSmall: string[] = [];
      for (const element of document.querySelectorAll<HTMLElement>('.entry input, .entry select')) {
        if (parseFloat(getComputedStyle(element).fontSize) < 16) tooSmall.push(`${element.tagName} ${getComputedStyle(element).fontSize}`);
      }
      const lowTargets: string[] = [];
      for (const element of document.querySelectorAll<HTMLElement>('.entry button, .entry select, .entry input')) {
        const box = element.getBoundingClientRect();
        if (box.height < 39.5 || box.width < 39.5) lowTargets.push(`${element.className || element.tagName} ${Math.round(box.width)}x${Math.round(box.height)}`);
      }
      const outside: string[] = [];
      for (const element of document.querySelectorAll<HTMLElement>('.entry *')) {
        const box = element.getBoundingClientRect();
        if (box.width > 0 && (box.left < -1 || box.right > innerWidth + 1)) outside.push(`${element.className || element.tagName}`);
      }
      return { tooSmall, lowTargets, outside, scrollX: document.documentElement.scrollWidth - innerWidth };
    });
    assert.deepEqual(layout.tooSmall, [], 'a field under 16px makes iOS zoom the page');
    assert.deepEqual(layout.lowTargets, [], 'tap targets under 40px');
    assert.deepEqual(layout.outside, [], 'something sticks out of the screen');
    assert.ok(layout.scrollX <= 0, 'the page scrolls sideways');
    // The button that lets you in must be reachable without hunting for it.
    for (const id of ['enter-mic', 'enter-nomic']) {
      const enterBox = await a.box(id);
      assert.ok(enterBox.y + enterBox.height <= 812, `${id} is below the fold: ${JSON.stringify(enterBox)}`);
    }
    await a.shot('01-entry');
  }, [a]);

  await check('a small phone (320 x 568) still reaches the enter button', async () => {
    await a.page.setViewportSize({ width: 320, height: 568 });
    await sleep(300);
    const enter = a.page.getByTestId('enter-nomic');
    await enter.scrollIntoViewIfNeeded();
    const box = await a.box('enter-nomic');
    assert.ok(box.y >= 0 && box.y + box.height <= 568 && box.x >= 0 && box.x + box.width <= 320, `enter button at ${JSON.stringify(box)}`);
    assert.ok((await a.page.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0, 'the page scrolls sideways');
    await a.shot('01-entry-small');
    await a.page.setViewportSize({ width: 375, height: 812 });
  }, [a]);

  console.log('\nEntering and moving');
  await check('a visitor without a ticket is refused by the world server', async () => {
    const reply = await new Promise<string>((resolve, reject) => {
      const socket = new WebSocket(`ws://127.0.0.1:${PORTS.world}/world?instance=auto`);
      socket.on('message', (raw) => resolve(String(raw)));
      socket.on('error', reject);
      setTimeout(() => reject(new Error('no answer')), 4000);
    });
    assert.deepEqual(JSON.parse(reply), { t: 'nope', code: 'ticket' });
  });

  await check('entering shows the world, the top bar and the free-interpretation clock', async () => {
    await a.enter('하늘', 'ko');
    const seen = await a.seen();
    assert.equal(seen.me?.kind, 'guest');
    assert.deepEqual(seen.ai, { available: true, limitSec: AI_LIMIT_SEC, usedSec: 0, exhausted: false });
    assert.equal(seen.profile.name, '하늘');
    assert.equal((await a.page.locator('.server-name').innerText()).trim(), ko['hud.server'].replace('{n}', '01'));
    // Alone, the free minutes' clock is not up: it shows while talking with somebody.
    assert.equal(await a.page.getByTestId('ai-chip').count(), 0, 'the free-interpretation clock is up with nobody to talk to');
    for (const id of ['open-menu', 'toggle-sound', 'open-settings', 'joystick', 'emote-toggle', 'chat-input', 'world']) await a.box(id);
    // The corner's one button opens the map, the people, the invitation and the way out; a touch elsewhere shuts it.
    assert.equal(await a.page.getByTestId('menu-list').count(), 0);
    await a.page.getByTestId('open-menu').tap();
    for (const id of ['open-map', 'open-servers', 'invite-link', 'leave']) {
      const box = await a.box(id);
      assert.ok(box.height >= 44 && box.x >= 0 && box.x + box.width <= 375, `${id} in the menu is ${JSON.stringify(box)}`);
    }
    await a.shot('02-menu');
    await a.page.touchscreen.tap(300, 500);
    await a.page.getByTestId('menu-list').waitFor({ state: 'detached', timeout: 2000 });
    assert.ok(await a.page.getByTestId('chat-input').isEnabled());
    assert.equal(await a.page.getByTestId('chat-input').getAttribute('placeholder'),ko['chat.placeholder']);
    const before = await a.camera();
    await sleep(1000);
    const after = await a.camera();
    assert.ok(after.frames - before.frames > 10, `the 3D view is not drawing (${after.frames - before.frames} frames in a second)`);
    await a.shot('02-world');
  }, [a]);

  await check('the 3D view really shows a scene (not a blank canvas)', async () => {
    const stats = await a.page.evaluate(async () => {
      const canvas = document.querySelector<HTMLCanvasElement>('canvas.world')!;
      await new Promise(requestAnimationFrame);
      const copy = document.createElement('canvas');
      copy.width = 64;
      copy.height = 64;
      const context = copy.getContext('2d')!;
      // Drawn right after a frame: the WebGL buffer is still there.
      await new Promise<void>((done) => requestAnimationFrame(() => {
        context.drawImage(canvas, 0, 0, 64, 64);
        done();
      }));
      const pixels = context.getImageData(0, 0, 64, 64).data;
      const colors = new Set<number>();
      for (let index = 0; index < pixels.length; index += 4) colors.add(((pixels[index] >> 4) << 8) | ((pixels[index + 1] >> 4) << 4) | (pixels[index + 2] >> 4));
      return colors.size;
    });
    assert.ok(stats > 20, `only ${stats} colors on the canvas`);
  }, [a]);

  await check('the joystick walks, relative to where the camera looks', async () => {
    await a.place(MEET.x, MEET.z, 0);
    const from = await a.pose();
    const stick = await a.box('joystick');
    const center = { x: stick.x + stick.width / 2, y: stick.y + stick.height / 2 };
    await a.drag([center, { x: center.x, y: center.y - 20 }, { x: center.x, y: center.y - 44 }], { holdMs: 1200 });
    await sleep(200);
    const to = await a.pose();
    assert.ok(from.z - to.z > 3, `pushed forward for 1.2 s and moved ${(from.z - to.z).toFixed(2)} m north`);
    assert.ok(Math.abs(to.x - from.x) < 1.5, 'forward should not drift sideways');
    const knob = await a.page.locator('.stick-knob').evaluate((element) => (element as HTMLElement).style.transform);
    assert.ok(/translate\(0(\.0)?px, 0(\.0)?px\)/.test(knob), `the knob did not spring back (${knob})`);
    const still = await a.pose();
    await sleep(400);
    assert.ok(distance(still, await a.pose()) < 0.3, 'kept walking after letting go');
    // A lift that never arrives (a system gesture, the app sent to the background) must not leave it walking on.
    const held = () => a.page.evaluate(() => {
      const engine = window.__seoul.session.engine as unknown as { stickX: number; stickY: number };
      return Math.hypot(engine.stickX, engine.stickY);
    });
    const press = (id: number, type: string, dy: number) =>
      a.page.evaluate(({ id, type, dy, x, y }) => {
        document.querySelector('[data-testid="joystick"]')!.dispatchEvent(new PointerEvent(type, { pointerId: id, clientX: x, clientY: y + dy, bubbles: true, isPrimary: true, pointerType: 'touch' }));
      }, { id, type, dy, x: center.x, y: center.y });
    await press(7, 'pointerdown', -44);
    assert.ok((await held()) > 0.5, 'the stick was not held');
    await a.page.evaluate(() => document.dispatchEvent(new TouchEvent('touchend', { touches: [], bubbles: true })));
    assert.equal(await held(), 0, 'no finger left on the screen, and the stick still held');
    await press(8, 'pointerdown', -44);
    // Its lift lost: the next touch takes the stick over, and lets it go.
    await press(9, 'pointerdown', 30);
    await press(9, 'pointerup', 30);
    assert.equal(await held(), 0, 'a new touch did not take the stuck stick over');
  }, [a]);

  await check('carols play under everything: shuffled, bright on the square, a gayageum in the palace, a fairground organ on the carousel', async () => {
    // Chrome runs muted here: what was put on is read, and the sound itself is drawn without playing it.
    const played = await a.page.waitForFunction(() => (window.__seoul.session.music.played.length ? [...window.__seoul.session.music.played] : null), undefined, { timeout: 8000 }).then((handle) => handle.jsonValue() as Promise<string[]>);
    assert.ok(played[0].startsWith('square:'), `on the square the bright carols play: ${played}`);
    const drawn = await a.page.evaluate(async () => {
      const Music = window.__seoul.session.music.constructor as unknown as { sample: (index: number, style: string, seconds: number, rate: number) => Promise<Float32Array> };
      const rate = 22050;
      const result: Array<{ style: string; index: number; peak: number; loud: number; quiet: number }> = [];
      const wavs: Record<string, string> = {};
      for (const style of ['square', 'palace', 'fair']) {
        for (let index = 0; index < 16; index++) {
          const seconds = index === 0 ? 24 : 5;
          const data = await Music.sample(index, style, seconds, rate);
          let peak = 0;
          let sum = 0;
          // The quietest half second: a tune with a hole in it would show here.
          let quiet = Infinity;
          // (Some tunes open with a bar that is mostly rest: counted from the third second on.)
          for (let from = rate * 2.5; from + rate / 2 <= rate * 5; from += rate / 2) {
            let part = 0;
            for (let at = from; at < from + rate / 2; at++) part += data[at] ** 2;
            quiet = Math.min(quiet, Math.sqrt(part / (rate / 2)));
          }
          for (let at = 0; at < data.length; at++) {
            peak = Math.max(peak, Math.abs(data[at]));
            sum += data[at] ** 2;
          }
          result.push({ style, index, peak, loud: Math.sqrt(sum / data.length), quiet });
          if (index === 0) {
            const bytes = new Uint8Array(44 + data.length * 2);
            const view = new DataView(bytes.buffer);
            const tag = (at: number, text: string) => [...text].forEach((letter, offset) => view.setUint8(at + offset, letter.charCodeAt(0)));
            tag(0, 'RIFF'); view.setUint32(4, bytes.length - 8, true); tag(8, 'WAVEfmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
            view.setUint32(24, rate, true); view.setUint32(28, rate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true); tag(36, 'data'); view.setUint32(40, data.length * 2, true);
            // Written three times as loud as it plays, so that it can be listened to on its own.
            for (let at = 0; at < data.length; at++) view.setInt16(44 + at * 2, Math.max(-1, Math.min(1, data[at] * 3)) * 32767, true);
            let text = '';
            for (let at = 0; at < bytes.length; at += 0x8000) text += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
            wavs[style] = btoa(text);
          }
        }
      }
      return { result, wavs };
    });
    for (const [style, wav] of Object.entries(drawn.wavs)) writeFileSync(join(out, `music-${style}.wav`), Buffer.from(wav, 'base64'));
    for (const one of drawn.result) {
      assert.ok(one.peak < 0.6, `${one.style} carol ${one.index} is too loud for background music (peak ${one.peak.toFixed(2)})`);
      assert.ok(one.loud > 0.01 && one.loud < 0.2, `${one.style} carol ${one.index}: loudness ${one.loud.toFixed(3)}`);
      assert.ok(one.quiet > 0.002, `${one.style} carol ${one.index} falls silent in its first seconds (${one.quiet.toFixed(4)})`);
    }
    const by = (style: string) => drawn.result.filter((one) => one.style === style).reduce((sum, one) => sum + one.loud, 0) / 16;
    console.log(`        loudness: square ${by('square').toFixed(3)}, palace ${by('palace').toFixed(3)}, fair ${by('fair').toFixed(3)}`);
  }, [a]);

  await check('a tap on the ground walks there; a drag turns the view; a pinch zooms', async () => {
    await a.place(MEET.x, MEET.z, 0);
    const from = await a.pose();
    await a.page.touchscreen.tap(188, 330);
    await sleep(1800);
    const to = await a.pose();
    assert.ok(distance(from, to) > 2, `tapped ahead and moved ${distance(from, to).toFixed(2)} m`);
    assert.ok(to.z < from.z, 'a tap above the avatar should walk away from the camera');
    const before = await a.camera();
    await a.drag([{ x: 120, y: 300 }, { x: 160, y: 302 }, { x: 220, y: 304 }, { x: 280, y: 306 }]);
    await sleep(200);
    const turned = await a.camera();
    assert.ok(Math.abs(turned.yaw - before.yaw) > 0.2, `the view turned ${(turned.yaw - before.yaw).toFixed(3)} rad`);
    await a.pinch({ x: 188, y: 320 }, 80, 220);
    await sleep(200);
    const zoomed = await a.camera();
    assert.ok(zoomed.distance < turned.distance - 0.5, `pinching out should zoom in (${turned.distance.toFixed(1)} -> ${zoomed.distance.toFixed(1)})`);
    assert.ok((await a.page.evaluate(() => window.scrollY + window.scrollX)) === 0, 'the page itself moved');
  }, [a]);

  await check("a drag down tilts the view up to the sky and King Sejong's head; walking off brings it back down", async () => {
    await a.place(9, 352, 0);
    await a.lookAt({ x: 9, z: 339 });
    /** How far up the camera looks (radians above level), from its world matrix. */
    const lookingUp = () =>
      a.page.evaluate(() => {
        const camera = (window.__seoul.session.engine as unknown as { camera: { matrixWorld: { elements: number[] } } }).camera;
        return Math.asin(-camera.matrixWorld.elements[9]);
      });
    const level = await lookingUp();
    // Half way: the statue's head against the sky (a drag down looks up, as a drag right looks left).
    // (Twice: a drag turns the view half as far as it did.)
    await a.drag([{ x: 200, y: 340 }, { x: 200, y: 400 }, { x: 200, y: 480 }, { x: 200, y: 560 }]);
    await a.drag([{ x: 200, y: 340 }, { x: 200, y: 400 }, { x: 200, y: 480 }, { x: 200, y: 560 }]);
    await sleep(300);
    const tilted = await a.camera();
    assert.ok(tilted.pitch < 0, `the drag should tilt the view up past the lowest camera (pitch ${tilted.pitch.toFixed(2)})`);
    await a.shot('05-look-up-sejong');
    // All the way: well up into the sky.
    // (Twice: a drag turns the view half as far as it did.)
    await a.drag([{ x: 200, y: 220 }, { x: 200, y: 320 }, { x: 200, y: 440 }, { x: 200, y: 560 }]);
    await a.drag([{ x: 200, y: 220 }, { x: 200, y: 320 }, { x: 200, y: 440 }, { x: 200, y: 560 }]);
    await sleep(300);
    const up = await lookingUp();
    assert.ok(up > 0.6 && up > level + 0.6, `the view should look well up at the sky: ${level.toFixed(2)} -> ${up.toFixed(2)} rad`);
    // Walking off: the view comes back down to the visitor.
    const stick = await a.box('joystick');
    const center = { x: stick.x + stick.width / 2, y: stick.y + stick.height / 2 };
    // Toward the statue (the other way is the square's guestbook, which opens by itself and stops the walk).
    await a.drag([center, { x: center.x, y: center.y - 40 }], { holdMs: 1800 });
    await sleep(200);
    const back = await a.camera();
    assert.ok(back.pitch >= 0, `walking should bring the view back down (pitch ${back.pitch.toFixed(2)})`);
  }, [a]);

  await check("the market entrance tells real Seoul time", async () => {
    await a.place(-8, 450, 0);
    await a.lookAt({ x: -8, z: 442 });
    await sleep(600);
    const clock = await a.page.evaluate(() => {
      const engine = window.__seoul.session.engine as unknown as { scene: { getObjectByName: (name: string) => { rotation: { z: number }; getObjectByName: (name: string) => { rotation: { z: number } } | undefined } | undefined }; seoulNow: () => number };
      const tower = engine.scene.getObjectByName('market-clock');
      const minute = tower?.getObjectByName('clock-minute');
      const hour = tower?.getObjectByName('clock-hour');
      const at = Date.now();
      const seoul = new Date(at + 9 * 3600_000);
      return { found: !!tower, minute: minute?.rotation.z ?? null, hour: hour?.rotation.z ?? null, seoulMinute: seoul.getUTCMinutes() + seoul.getUTCSeconds() / 60, seoulHour: (seoul.getUTCHours() % 12) + seoul.getUTCMinutes() / 60 };
    });
    assert.ok(clock.found, 'no market clock in the scene');
    const turn = (rotation: number) => (((-rotation / (Math.PI * 2)) % 1) + 1) % 1;
    const near = (a1: number, b1: number) => Math.min(Math.abs(a1 - b1), 1 - Math.abs(a1 - b1)) < 0.01;
    assert.ok(clock.minute !== null && near(turn(clock.minute), clock.seoulMinute / 60), `the minute hand says ${(turn(clock.minute ?? 0) * 60).toFixed(1)}, Seoul says ${clock.seoulMinute.toFixed(1)}`);
    assert.ok(clock.hour !== null && near(turn(clock.hour), clock.seoulHour / 12), `the hour hand says ${(turn(clock.hour ?? 0) * 12).toFixed(2)}, Seoul says ${clock.seoulHour.toFixed(2)}`);
    await a.shot('05-market-clock');
  }, [a]);

  await check('walls stop a walker, and the server knows where everybody stands', async () => {
    // Just south of the palace wall, east of the gate; walking north must not get through.
    await a.page.evaluate(() => {
      const engine = window.__seoul.session.engine;
      engine.yaw = 0;
    });
    await a.place(20, 9, 0);
    const stick = await a.box('joystick');
    const center = { x: stick.x + stick.width / 2, y: stick.y + stick.height / 2 };
    await a.drag([center, { x: center.x, y: center.y - 44 }], { holdMs: 2200 });
    await sleep(300);
    const pose = await a.pose();
    assert.ok(pose.z > 2 && pose.z < 9, `expected to be stopped at the palace wall, got z = ${pose.z.toFixed(2)}`);
    const seen = await a.seen();
    const world = await debug();
    const onServer = world.instances[0].players.find((player) => player.id === seen.me?.id);
    assert.ok(onServer, 'the server does not list the visitor');
    assert.ok(distance(onServer, pose) < 1, `server has (${onServer.x}, ${onServer.z}), page has (${pose.x.toFixed(1)}, ${pose.z.toFixed(1)})`);
  }, [a]);

  console.log('\nMeeting somebody');
  await b.goto('/');
  await check('the entry screen says how many people are inside right now', async () => {
    await b.page.locator('.entry').waitFor();
    const live = b.page.getByTestId('entry-live');
    await live.waitFor({ timeout: 5000 });
    assert.equal((await live.innerText()).trim(), en['entry.live'].replace('{n}', '1'));
    await b.still();
    const box = await b.box('entry-live');
    assert.ok(box.x >= 0 && box.x + box.width <= 375, `the line sticks out: ${JSON.stringify(box)}`);
    // One more line at the top must not push the way in off the screen.
    for (const id of ['enter-mic', 'enter-nomic']) {
      const enterBox = await b.box(id);
      assert.ok(enterBox.y + enterBox.height <= 812, `${id} is below the fold: ${JSON.stringify(enterBox)}`);
    }
    await b.shot('01-entry-live');
    await b.page.setViewportSize({ width: 320, height: 568 });
    await sleep(300);
    const small = await b.box('entry-live');
    assert.ok(small.x >= 0 && small.x + small.width <= 320, `the line sticks out of a small phone: ${JSON.stringify(small)}`);
    assert.ok((await b.page.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0, 'the page scrolls sideways');
    await b.page.setViewportSize({ width: 375, height: 812 });
    await sleep(200);
  }, [b]);

  await check('somebody arriving is announced, and one tap walks over to them', async () => {
    // South of where newcomers appear (by Sejong's statue), far enough not to be next to them.
    // Beside the carousel, south of the market: the newcomer arrives on the far side of the stalls.
    // 43–59 m from anywhere newcomers may appear: always within a walk (60 m), never within earshot.
    await a.place(4, 444, 0);
    await b.enter('Emma', 'en');
    const announced = await a.until((seen) => seen.feed[0]?.name === 'Emma', 'the arrival to be announced', 5000);
    assert.equal(announced.feed[0].near, false, 'the newcomer is across the square, not next to A');
    const chip = a.page.getByTestId('arrival-entry');
    await a.still();
    const text = (await chip.innerText()).replace(/\s+/g, ' ').trim();
    assert.ok(text.includes(ko['find.arrived'].replace('{name}', 'Emma')) && text.includes(ko['find.go']), `the entry says "${text}"`);
    // In the top right corner, under sound and settings, like a game's kill feed.
    const box = await a.box('arrival-entry');
    const settings = await a.box('open-settings');
    assert.ok(box.height >= 33.5, `the entry is ${Math.round(box.height)} px tall, too low to tap`);
    assert.ok(box.x >= 0 && box.x + box.width <= 375, `the entry sticks out: ${JSON.stringify(box)}`);
    assert.ok(box.x + box.width > 375 - 24, `the entry is not on the right: ${JSON.stringify(box)}`);
    assert.ok(box.y > settings.y + settings.height - 2 && box.y < settings.y + settings.height + 30, `the entry is not just under the top bar: ${JSON.stringify(box)}`);
    await a.shot('03-arrival');
    const from = distance(await a.pose(), await b.pose());
    assert.ok(from > CHAT_RADIUS && from <= 60, `A starts ${from.toFixed(1)} m from the newcomer`);
    await chip.tap();
    await sleep(800);
    assert.equal(await a.page.getByTestId('arrival-entry').count(), 0, 'the announcement should go once it is used');
    // Close enough to walk: A crosses the square and stops a few steps short, which starts the talk.
    await a.until((seen) => seen.talk?.members.length === 2, 'walking up to start a talk', 20_000);
    await sleep(1200);
    const gap = distance(await a.pose(), await b.pose());
    assert.ok(gap > 1.5 && gap < TALK_JOIN_RADIUS, `A stopped ${gap.toFixed(1)} m from the newcomer`);
    const still = await a.pose();
    await sleep(400);
    assert.ok(distance(still, await a.pose()) < 0.3, 'A kept walking after arriving');
  }, [a, b]);

  await check('a second visitor shows up with their name over their head', async () => {
    await a.place(MEET.x, MEET.z, 0);
    if ((await b.seen()).phase !== 'world') await b.enter('Emma', 'en');
    await b.place(MEET.x + 30, MEET.z, 0);
    await a.until((seen) => seen.people === 2 && seen.talk === null && seen.nearbyChat === 0, 'two people, 30 m apart');
    assert.equal((await a.page.locator('.server-people').innerText()).trim(), '2');
    await a.lookAt({ x: MEET.x + 30, z: MEET.z });
    const names = await a.page.locator('.tag-name').allInnerTexts();
    assert.ok(names.some((name) => name.endsWith('Emma')), `name tags on A's screen: ${names.join(', ')}`);
    const seen = await a.seen();
    assert.equal(seen.talk, null, '30 m apart is not a talk');
    assert.equal(seen.nearbyChat, 0);
  }, [a, b]);

  await check('newcomers line up in the corner feed, newest on top, and fade out by themselves', async () => {
    // Two made-up arrivals, so the check does not wait for real visitors.
    await a.page.evaluate(() => {
      const session = window.__seoul.session;
      const base = { vid: 'x', kind: 'guest', lang: 'en', x: 0, z: 600, r: 0, m: 0, look: { fur: 0, top: 0, bottom: 0, hat: 0 }, spot: null };
      session.announceArrival({ ...base, id: 9001, name: 'Mina' });
      session.announceArrival({ ...base, id: 9002, name: 'Joon' });
    });
    await sleep(500);
    const names = await a.page.getByTestId('arrival-entry').allInnerTexts();
    assert.ok(names.length === 2 && names[0].includes('Joon') && names[1].includes('Mina'), `the feed reads ${JSON.stringify(names)}`);
    await a.shot('03-arrival-feed');
    // Six seconds on screen, then a fade: gone well within eight.
    await a.until((seen) => !seen.feed.some((entry) => entry.id === 9001 || entry.id === 9002), 'the feed to fade out by itself', 8500);
    assert.equal(await a.page.getByTestId('arrival-entry').count(), 0);
  }, [a]);

  await check('far from everybody, the nearest person is one tap away', async () => {
    // By the palace gate: the only other person is back on the square, some 250 m south.
    await a.place(0, 47, 0);
    const far = await a.until((seen) => seen.nearest > 200, 'the distance to the nearest person', 12_000);
    // The chip waits for the visitor's first steps (this one was put here), and gives way for a while to the outfit chip after a first talk.
    // (and comes up for a few seconds at a time: start its clock over).
    await a.page.evaluate(() => window.__seoul.store.set({ hintSeen: true, dressHint: false, nudged: {} }));
    const chip = a.page.getByTestId('find-chip');
    await chip.waitFor({ timeout: 3000 });
    const text = (await chip.innerText()).replace(/\s+/g, ' ').trim();
    const shown = ko['find.nearest'].replace('{m}', String(Math.round(far.nearest / 10) * 10));
    assert.ok(text.includes(shown) && text.includes(ko['find.go']), `the chip says "${text}", expected "${shown}"`);
    const box = await a.box('find-chip');
    assert.ok(box.height >= 39.5, `the chip is ${Math.round(box.height)} px tall, too low to tap`);
    assert.ok(box.x >= 0 && box.x + box.width <= 375, `the chip sticks out: ${JSON.stringify(box)}`);
    await a.shot('03-find');
    await chip.tap();
    await sleep(600);
    // Too far to walk: A lands near them, facing them, but outside the talk radius.
    const [me, them] = [await a.pose(), await b.pose()];
    const gap = distance(me, them);
    assert.ok(gap > TALK_JOIN_RADIUS && gap <= 11.1, `A landed ${gap.toFixed(1)} m from the nearest person`);
    const facing = Math.atan2(-(them.x - me.x), -(them.z - me.z));
    assert.ok(Math.abs(Math.atan2(Math.sin(me.r - facing), Math.cos(me.r - facing))) < 0.2, 'A should arrive facing them');
    assert.ok((await a.page.getByTestId('toast').innerText()).includes(ko['toast.movedNear'].replace('{name}', 'Emma')));
    const seen = await a.until((state) => state.nearbyChat === 1, 'the person to be in chat reach');
    // The notice sits under the chips and the day's question, never on them.
    await a.page.getByTestId('daily').waitFor({ timeout: 2000 });
    const [notice, card] = [await a.box('toast'), await a.box('daily')];
    assert.ok(notice.y >= card.y + card.height, `the notice covers the day's question: ${JSON.stringify({ notice, card })}`);
    assert.equal(seen.talk, null, 'arriving must not open a talk by itself');
    assert.equal(await a.page.getByTestId('find-chip').count(), 0);
    await sleep(700);
    assert.equal((await a.seen()).talk, null, 'a talk started without A walking up');
    await a.shot('03-found');
  }, [a, b]);

  await check('walking up to somebody starts a talk; walking away ends it', async () => {
    await a.place(MEET.x, MEET.z, 0);
    await b.place(MEET.x + TALK_JOIN_RADIUS - 2, MEET.z, 0);
    const seenA = await a.until((seen) => seen.talk?.members.length === 2, 'a talk of two');
    const seenB = await b.until((seen) => seen.talk?.members.length === 2, 'a talk of two');
    assert.equal(seenA.talk?.room, seenB.talk?.room);
    assert.deepEqual(seenA.talk?.names, ['Emma']);
    assert.deepEqual(seenB.talk?.names, ['하늘']);
    const chip = (await a.page.getByTestId('talk-chip').innerText()).trim();
    assert.ok(chip.includes('Emma'), `the talk chip says "${chip}"`);
    assert.equal((await debug()).instances[0].talks.length, 1);
    // The other person is drawn walking up from where they were: the page counts them as near a moment after the server does.
    await a.until((seen) => seen.nearbyChat >= 1, 'somebody in chat reach');
    assert.ok(await a.page.getByTestId('chat-input').isEnabled(), 'the message box should open once somebody is near');
    assert.equal(await a.page.locator('.tag.in-talk').count() >= 1, true, 'no talk ring on the name tags');
    await a.shot('03-talk');
    // Between the two radii the talk holds; beyond it ends.
    await b.place(MEET.x + 8, MEET.z, 0);
    await sleep(700);
    assert.ok((await a.seen()).talk, 'the talk ended inside the leave radius');
    await b.place(MEET.x + 12, MEET.z, 0);
    await a.until((seen) => seen.talk === null, 'the talk to end');
    await b.until((seen) => seen.talk === null, 'the talk to end');
    assert.ok(await b.page.getByTestId('chat-input').isEnabled(), `12 m is still within the ${CHAT_RADIUS} m chat reach`);
  }, [a, b]);

  await check('a party keeps the talk however far apart its people walk, shows them in violet, and ends on a tap', async () => {
    await b.place(MEET.x + 4, MEET.z, 0);
    const room = (await a.until((seen) => seen.talk?.members.length === 2, 'a talk of two')).talk!.room;
    await b.until((seen) => seen.talk?.members.length === 2, 'a talk of two');
    const pin = a.page.getByTestId('pin-button');
    assert.equal((await pin.innerText()).trim(), ko['party.join']);
    const box = await a.box('talk-chip');
    assert.ok(box.x >= 0 && box.x + box.width <= 375, `the talk chip with its pin sticks out: ${JSON.stringify(box)}`);
    // One tap: everybody in the talk is a party.
    await pin.tap();
    await a.until((seen) => seen.talk?.party?.length === 2, 'the talk to be pinned');
    assert.equal((await a.seen()).sheet, null);
    await b.until((seen) => seen.talk?.party?.length === 2, 'the talk to be pinned for the other too');
    assert.equal(await pin.getAttribute('aria-pressed'),'true');
    assert.ok((await b.page.getByTestId('toast').innerText()).includes(en['toast.partyFormedBy'].replace('{name}', '하늘')), 'the other is not told who formed the party');
    assert.ok((await a.page.getByTestId('toast').innerText()).includes(ko['toast.partyFormed']));
    // The party in violet: name tags (one's own too) and the other's lines.
    const [aId, bId] = [(await a.seen()).me!.id, (await b.seen()).me!.id];
    await a.page.waitForFunction(([me, other]) => !!document.querySelector(`.tag.party[data-player="${me}"]`) && !!document.querySelector(`.tag.party[data-player="${other}"]`), [aId, bId] as const, { timeout: 3000 });
    await a.page.evaluate((other) => {
      const { store } = window.__seoul;
      store.set({ lines: [...store.get().lines, { id: 'qa-party', from: other, name: 'Emma', mine: false, via: 'chat', lang: 'en', text: 'Over here!', translated: '여기예요!', trLang: 'ko', ts: Date.now() }] });
    }, bId);
    assert.equal(await a.page.locator('[data-testid="chat-line"].party').count(), 1, 'a party member\'s line is not in the party colour');
    await a.shot('03-talk-pinned');
    await a.page.evaluate(() => {
      const { store } = window.__seoul;
      store.set({ lines: store.get().lines.filter((line: { id: string }) => line.id !== 'qa-party') });
    });
    // Who is speaking, on the right: oneself in amber, the party in violet, a ripple on each mic (fed in here: no voice in this run).
    await a.page.evaluate(([me, other]) => window.__seoul.store.set({ speakers: [{ id: other, name: 'Emma' }, { id: me, name: '하늘' }] }), [aId, bId] as const);
    await a.page.locator('[data-testid="speaker"]').nth(1).waitFor({ timeout: 3000 });
    assert.deepEqual(await a.page.locator('[data-testid="speaker"]').evaluateAll((rows) => rows.map((row) => row.className)), ['speaker on party', 'speaker on me']);
    const list = await a.box('speakers');
    const chip = await a.box('talk-chip');
    const stick = await a.page.locator('.bottom').boundingBox();
    assert.ok(list.x + list.width <= 375 && list.y >= chip.y + chip.height && stick && list.y + list.height <= stick.y, `the speaker list is in the way: ${JSON.stringify({ list, chip, stick })}`);
    await sleep(400);
    await a.shot('03-speakers');
    // Emma stops: her line fades, then goes.
    await a.page.evaluate((me) => window.__seoul.store.set({ speakers: [{ id: me, name: '하늘' }] }), aId);
    await a.page.locator('[data-testid="speaker"].gone').waitFor({ timeout: 2000 });
    await a.page.waitForFunction(() => document.querySelectorAll('[data-testid="speaker"]').length === 1, undefined, { timeout: 4000 });
    await a.page.evaluate(() => window.__seoul.store.set({ speakers: [] }));
    await a.page.locator('[data-testid="speakers"]').waitFor({ state: 'detached', timeout: 4000 });
    // 40 m apart, far beyond the leave radius: the same talk.
    await b.place(MEET.x, MEET.z + 40, 0);
    await sleep(1200);
    const far = await a.seen();
    assert.equal(far.talk?.room, room, 'the pinned talk broke up with distance');
    assert.equal((await b.seen()).talk?.room, room);
    await b.shot('03-talk-pinned-far');
    // Let go: apart as they are, the talk ends.
    await pin.tap();
    await a.page.getByTestId('social-sheet').getByText(ko['party.leave'],{exact:true}).tap();
    await a.until((seen) => seen.talk === null, 'the talk to end once unpinned');
    await b.until((seen) => seen.talk === null, 'the talk to end once unpinned');
    assert.ok((await a.page.getByTestId('toast').innerText()).includes(ko['toast.partyEnded']));
    assert.equal(await a.page.locator('.tag.party').count(), 0, 'the party colour stayed after the party ended');
  }, [a, b]);

  await check('auto voice off keeps one out of talks, shows 🔇 to the others, and one tap turns it back on', async () => {
    await b.page.getByTestId('open-settings').tap();
    await b.page.getByTestId('setting-auto-voice').tap();
    assert.equal(await b.page.getByTestId('setting-auto-voice').getAttribute('aria-checked'), 'false');
    await b.page.getByTestId('sheet-close').tap();
    await b.until((seen) => seen.sheet === null, 'settings to close');
    const bId = (await b.seen()).me!.id;
    // Remembered on the device.
    assert.equal(await b.page.evaluate(() => localStorage.getItem('hash-seoul:auto-voice')), '0');
    await b.place(MEET.x + 4, MEET.z, 0);
    await sleep(1500);
    assert.equal((await a.seen()).talk, null, 'a talk started with somebody whose auto voice is off');
    assert.equal((await b.seen()).talk, null);
    // A turns to B: 🔇 by B's name.
    const quietMark = () => a.page.evaluate((id) => {
      const tag = document.querySelector(`.tag[data-player="${id}"]`);
      const mark = tag?.querySelector('.tag-quiet') as HTMLElement | null;
      return !!tag && tag.classList.contains('quiet') && !!mark && !mark.hidden;
    }, bId);
    await a.lookAt({ x: MEET.x + 4, z: MEET.z });
    await a.page.waitForFunction((id) => !!document.querySelector(`.tag.quiet[data-player="${id}"]`), bId, { timeout: 4000 });
    assert.ok(await quietMark(), 'no 🔇 by the name of somebody whose auto voice is off');
    assert.ok((await b.page.getByTestId('quiet-chip').innerText()).includes(en['quiet.chip']));
    // Typed chat still reaches.
    assert.ok(await a.page.getByTestId('chat-input').isEnabled(), 'chat should stay open with somebody whose voice is off');
    await a.shot('03-quiet-tag');
    await b.shot('03-quiet-chip');
    await b.page.getByTestId('quiet-chip').tap();
    await a.until((seen) => seen.talk?.members.length === 2, 'a talk once auto voice is back on');
    await b.until((seen) => seen.talk?.members.length === 2, 'a talk once auto voice is back on');
    assert.equal(await quietMark(), false, 'the 🔇 stayed after auto voice came back on');
    assert.equal(await b.page.getByTestId('quiet-chip').count(), 0);
    await b.place(MEET.x + 12, MEET.z, 0);
    await a.until((seen) => seen.talk === null, 'the talk to end');
  }, [a, b]);

  console.log('\nChat and translation');
  await check("a message reaches the person nearby: in the reader's language big on top, the words as said small under it", async () => {
    await b.place(MEET.x + 4, MEET.z, 0);
    await a.until((seen) => seen.nearbyChat >= 1, 'somebody in chat reach');
    // Where the two rows sit in their line, and how tall the line is: the same while "translating…" and after.
    const shape = () => b.page.getByTestId('chat-line').last().evaluate((line) => {
      const main = line.querySelector('.line-main') as HTMLElement;
      const sub = line.querySelector('.line-sub') as HTMLElement | null;
      return {
        mainTop: main.offsetTop,
        // offsetHeight: the line's own size, not the pop-in animation's scale.
        height: (line as HTMLElement).offsetHeight,
        mainSize: parseFloat(getComputedStyle(main).fontSize),
        subTop: sub?.offsetTop ?? -1,
        subSize: sub ? parseFloat(getComputedStyle(sub).fontSize) : 0,
      };
    });
    const whileWaiting = b.page.locator('[data-testid="chat-line"] .line-main.waiting').last().waitFor({ timeout: 5000 }).then(shape);
    await a.say('안녕하세요, 반가워요!');
    assert.equal(await a.page.getByTestId('chat-input').inputValue(), '', 'the box should empty after sending');
    const theirs = await b.until((seen) => seen.lines.some((line) => line.translated === '[en] 안녕하세요, 반가워요!'), "the translation on B's screen");
    const line = theirs.lines.find((entry) => entry.text === '안녕하세요, 반가워요!')!;
    assert.deepEqual({ name: line.name, mine: line.mine, via: line.via, lang: line.lang }, { name: '하늘', mine: false, via: 'chat', lang: 'ko' });
    const shown = b.page.getByTestId('chat-line').last();
    assert.equal((await shown.locator('.line-main').innerText()).trim(), '[en] 안녕하세요, 반가워요!');
    assert.equal((await shown.locator('.line-sub').innerText()).trim(), '안녕하세요, 반가워요!');
    const before = await whileWaiting;
    const after = await shape();
    assert.ok(after.mainTop < after.subTop && after.mainSize > after.subSize, `the reader's language should be the big text over the words: ${JSON.stringify(after)}`);
    assert.deepEqual({ mainTop: before.mainTop, subTop: before.subTop, height: before.height }, { mainTop: after.mainTop, subTop: after.subTop, height: after.height }, 'the line moved when its translation came');
    // The sender reads their own words with their second language (English for Korean) under them, for free.
    const mine = await a.until((seen) => seen.lines.some((entry) => entry.mine && entry.translated === '[en] 안녕하세요, 반가워요!'), "A's own line in English too");
    assert.equal(mine.ai.usedSec, 0, "the sender's own second language must not cost them");
    const own = a.page.getByTestId('chat-line').last();
    assert.equal((await own.locator('.line-main').innerText()).trim(), '안녕하세요, 반가워요!');
    assert.equal((await own.locator('.line-sub').innerText()).trim(), '[en] 안녕하세요, 반가워요!');
    // And over the speaker's head: the reader's language big, the words small under it.
    await b.lookAt(MEET);
    await b.page.locator('.tag-bubble:not([hidden])').first().waitFor({ timeout: 3000 });
    assert.equal((await b.page.locator('.tag-bubble:not([hidden]) .tag-bubble-main').first().innerText()).trim(), '[en] 안녕하세요, 반가워요!');
    const ai = (await b.seen()).ai;
    assert.equal(ai.usedSec, CHAT_TRANSLATION_COST_SEC, 'a translated message costs 3 s of the free allowance');
    assert.ok((await b.page.getByTestId('ai-chip').innerText()).includes('0:12'));
    await b.shot('04-chat-translated');
  }, [a, b]);

  await check('the answer comes back translated the other way', async () => {
    await b.say('Nice to meet you. Is this your first time here?');
    await a.until((seen) => seen.lines.some((line) => line.translated === '[ko] Nice to meet you. Is this your first time here?'), "the translation on A's screen");
    await a.shot('04-chat-reply');
    const calls = (await (await fetch(`http://127.0.0.1:${PORTS.backend}/calls`)).json()) as { calls: Array<{ path: string; body: { sourceLanguage?: string; targetLanguages?: string[] } }> };
    const translations = calls.calls.filter((call) => call.path.endsWith('/translate'));
    // The language is found from the text (somebody may type in another language than the one they set); one request covers every reader.
    assert.deepEqual(translations.map((call) => [call.body.sourceLanguage, call.body.targetLanguages]), [['auto', ['ko', 'en']], ['auto', ['ko', 'en']]]);
  }, [a, b]);

  await check("the day's question starts a conversation in one tap", async () => {
    const key = dailyQuestionKey();
    // The card steps aside while the keyboard is up, and both have just typed.
    assert.equal(await a.page.getByTestId('daily').count(), 0, 'the card should make room while typing');
    // (The card is up for a few seconds at a time: bring it back for the checks.)
    for (const visitor of [a, b]) await visitor.page.evaluate(() => { (document.activeElement as HTMLElement | null)?.blur(); window.__seoul.store.set({ dailyDone: false }); });
    // Each sees it in their own language while somebody is in reach.
    await a.page.getByTestId('daily').waitFor({ timeout: 3000 });
    const mine = (await a.page.getByTestId('daily-ask').innerText()).replace(/\s+/g, ' ').trim();
    assert.ok(mine.includes(ko['daily.label']) && mine.includes(ko[key]) && mine.includes(ko['daily.ask']), `A's card says "${mine}"`);
    assert.ok((await b.page.getByTestId('daily-ask').innerText()).includes(en[key]), "B's card is not in English");
    for (const viewport of [{ width: 375, height: 812 }, { width: 320, height: 568 }]) {
      await a.page.setViewportSize(viewport);
      await sleep(350);
      await a.still();
      const boxes = await a.page.evaluate(() => {
        const read = (selector: string) => {
          const element = document.querySelector(selector);
          if (!element) return null;
          const box = element.getBoundingClientRect();
          return { left: box.left, top: box.top, right: box.right, bottom: box.bottom };
        };
        const text = document.querySelector<HTMLElement>('.daily-text')!;
        return {
          card: read('[data-testid="daily"]'),
          ask: read('[data-testid="daily-ask"]'),
          close: read('[data-testid="daily-close"]'),
          top: read('.top'),
          log: read('[data-testid="chat-log"]'),
          stick: read('[data-testid="joystick"]'),
          chat: read('.chatbar'),
          cut: text.scrollWidth > text.clientWidth + 1 || text.scrollHeight > text.clientHeight + 1,
        };
      });
      const at = `at ${viewport.width}x${viewport.height}`;
      const overlap = (first: NonNullable<typeof boxes.card>, second: NonNullable<typeof boxes.card>) => first.left < second.right && second.left < first.right && first.top < second.bottom && second.top < first.bottom;
      assert.ok(boxes.card && boxes.ask && boxes.close && boxes.top && boxes.stick && boxes.chat, `a part of the screen is missing ${at}`);
      assert.ok(boxes.card.left >= -1 && boxes.card.right <= viewport.width + 1, `the card sticks out ${at}: ${JSON.stringify(boxes.card)}`);
      assert.ok(boxes.ask.bottom - boxes.ask.top >= 39.5, `the question is too low to tap ${at}`);
      assert.ok(boxes.close.right - boxes.close.left >= 39.5 && boxes.close.bottom - boxes.close.top >= 39.5, `the close button is too small ${at}`);
      assert.equal(boxes.cut, false, `the question is cut off ${at}`);
      for (const [name, other] of [['the top bar', boxes.top], ['the conversation', boxes.log], ['the joystick', boxes.stick], ['the message box', boxes.chat]] as const) {
        if (other) assert.ok(!overlap(boxes.card, other), `the card covers ${name} ${at}: ${JSON.stringify({ card: boxes.card, other })}`);
      }
      await a.shot(viewport.width === 375 ? '04-daily' : '04-daily-small');
    }
    await a.page.setViewportSize({ width: 375, height: 812 });
    await sleep(500);
    // B asks: it goes out as an ordinary message, translated for the reader.
    const paidBefore = (await b.seen()).ai.usedSec;
    await b.page.evaluate(() => window.__seoul.store.set({ dailyDone: false }));
    await b.page.getByTestId('daily-ask').tap();
    const asked = await b.until((seen) => seen.lines.some((line) => line.mine && line.text === en[key]), "B's question in the conversation");
    assert.equal(asked.dailyDone, true);
    assert.equal(await b.page.getByTestId('daily').count(), 0, 'the card should go once the question is asked');
    const got = await a.until((seen) => seen.lines.some((line) => !line.mine && line.translated === `[ko] ${en[key]}`), "the question on A's screen, translated");
    assert.equal((await b.seen()).ai.usedSec, paidBefore, 'asking must not cost the asker');
    assert.equal(await b.page.evaluate(() => localStorage.getItem('hash-seoul:daily')), String(seoulDay()));
    // A has now been asked it: offering A the same question would be noise. Only for this visit, though: A never asked it.
    assert.equal(got.dailyDone, true);
    assert.equal(await a.page.getByTestId('daily').count(), 0, "A's card should go once the question has been asked of A");
    assert.equal(await a.page.evaluate(() => localStorage.getItem('hash-seoul:daily')), null);
    await sleep(300);
    await a.shot('04-daily-asked');
  }, [a, b]);

  await check('the conversation stays small until touched, opens on a tap, and shuts on a tap elsewhere', async () => {
    // Shut: only the latest line until it fades.
    const faint = await a.page.locator('[data-testid="chat-log"] .line.faint').count();
    const lines = await a.page.locator('[data-testid="chat-log"] .line').count();
    assert.ok(lines === 1 && faint === 0, `the shut log shows ${lines} lines, ${faint} faint`);
    await a.page.locator('.log .line-main').tap();
    await sleep(300);
    assert.ok(await a.page.locator('.log.expanded').count(), 'the log did not expand');
    assert.equal(await a.page.locator('[data-testid="chat-log"] .line.faint').count(), 0, 'the open log should show every line clearly');
    const box = await a.box('chat-log');
    assert.ok(box.y >= 0 && box.x >= 0 && box.x + box.width <= 375, `the open log is off the screen: ${JSON.stringify(box)}`);
    await a.shot('04-chat-log-open');
    // A tap outside the log shuts it: on the view above it. (A tap on the ground walks there, so A is put back after.)
    const at = (await a.page.evaluate(() => window.__seoul.session.engine.self()))!;
    const open = await a.box('chat-log');
    await a.page.touchscreen.tap(187, Math.max(140, open.y - 30));
    await sleep(300);
    assert.equal(await a.page.locator('.log.expanded').count(), 0, 'a tap elsewhere should shut the log');
    await a.shot('04-chat-log-shut');
    await a.place(at.x, at.z, 0);
  }, [a]);

  await check('a message in the reader\'s own language gets a second one: English for Korean, Korean for the rest', async () => {
    const [usedA, usedB] = [(await a.seen()).ai.usedSec, (await b.seen()).ai.usedSec];
    // B has English set and types Korean: A reads it as it is, big, and English under it.
    await sleep(800);
    await b.say('저도 처음 와봤어요');
    const seenA = await a.until((seen) => seen.lines.some((line) => line.text === '저도 처음 와봤어요' && line.lang === 'ko' && line.translated === '[en] 저도 처음 와봤어요'), "B's Korean on A's screen, with English under it");
    assert.equal(seenA.ai.usedSec, usedA + CHAT_TRANSLATION_COST_SEC);
    const shownA = a.page.getByTestId('chat-line').last();
    assert.equal((await shownA.locator('.line-main').innerText()).trim(), '저도 처음 와봤어요');
    assert.equal((await shownA.locator('.line-sub').innerText()).trim(), '[en] 저도 처음 와봤어요');
    // B, who typed Korean with English set, reads their own words in English too.
    await b.until((seen) => seen.lines.some((line) => line.mine && line.text === '저도 처음 와봤어요' && line.translated === '[en] 저도 처음 와봤어요'), "B's own Korean in English");
    // And the other way: A (Korean set) types English, which B reads as it is, with Korean under it.
    await sleep(800);
    await a.say('Yes, nice to meet you too');
    const seenB = await b.until((seen) => seen.lines.some((line) => line.text === 'Yes, nice to meet you too' && line.lang === 'en' && line.translated === '[ko] Yes, nice to meet you too'), "A's English on B's screen, with Korean under it");
    assert.equal(seenB.ai.usedSec, usedB + CHAT_TRANSLATION_COST_SEC);
    const shownB = b.page.getByTestId('chat-line').last();
    assert.equal((await shownB.locator('.line-main').innerText()).trim(), 'Yes, nice to meet you too');
    assert.equal((await shownB.locator('.line-sub').innerText()).trim(), '[ko] Yes, nice to meet you too');
    await b.shot('04-chat-second-language');
  }, [a, b]);

  await check('a message reaches somebody far away without opening a voice talk',async()=>{
    await b.place(MEET.x+CHAT_RADIUS+6,MEET.z,0);
    await a.until(s=>s.nearbyChat===0,'nobody nearby');
    assert.ok(await a.page.getByTestId('chat-input').isEnabled());
    await a.page.evaluate(()=>window.__seoul.session.sendChat('광장 전체'));
    await b.page.waitForFunction(()=>window.__seoul.store.get().lines.some((l:{text:string})=>l.text==='광장 전체'));
    assert.equal((await b.seen()).talk,null);
  },[a,b]);

  await check('a gesture shows over the avatar for the other person', async () => {
    await a.place(MEET.x, MEET.z, 0);
    await b.place(MEET.x + 4, MEET.z, 0);
    await b.lookAt(MEET);
    await a.page.getByTestId('emote-toggle').tap();
    await a.page.getByTestId('emote-heart').waitFor();
    await a.shot('05-emotes');
    await a.page.getByTestId('emote-heart').tap();
    await b.page.locator('.tag:not(.me) .tag-emote:not([hidden])').waitFor({ timeout: 3000 });
    assert.equal((await b.page.locator('.tag:not(.me) .tag-emote:not([hidden])').innerText()).trim(), '💛');
    await b.shot('05-emote-seen');
    assert.equal(await a.page.getByTestId('emote-heart').count(), 0, 'the gesture menu should close after a pick');
  }, [a, b]);

  await check('typing with the keyboard open keeps the message box on screen', async () => {
    await a.page.getByTestId('chat-input').tap();
    await sleep(200);
    assert.ok(await a.page.evaluate(() => document.activeElement === document.querySelector('[data-testid="chat-input"]')));
    // A phone's keyboard shrinks the visual viewport; Chrome's emulation does the same when the window gets shorter.
    await a.page.setViewportSize({ width: 375, height: 480 });
    await sleep(400);
    const box = await a.box('chat-input');
    assert.ok(box.y + box.height <= 480, `the message box is under the keyboard (${Math.round(box.y + box.height)} > 480)`);
    // What is left of the screen must not pile the conversation onto the top bar.
    const pile = await a.page.evaluate(() => {
      const log = document.querySelector('[data-testid="chat-log"]')?.getBoundingClientRect();
      const top = document.querySelector('.top')!.getBoundingClientRect();
      const chips = [...document.querySelectorAll('.status .chip')].map((chip) => chip.getBoundingClientRect().bottom);
      return { logTop: log ? log.top : null, topBar: top.bottom, chips: Math.max(top.bottom, ...chips) };
    });
    if (pile.logTop !== null) assert.ok(pile.logTop >= pile.chips - 1, `the conversation covers the status chips: ${JSON.stringify(pile)}`);
    await a.shot('05-typing');
    await a.page.setViewportSize({ width: 375, height: 812 });
    await a.page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await sleep(300);
  }, [a]);

  await check('Enter on the empty chat field lets go of it', async () => {
    const input = a.page.getByTestId('chat-input');
    await input.focus();
    assert.ok(await input.evaluate((element) => element === document.activeElement));
    await a.page.keyboard.press('Enter');
    await sleep(150);
    assert.ok(await input.evaluate((element) => element !== document.activeElement), 'Enter on an empty field should put the keyboard away');
  }, [a]);

  console.log('\nThe free allowance and the way into HashChat');
  await check('the clock sheet explains the allowance and leads to sign-in', async () => {
    await b.rest();
    await b.page.getByTestId('ai-chip').tap();
    await b.page.getByTestId('sheet-ai').waitFor();
    const clockTitle = await b.page.getByTestId('sheet-ai').locator('h2').innerText();
    assert.ok(clockTitle.includes('0:06'), `the clock sheet says "${clockTitle}"`);
    await b.still();
    await b.shot('06-ai-sheet');
    await b.page.getByTestId('ai-close').tap();
    await b.until((seen) => seen.sheet === null, 'the sheet to close');
  }, [b]);

  await check('after the free allowance a guest is asked to sign in, and translation stops for them', async () => {
    // B has used 6 s; three more translated messages reach the limit of 15 s.
    for (const text of ['첫 번째', '두 번째', '세 번째']) {
      await sleep(800);
      await a.say(text);
      await b.until((seen) => seen.lines.some((line) => line.text === text), `"${text}" to arrive`);
    }
    const gated = await b.until((seen) => seen.sheet === 'gate', 'the sign-in sheet');
    assert.deepEqual(gated.ai, { available: true, limitSec: AI_LIMIT_SEC, usedSec: AI_LIMIT_SEC, exhausted: true });
    assert.equal((await b.page.getByTestId('sheet-gate').locator('h2').innerText()).trim(), en['gate.title']);
    await b.still();
    await b.shot('07-gate');
    await b.page.getByTestId('gate-later').tap();
    await b.until((seen) => seen.sheet === null, 'the sheet to close');
    // Said once: no "ended" notice is left on the screen.
    assert.equal(await b.page.getByTestId('ai-chip').count(), 0, 'the "ended" notice stays up');
    await sleep(800);
    await a.say('네 번째');
    await b.until((seen) => seen.lines.some((line) => line.text === '네 번째'), 'the next message to arrive');
    await sleep(900);
    const line = (await b.seen()).lines.find((entry) => entry.text === '네 번째')!;
    assert.equal(line.translated, undefined, 'a message was still translated after the allowance ran out');
    // A, who has allowance left, is still translated to.
    await sleep(800);
    await b.say('Still there?');
    await a.until((seen) => seen.lines.some((entry) => entry.translated === '[ko] Still there?'), "A's translation");
  }, [a, b]);

  await check('"sign in" leads to the HashChat app in the store of the phone in hand', async () => {
    // B has just typed: the chips step aside while the keyboard is up, so put it away first.
    await b.page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    // A press of the translation button says it again.
    await b.page.evaluate(() => window.__seoul.session.toggleTranslation());
    await b.page.getByTestId('sheet-gate').waitFor();
    await b.page.getByTestId('gate-login').tap();
    await b.page.getByTestId('sheet-download').waitFor();
    // An iPhone is offered the App Store, and nothing it cannot use.
    assert.equal(await b.page.getByTestId('store-ios').getAttribute('href'), STORE_URL.ios);
    assert.equal(await b.page.getByTestId('store-ios').getAttribute('target'), '_blank');
    assert.equal(await b.page.getByTestId('store-android').count(), 0);
    assert.ok((await b.page.getByTestId('open-app').getAttribute('href'))?.startsWith('mingle://'));
    await sleep(350);
    const sheet = await b.box('sheet-download');
    assert.ok(sheet.y >= 0 && sheet.y + sheet.height <= 812 + 1, `the download sheet does not fit: ${JSON.stringify(sheet)}`);
    await b.shot('07-download');
    await b.page.getByTestId('sheet-download').locator('..').tap({ position: { x: 20, y: 20 } });
    await b.until((seen) => seen.sheet === null, 'a tap outside to close the sheet');

    const android = await Visitor.open('Android', { userAgent: ANDROID });
    try {
      await android.goto('/?auto=1');
      await android.until((seen) => seen.phase === 'world', 'entering on Android', 20_000);
      await android.page.getByTestId('open-settings').tap();
      await android.page.getByTestId('get-app').tap();
      await android.page.getByTestId('sheet-download').waitFor();
      assert.equal(await android.page.getByTestId('store-android').getAttribute('href'), STORE_URL.android);
      assert.equal(await android.page.getByTestId('store-ios').count(), 0);
      await android.still();
      await android.shot('07-download-android');
    } finally {
      await android.context.browser()?.close();
    }
    await a.until((seen) => seen.people === 2, 'the Android visitor to be gone');
  }, [a, b]);

  await check('the used-up allowance is still used up after coming back', async () => {
    await b.goto('/?auto=1');
    const seen = await b.until((state) => state.phase === 'world', 'entering again', 20_000);
    assert.equal(seen.ai.exhausted, true);
    assert.equal(seen.profile.name, 'Emma', 'the nickname should be remembered');
    assert.equal(seen.dailyDone, true, "the day's question should stay asked");
    // Alone again: the used-up clock is not held up to somebody with nobody to talk to.
    if (!seen.talk) assert.equal(await b.page.getByTestId('ai-chip').count(), 0);
  }, [b]);

  console.log('\nThe guestbook');
  const BOARD = NOTE_BOARD_BY_PLACE.sejong;
  /** In front of the board, to one side or the other. */
  const atBoard = (side: number) => ({ x: BOARD.x + side * 2.5, z: BOARD.z + 5 });
  const KOREAN_NOTE = '광화문 야경 최고예요!';
  const ENGLISH_NOTE = 'First time in Seoul. Loved it!';
  const toastOf = async (visitor: Visitor, text: string) => {
    await visitor.page.waitForFunction((wanted) => document.querySelector('[data-testid="toast"]')?.textContent?.includes(wanted), text, { timeout: 4000 }).catch(async () => {
      throw new Error(`${visitor.label}: no notice saying "${text}" (it says "${await visitor.page.getByTestId('toast').innerText().catch(() => '')}")`);
    });
  };
  const twoTaps = async (row: ReturnType<Page['locator']>, testId: string, confirm: string) => {
    const button = row.getByTestId(testId);
    await button.tap();
    assert.equal((await button.innerText()).trim(), confirm, 'the first tap should only ask');
    await button.tap();
  };

  await check('a board stands at every place; walking up to one offers its guestbook', async () => {
    await a.place(MEET.x, MEET.z, 0);
    const away = await a.until((seen) => seen.board === null, 'no board in reach on the open square');
    assert.deepEqual(away.noteCounts, {}, 'the guestbooks should start empty');
    assert.equal(await a.page.getByTestId('notes-chip').count(), 0);
    assert.equal(await a.page.locator('.board-tag').count(), PLACES.length);
    const spot = atBoard(-1);
    await a.place(spot.x, spot.z, 0);
    await a.until((seen) => seen.board === 'sejong', 'the board to be in reach');
    assert.equal(await a.page.getByTestId('notes-chip').count(), 0);
    // Its label floats over it in the world, marked as the one in reach.
    await a.lookAt(BOARD);
    const label = a.page.locator('.board-tag[data-board="sejong"]');
    assert.equal((await label.innerText()).trim(), ko['notes.title']);
    assert.equal(await label.evaluate((element) => getComputedStyle(element).visibility), 'visible');
    assert.ok(await label.evaluate((element) => element.classList.contains('near')), 'the board in reach should be marked');
    await a.shot('13-board-empty');
  }, [a, b]);

  await check('a line left at a place hangs on its board for everybody', async () => {
    await a.rest();
    await a.lookAt(BOARD);
    await a.page.locator('.board-tag[data-board="sejong"]').tap();
    await a.page.getByTestId('sheet-notes').waitFor();
    const opened = await a.until((seen) => seen.sheet === 'notes' && seen.notes?.loading === false, 'the guestbook to open');
    assert.deepEqual(opened.notes?.items, []);
    assert.equal((await a.page.getByTestId('notes-empty').innerText()).trim(), ko['notes.empty']);
    assert.ok((await a.page.locator('[data-testid="sheet-notes"] .sheet-note').innerText()).includes(ko['place.sejong']));
    assert.ok(await a.page.getByTestId('note-submit').isDisabled(), 'nothing to post yet');
    const input = a.page.getByTestId('note-input');
    assert.equal(await input.getAttribute('maxlength'), String(NOTE_MAX));
    await input.fill('가');
    assert.ok(await a.page.getByTestId('note-submit').isDisabled(), 'one character is not a note');
    await input.fill(KOREAN_NOTE);
    assert.equal((await a.page.locator('.note-count').innerText()).trim(), `${[...KOREAN_NOTE].length}/${NOTE_MAX}`);
    await a.still();
    const [field, button] = [await a.box('note-input'), await a.box('note-submit')];
    assert.ok(field.height >= 44 && button.height >= 44 && button.x + button.width <= 375, `the writing box does not fit: ${JSON.stringify({ field, button })}`);
    await a.shot('13-notes-write');
    await a.page.getByTestId('note-submit').tap();
    const left = await a.until((seen) => seen.notes?.items.length === 1 && !seen.notes.sending, 'the note to go up');
    assert.deepEqual({ ...left.notes!.items[0], id: '' }, { id: '', name: '하늘', lang: 'ko', text: KOREAN_NOTE, tr: undefined, mine: true });
    await toastOf(a, ko['notes.left']);
    // One line per place a day: the writing box makes way for saying so.
    assert.equal(left.notes?.canAdd, 'place');
    assert.equal(await a.page.getByTestId('note-input').count(), 0);
    assert.equal((await a.page.getByTestId('note-limit').innerText()).trim(), ko['notes.err.place']);
    const row = a.page.getByTestId('note').first();
    assert.equal((await row.locator('.note-text').innerText()).trim(), KOREAN_NOTE);
    assert.equal(await row.locator('.note-original').count(), 0, 'your own words need no translation');
    assert.ok((await row.locator('.note-foot').innerText()).includes(ko['notes.mine']));
    await a.shot('13-notes-left');
    await a.page.getByTestId('sheet-close').tap();
    await a.until((seen) => seen.sheet === null, 'the sheet to close');
    // The board now carries a slip and a count, for A and for B across the square.
    assert.equal(left.noteCounts.sejong, 1);
    assert.equal(await a.page.locator('.board-tag[data-board="sejong"] span').textContent(),ko['notes.title']);
    assert.equal((await a.page.locator('.board-tag[data-board="sejong"] b').innerText()).trim(), '1');
    await b.until((seen) => seen.noteCounts.sejong === 1, "B's board to show the note");
    await a.page.getByTestId('toast').waitFor({ state: 'detached', timeout: 5000 });
    await a.shot('13-board-one');
  }, [a, b]);

  await check('a later visitor reads it in their language, at no cost, with the original under it', async () => {
    await a.place(MEET.x, MEET.z, 0);
    const spot = atBoard(1);
    await b.place(spot.x, spot.z, 0);
    const before = await b.until((seen) => seen.board === 'sejong', 'the board to be in reach');
    assert.equal(before.ai.exhausted, true, 'B has no free interpretation left');
    assert.equal(await b.page.locator('.board-tag[data-board="sejong"] span').textContent(),en['notes.title']);
    await b.lookAt(BOARD);
    await b.page.locator('.board-tag[data-board="sejong"]').tap();
    const read = await b.until((seen) => seen.notes?.items[0]?.tr === `[en] ${KOREAN_NOTE}`, 'the note in English');
    assert.deepEqual({ ...read.notes!.items[0], id: '' }, { id: '', name: '하늘', lang: 'ko', text: KOREAN_NOTE, tr: `[en] ${KOREAN_NOTE}`, mine: false });
    assert.equal(read.notes?.canAdd, 'ok');
    const row = b.page.getByTestId('note').first();
    assert.equal((await row.locator('.note-text').innerText()).trim(), `[en] ${KOREAN_NOTE}`);
    assert.equal((await row.locator('.note-original').innerText()).trim(), KOREAN_NOTE);
    assert.equal((await row.getByTestId('note-report').innerText()).trim(), en['notes.report']);
    assert.equal(await row.getByTestId('note-delete').count(), 0, "somebody else's note cannot be deleted");
    assert.deepEqual(read.ai, before.ai, 'reading the guestbook must not touch the allowance');
    // It was put into the common languages once, when it was written: no request per reader.
    const calls = (await (await fetch(`http://127.0.0.1:${PORTS.backend}/calls`)).json()) as { calls: Array<{ path: string; body: { text?: string; sourceLanguage?: string; targetLanguages?: string[] } }> };
    const made = calls.calls.filter((call) => call.path.endsWith('/translate') && call.body.text === KOREAN_NOTE);
    assert.deepEqual(made.map((call) => [call.body.sourceLanguage, call.body.targetLanguages]), [['ko', ['en', 'ja', 'zh-CN', 'zh-TW']]]);
  }, [a, b]);

  await check('the guestbook takes no links or contacts, one line per place a day, and only from beside the board', async () => {
    await b.lookAt(BOARD);
    await b.page.locator('.board-tag[data-board="sejong"]').tap();
    await b.until((seen) => seen.sheet === 'notes' && seen.notes?.loading === false, 'the guestbook to open');
    const input = b.page.getByTestId('note-input');
    await input.fill('more at www.example.com');
    await b.page.getByTestId('note-submit').tap();
    await toastOf(b, en['notes.err.link']);
    assert.equal(await input.inputValue(), 'more at www.example.com', 'a refused note should stay in the box to be changed');
    assert.equal((await b.seen()).notes?.items.length, 1);
    await sleep(900);
    await input.fill(ENGLISH_NOTE);
    await b.page.getByTestId('note-submit').tap();
    const left = await b.until((seen) => seen.notes?.items.length === 2, "B's note to go up");
    assert.deepEqual(left.notes!.items.map((note) => [note.text, note.mine]), [[ENGLISH_NOTE, true], [KOREAN_NOTE, false]]);
    assert.equal((await b.page.getByTestId('note-limit').innerText()).trim(), en['notes.err.place']);
    await a.until((seen) => seen.noteCounts.sejong === 2, 'A to see the count go up');
    // The sheet on a phone, and on a small one: everything inside the screen, buttons big enough for a thumb.
    for (const viewport of [{ width: 375, height: 812 }, { width: 320, height: 568 }]) {
      await b.page.setViewportSize(viewport);
      await sleep(350);
      await b.still();
      const boxes = await b.page.evaluate(() => {
        const read = (element: Element) => {
          const box = element.getBoundingClientRect();
          return { left: box.left, top: box.top, right: box.right, bottom: box.bottom };
        };
        const sheet = document.querySelector('[data-testid="sheet-notes"]')!;
        return {
          sheet: read(sheet),
          wide: sheet.scrollWidth > sheet.clientWidth + 1,
          close: read(sheet.querySelector('[data-testid="sheet-close"]')!),
          notes: [...sheet.querySelectorAll('[data-testid="note"]')].map(read),
          acts: [...sheet.querySelectorAll('.note-act')].map(read),
          cut: [...sheet.querySelectorAll<HTMLElement>('.note-text, .note-original, .note-limit, .sheet-note')].filter((element) => element.scrollWidth > element.clientWidth + 1).map((element) => element.textContent),
        };
      });
      const at = `at ${viewport.width}x${viewport.height}`;
      assert.ok(boxes.sheet.left >= -1 && boxes.sheet.right <= viewport.width + 1 && boxes.sheet.top >= 0 && boxes.sheet.bottom <= viewport.height + 1, `the sheet does not fit ${at}: ${JSON.stringify(boxes.sheet)}`);
      assert.equal(boxes.wide, false, `the sheet scrolls sideways ${at}`);
      assert.deepEqual(boxes.cut, [], `text is cut off ${at}`);
      assert.equal(boxes.notes.length, 2);
      for (const note of boxes.notes) assert.ok(note.left >= 0 && note.right <= viewport.width, `a note sticks out ${at}: ${JSON.stringify(note)}`);
      for (const act of boxes.acts) assert.ok(act.bottom - act.top >= 39.5 && act.right - act.left >= 43.5, `a note's button is too small ${at}: ${JSON.stringify(act)}`);
      assert.ok(boxes.close.bottom - boxes.close.top >= 39.5, `the close button is too small ${at}`);
      // A notice must not lie on what is being read.
      const notice = await b.page.evaluate(() => {
        const toast = document.querySelector('[data-testid="toast"]');
        const sheet = document.querySelector('[data-testid="sheet-notes"]');
        return toast && sheet ? { bottom: toast.getBoundingClientRect().bottom, sheetTop: sheet.getBoundingClientRect().top } : null;
      });
      if (notice) assert.ok(notice.bottom <= notice.sheetTop + 1, `the notice covers the sheet ${at}: ${JSON.stringify(notice)}`);
      await b.shot(viewport.width === 375 ? '13-notes-read' : '13-notes-small');
    }
    await b.page.setViewportSize({ width: 375, height: 812 });
    await sleep(400);
    // The page hides the box; the server refuses all the same.
    await b.page.evaluate(() => window.__seoul.session.client.send({ t: 'note_add', place: 'sejong', text: 'One more line' }));
    await toastOf(b, en['notes.err.place']);
    await b.page.getByTestId('sheet-close').tap();
    await b.place(MEET.x + 30, MEET.z, 0);
    await b.page.evaluate(() => window.__seoul.session.client.send({ t: 'note_add', place: 'gwanghwamun', text: 'Written from far away' }));
    await toastOf(b, en['notes.err.far']);
    assert.deepEqual((await b.seen()).noteCounts, { sejong: 2 });
  }, [a, b]);

  await check('a report takes a note off the reporter\'s list; the operator can hide it for everybody and bring it back', async () => {
    const spot = atBoard(-1);
    await a.place(spot.x, spot.z, 0);
    await a.until((seen) => seen.board === 'sejong', 'the board to be in reach');
    await a.lookAt(BOARD);
    await a.page.locator('.board-tag[data-board="sejong"]').tap();
    const both = await a.until((seen) => seen.notes?.items.length === 2 && seen.notes.items[0].tr === `[ko] ${ENGLISH_NOTE}`, "both notes, B's in Korean");
    const reported = both.notes!.items[0].id;
    const theirs = a.page.getByTestId('note').first();
    await a.still();
    await theirs.getByTestId('note-report').tap();
    assert.equal((await theirs.getByTestId('note-report').innerText()).trim(), ko['notes.reportConfirm'], 'the first tap should only ask');
    await a.shot('13-notes-report');
    await theirs.getByTestId('note-report').tap();
    const after = await a.until((seen) => seen.notes?.items.length === 1, 'the reported note to go');
    assert.equal(after.notes?.items[0].text, KOREAN_NOTE);
    await toastOf(a, ko['notes.reported']);
    // One report hides it for the reporter only.
    assert.equal(after.noteCounts.sejong, 2);
    // The operator sees every note with its reports, and decides.
    assert.equal((await fetch(`${WORLD}/internal/notes`)).status, 401);
    assert.equal((await fetch(`${WORLD}/internal/notes`, { headers: { 'x-seoul-internal-secret': 'wrong' } })).status, 401);
    const operator = (path: string, method = 'GET') => fetch(`${WORLD}${path}`, { method, headers: { 'x-seoul-internal-secret': INTERNAL_SECRET } });
    const listed = (await (await operator('/internal/notes')).json()) as { notes: Array<{ id: string; text: string; reports: string[]; hidden?: string; tr: Record<string, string> }> };
    assert.deepEqual(listed.notes.map((note) => [note.text, note.reports.length, note.hidden ?? null]), [[KOREAN_NOTE, 0, null], [ENGLISH_NOTE, 1, null]]);
    assert.equal(listed.notes[1].id, reported);
    assert.equal(listed.notes[1].tr.ko, `[ko] ${ENGLISH_NOTE}`);
    assert.equal((await operator(`/internal/notes/${reported}/hide`, 'POST')).status, 200);
    await b.until((seen) => seen.noteCounts.sejong === 1, 'the hidden note to leave the count');
    // What the operator decides is written down at once.
    const saved = JSON.parse(readFileSync(join(out, 'data', 'place-notes.json'), 'utf8')) as { notes: Array<{ text: string; hidden?: string }> };
    assert.deepEqual(saved.notes.map((note) => [note.text, note.hidden ?? null]), [[KOREAN_NOTE, null], [ENGLISH_NOTE, 'operator']]);
    assert.equal((await operator(`/internal/notes/${reported}/show`, 'POST')).status, 200);
    assert.equal((await operator('/internal/notes/no-such-note/hide', 'POST')).status, 404);
    await b.until((seen) => seen.noteCounts.sejong === 2, 'the note to be back');
    // Shown again by a person's decision: the reporter sees it again too.
    await a.page.getByTestId('sheet-close').tap();
    await a.lookAt(BOARD);
    await a.page.locator('.board-tag[data-board="sejong"]').tap();
    await a.until((seen) => seen.notes?.loading === false && seen.notes.items.length === 2, 'both notes again');
  }, [a, b]);

  await check('the writer can take their own note back', async () => {
    await a.lookAt(BOARD);
    await a.page.locator('.board-tag[data-board="sejong"]').tap();
    await a.until((seen) => seen.sheet === 'notes' && seen.notes?.loading === false && seen.notes.items.length === 2, 'the guestbook to open');
    const mine = a.page.getByTestId('note').filter({ has: a.page.getByTestId('note-delete') });
    assert.equal(await mine.count(), 1);
    assert.equal((await mine.locator('.note-text').innerText()).trim(), KOREAN_NOTE);
    await a.still();
    // Their own line goes out as a link: its page quotes it.
    const noteLink = await copiedLink(a, () => mine.getByTestId('note-share').tap());
    assert.ok((await (await fetch(noteLink)).text()).includes(KOREAN_NOTE), "the note's page does not quote it");
    await twoTaps(mine, 'note-delete', ko['notes.deleteConfirm']);
    const after = await a.until((seen) => seen.notes?.items.length === 1, 'the note to go');
    assert.equal(after.notes?.items[0].text, ENGLISH_NOTE);
    await toastOf(a, ko['notes.deleted']);
    await a.until((seen) => seen.noteCounts.sejong === 1, 'the count to go down');
    await b.until((seen) => seen.noteCounts.sejong === 1, "B's count to go down");
    // Deleting does not give the day's turn at this place back.
    assert.equal(after.notes?.canAdd, 'place');
    assert.equal(await a.page.getByTestId('note-input').count(), 0);
    await a.page.getByTestId('sheet-close').tap();
    await a.until((seen) => seen.sheet === null, 'the sheet to close');
  }, [a, b]);

  await check('walking right up to a board opens its guestbook; walking away shuts it again', async () => {
    // From away (it opens once an approach, not again in place after being closed).
    await a.place(MEET.x, MEET.z, 0);
    await a.until((seen) => seen.board === null, 'no board in reach');
    await a.place(BOARD.x, BOARD.z + 3.5, 0);
    await a.until((seen) => seen.sheet === 'notes' && seen.notes?.place === 'sejong', 'the guestbook to open by itself');
    await a.place(MEET.x, MEET.z, 0);
    await a.until((seen) => seen.sheet === null, 'the guestbook to shut on walking away');
  }, [a]);

  await check('on the reindeer carousel a drag still looks around and a pinch still zooms', async () => {
    await a.rest();
    const spot = await a.page.evaluate(([cx, cz]) => {
      const engine = window.__seoul.session.engine;
      // Not on the side of the table next to it: its ring is a place of its own.
      for (const [dx, dz] of [[-7, 0], [0, -7], [-6.5, -2], [-2, -6.5], [0, 7]]) {
        if (engine.canStand(cx + dx, cz + dz)) return { x: cx + dx, z: cz + dz };
      }
      return null;
    }, [CAROUSEL.x, CAROUSEL.z] as const);
    assert.ok(spot, 'no open ground beside the carousel');
    await a.place(spot.x, spot.z, 0);
    await a.page.getByTestId('ride-chip').waitFor({ timeout: 4000 });
    await a.page.getByTestId('ride-chip').tap();
    await a.page.waitForFunction(() => window.__seoul.store.get().carousel === 'riding', undefined, { timeout: 5000 });
    await sleep(600);
    /** Where the camera is round the carousel, next to the rider (who goes round), and how far out. */
    const view = () =>
      a.page.evaluate(([cx, cz]) => {
        const engine = window.__seoul.session.engine as unknown as { camera: { position: { x: number; y: number; z: number } }; self: () => { r: number } };
        const at = engine.camera.position;
        const turn = Math.atan2(at.x - cx, at.z - cz) - engine.self().r;
        return { turn: Math.atan2(Math.sin(turn), Math.cos(turn)), out: Math.hypot(at.x - cx, at.z - cz), up: at.y };
      }, [CAROUSEL.x, CAROUSEL.z] as const);
    const before = await view();
    await sleep(500);
    const riding = await view();
    const gap = (one: number, other: number) => Math.abs(Math.atan2(Math.sin(one - other), Math.cos(one - other)));
    assert.ok(gap(riding.turn, before.turn) < 0.08, `left alone the view should go round with the rider: ${JSON.stringify({ before, riding })}`);
    // (Twice: a drag turns the view half as far as it did.)
    await a.drag([{ x: 120, y: 420 }, { x: 160, y: 420 }, { x: 210, y: 420 }, { x: 260, y: 420 }]);
    await a.drag([{ x: 120, y: 420 }, { x: 160, y: 420 }, { x: 210, y: 420 }, { x: 260, y: 420 }]);
    await sleep(200);
    const turned = await view();
    assert.ok(gap(turned.turn, riding.turn) > 0.3, `a drag should turn the view round the carousel: ${JSON.stringify({ riding, turned })}`);
    // (Twice: a drag turns the view half as far as it did.)
    // Up: riding, the view already looks as far up as it goes (a drag down would do nothing).
    await a.drag([{ x: 200, y: 480 }, { x: 200, y: 420 }, { x: 200, y: 360 }]);
    await a.drag([{ x: 200, y: 480 }, { x: 200, y: 420 }, { x: 200, y: 360 }]);
    await sleep(200);
    const tilted = await view();
    assert.ok(Math.abs(tilted.up - turned.up) > 0.5, `a drag up or down should tilt the view: ${JSON.stringify({ turned, tilted })}`);
    await a.pinch({ x: 188, y: 420 }, 220, 80);
    await sleep(200);
    const far = await view();
    assert.ok(far.out > tilted.out + 1.5, `pinching in should zoom out: ${JSON.stringify({ tilted, far })}`);
    await a.shot('13-carousel-view');
    // The ride button stands where the seat button does, and says it is a ride.
    const [ride, photo] = [await a.box('ride-chip'), await a.box('photo-button')];
    assert.ok(Math.abs(ride.y + ride.height / 2 - (photo.y + photo.height / 2)) < 80 && ride.x > 150, `the ride button is at ${JSON.stringify(ride)}, the camera at ${JSON.stringify(photo)}`);
    // X gets off, with Korean input on too (the key types 'ㅌ' then).
    await a.page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ㅌ', code: 'KeyX', bubbles: true })));
    await a.page.waitForFunction(() => window.__seoul.store.get().carousel !== 'riding', undefined, { timeout: 5000 });
    await a.page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keyup', { key: 'ㅌ', code: 'KeyX', bubbles: true })));
    await a.shot('13-carousel-off');
    await a.page.evaluate(() => {
      const engine = window.__seoul.session.engine;
      engine.distance = 9.5;
      engine.pitch = 0.3;
    });
  }, [a]);

  console.log('\nPlaces to sit together');
  const LAWN = SPOT_BY_ID.dotjari;
  const nearestSeat = (spot: { seats: Array<{ x: number; z: number }> }, pose: { x: number; z: number }) => Math.min(...spot.seats.map((seat) => distance(seat, pose)));
  const spotTag = (visitor: Visitor, id: string) =>
    visitor.page.locator(`.spot-tag[data-spot="${id}"]`).evaluate((element) => {
      const box = element.getBoundingClientRect();
      return { shown: getComputedStyle(element).visibility === 'visible', center: box.left + box.width / 2, top: box.top, bottom: box.bottom, text: element.querySelector('span')?.textContent ?? '', count: element.querySelector('b')?.hidden ? '' : (element.querySelector('b')?.textContent ?? '') };
    });

  await check('the square has places to sit together; stepping into the ring of one offers a seat', async () => {
    await b.place(MEET.x + 30, MEET.z, 0);
    await a.place(MEET.x, MEET.z, 0);
    const away = await a.until((seen) => seen.spot === null && seen.talk === null, 'no spot on the open square');
    assert.equal(away.seated, false);
    assert.equal(await a.page.getByTestId('spot-chip').count(), 0);
    // Every gathering spot, and the busking stage.
    assert.equal(await a.page.locator('.spot-tag').count(), SPOTS.length + 1);
    assert.ok(SPOTS.length >= 5, 'the square should have several places to sit');
    // Where the map drops one: outside the ring, the place and its label ahead.
    const arrival = SPOT_ARRIVALS[LAWN.id];
    await a.page.evaluate(() => {
      const engine = window.__seoul.session.engine;
      engine.distance = 9.5;
      engine.pitch = 0.3;
    });
    await a.place(arrival.x, arrival.z, arrival.r);
    await sleep(600);
    assert.equal((await a.seen()).spot, null, 'the map should drop a visitor outside the ring');
    const label = await spotTag(a, LAWN.id);
    assert.equal(label.text, ko['spot.dotjari']);
    assert.ok(label.shown && label.center > 40 && label.center < 335 && label.top > 60 && label.bottom < 700, `the label of the place ahead is out of sight: ${JSON.stringify(label)}`);
    assert.equal(label.count, '', 'an empty place shows no count');
    await a.shot('14-spot-arrive');
    // The same at every place: one arrives outside its ring with the place, and its name, ahead.
    for (const spot of SPOTS) {
      const at = SPOT_ARRIVALS[spot.id];
      await a.place(at.x, at.z, at.r);
      await sleep(600);
      assert.equal((await a.seen()).spot, null, `${spot.id}: the map should drop a visitor outside the ring`);
      const tag = await spotTag(a, spot.id);
      if (spot.id === 'sup') await a.shot('14-spot-train');
      if (spot.id === 'sup') {
        // The stones of the Garden of Gratitude from the square, with nothing before them; and the light trail where it stands now.
        await a.place(-6, 306, Math.PI / 2);
        await sleep(700);
        await a.shot('14-garden-from-square');
        await a.place(0, 266, 0);
        await sleep(700);
        await a.shot('14-light-trail');
        await a.place(at.x, at.z, at.r);
        await sleep(600);
      }
      assert.equal(tag.text, ko[`spot.${spot.id}` as keyof typeof ko]);
      assert.ok(tag.shown && tag.center > 40 && tag.center < 335 && tag.top > 60 && tag.bottom < 700, `arriving at ${spot.id}, its label is out of sight: ${JSON.stringify(tag)}`);
      await a.shot(`14-place-${spot.id}`);
    }
    // A few steps in: the chip, and once a word on what the ring means.
    await a.place(LAWN.x - SPOT_RADIUS + 1.2, LAWN.z, arrival.r);
    await a.until((seen) => seen.spot === LAWN.id, 'to be in the place');
    const chip = a.page.getByTestId('spot-chip');
    await chip.waitFor({ timeout: 3000 });
    const text = (await chip.innerText()).replace(/\s+/g, ' ').trim();
    assert.ok(text.includes(ko['spot.sit']), `the chip says "${text}"`);
    const box = await a.box('spot-chip');
    assert.ok(box.height >= 39.5, `the chip is ${Math.round(box.height)} px tall, too low to tap`);
    assert.ok(box.x >= 0 && box.x + box.width <= 375, `the chip sticks out: ${JSON.stringify(box)}`);
    assert.equal((await spotTag(a, LAWN.id)).shown, false, 'inside a place its label makes way for the chip');
    assert.equal((await a.seen()).talk, null, 'alone in a place there is nobody to talk with');
    await a.shot('14-spot-inside');
  }, [a, b]);

  await check('"sit" takes the nearest free seat and shows to the others; moving gets one up', async () => {
    await a.page.getByTestId('spot-chip').tap();
    await a.until((seen) => seen.seated, 'to sit down');
    await a.page.waitForFunction(() => window.__seoul.session.engine.self().m === 3, undefined, { timeout: 4000 });
    const seatA = await a.pose();
    assert.ok(nearestSeat(LAWN, seatA) < 0.08, `not on a seat: ${JSON.stringify(seatA)}`);
    assert.ok((await a.page.getByTestId('spot-chip').innerText()).includes(ko['spot.stand']));
    // The server passes the sitting on (the page reports its pose ten times a second).
    const onServer = async (name: string, sitting: boolean) => {
      for (let attempt = 0; attempt < 30; attempt++) {
        const player = (await debug()).instances[0].players.find((entry) => entry.name === name);
        if (player && (player.m === 3) === sitting) return player;
        await sleep(100);
      }
      throw new Error(`the server never saw ${name} ${sitting ? 'sit down' : 'get up'}`);
    };
    assert.equal((await onServer('하늘', true)).spot, LAWN.id);
    // A second visitor walks up to the same seat and asks to sit: they get the next one.
    await b.place(seatA.x - 0.9, seatA.z + 0.2, 0);
    await b.until((state) => state.spot === LAWN.id, 'to be in the place');
    await b.page.getByTestId('spot-chip').tap();
    await b.until((state) => state.seated, 'to sit down');
    await b.page.waitForFunction(() => window.__seoul.session.engine.self().m === 3, undefined, { timeout: 4000 });
    const seatB = await b.pose();
    assert.ok(nearestSeat(LAWN, seatB) < 0.08, `not on a seat: ${JSON.stringify(seatB)}`);
    assert.ok(distance(seatA, seatB) > 0.9, 'two people on one seat');
    await sleep(500);
    await a.lookAt(LAWN);
    await a.shot('14-spot-seated');
    // The button gets one up; so does the joystick.
    await a.page.getByTestId('spot-chip').tap();
    await a.until((state) => !state.seated, 'to stand up');
    assert.ok((await a.page.getByTestId('spot-chip').innerText()).includes(ko['spot.sit']));
    await b.page.evaluate(() => window.__seoul.session.engine.setStick(0, 1));
    await sleep(350);
    await b.page.evaluate(() => window.__seoul.session.engine.setStick(0, 0));
    await b.until((state) => !state.seated, 'to stand up when moving');
    await onServer('Emma', false);
    // On a keyboard: x sits down and gets up, the space bar hops (and the others see it).
    await a.page.keyboard.press('x');
    await a.until((state) => state.seated, 'x to sit down');
    await a.page.keyboard.press('x');
    await a.until((state) => !state.seated, 'x to get up');
    const aId = (await a.seen()).me!.id;
    await b.page.evaluate((id) => {
      const hook = window as unknown as { qaHop?: number };
      hook.qaHop = 0;
      const actor = window.__seoul.session.engine.actors.get(id);
      const watch = () => {
        hook.qaHop = Math.max(hook.qaHop ?? 0, actor.avatar.root.position.y - actor.y);
        requestAnimationFrame(watch);
      };
      watch();
    }, aId);
    await a.page.keyboard.press('Space');
    await a.page.waitForFunction(() => {
      const me = window.__seoul.session.engine.me;
      return me.avatar.root.position.y - me.y > 0.5;
    }, undefined, { timeout: 2000 });
    await b.page.waitForFunction(() => ((window as unknown as { qaHop?: number }).qaHop ?? 0) > 0.5, undefined, { timeout: 3000 });
    await sleep(600);
    assert.ok(await a.page.evaluate(() => Math.abs(window.__seoul.session.engine.me.avatar.root.position.y - window.__seoul.session.engine.me.y) < 0.05), 'the hop did not come down');
    // On a phone: two quick taps on the joystick hop too; one tap does not.
    const stick = await a.box('joystick');
    const middle = { x: stick.x + stick.width / 2, y: stick.y + stick.height / 2 };
    const peak = () => a.page.evaluate(async () => {
      const me = window.__seoul.session.engine.me;
      let top = 0;
      const until = performance.now() + 900;
      while (performance.now() < until) {
        top = Math.max(top, me.avatar.root.position.y - me.y);
        await new Promise(requestAnimationFrame);
      }
      return top;
    });
    await a.drag([middle]);
    assert.ok((await peak()) < 0.2, 'one tap on the joystick should not hop');
    await sleep(400);
    const hopped = peak();
    await a.drag([middle]);
    await sleep(80);
    await a.drag([middle]);
    assert.ok((await hopped) > 0.5, 'two quick taps on the joystick should hop');
  }, [a, b]);

  await check('everybody inside a place is in one talk and one chat, from one end to the other', async () => {
    const west = { x: LAWN.x - SPOT_RADIUS + 0.6, z: LAWN.z };
    const east = { x: LAWN.x + SPOT_RADIUS - 0.6, z: LAWN.z };
    assert.ok(distance(west, east) > TALK_JOIN_RADIUS * 2, 'the two ends should be farther apart than any walk-up talk');
    await a.place(west.x, west.z, -Math.PI / 2);
    await b.place(east.x, east.z, Math.PI / 2);
    const seenA = await a.until((seen) => seen.talk?.members.length === 2, 'a talk of two across the place');
    const seenB = await b.until((seen) => seen.talk?.members.length === 2, 'a talk of two across the place');
    assert.equal(seenA.talk?.room, seenB.talk?.room);
    assert.deepEqual(seenA.talk?.names, ['Emma']);
    // The count: on the chip, and on the label over the place.
    await a.until((seen) => seen.spotCounts[LAWN.id] === 2, 'two people counted in the place');
    await a.page.getByTestId('spot-chip').waitFor({ timeout: 3000 });
    assert.equal((await spotTag(a, LAWN.id)).count, '2');
    // Chat reaches the far end.
    await a.until((seen) => seen.nearbyChat >= 1, 'somebody in chat reach');
    await a.say('여기 앉으세요');
    await b.until((seen) => seen.lines.some((line) => line.text === '여기 앉으세요'), 'the message at the other end of the place');
    await a.lookAt(LAWN);
    await a.shot('14-spot-talk');
    // Out of the ring and away: the talk ends, the place counts one.
    await b.place(LAWN.x + SPOT_RADIUS + 10, LAWN.z, 0);
    await a.until((seen) => seen.talk === null, 'the talk to end');
    await b.until((seen) => seen.talk === null && seen.spot === null, 'the talk to end');
    await a.until((seen) => seen.spotCounts[LAWN.id] === 1, 'one person counted in the place');
    // From outside, the label over the place says so.
    await b.lookAt(LAWN);
    await b.until((seen) => seen.spotCounts[LAWN.id] === 1, 'one person counted from outside');
    const outside = await spotTag(b, LAWN.id);
    assert.ok(outside.shown && outside.count === '1' && outside.text === en['spot.dotjari'], `from outside the label reads ${JSON.stringify(outside)}`);
    // And a chip says where somebody sits, in place of the nearest person: one tap goes there.
    await b.page.evaluate(() => window.__seoul.store.set({ nudged: {} }));
    const gather = b.page.getByTestId('gather-chip');
    await gather.waitFor({ timeout: 3000 });
    const words = (await gather.innerText()).replace(/\s+/g, ' ').trim();
    assert.ok(words.includes(en['spots.gathered'].replace('{name}', en['spot.dotjari']).replace('{n}', '1')) && words.includes(en['find.go']), `the chip says "${words}"`);
    assert.equal(await b.page.getByTestId('find-chip').count(), 0, 'one way to people at a time');
    await b.shot('14-spot-from-outside');
    // A few seconds, then it goes by itself, and the nearest-person chip does not take its place.
    await gather.waitFor({ state: 'detached', timeout: 8000 });
    await sleep(500);
    assert.equal(await b.page.getByTestId('find-chip').count(), 0, 'the nearest-person chip came up after the gathering chip went');
    await b.page.evaluate(() => window.__seoul.store.set({ nudged: {} }));
    await gather.waitFor({ timeout: 3000 });
    await gather.tap();
    await sleep(500);
    assert.ok(distance(await b.pose(), SPOT_ARRIVALS[LAWN.id]) < 0.5, 'the chip should bring one to the place');
    assert.equal((await b.seen()).spot, null, 'outside its ring: the last steps are one\'s own');
    await b.place(LAWN.x + SPOT_RADIUS + 10, LAWN.z, 0);
  }, [a, b]);

  await check('the map lists the places with who is there now; a tap goes to one', async () => {
    await a.menu('open-map');
    await a.page.getByTestId('sheet-map').waitFor();
    await a.still();
    assert.equal(await a.page.getByTestId('spot-list').locator('button').count(), SPOTS.length);
    const busy = (await a.page.getByTestId('spot-dotjari').innerText()).replace(/\s+/g, ' ').trim();
    assert.ok(busy.includes(ko['spot.dotjari']) && busy.includes(ko['spots.people'].replace('{n}', '1')), `the busy place reads "${busy}"`);
    const empty = (await a.page.getByTestId('spot-neuti').innerText()).replace(/\s+/g, ' ').trim();
    assert.ok(empty.includes(ko['spot.neuti']) && empty.includes(ko['spots.empty']), `the empty place reads "${empty}"`);
    for (const width of [375, 320]) {
      await a.page.setViewportSize({ width, height: width === 375 ? 812 : 568 });
      await sleep(250);
      for (const spot of SPOTS) {
        const card = a.page.getByTestId(`spot-${spot.id}`);
        const box = await card.boundingBox();
        assert.ok(box && box.height >= 44 && box.x >= 0 && box.x + box.width <= width, `${spot.id} at ${width} px: ${JSON.stringify(box)}`);
        const clipped = await card.locator('.spot-name').evaluate((element) => element.scrollWidth > element.clientWidth + 1);
        assert.ok(!clipped, `the name of ${spot.id} is cut off at ${width} px`);
      }
      await a.shot(width === 375 ? '14-map-spots' : '14-map-spots-small');
    }
    await a.page.setViewportSize({ width: 375, height: 812 });
    await sleep(250);
    // To the deck under the zelkova.
    const deck = SPOT_BY_ID.neuti;
    await a.page.getByTestId('spot-neuti').tap();
    await a.until((seen) => seen.sheet === null, 'the map to close');
    await sleep(500);
    assert.ok(distance(await a.pose(), SPOT_ARRIVALS.neuti) < 0.5, 'not where the map drops one for the deck');
    assert.ok((await a.page.getByTestId('toast').innerText()).includes(ko['spot.neuti']));
    assert.equal((await a.seen()).spot, null);
    await a.shot('14-deck-arrive');
    // The last steps are one's own: up onto the deck, and down on a cushion.
    await a.page.evaluate(([x, z]) => window.__seoul.session.engine.walkTo(x, z), [deck.x + 2.2, deck.z + 0.4] as const);
    await a.until((seen) => seen.spot === deck.id, 'to walk into the place', 10_000);
    await a.page.waitForFunction(() => window.__seoul.session.engine.self().m === 0, undefined, { timeout: 8000 });
    await a.page.getByTestId('spot-chip').tap();
    await a.until((seen) => seen.seated, 'to sit down');
    await a.page.waitForFunction(() => window.__seoul.session.engine.self().m === 3, undefined, { timeout: 4000 });
    assert.ok(nearestSeat(deck, await a.pose()) < 0.08, 'not on a seat of the deck');
    const height = await a.page.evaluate(() => window.__seoul.session.engine.me.y as number);
    // The place is down in the sunken court now: on its floor, not on the square's level.
    const sat = await a.pose();
    const floor = heightAt(sat.x, sat.z);
    assert.ok(Math.abs(height - floor) < 0.05, `sitting at ${height.toFixed(2)} m, the floor there is at ${floor} m`);
    await sleep(500);
    await a.shot('14-deck-seated');
    await a.page.getByTestId('spot-chip').tap();
    await a.until((seen) => !seen.seated, 'to stand up');
  }, [a, b]);

  console.log('\nMap, servers, settings, leaving');
  await check('the map jumps to a landmark', async () => {
    await a.menu('open-map');
    await a.page.getByTestId('sheet-map').waitFor();
    for (const place of PLACES) assert.equal(await a.page.getByTestId(`place-${place.id}`).count(), 1, `${place.id} is not on the map`);
    assert.equal((await a.page.getByTestId('place-geunjeongjeon').innerText()).trim(), ko['place.geunjeongjeon']);
    await a.page.locator('.map-dot.mine').waitFor({ state: 'attached', timeout: 3000 });
    await a.still();
    // The map comes first, scrolled so the visitor's own dot is in view; the spot list is under it.
    const [map, spots] = [await a.box('map-scroll'), await a.box('spot-list')];
    assert.ok(map.y < spots.y && map.y < 812 / 2, `the map is not on top: map ${JSON.stringify(map)}, list ${JSON.stringify(spots)}`);
    const dot = await a.page.locator('.map-dot.mine').boundingBox();
    assert.ok(dot && dot.y >= map.y && dot.y + dot.height <= map.y + map.height, `the visitor's dot is out of the map's view: ${JSON.stringify(dot)} in ${JSON.stringify(map)}`);
    await a.shot('08-map');
    const target = PLACES.find((place) => place.id === 'geunjeongjeon')!;
    await a.page.getByTestId('place-geunjeongjeon').tap();
    await a.until((seen) => seen.sheet === null, 'the map to close');
    await sleep(500);
    assert.ok(distance(await a.pose(), target) < 5, 'not at the throne hall');
    assert.ok((await a.page.getByTestId('toast').innerText()).includes(ko['place.geunjeongjeon']));
    await sleep(900);
    await a.shot('08-geunjeongjeon');
    for (const place of ['gwanghwamun', 'gyeonghoeru', 'hyangwonjeong', 'sejong']) {
      await a.page.evaluate((id) => window.__seoul.session.goTo(id), place);
      await sleep(1100);
      await a.shot(`08-${place}`);
    }
    // Wherever the map drops a visitor, the place's guestbook is in reach.
    for (const place of PLACES) {
      await a.page.evaluate((id) => window.__seoul.session.goTo(id), place.id);
      await a.until((seen) => seen.board === place.id, `the guestbook of ${place.id} to be in reach`);
    }
    // And from the landing point itself, facing the landmark, it is in sight on a phone held upright, without turning
    // (with the camera where it starts: an earlier check pinched it closer).
    await a.page.evaluate(() => {
      const engine = window.__seoul.session.engine;
      engine.distance = 9.5;
      engine.pitch = 0.3;
    });
    for (const place of PLACES) {
      await a.place(place.x, place.z, place.r);
      await sleep(700);
      const label = await a.page.evaluate((id) => {
        const tag = document.querySelector<HTMLElement>(`.board-tag[data-board="${id}"]`)!;
        const box = tag.getBoundingClientRect();
        return { shown: getComputedStyle(tag).visibility === 'visible', center: (box.left + box.right) / 2, top: box.top, bottom: box.bottom };
      }, place.id);
      assert.ok(label.shown && label.center > 30 && label.center < 345 && label.top > 60 && label.bottom < 760, `arriving at ${place.id}, its board is out of sight: ${JSON.stringify(label)}`);
    }
    await a.page.evaluate(() => window.__seoul.session.goTo('sejong'));
    await sleep(600);
  }, [a]);

  await check('the server list shows this copy of the map and lets you move to another', async () => {
    await a.menu('open-servers');
    await a.page.getByTestId('server-0').waitFor();
    await sleep(350);
    const row = (await a.page.getByTestId('server-0').innerText()).replace(/\s+/g, ' ');
    assert.ok(row.includes(ko['hud.server'].replace('{n}', '01')) && row.includes('2/50') && row.includes(ko['servers.current']), `the row says "${row}"`);
    await a.shot('09-servers');
    await a.page.getByTestId('sheet-close').tap();
    // A link can name a copy of the map; the list then shows both.
    const c = await Visitor.open('C');
    try {
      await c.goto('/?i=1&auto=1');
      const seen = await c.until((state) => state.phase === 'world', 'entering copy 02', 20_000);
      assert.equal(seen.me?.instance, 1);
      assert.equal(seen.people, 1, 'copy 02 should be empty but for the visitor');
      assert.ok((await c.page.locator('.server-name').innerText()).includes('02'));
      await c.menu('open-servers');
      await c.page.getByTestId('server-0').waitFor();
      await c.page.getByTestId('server-0').tap();
      const moved = await c.until((state) => state.phase === 'world' && state.me?.instance === 0, 'moving to copy 01', 15_000);
      assert.equal(moved.people, 3);
      await a.until((state) => state.people === 3, 'A to see the newcomer');
    } finally {
      await c.context.browser()?.close();
    }
    await a.until((state) => state.people === 2, 'the newcomer to be gone again');
  }, [a]);

  await check('a newcomer dives out of the sky like a comet, the camera falling with them: at once on the tap (no loading screen), waiting in the clouds for the server, no buttons until they land, their own clothes after; the others see it too', async () => {
    // Two fresh visitors whose pages show comets (the other checks' pages do not: they walk at once).
    const watcher = await Visitor.open('C');
    const comer = await Visitor.open('D');
    try {
      await watcher.goto('/?intro=1&auto=1');
      await watcher.until((state) => state.phase === 'world', 'the watcher to be inside', 20_000);
      // The watcher dived in too; once they are down they stand where the server put them.
      await watcher.page.waitForFunction(() => !window.__seoul.session.engine.arriving(), undefined, { timeout: 15_000 });
      await comer.goto('/?intro=1');
      // A slow way in: the ticket takes five seconds.
      await comer.page.route('**/api/seoul/ticket', async (route) => {
        await sleep(5000);
        await route.continue();
      });
      await comer.page.locator('.entry').waitFor({ timeout: 15_000 });
      await comer.page.evaluate((lang) => window.__seoul.session.setProfile({ lang }), 'en');
      await comer.page.evaluate((name) => window.__seoul.session.setProfile({ name }), 'Comet');
      await comer.page.getByTestId('enter-nomic').tap();
      // Already diving, over the clouds, while the page is still connecting: no loading screen.
      // (The dive is played at twice the pace of its seconds: these waits are half what they were.)
      await sleep(350);
      const early = await comer.page.evaluate(() => {
        const engine = window.__seoul.session.engine;
        return { phase: window.__seoul.store.get().phase, arriving: window.__seoul.store.get().arriving, falling: engine.arriving(), cam: engine.camera.position.y, cover: !!document.querySelector('.cover'), white: engine.diveSky.white };
      });
      assert.ok(early.phase === 'connecting' && early.arriving && early.falling && !early.cover, `the dive should start on the tap, with no loading screen: ${JSON.stringify(early)}`);
      assert.ok(early.cam > 450 && early.white < 0.2, `the dive starts ${early.cam.toFixed(0)} m up (cloud ${early.white.toFixed(2)}), not in the clear sky over the clouds`);
      // Its rush of air is blowing already (Chrome runs muted here: what was started is read, nothing is heard).
      const windOf = (visitor: Visitor) =>
        visitor.page.evaluate(() => {
          const sound = window.__seoul.session.fireworkSound;
          return { diving: sound.diving as boolean, heard: [...sound.heard] as string[], state: sound.context?.state as string | undefined };
        });
      const wind = await windOf(comer);
      assert.ok(wind.diving && wind.heard.includes('rush'), `the dive should be heard from the tap on: ${JSON.stringify(wind)}`);
      // The server has still not answered: the dive waits inside the clouds, as high as it was a moment before.
      await sleep(950);
      const waiting = await comer.page.evaluate(() => {
        const engine = window.__seoul.session.engine;
        return { phase: window.__seoul.store.get().phase, cam: engine.camera.position.y, white: engine.diveSky.white, word: !!document.querySelector('[data-testid="arrive-wait"]') };
      });
      await sleep(300);
      const still = await comer.page.evaluate(() => window.__seoul.session.engine.camera.position.y);
      assert.ok(waiting.phase === 'connecting' && waiting.white > 0.9 && waiting.word, `the dive should wait inside the clouds: ${JSON.stringify(waiting)}`);
      assert.ok(waiting.cam > 150 && Math.abs(still - waiting.cam) < 2, `the dive did not wait for the server (${waiting.cam.toFixed(0)} m, then ${still.toFixed(0)} m)`);
      assert.ok((await windOf(comer)).diving, 'the wind should keep blowing while the dive waits in the clouds');
      await comer.shot('10-clouds');
      await comer.until((seen) => seen.phase === 'world', 'entering the world', 20_000);
      const air = await comer.page.evaluate(() => {
        const engine = window.__seoul.session.engine;
        const self = engine.self();
        const root = engine.me.avatar.root.position;
        return { arriving: window.__seoul.store.get().arriving, falling: engine.arriving(), up: root.y, cam: engine.camera.position.distanceTo(root), plain: engine.me.plain, hud: Number(getComputedStyle(document.querySelector('.hud')!).opacity), x: self.x, z: self.z };
      });
      assert.ok(air.arriving && air.falling, `the newcomer should be on the way down: ${JSON.stringify(air)}`);
      assert.ok(air.up > 15, `the newcomer is ${air.up.toFixed(1)} m up, not in the sky`);
      assert.ok(air.cam < 12, `the camera is ${air.cam.toFixed(0)} m from the newcomer: it does not fall with them`);
      assert.ok(air.plain, 'the newcomer falls in their own clothes, not the plain ones');
      assert.ok(air.hud < 0.2, `the buttons show (opacity ${air.hud}) while the newcomer is still in the air`);
      // A push on the stick does nothing in the air.
      await comer.page.evaluate(() => window.__seoul.session.engine.setStick(0, 1));
      await sleep(250);
      await comer.page.evaluate(() => window.__seoul.session.engine.setStick(0, 0));
      const held = await comer.pose();
      assert.ok(distance(held, air) < 0.05, 'the newcomer walked while still in the air');
      await comer.shot('10-comet');
      // The others see a comet come down where the newcomer will stand, in the plain clothes too.
      const id = (await comer.seen()).me?.id ?? -1;
      const watched = await watcher.page.evaluate((who) => ({ arriving: window.__seoul.session.engine.arriving(who), plain: window.__seoul.session.engine.actors.get(who)?.plain }), id);
      assert.ok(watched.arriving && watched.plain, `the watcher does not see the newcomer coming down: ${JSON.stringify(watched)}`);
      // Down: on the ground, upright, in their own clothes, the usual lens, the buttons back, and the stick walks.
      await comer.page.waitForFunction(() => !window.__seoul.store.get().arriving && !window.__seoul.session.engine.arriving(), undefined, { timeout: 15_000 });
      await sleep(600);
      const down = await comer.page.evaluate(() => {
        const engine = window.__seoul.session.engine;
        const root = engine.me.avatar.root;
        return { up: root.position.y, flip: root.rotation.x, tall: root.scale.y, plain: engine.me.plain, cam: engine.camera.position.y, fov: engine.camera.fov, base: engine.baseFov, clouds: engine.diveSky.object.visible, hud: Number(getComputedStyle(document.querySelector('.hud')!).opacity) };
      });
      assert.ok(Math.abs(down.up) < 0.5 && Math.abs(down.flip) < 0.01 && Math.abs(down.tall - 1) < 0.01, `the newcomer did not end standing: ${JSON.stringify(down)}`);
      assert.ok(!down.plain, 'the newcomer is still in the plain clothes after landing');
      assert.ok(down.cam < 12 && Math.abs(down.fov - down.base) < 0.01 && !down.clouds, `the view did not come back to the usual one: ${JSON.stringify(down)}`);
      assert.ok(down.hud > 0.95, `the buttons did not come back (opacity ${down.hud})`);
      // Landed: the map's name, and what it is to Seoul, said once.
      const title = (await comer.page.getByTestId('place-title').innerText()).replace(/\s+/g, ' ').trim();
      assert.ok([ko, en].some((copy) => title === `${copy['arrive.place']} ${copy['arrive.about']}`), `the landing should name the place: "${title}"`);
      await comer.shot('10-landed');
      // The landing cut the wind off with its thump.
      const landed = await windOf(comer);
      assert.ok(!landed.diving && landed.heard.includes('land'), `the wind should end with the landing: ${JSON.stringify(landed)}`);
      assert.equal(landed.heard.filter((what) => what === 'rush').length, 1, 'one dive is one rush of air, not one started over and over');
      const below = await windOf(watcher);
      // Only those who fall hear it: the watcher on the ground heard nothing of this one (their own dive's rush and thump is all there is).
      assert.ok(!below.heard.includes('pass') && below.heard.filter((what) => what === 'land').length <= 1, `the watcher should not hear the newcomer come down: ${JSON.stringify(below)}`);
      // The sound itself, drawn without playing it: there from the start, muffled in the clouds, loudest and brightest
      // just over the ground, a thump, then silence, never too loud for a loudspeaker.
      const sound = await watcher.page.evaluate(async () => {
        const { rate, left, right } = (await window.__seoul.session.fireworkSound.sample()) as { rate: number; left: Float32Array; right: Float32Array };
        const span = (from: number, to: number) => [Math.floor(from * rate), Math.floor(to * rate)] as const;
        const loud = (from: number, to: number, side?: Float32Array) => {
          const [first, last] = span(from, to);
          let sum = 0;
          for (let index = first; index < last; index++) sum += side ? side[index] ** 2 : (left[index] ** 2 + right[index] ** 2) / 2;
          return Math.sqrt(sum / (last - first));
        };
        // How bright: how often the wave changes sign in a second (seldom through a filter that is shut).
        const bright = (from: number, to: number) => {
          const [first, last] = span(from, to);
          let changes = 0;
          for (let index = first + 1; index < last; index++) if (left[index] >= 0 !== left[index - 1] >= 0) changes++;
          return changes / (to - from);
        };
        let peak = 0;
        for (let index = 0; index < left.length; index++) peak = Math.max(peak, Math.abs(left[index]), Math.abs(right[index]));
        // A 16 bit WAV, both ears.
        const bytes = new Uint8Array(44 + left.length * 4);
        const view = new DataView(bytes.buffer);
        const tag = (at: number, text: string) => [...text].forEach((letter, index) => view.setUint8(at + index, letter.charCodeAt(0)));
        tag(0, 'RIFF');
        view.setUint32(4, bytes.length - 8, true);
        tag(8, 'WAVEfmt ');
        view.setUint32(16, 16, true);
        view.setUint16(20, 1, true);
        view.setUint16(22, 2, true);
        view.setUint32(24, rate, true);
        view.setUint32(28, rate * 4, true);
        view.setUint16(32, 4, true);
        view.setUint16(34, 16, true);
        tag(36, 'data');
        view.setUint32(40, left.length * 4, true);
        for (let index = 0; index < left.length; index++) {
          view.setInt16(44 + index * 4, Math.max(-1, Math.min(1, left[index])) * 32767, true);
          view.setInt16(46 + index * 4, Math.max(-1, Math.min(1, right[index])) * 32767, true);
        }
        let binary = '';
        for (let index = 0; index < bytes.length; index += 0x8000) binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
        return {
          peak,
          start: loud(0.15, 0.5),
          early: loud(0.8, 1.6),
          cloud: loud(2.2, 2.6),
          late: loud(4.3, 4.95),
          thump: loud(5.0, 5.4),
          after: loud(6.7, 7),
          brightEarly: bright(1.2, 1.6),
          brightCloud: bright(2.25, 2.6),
          brightLate: bright(4.4, 4.9),
          rollLeft: Math.max(loud(2.75, 3.1, left), loud(3.1, 3.5, left)),
          rollRight: Math.max(loud(2.75, 3.1, right), loud(3.1, 3.5, right)),
          sides: [loud(2.8, 3.1, left) / loud(2.8, 3.1, right), loud(3.15, 3.45, left) / loud(3.15, 3.45, right)],
          wav: btoa(binary),
        };
      });
      const { wav, ...heard } = sound;
      writeFileSync(join(shots, '10-dive-sound.wav'), Buffer.from(wav, 'base64'));
      console.log(`      the dive's sound: ${JSON.stringify(Object.fromEntries(Object.entries(heard).map(([name, value]) => [name, Array.isArray(value) ? value.map((one) => Number(one.toFixed(2))) : Number(value.toFixed(4))])))}`);
      assert.ok(heard.start > 0.03, `the dive is too quiet at its start (${heard.start.toFixed(4)})`);
      assert.ok(heard.late > heard.early * 1.6 && heard.late > 0.12 && heard.start > 0.05, `the dive should be loudest over the ground (${heard.early.toFixed(4)} then ${heard.late.toFixed(4)})`);
      assert.ok(heard.cloud > 0.015 && heard.brightCloud < heard.brightEarly * 0.6, `the clouds should muffle it, not silence it: ${JSON.stringify({ cloud: heard.cloud, early: heard.brightEarly, inCloud: heard.brightCloud })}`);
      assert.ok(heard.brightLate > heard.brightEarly * 1.15, `it should grow brighter toward the ground (${heard.brightEarly.toFixed(0)} then ${heard.brightLate.toFixed(0)} sign changes a second)`);
      assert.ok(heard.thump > 0.05 && heard.after < 0.004, `a thump, then silence: ${JSON.stringify({ thump: heard.thump, after: heard.after })}`);
      assert.ok(heard.peak < 0.97, `too loud for a loudspeaker (peak ${heard.peak.toFixed(3)})`);
      // The wind is a different noise in each ear, so the sweep is of a wide sound: clearly to one side, then the other.
      assert.ok(Math.max(...heard.sides) > 1.25 && Math.min(...heard.sides) < 0.8, `the roll should sweep from ear to ear: ${JSON.stringify(heard.sides)}`);
      const stick = await comer.box('joystick');
      const center = { x: stick.x + stick.width / 2, y: stick.y + stick.height / 2 };
      const walk = async (push: number) => {
        await comer.drag([center, { x: center.x, y: center.y + push / 2 }, { x: center.x, y: center.y + push }], { holdMs: 900 });
        await sleep(200);
        return distance(await comer.pose(), held);
      };
      let walked = await walk(-44);
      // Landed right in front of the clock tower or a lamp post: the other way is open.
      if (walked <= 2) walked = await walk(44);
      assert.ok(walked > 2, `the newcomer cannot walk after landing (${walked.toFixed(1)} m)`);
      const after = await watcher.page.evaluate((who) => ({ arriving: window.__seoul.session.engine.arriving(who), plain: window.__seoul.session.engine.actors.get(who)?.plain }), id);
      assert.ok(!after.arriving && after.plain === false, `the watcher still sees the newcomer's comet, or them in the plain clothes: ${JSON.stringify(after)}`);
    } finally {
      await comer.context.browser()?.close();
      await watcher.context.browser()?.close();
    }
  });

  await check('walking in at the same time is falling together: each sees the other beside them in the air with their name over them, and both come down on their own spots', async () => {
    const one = await Visitor.open('E');
    const two = await Visitor.open('F');
    try {
      for (const [visitor, name] of [[one, 'Hana'], [two, 'Duri']] as const) {
        await visitor.goto('/?intro=1');
        await visitor.page.locator('.entry').waitFor({ timeout: 15_000 });
        await visitor.page.evaluate((lang) => window.__seoul.session.setProfile({ lang }), 'en');
        await visitor.page.evaluate((name) => window.__seoul.session.setProfile({ name }), name);
      }
      // One taps, the other half a second later: the first is well into their dive when the second comes in.
      await one.page.getByTestId('enter-nomic').tap();
      await sleep(500);
      await two.page.getByTestId('enter-nomic').tap();
      await two.until((seen) => seen.phase === 'world', 'the second to be inside', 20_000);
      await one.until((seen) => seen.phase === 'world', 'the first to be inside', 20_000);
      // The other one has slid in beside them.
      await sleep(600);
      const look = (visitor: Visitor, name: string) =>
        visitor.page.evaluate((name) => {
          const engine = window.__seoul.session.engine;
          const other = [...engine.actors.values()].find((actor: { nameEl: HTMLElement }) => (actor.nameEl.textContent ?? '').replace(/^\p{RI}{2} /u, '') === name);
          if (!other || !engine.me) return null;
          const tag = other.tag.getBoundingClientRect();
          return {
            clock: engine.diveClock() as number | null,
            beside: engine.fallingBeside(other.id) as boolean,
            gap: engine.me.avatar.root.position.distanceTo(other.avatar.root.position) as number,
            up: other.avatar.root.position.y as number,
            plain: other.plain as boolean,
            name: String(other.nameEl.textContent).replace(/^\p{RI}{2} /u, ''),
            tag: other.tag.style.visibility === 'visible',
            tags: Number(getComputedStyle(document.querySelector('.tags')!).opacity),
            x: (tag.left + tag.width / 2) / innerWidth,
            y: tag.top / innerHeight,
            hud: Number(getComputedStyle(document.querySelector('.hud')!).opacity),
          };
        }, name);
      for (const [visitor, who, other] of [[one, 'the first', 'Duri'], [two, 'the second', 'Hana']] as const) {
        const air = await look(visitor, other);
        assert.ok(air && air.clock !== null, `${who} is not in the air any more: ${JSON.stringify(air)}`);
        assert.ok(air.beside && air.name === other, `${who} does not see ${other} falling beside them: ${JSON.stringify(air)}`);
        assert.ok(air.up > 15 && air.gap > 1.5 && air.gap < 16, `${other} is ${air.gap.toFixed(1)} m from ${who}, ${air.up.toFixed(0)} m up: not beside them in the air`);
        assert.ok(air.plain, `${other} falls in their own clothes on the screen of ${who}, not the plain ones`);
        assert.ok(air.tag && air.tags > 0.9 && air.x > 0.02 && air.x < 0.98 && air.y > 0 && air.y < 0.95, `${who} does not see the name of ${other} over them in the air: ${JSON.stringify(air)}`);
        assert.ok(air.hud < 0.2, `the buttons of ${who} show (opacity ${air.hud}) while they are in the air`);
      }
      await one.shot('10-together');
      await two.shot('10-together-2');
      // Down, both: on their own spots (each screen has the other where they really stand), dressed, names as always.
      for (const visitor of [one, two]) await visitor.page.waitForFunction(() => !window.__seoul.store.get().arriving && !window.__seoul.session.engine.arriving(), undefined, { timeout: 20_000 });
      await sleep(ARRIVAL_SETTLE_MS);
      const spots = { one: await one.pose(), two: await two.pose() };
      for (const [visitor, who, there, name] of [[one, 'the first', spots.two, 'Duri'], [two, 'the second', spots.one, 'Hana']] as const) {
        const down = await visitor.page.evaluate((name) => {
          const engine = window.__seoul.session.engine;
          const other = [...engine.actors.values()].find((actor: { nameEl: HTMLElement }) => (actor.nameEl.textContent ?? '').replace(/^\p{RI}{2} /u, '') === name);
          const root = other.avatar.root;
          return { arriving: engine.arriving(other.id) as boolean, beside: engine.fallingBeside(other.id) as boolean, plain: other.plain as boolean, x: root.position.x as number, z: root.position.z as number, up: root.position.y as number, tall: root.scale.y as number, together: document.querySelector('.tags')!.classList.contains('together'), tags: Number(getComputedStyle(document.querySelector('.tags')!).opacity) };
        }, name);
        assert.ok(!down.arriving && !down.beside && !down.plain, `on the screen of ${who} the other one is still coming down, or in the plain clothes: ${JSON.stringify(down)}`);
        assert.ok(Math.hypot(down.x - there.x, down.z - there.z) < 0.8 && Math.abs(down.up) < 0.5 && Math.abs(down.tall - 1) < 0.01, `on the screen of ${who} the other one did not come down where they stand (${there.x.toFixed(1)}, ${there.z.toFixed(1)}): ${JSON.stringify(down)}`);
        assert.ok(!down.together && down.tags > 0.95, `the names of ${who} did not come back as always: ${JSON.stringify(down)}`);
      }
    } finally {
      await two.context.browser()?.close();
      await one.context.browser()?.close();
    }
  });

  await check('settings change the language of the whole screen and the name others see', async () => {
    await a.page.getByTestId('open-settings').tap();
    await a.page.getByTestId('sheet-settings').waitFor();
    await a.still();
    await a.shot('10-settings');
    await a.page.getByTestId('setting-lang').selectOption('ja');
    await a.page.locator('[data-testid="sheet-settings"] input[name="nickname"]').fill('ハヌル');
    assert.equal(await a.page.getByTestId('setting-sound').getAttribute('aria-checked'), 'true');
    await a.page.getByTestId('setting-sound').tap();
    assert.equal(await a.page.getByTestId('setting-sound').getAttribute('aria-checked'), 'false');
    await a.page.getByTestId('setting-sound').tap();
    await a.page.getByTestId('settings-save').tap();
    await a.until((seen) => seen.sheet === null && seen.profile.lang === 'ja', 'the settings to apply');
    await a.page.getByTestId('open-menu').tap();
    assert.ok((await a.page.getByTestId('leave').innerText()).includes((COPY_TABLES.ja as Record<string, string>)['hud.leave']));
    await a.page.touchscreen.tap(300, 500);
    await a.page.getByTestId('menu-list').waitFor({ state: 'detached', timeout: 2000 });
    await b.page.waitForFunction(() => [...document.querySelectorAll('.tag-name')].some((tag) => (tag.textContent ?? '').endsWith('ハヌル')) || window.__seoul.session.players && [...window.__seoul.session.players.values()].some((player: any) => player.name === 'ハヌル'), undefined, { timeout: 5000 });
    // Back to Korean for the rest.
    await a.page.getByTestId('open-settings').tap();
    await a.page.getByTestId('setting-lang').selectOption('ko');
    await a.page.locator('[data-testid="sheet-settings"] input[name="nickname"]').fill('하늘');
    await a.page.getByTestId('settings-save').tap();
    await a.until((seen) => seen.sheet === null && seen.profile.lang === 'ko', 'the settings to apply');
  }, [a, b]);

  await check('the graphics setting draws less on Low, is remembered, and goes back to Auto', async () => {
    const engine = () => a.page.evaluate(() => window.__seoul.session.engine.qualityNow());
    const first = await engine();
    assert.equal(first.setting, 'auto');
    await a.page.getByTestId('open-settings').tap();
    await a.page.getByTestId('setting-quality').scrollIntoViewIfNeeded();
    assert.match((await a.page.getByTestId('quality-now').textContent()) ?? '', /지금 (높음|보통|낮음)/);
    await a.page.getByTestId('quality-low').tap();
    const low = await engine();
    assert.deepEqual([low.setting, low.tier, low.pixelRatio], ['low', 'low', 1]);
    assert.equal(await a.page.getByTestId('quality-low').getAttribute('aria-checked'), 'true');
    assert.equal(await a.page.evaluate(() => localStorage.getItem('hash-seoul:quality')), 'low');
    await a.still();
    await a.shot('10-settings-quality');
    await a.page.getByTestId('quality-high').tap();
    const high = await engine();
    assert.deepEqual([high.tier, high.pixelRatio], ['high', 1.75]);
    await a.page.getByTestId('quality-auto').tap();
    assert.equal((await engine()).setting, 'auto');
    await a.page.getByTestId('settings-save').tap();
    await a.until((seen) => seen.sheet === null, 'the settings to close');
    // When the GPU takes WebGL away and gives it back, auto drops to the lowest tier (and the next visit starts there).
    a.expectLoss = true;
    await a.page.evaluate(() => {
      const lose = window.__seoul.session.engine.renderer.getContext().getExtension('WEBGL_lose_context');
      lose.loseContext();
      setTimeout(() => lose.restoreContext(), 600);
    });
    await a.page.waitForFunction(() => window.__seoul.session.engine.qualityNow().tier === 'low', undefined, { timeout: 5000 });
    a.expectLoss = false;
    assert.match(await a.page.evaluate(() => localStorage.getItem('hash-seoul:tier') ?? ''), /"tier":"low"/);
    await a.still();
    await a.shot('10-after-gpu-loss');
    // Back to the first guess for the rest.
    await a.page.evaluate(() => {
      localStorage.removeItem('hash-seoul:tier');
      window.__seoul.session.setQuality('auto');
    });
    assert.equal((await engine()).tier, first.tier);
  }, [a]);

  await check('"follow" walks after somebody wherever they go, jumps after a jump, and stops when the visitor moves by themself', async () => {
    await a.place(MEET.x, MEET.z, 0);
    await b.place(MEET.x + 3, MEET.z, 0);
    const bId = (await b.seen()).me!.id;
    // A tap on somebody opens their card: "follow" is on it.
    await a.page.evaluate((id) => window.__seoul.session.selectVisitor(id), bId);
    const button = a.page.getByTestId(`follow-${bId}`);
    assert.equal((await button.innerText()).trim(), ko['follow.start']);
    await button.tap();
    await a.page.waitForFunction((id) => window.__seoul.store.get().following === id && window.__seoul.store.get().sheet === null, bId, { timeout: 3000 });
    assert.ok((await a.page.getByTestId('toast').innerText()).includes(ko['toast.following'].replace('{name}', 'Emma')));
    // They walk off: the visitor walks after them, and stops a few steps behind.
    await b.place(MEET.x + 3, MEET.z + 14, 0);
    await a.page.waitForFunction(([x, z]) => {
      const self = window.__seoul.session.engine.self();
      return Math.hypot(self.x - x, self.z - z) < 3.4 && self.m === 0;
    }, [MEET.x + 3, MEET.z + 14] as const, { timeout: 9000 });
    assert.ok(distance(await a.pose(), { x: MEET.x + 3, z: MEET.z + 14 }) > 1.2, 'the follower walked into the person');
    // They jump across the square with the map: the visitor jumps after them.
    await b.place(MEET.x, MEET.z + 90, 0);
    await a.page.waitForFunction(([x, z]) => {
      const self = window.__seoul.session.engine.self();
      return Math.hypot(self.x - x, self.z - z) < 4;
    }, [MEET.x, MEET.z + 90] as const, { timeout: 6000 });
    assert.equal(await a.page.evaluate(() => window.__seoul.store.get().following), bId, 'the jump ended the following');
    // The card says so, and its button stops it; so does walking by oneself.
    await a.page.evaluate((id) => window.__seoul.session.selectVisitor(id), bId);
    assert.equal((await button.innerText()).trim(), ko['follow.stop']);
    await a.shot('12-following');
    await a.page.evaluate(() => window.__seoul.session.openSheet(null));
    await a.page.evaluate(() => window.__seoul.session.engine.setStick(0, 1));
    await a.page.waitForFunction(() => window.__seoul.store.get().following === null, undefined, { timeout: 3000 });
    await a.page.evaluate(() => window.__seoul.session.engine.setStick(0, 0));
    assert.ok((await a.page.getByTestId('toast').innerText()).includes(ko['toast.followStopped']));
    const stopped = await a.pose();
    await b.place(MEET.x + 3, MEET.z + 70, 0);
    await sleep(1200);
    assert.ok(distance(await a.pose(), stopped) < 0.5, 'the visitor still walks after them');
  }, [a, b]);

  await check('an invitation link: its page says who waits, and whoever opens it lands beside them, in their party', async () => {
    await b.place(MEET.x + 3, MEET.z + 70, 0);
    await a.place(MEET.x + 6, MEET.z + 40, 0);
    await a.until((seen) => seen.talk === null, 'to be alone');
    const link = await copiedLink(a, () => a.menu('invite-link'));
    assert.ok(link.includes('/i?c='), `the invitation is ${link}`);
    const page = await (await fetch(link)).text();
    assert.ok(page.includes('하늘 is waiting for you at Gwanghwamun Square'), 'the page does not say who waits');
    const into = /location\.replace\("([^"]+)"\)/.exec(page)?.[1] ?? '';
    assert.match(into, /^\/\?i=0&join=[\w-]+&near=/);
    // The one who sent it has walked on meanwhile: the friend lands where they are now.
    await a.place(MEET.x + 6, MEET.z + 52, 0);
    const host = await a.pose();
    const c = await Visitor.open('C');
    try {
      await c.page.addInitScript(() => localStorage.setItem('hash-seoul:profile', JSON.stringify({ name: 'Mina', lang: 'ja', look: { fur: 1, top: 2, bottom: 3, hat: 0 } })));
      await c.goto(`${into}&auto=1`);
      const landed = await c.until((seen) => seen.phase === 'world' && seen.talk?.party?.length === 2, 'the friend to land in the party', 25_000);
      assert.ok(distance(await c.pose(), host) < 4.5, `the friend landed ${distance(await c.pose(), host).toFixed(1)} m from the one who invited them`);
      await a.until((seen) => seen.talk?.party?.length === 2 && seen.talk.party.includes(landed.me!.id), 'the party for the one who invited');
      // Friends from now on: out of the party and asked again, it is a party at once, with no yes to wait for.
      assert.deepEqual(await a.page.evaluate(() => window.__seoul.store.get().friends), [landed.me!.id]);
      await a.page.evaluate(() => window.__seoul.session.togglePin());
      await c.until((seen) => !seen.talk?.party, 'the party to end');
      await a.page.evaluate((id) => window.__seoul.session.partyAction('invite', id), landed.me!.id);
      await c.until((seen) => seen.talk?.party?.length === 2, 'friends to be a party again without a yes');
      assert.ok(!(await c.page.evaluate(() => location.search)).includes('join'), 'the invitation stayed in the address');
      await a.shot('12-invited');
    } finally {
      await c.context.browser()?.close();
    }
    await a.until((seen) => seen.people === 2 && seen.talk === null, 'the friend to be gone again', 10_000);
  }, [a, b]);

  await check('a touch on the world while typing only puts the keyboard away: nobody walks, nothing opens', async () => {
    await a.place(MEET.x, MEET.z, 0);
    const before = await a.pose();
    // On the view itself: above the conversation, which is as tall as what was said.
    const above = async () => {
      const log = await a.page.getByTestId('chat-log').boundingBox();
      return Math.max(150, Math.min(430, (log?.y ?? 500) - 40));
    };
    await a.page.getByTestId('chat-input').tap();
    await a.page.waitForFunction(() => document.activeElement?.getAttribute('data-testid') === 'chat-input', undefined, { timeout: 3000 });
    await sleep(300);
    await a.page.touchscreen.tap(187, await above());
    await a.page.waitForFunction(() => document.activeElement?.getAttribute('data-testid') !== 'chat-input', undefined, { timeout: 3000 });
    await sleep(900);
    assert.ok(distance(await a.pose(), before) < 0.05, 'the touch that put the keyboard away walked the visitor off');
    assert.equal((await a.seen()).sheet, null);
    // The next one is a tap again.
    await a.page.touchscreen.tap(187, await above());
    await a.page.waitForFunction(([x, z]) => {
      const self = window.__seoul.session.engine.self();
      return Math.hypot(self.x - x, self.z - z) > 0.5;
    }, [before.x, before.z] as const, { timeout: 4000 });
    await a.place(MEET.x, MEET.z, 0);
  }, [a]);

  await check('a reload comes straight back: the same spot, no entry screen, no dive, still in the party', async () => {
    await a.place(MEET.x, MEET.z, 0);
    await b.place(MEET.x + 3, MEET.z, 0);
    await a.until((seen) => seen.talk?.members.length === 2, 'a talk of two');
    await a.page.evaluate(() => window.__seoul.session.togglePin());
    await b.until((seen) => seen.talk?.party?.length === 2, 'the party');
    await b.place(MEET.x + 2, MEET.z + 30, 1.2);
    await sleep(1300);
    const before = await b.pose();
    const oldId = (await b.seen()).me!.id;
    await b.page.reload({ waitUntil: 'domcontentloaded' });
    await b.page.waitForFunction(() => !!window.__seoul, undefined, { timeout: 15_000 });
    // Never the entry screen, never in the air.
    const phases = await b.page.evaluate(() => new Promise<string[]>((done) => {
      const { store } = window.__seoul;
      const seen = [`${store.get().phase}${store.get().arriving ? ' arriving' : ''}`];
      const stop = store.subscribe(() => {
        const state = store.get();
        seen.push(`${state.phase}${state.arriving ? ' arriving' : ''}`);
        if (state.phase === 'world') {
          stop();
          done([...new Set(seen)]);
        }
      });
      if (store.get().phase === 'world') done(seen);
      setTimeout(() => done([...new Set(seen), 'late']), 15_000);
    }));
    assert.ok(phases.every((phase) => phase === 'connecting' || phase === 'world'), `the reload went by way of ${phases.join(', ')}`);
    const back = await b.until((seen) => seen.phase === 'world' && !!seen.me && seen.talk?.party?.length === 2, 'the party to be back after the reload', 12_000);
    assert.notEqual(back.me!.id, oldId);
    assert.ok(distance(await b.pose(), before) < 0.5, `the reload moved the visitor: ${JSON.stringify([before, await b.pose()])}`);
    assert.equal(back.profile.name, 'Emma');
    const partner = await a.until((seen) => seen.talk?.party?.length === 2 && seen.talk.party.includes(back.me!.id), 'the party to have them back');
    assert.equal(partner.talk?.members.length, 2);
    // The one who stayed was not told the party ended while they waited.
    assert.ok(!(await a.page.getByTestId('toast').innerText().catch(() => '')).includes(ko['toast.partyEnded']), 'the reload ended the party for the other');
    await b.shot('12-reloaded');
    await a.page.evaluate(() => window.__seoul.session.togglePin());
    await a.until((seen) => seen.talk === null, 'the talk to end once unpinned');
    await b.until((seen) => seen.talk === null, 'the talk to end once unpinned');
  }, [a, b]);

  await check('a dropped connection comes back by itself, in the same spot', async () => {
    await a.place(MEET.x + 2, MEET.z + 8, 0);
    const before = await a.pose();
    await a.page.evaluate(() => window.__seoul.session.client.socket.close());
    await a.until((seen) => seen.reconnecting, 'the "reconnecting" notice', 4000);
    await a.shot('11-reconnecting');
    const back = await a.until((seen) => !seen.reconnecting && seen.phase === 'world' && seen.people === 2, 'the connection to return', 12_000);
    assert.ok(back.me, 'no identity after reconnecting');
    assert.ok(distance(await a.pose(), before) < 1, 'reconnecting moved the visitor');
    const world = await debug();
    const onServer = world.instances[0].players.find((player) => player.id === back.me?.id);
    assert.ok(onServer && distance(onServer, before) < 1.5, 'the server put the visitor back at the statue');
  }, [a]);

  await check('leaving asks first, and goes back to the entry screen', async () => {
    await a.menu('leave');
    await a.page.getByTestId('sheet-leave').waitFor();
    await a.still();
    await a.shot('12-leave');
    await a.page.getByTestId('leave-stay').tap();
    await a.until((seen) => seen.sheet === null && seen.phase === 'world', 'staying');
    await a.menu('leave');
    await a.page.getByTestId('leave-go').tap();
    await a.until((seen) => seen.phase === 'entry', 'the entry screen');
    await b.until((seen) => seen.people === 1, 'B to see A gone');
    assert.equal((await debug()).instances[0].people, 1);
    assert.equal((await a.seen()).profile.name, '하늘', 'the nickname should be remembered');
  }, [a, b]);

  console.log('\nInside HashChat (embedded) and as a member');
  await check('embedded in the app: no store links, and sign-in is handed to the app', async () => {
    await b.page.addInitScript(() => {
      window.__posted = [];
      window.addEventListener('message', (event) => {
        if (event.data && event.data.source === 'hash-seoul') window.__posted.push(event.data.type);
      });
    });
    await b.goto('/?embed=1&auto=1');
    await b.until((seen) => seen.phase === 'world', 'entering embedded', 20_000);
    // The app keeps the status bar and the home indicator clear: no second gap for them inside the frame.
    const insets = await b.page.evaluate(() => {
      const style = getComputedStyle(document.querySelector('.app')!);
      return [style.getPropertyValue('--safe-top').trim(), style.getPropertyValue('--safe-bottom').trim()];
    });
    assert.deepEqual(insets, ['0px', '0px'], `the frame keeps its own insets: ${JSON.stringify(insets)}`);
    await b.page.waitForFunction(() => window.__posted.includes('ready'), undefined, { timeout: 5000 });
    await b.page.getByTestId('open-settings').tap();
    await b.page.getByTestId('sheet-settings').waitFor();
    assert.equal(await b.page.getByTestId('get-app').count(), 0, 'the app is offered inside the app');
    await b.page.getByTestId('sheet-close').tap();
    // Alone, the used-up clock is not on the screen: the sign-in sheet as it opens from it.
    await b.page.evaluate(() => window.__seoul.session.openSheet('gate'));
    await b.page.getByTestId('gate-login').tap();
    await b.page.waitForFunction(() => window.__posted.includes('need_login'), undefined, { timeout: 5000 });
    assert.equal((await b.seen()).sheet, null, 'the download sheet must not show inside the app');
    await b.menu('leave');
    await b.page.getByTestId('leave-go').tap();
    await b.page.waitForFunction(() => window.__posted.includes('close'), undefined, { timeout: 5000 });
    // On the entry screen (no browser bar inside the app) a ✕ goes back to the app too.
    await b.page.getByTestId('entry-close').waitFor({ timeout: 5000 });
    await b.shot('19-embed-entry');
    await b.page.getByTestId('entry-close').tap();
    await b.page.waitForFunction(() => window.__posted.filter((type) => type === 'close').length === 2, undefined, { timeout: 5000 });
  }, [b]);

  await check('a signed-in HashChat member walks in under their own name, with no limit', async () => {
    const ticket = signSeoulTicket({ sub: 'user_qa_member_1', kind: 'member', name: '민지', exp: Math.floor(Date.now() / 1000) + 600 }, TICKET_SECRET);
    await a.goto(`/?embed=1#ticket=${encodeURIComponent(ticket)}`);
    await a.page.locator('.entry').waitFor();
    assert.equal(await a.page.locator('.entry input[name="nickname"]').count(), 0, 'a member cannot pick another name');
    assert.equal(await a.page.getByTestId('country-row').count(), 0, 'from inside HashChat nobody is asked where they are from');
    await a.page.getByTestId('enter-nomic').tap();
    const seen = await a.until((state) => state.phase === 'world', 'entering as a member', 20_000);
    assert.equal(seen.me?.kind, 'member');
    assert.equal(seen.profile.name, '민지');
    assert.equal(seen.ai.limitSec, null);
    assert.equal(await a.page.getByTestId('ai-chip').count(), 0, 'a member has no countdown');
    await a.shot('13-member');
    // A forged ticket is turned away with a message, not a blank screen.
    const forged = `${ticket.split('.')[0]}.AAAA`;
    await a.goto(`/?auto=1#ticket=${encodeURIComponent(forged)}`);
    await a.until((state) => state.phase === 'error', 'the error screen', 25_000);
    assert.ok((await a.page.getByTestId('error-text').innerText()).trim().length > 0);
    await a.shot('13-bad-ticket');
  }, [a]);

  console.log("\nSeoul's sky");
  await check("the sky follows Seoul's clock: a clear noon with the Christmas tree, a rainy night, a snowy morning", async () => {
    type Sky = { at: number; altitude: number; night: number; weather: { kind: string; precip: number }; christmas: boolean };
    const sky = () => a.page.evaluate(() => window.__seoul.session.engine.skyNow() as Sky);
    const tree = { x: -10, z: 395 };
    await a.goto('/?time=12:30&weather=clear&season=xmas&auto=1');
    await a.until((seen) => seen.phase === 'world', 'entering at noon', 20_000);
    let now = await sky();
    assert.ok(now.altitude > 20 && now.night < 0.05, `noon: sun ${now.altitude.toFixed(1)}°, night ${now.night}`);
    assert.equal(now.christmas, true, 'the tree is a Christmas tree in season');
    await a.place(tree.x + 1, tree.z + 19, 0);
    await a.lookAt(tree);
    await a.shot('15-sky-noon-tree');
    await a.goto('/?time=21:30&weather=rain&season=xmas&auto=1');
    await a.until((seen) => seen.phase === 'world', 'entering at night', 20_000);
    now = await sky();
    assert.ok(now.night > 0.9, `night: ${now.night}`);
    assert.equal(now.weather.kind, 'rain');
    await a.place(tree.x + 1, tree.z + 19, 0);
    await a.lookAt(tree);
    await a.shot('15-sky-night-rain-tree');
    await a.place(MEET.x, 330, Math.PI);
    await a.lookAt({ x: 4, z: 420 });
    await a.shot('15-sky-night-rain-square');
    await a.menu('open-map');
    await a.page.getByTestId('sky-now').waitFor();
    assert.match(await a.page.getByTestId('sky-now').innerText(), /21:30/);
    await a.page.getByTestId('sheet-close').tap();
    await a.goto('/?time=08:40&weather=snow&season=none&auto=1');
    await a.until((seen) => seen.phase === 'world', 'entering on a snowy morning', 20_000);
    now = await sky();
    assert.equal(now.christmas, false, 'out of season the big tree is a zelkova');
    assert.equal(now.weather.kind, 'snow');
    await a.place(MEET.x, 120, Math.PI);
    await a.lookAt({ x: 0, z: 10 });
    await a.shot('15-sky-snow-gate');
  }, [a]);

  console.log('\nThe avenue');
  await check('the avenue is open to walk on; a car knocks the visitor over, the screen goes dark and they are back on the sidewalk', async () => {
    await a.goto('/?time=14:00&weather=clear&auto=1');
    await a.until((seen) => seen.phase === 'world', 'entering', 20_000);
    assert.equal(await a.page.evaluate(() => window.__seoul.session.engine.canStand(30, 250)), true, 'the road is open ground');
    await a.place(14, 300, -Math.PI / 2);
    await a.lookAt({ x: 33, z: 300 });
    await sleep(800);
    await a.shot('17-avenue');
    // Step right in front of a moving car (waiting out the walk light if it is on).
    const deadline = Date.now() + 25_000;
    let stepped = false;
    while (!stepped && Date.now() < deadline) {
      stepped = await a.page.evaluate(() => {
        const engine = window.__seoul.session.engine;
        const traffic = engine.traffic as { hits(x: number, z: number, r: number): boolean };
        for (const x of [25.3, 28.9, 32.8, 36.6, 40.5]) {
          for (let z = 160; z < 600; z += 0.5) {
            if (traffic.hits(x, z, 0.42) && engine.canStand(x, z)) {
              engine.teleport(x, z, 0);
              return true;
            }
          }
        }
        return false;
      });
      if (!stepped) await sleep(500);
    }
    assert.ok(stepped, 'no car was moving on the avenue');
    await a.until((seen) => seen.hit === true, 'the car to knock the visitor over', 3000);
    await sleep(700);
    const cover = await a.page.evaluate(() => {
      const element = document.querySelector('[data-testid="hit-cover"]') as HTMLElement;
      return { on: element.classList.contains('on'), opacity: Number(getComputedStyle(element).opacity), text: element.textContent };
    });
    assert.equal(cover.on, true);
    assert.ok(cover.opacity > 0.9, `the screen should be dark, opacity ${cover.opacity}`);
    assert.ok(cover.text && cover.text.length > 4, 'a line says what happened');
    await a.shot('17-hit-dark');
    await a.until((seen) => seen.hit === false, 'to be back on the sidewalk', 4000);
    const pose = await a.pose();
    assert.ok(pose.x < ROADWAY.x0 || pose.x > ROADWAY.x1, `back on the sidewalk, not on the road: (${pose.x.toFixed(1)}, ${pose.z.toFixed(1)})`);
    assert.equal(await a.page.evaluate(() => window.__seoul.session.engine.roadNow().hits), 1);
    assert.equal(await a.page.evaluate(() => window.__seoul.session.engine.me.avatar.root.rotation.z), 0, 'standing again, not lying on the sidewalk');
    await sleep(900);
    await a.shot('17-back-on-sidewalk');
  }, [a]);

  console.log('\nChristmas, fireworks and the royal guard');
  await check('the Christmas market stands round the golden tree, the stalls block the way, fireworks go up at night', async () => {
    type Sky = { night: number; christmas: boolean; fireworks: boolean };
    await a.goto('/?time=21:10&weather=clear&season=xmas&auto=1');
    await a.until((seen) => seen.phase === 'world', 'entering on a Christmas night', 20_000);
    const now = await a.page.evaluate(() => window.__seoul.session.engine.skyNow() as Sky);
    assert.equal(now.christmas, true);
    assert.equal(now.fireworks, true, 'fireworks on a dry night after 19:00');
    // A stall in the market's first row east of south: nobody can stand inside it.
    const blocked = await a.page.evaluate(() => window.__seoul.session.engine.canStand(-10 + Math.sin((25 * Math.PI) / 180) * 10.5, 395 + Math.cos((25 * Math.PI) / 180) * 10.5));
    assert.equal(blocked, false, 'the stalls block the way');
    await a.place(4, 452, 0);
    await a.lookAt({ x: -10, z: 395 });
    await sleep(1500);
    await a.shot('16-xmas-market-night');
    await a.place(4, 150, 0);
    await a.lookAt({ x: 0, z: 0 });
    // Wait for a few shells to burst over the palace.
    await sleep(6000);
    await a.shot('16-fireworks-gate');
    await a.goto('/?time=12:10&weather=clear&season=xmas&auto=1');
    await a.until((seen) => seen.phase === 'world', 'entering at noon', 20_000);
    assert.equal(await a.page.evaluate(() => window.__seoul.session.engine.skyNow().fireworks), false, 'no fireworks by day');
    await a.place(-14, 444, 0);
    await a.lookAt({ x: -10, z: 395 });
    await a.shot('16-xmas-market-day');
  }, [a]);

  await check('the Lights of Gratitude: 23 flags in order and big toward the square, thanks in English and Korean in front, beams meeting in one point from 19:00 to 07:00', async () => {
    const lights = () =>
      a.page.evaluate(() => {
        const engine = window.__seoul.session.engine as unknown as { scene: { getObjectByName: (name: string) => { visible: boolean } | undefined } };
        return { lit: engine.scene.getObjectByName('gratitude-lights')?.visible ?? false, flags: !!engine.scene.getObjectByName('gratitude-flags'), cloth: !!engine.scene.getObjectByName('gratitude-cloth'), plaque: !!engine.scene.getObjectByName('gratitude-plaque') };
      });
    await a.goto('/?time=21:30&weather=clear&auto=1');
    await a.until((seen) => seen.phase === 'world', 'entering at 21:30', 20_000);
    assert.deepEqual(await lights(), { lit: true, flags: true, cloth: true, plaque: true });
    // From the square: the plaque in front, the stones and their beams behind it.
    await a.place(-13, 314, 0);
    await a.lookAt({ x: -24, z: 306 });
    await sleep(600);
    await a.shot('17-gratitude-night');
    // Further off, looking up: the 23 beams meet in one point.
    await a.place(-10, 352, 0);
    await a.lookAt({ x: -26, z: 307 });
    // (Twice: a drag turns the view half as far as it did.)
    await a.drag([{ x: 200, y: 370 }, { x: 200, y: 440 }, { x: 200, y: 520 }]);
    await a.drag([{ x: 200, y: 370 }, { x: 200, y: 440 }, { x: 200, y: 520 }]);
    await sleep(500);
    await a.shot('17-gratitude-beams');
    await a.goto('/?time=12:30&weather=clear&auto=1');
    await a.until((seen) => seen.phase === 'world', 'entering at noon', 20_000);
    assert.equal((await lights()).lit, false, 'no beams by day');
    // From out on the square, facing the row: every stone's flag can be told from here.
    await a.place(0, 311.5, 0);
    await a.lookAt({ x: -26, z: 307 });
    await sleep(400);
    await a.shot('17-gratitude-square');
    // Zoomed all the way out from in front of the row: no lamp post between the camera and the stones.
    await a.place(-17, 307, 0);
    await a.lookAt({ x: -26, z: 307 });
    await a.page.evaluate(() => { (window.__seoul.session.engine as unknown as { distance: number }).distance = 34; });
    await sleep(600);
    await a.shot('17-gratitude-zoomed-out');
    // The plaque read from in front, then the flags down the row from its south end.
    await a.place(-16.8, 307, 0);
    await a.lookAt({ x: -20.2, z: 307 });
    await sleep(400);
    await a.shot('17-gratitude-plaque');
    await a.place(-21, 326.5, 0);
    await a.lookAt({ x: -25.5, z: 316 });
    await sleep(400);
    await a.shot('17-gratitude-flags');
  }, [a]);

  await check('a picture together: the view turns to the face, everybody near gets the countdown and their own copy, and it leads to the guestbook', async () => {
    // A fresh visitor takes it: nothing of the earlier guestbook checks counts against them.
    const c = await Visitor.open('C');
    const turn = (from: number, to: number) => Math.abs(Math.atan2(Math.sin(to - from), Math.cos(to - from)));
    const photoOf = (visitor: Visitor) =>
      visitor.page.evaluate(async () => {
        const photo = window.__seoul.store.get().photo;
        if (!photo) return null;
        const bytes = new Uint8Array(await photo.blob.arrayBuffer());
        let binary = '';
        for (let index = 0; index < bytes.length; index += 0x8000) binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
        // How much there is to see in it: the colors along a few rows of the picture.
        const image = await createImageBitmap(photo.blob);
        const canvas = document.createElement('canvas');
        canvas.width = image.width;
        canvas.height = image.height;
        const context = canvas.getContext('2d')!;
        context.drawImage(image, 0, 0);
        const colors = new Set<number>();
        for (const row of [0.15, 0.4, 0.6, 0.8]) {
          const data = context.getImageData(0, Math.round(image.height * row), image.width, 1).data;
          for (let index = 0; index < data.length; index += 16) colors.add((data[index] >> 3) * 1024 + (data[index + 1] >> 3) * 32 + (data[index + 2] >> 3));
        }
        return { mine: photo.mine, by: photo.by, names: photo.names, place: photo.place, seen: photo.seen, width: image.width, height: image.height, colors: colors.size, jpeg: btoa(binary) };
      });
    try {
      await a.goto('/?time=12:30&weather=clear&auto=1');
      await c.goto('/?time=12:30&weather=clear&auto=1');
      await a.until((seen) => seen.phase === 'world', 'A entering', 20_000);
      await c.until((seen) => seen.phase === 'world', 'C entering', 20_000);
      // In front of the Lights of Gratitude, 70 m from the nearest guestbook: C with their back to the stones, A beside them looking the other way.
      await c.place(-15.5, 307, -Math.PI / 2);
      await a.place(-15.5, 305.2, Math.PI / 2);
      await c.until((seen) => seen.nearest < 3, 'A to stand beside C');
      const names = { a: (await a.seen()).profile.name, c: (await c.seen()).profile.name };
      const before = await c.camera();

      // The camera screen: the view swings round to C's face, the frame is an upright 3:4 in the middle, nobody walks.
      const button = await c.box('photo-button');
      assert.ok(button.width >= 44 && button.height >= 44, `the camera button is ${button.width}x${button.height}`);
      await c.page.getByTestId('photo-button').tap();
      await c.page.getByTestId('camera').waitFor();
      await sleep(900);
      const framing = await c.camera();
      assert.ok(turn(framing.yaw, Math.PI / 2) < 0.05, `the view should face C (yaw ${framing.yaw.toFixed(2)})`);
      const frame = await c.box('camera-frame');
      assert.ok(Math.abs(frame.width / frame.height - 3 / 4) < 0.01 && frame.x >= -1 && frame.x + frame.width <= 376 && frame.y > 100, `the frame is ${JSON.stringify(frame)}`);
      assert.equal(await c.page.getByTestId('chat-input').count(), 0, 'the walking controls give way to the camera');
      const stood = await c.pose();
      await c.page.touchscreen.tap(187, 420);
      await sleep(500);
      const still = await c.pose();
      assert.ok(Math.hypot(still.x - stood.x, still.z - stood.z) < 0.05, 'a tap while framing should not walk');
      for (const id of ['camera-close', 'camera-shutter', 'camera-wide']) {
        const box = await c.box(id);
        assert.ok(box.width >= 44 && box.height >= 44 && box.x >= 0 && box.x + box.width <= 375 && box.y + box.height <= 812, `${id} is ${JSON.stringify(box)}`);
      }
      await c.shot('18-photo-framing');
      // On its side: the frame is 4:3, and so is the picture taken through it. Then upright again.
      await c.page.getByTestId('camera-wide').tap();
      const lying = await c.box('camera-frame');
      assert.ok(Math.abs(lying.width / lying.height - 4 / 3) < 0.02 && lying.width <= 375, `the frame on its side is ${JSON.stringify(lying)}`);
      const wideView = await c.page.evaluate(() => window.__seoul.session.engine.photoView());
      assert.equal(wideView.wide, true);
      const wideShot = await c.page.evaluate((view) => {
        const shot = window.__seoul.session.engine.snapshot(view);
        return shot ? [shot.picture.width, shot.picture.height] : null;
      }, wideView);
      assert.deepEqual(wideShot, [1080, 810], 'the picture on its side is 1080 by 810');
      await c.shot('18-photo-wide');
      await c.page.getByTestId('camera-wide').tap();
      await sleep(300);

      // The shutter: three seconds for both, each on their own screen.
      await c.page.getByTestId('camera-shutter').tap();
      await c.page.locator('[data-testid="shutter"].mine').waitFor({ timeout: 2000 });
      await a.page.getByTestId('shutter').waitFor({ timeout: 2000 });
      assert.ok((await a.page.getByTestId('shutter').innerText()).includes(names.c), 'A should read whose picture it is');
      assert.equal(await c.page.getByTestId('camera-shutter').count(), 0, 'no second shutter during the countdown');
      await sleep(1700);
      await Promise.all([c.shot('18-photo-countdown'), a.shot('18-photo-countdown-near')]);
      await c.until((seen) => seen.sheet === 'photo', "C's picture to open", 8000);
      await c.still();
      // A stood looking west; the camera was east of them.
      const turned = await a.pose();
      assert.ok(turn(turned.r, Math.atan2(-7.5, -1.8)) < 0.4, `A should have turned to the camera (r ${turned.r.toFixed(2)})`);
      // C's own view is back, as it was.
      const after = await c.camera();
      assert.ok(turn(after.yaw, before.yaw) < 0.02 && Math.abs(after.distance - before.distance) < 0.01, 'the view from before the picture should come back');

      const mine = (await photoOf(c))!;
      assert.deepEqual({ mine: mine.mine, names: mine.names, place: mine.place, seen: mine.seen }, { mine: true, names: [names.a], place: 'sejong', seen: true });
      assert.deepEqual([mine.width, mine.height], [1080, 1656], 'the picture is 1080 wide, 3:4, with its strip under it');
      assert.ok(mine.colors > 60, `only ${mine.colors} colors in the picture`);
      writeFileSync(join(shots, '18-photo-picture.jpg'), Buffer.from(mine.jpeg, 'base64'));

      // Its sheet on a phone, and on a small one.
      for (const viewport of [{ width: 375, height: 812 }, { width: 320, height: 568 }]) {
        await c.page.setViewportSize(viewport);
        await sleep(350);
        await c.still();
        const boxes = await c.page.evaluate(() => {
          const read = (element: Element) => {
            const box = element.getBoundingClientRect();
            return { left: box.left, top: box.top, right: box.right, bottom: box.bottom, height: box.height };
          };
          const sheet = document.querySelector('[data-testid="sheet-photo"]')!;
          return {
            sheet: read(sheet),
            wide: sheet.scrollWidth > sheet.clientWidth + 1,
            picture: read(sheet.querySelector('[data-testid="photo-picture"]')!),
            buttons: [...sheet.querySelectorAll('[data-testid="photo-link"], [data-testid="photo-share"], [data-testid="photo-again"], [data-testid="sheet-close"]')].map(read),
            rest: sheet.querySelectorAll('input, [data-testid="photo-book"]').length,
          };
        });
        const at = `at ${viewport.width}x${viewport.height}`;
        assert.ok(!boxes.wide && boxes.sheet.left >= 0 && boxes.sheet.right <= viewport.width + 1 && boxes.sheet.top >= 0, `the picture's sheet does not fit ${at}`);
        assert.ok(boxes.picture.height > 150 && boxes.picture.left >= 0 && boxes.picture.right <= viewport.width, `the picture is ${JSON.stringify(boxes.picture)} ${at}`);
        assert.equal(boxes.buttons.length, 4);
        assert.equal(boxes.rest, 0, 'the sheet is the picture and its three buttons, nothing else');
        for (const box of boxes.buttons) assert.ok(box.height >= 40 && box.left >= 0 && box.right <= viewport.width + 1, `a button is ${JSON.stringify(box)} ${at}`);
        if (viewport.width === 375) await c.shot('18-photo-sheet');
      }
      await c.page.setViewportSize({ width: 375, height: 812 });
      await sleep(300);

      // Saving: where the browser has no share sheet for files, the picture comes down as a file.
      await c.page.evaluate(() => Object.defineProperty(navigator, 'canShare', { value: () => false, configurable: true }));
      const [download] = await Promise.all([c.page.waitForEvent('download', { timeout: 5000 }), c.page.getByTestId('photo-share').tap()]);
      assert.match(download.suggestedFilename(), /^hash-seoul-\d{8}-\d{6}\.jpg$/);
      await toastOf(c, en['photo.saved']);

      // As a link: the picture goes up once, and its page shows it to whoever opens the link, with the way in.
      const link = await copiedLink(c, () => c.page.getByTestId('photo-link').tap());
      assert.match(link, new RegExp(`^${WORLD.replace('127.0.0.1', 'localhost')}/p/[a-z0-9]{12}\\?c=[A-Za-z0-9_-]+&i=\\d+&x=-?[\\d.]+&z=-?[\\d.]+$`));
      await toastOf(c, en['share.copied']);
      const shared = await (await fetch(link)).text();
      const image = /property="og:image" content="([^"]+)"/.exec(shared)?.[1] ?? '';
      assert.match(image, /\/photo\/[a-z0-9]{12}\.jpg$/);
      const picture = await fetch(image);
      assert.equal(picture.headers.get('content-type'), 'image/jpeg');
      assert.ok((await picture.arrayBuffer()).byteLength > 20_000, 'the picture behind the link is too small to be one');
      assert.equal(await copiedLink(c, () => c.page.getByTestId('photo-link').tap()), link, 'the same picture went up twice');

      // A was in it: a chip says so, and their own copy opens from it.
      const chip = a.page.getByTestId('photo-chip');
      await chip.waitFor({ timeout: 3000 });
      assert.ok((await chip.innerText()).includes(names.c));
      await chip.tap();
      await a.until((seen) => seen.sheet === 'photo', "A's copy to open");
      const theirs = (await photoOf(a))!;
      assert.deepEqual({ mine: theirs.mine, by: theirs.by, names: theirs.names, place: theirs.place }, { mine: false, by: names.c, names: [names.c], place: 'sejong' });
      assert.deepEqual([theirs.width, theirs.height], [1080, 1656]);
      assert.ok(theirs.colors > 60, `only ${theirs.colors} colors in A's copy`);
      writeFileSync(join(shots, '18-photo-picture-near.jpg'), Buffer.from(theirs.jpeg, 'base64'));
      assert.equal(await chip.count(), 0, 'the chip goes once the picture was looked at');
      await a.page.getByTestId('sheet-close').tap();
    } finally {
      await c.close();
    }
  }, [a]);

  await check('the royal guard changes at the gate at 10:00 and keeps the watch till 16:30 (not on Tuesdays)', async () => {
    type Guards = { watch: boolean; ceremony: number | null; shown: number };
    const guards = () => a.page.evaluate(() => window.__seoul.session.engine.skyNow().guards as Guards);
    const tuesday = new Date(Date.now() + 9 * 3600_000).getUTCDay() === 2;
    await a.goto('/?time=10:05&weather=clear&auto=1');
    await a.until((seen) => seen.phase === 'world', 'entering at 10:05', 20_000);
    await sleep(800);
    let now = await guards();
    if (tuesday) {
      assert.equal(now.shown, 0, 'the palace and its guard rest on Tuesdays');
      return;
    }
    assert.ok(now.ceremony !== null && Math.abs(now.ceremony - 300) < 15, `ceremony second ${now.ceremony}`);
    assert.equal(now.shown, 19, 'both guards are out on the forecourt');
    await a.place(6, 58, 0);
    await a.lookAt({ x: 0, z: 24 });
    await a.shot('16-guards-ceremony');
    await a.goto('/?time=12:00&weather=clear&auto=1');
    await a.until((seen) => seen.phase === 'world', 'entering at noon', 20_000);
    await sleep(800);
    now = await guards();
    assert.equal(now.ceremony, null);
    assert.equal(now.shown, 4, 'four guards keep the watch between changes');
    await a.goto('/?time=18:00&weather=clear&auto=1');
    await a.until((seen) => seen.phase === 'world', 'entering at 18:00', 20_000);
    await sleep(800);
    assert.equal((await guards()).shown, 0, 'the gate is closed in the evening');
  }, [a]);

  await check('a giving berry takes one heart a day, and everybody sees the count go up', async () => {
    type Hearts = { n: number; given: boolean } | null;
    const hearts = (visitor: Visitor) => visitor.page.evaluate(() => window.__seoul.store.get().hearts as Hearts);
    await a.goto('/?time=12:10&weather=clear&season=xmas&auto=1');
    await a.until((seen) => seen.phase === 'world', 'A entering', 20_000);
    await b.goto('/?auto=1');
    await b.until((seen) => seen.phase === 'world', 'B entering', 20_000);
    await a.page.waitForFunction(() => window.__seoul.store.get().hearts !== null, undefined, { timeout: 5000 });
    const before = (await hearts(a))!;
    assert.equal(before.given, false, 'a fresh visitor has not added a heart yet');
    // Up to the berry by the Christmas market.
    await a.place(14, 421, 0);
    await a.lookAt({ x: 14, z: 418 });
    const chip = a.page.getByTestId('give-chip');
    await chip.waitFor({ timeout: 4000 });
    await a.shot('17-give-berry');
    await chip.tap();
    await a.page.getByTestId('sheet-give').waitFor();
    await a.still();
    await a.shot('17-give-sheet');
    await a.page.getByTestId('give-add').tap();
    await a.page.getByTestId('give-done').waitFor({ timeout: 4000 });
    const heartLink = await copiedLink(a, () => a.page.getByTestId('give-share').tap());
    assert.ok(heartLink.includes('/h?n='), `the heart's link is ${heartLink}`);
    assert.ok((await (await fetch(heartLink)).text()).includes('the Giving Berry at Gwanghwamun'), "the heart's page does not say what it is");
    assert.match(await a.page.getByTestId('give-count').innerText(), new RegExp(String(before.n + 1)));
    assert.equal(await a.page.getByTestId('give-pay').isDisabled(), true, 'payments are not open yet');
    await b.page.waitForFunction((n) => window.__seoul.store.get().hearts?.n === n, before.n + 1, { timeout: 4000 });
    // Once a day: asking again changes nothing.
    await a.page.evaluate(() => window.__seoul.session.giveHeart());
    await a.page.evaluate(() => (window.__seoul.session as unknown as { client: { send: (message: unknown) => void } }).client.send({ t: 'heart' }));
    await sleep(600);
    assert.equal((await hearts(b))!.n, before.n + 1, 'a second heart the same day is not counted');
    await a.page.getByTestId('sheet-close').tap();
  }, [a, b]);

  await check("the world server hands everybody Seoul's weather", async () => {
    await a.goto(`/?server=${encodeURIComponent(`ws://localhost:${PORTS.botWorld}`)}&auto=1`);
    await a.until((seen) => seen.phase === 'world', 'entering the world that reports snow', 20_000);
    await a.page.waitForFunction(() => window.__seoul.session.engine.skyNow().weather.kind === 'snow', undefined, { timeout: 5000 });
  }, [a]);

  await check('the busking stage at the square\'s north tip: a band\'s stage under a large screen, the video playing up on that screen, and the whole north end as one place', async () => {
    // YouTube's player is not loaded here: a stand-in page.
    await a.page.route('**://www.youtube-nocookie.com/**', (route) => route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>video</title><body style="margin:0;background:#1d4ed8;color:#fff;font:700 40px sans-serif;display:grid;place-items:center;height:100vh">VIDEO</body>' }));
    await a.goto('/?auto=1');
    await a.until((seen) => seen.phase === 'world', 'entering', 20_000);
    await a.page.evaluate(() => window.__seoul.session.engine.teleport(1, 150, Math.PI));
    await a.page.waitForFunction(() => window.__seoul.store.get().spot === 'busking', undefined, { timeout: 5000 });
    assert.equal(await a.page.getByTestId('spot-chip').count(), 0, 'nobody sits before the stage');
    await a.lookAt({ x: 11, z: 105 });
    await a.still();
    await a.shot('20-busking-far');
    await a.page.evaluate(() => window.__seoul.session.engine.teleport(11, 124, Math.PI));
    await a.lookAt({ x: 11, z: 105 });
    await a.still();
    // Nobody has put anything on: the stage's own K-pop plays, up on the stage's screen, and nothing comes up before the eyes.
    const playing = await a.page.evaluate(() => window.__seoul.store.get().screen);
    assert.ok(playing && playing.by === '' && playing.title, `the stage's playlist is on: ${JSON.stringify(playing)}`);
    await a.page.getByTestId('screen-video').waitFor({ timeout: 5000 });
    assert.equal(await a.page.getByTestId('stage-screen').count(), 0, 'no list is up until asked for');
    const onScreen = async () => {
      const corners = await a.page.evaluate(() => {
        const { engine } = window.__seoul.session;
        const Vector = engine.camera.position.constructor as new (x: number, y: number, z: number) => { project(camera: unknown): { x: number; y: number } };
        return [[6.2, 8.1], [15.8, 8.1], [15.8, 2.7], [6.2, 2.7]].map(([x, y]) => {
          const point = new Vector(x, y, 105.23).project(engine.camera);
          return { x: ((point.x + 1) / 2) * innerWidth, y: ((1 - point.y) / 2) * innerHeight };
        });
      });
      const xs = corners.map((point) => point.x);
      const ys = corners.map((point) => point.y);
      const box = await a.box('screen-video');
      const near = (one: number, two: number) => Math.abs(one - two) < 6;
      assert.ok(near(box.x, Math.min(...xs)) && near(box.x + box.width, Math.max(...xs)) && near(box.y, Math.min(...ys)) && near(box.y + box.height, Math.max(...ys)), `the video covers the stage's screen: ${JSON.stringify({ box, corners })}`);
    };
    await onScreen();
    await sleep(1500);
    assert.equal(await a.page.evaluate(() => window.__seoul.session.music.playing), null, 'the carols are silent while the screen plays');
    await a.shot('20-busking');
    // The video stays on the screen as the view turns.
    await a.lookAt({ x: 4, z: 105 });
    await a.still();
    await onScreen();
    await a.lookAt({ x: 11, z: 105 });
    await a.still();
    // The chip brings up the list: a pick goes on for everybody, on the screen, and the list goes away.
    await a.page.getByTestId('screen-open').tap();
    await a.page.getByTestId('stage-screen').waitFor({ timeout: 3000 });
    const playlist = (COPY_TABLES as Record<string, Record<string, string>>)[await a.page.evaluate(() => window.__seoul.store.get().profile.lang)]?.['screen.playlist'] ?? ko['screen.playlist'];
    assert.ok((await a.page.getByTestId('screen-now').innerText()).includes(playlist));
    assert.ok((await a.page.getByTestId('screen-item').count()) >= 100, 'a hundred popular K-pop videos to pick from');
    await sleep(800);
    await a.shot('20-busking-screen');
    const item = a.page.getByTestId('screen-item').nth(3);
    const pick = await item.getAttribute('data-video');
    await item.tap();
    await a.page.waitForFunction((id) => window.__seoul.store.get().screen?.video === id, pick, { timeout: 5000 });
    await a.page.getByTestId('stage-screen').waitFor({ state: 'detached', timeout: 3000 });
    await a.page.waitForFunction((id) => document.querySelector('[data-testid="screen-video"]')?.getAttribute('src')?.includes(`/embed/${id}?`), pick, { timeout: 5000 });
    await onScreen();
    // The stage takes one video at a time (not one link after another within 3 s).
    await sleep(3000);
    // A word is looked for on YouTube (a stand-in here): what is not a video to watch (a stream) is left out.
    await a.page.getByTestId('screen-open').tap();
    await a.page.getByTestId('screen-link').fill('twice');
    await a.page.getByTestId('screen-play').tap();
    await a.page.waitForFunction(() => window.__seoul.store.get().screenFound?.items?.length === 2, undefined, { timeout: 8000 });
    await a.page.getByTestId('screen-popular').waitFor({ timeout: 2000 });
    await sleep(2500);
    await a.shot('20-busking-search');
    await a.page.locator('[data-testid="screen-item"][data-video="dQw4w9WgXcQ"]').tap();
    await a.page.waitForFunction(() => window.__seoul.store.get().screen?.video === 'dQw4w9WgXcQ', undefined, { timeout: 5000 });
    await a.page.getByTestId('screen-open').tap();
    assert.ok((await a.page.getByTestId('screen-now').innerText()).includes('twice — the first'), 'the search result keeps its title');
    // Nothing found says so; back to the popular list.
    await a.page.getByTestId('screen-link').fill('nothing');
    await a.page.getByTestId('screen-play').tap();
    await a.page.waitForFunction(() => window.__seoul.store.get().screenFound?.items?.length === 0, undefined, { timeout: 8000 });
    assert.ok((await a.page.getByTestId('screen-list').innerText()).includes((COPY_TABLES as Record<string, Record<string, string>>)[await a.page.evaluate(() => window.__seoul.store.get().profile.lang)]?.['screen.none'] ?? ko['screen.none']));
    await a.page.getByTestId('screen-popular').tap();
    assert.ok((await a.page.getByTestId('screen-item').count()) >= 100);
    // Closed, the chip is there again; whoever walks in later finds the video on, and outside the zone nothing plays.
    await a.page.getByTestId('screen-shut').tap();
    await a.page.getByTestId('screen-open').waitFor({ timeout: 3000 });
    await a.goto('/?auto=1');
    await a.until((seen) => seen.phase === 'world', 'entering again', 20_000);
    await a.page.waitForFunction(() => window.__seoul.store.get().screen?.video === 'dQw4w9WgXcQ', undefined, { timeout: 5000 });
    assert.equal(await a.page.getByTestId('stage-screen').count(), 0, 'the list shows only in its zone');
    assert.equal(await a.page.getByTestId('screen-open').count(), 0);
    assert.equal(await a.page.getByTestId('screen-video').count(), 0, 'the video plays only in its zone');
  }, [a]);

  await check('the palace keeps hours: shut from 19:00 to 07:00 with doors in the gate, a board before it says so, and the light show on its gate all the while', async () => {
    const doors = () => a.page.evaluate(() => window.__seoul.session.engine.scene.getObjectByName('palace-doors')?.visible ?? null);
    const show = () => a.page.evaluate(() => {
      const scene = window.__seoul.session.engine.scene;
      return !!scene.getObjectByName('palace-light-show')?.visible && !!scene.getObjectByName('projection-gwanghwamun')?.visible;
    });
    await a.goto('/?auto=1&palace=hours&time=23:30');
    await a.until((seen) => seen.phase === 'world', 'entering at night', 20_000);
    await a.page.waitForFunction(() => window.__seoul.session.engine.scene.getObjectByName('palace-doors')?.visible === true, undefined, { timeout: 8000 });
    // Nobody walks in, and whoever is inside is seen out before the gate.
    await a.page.evaluate(() => window.__seoul.session.engine.walkTo(0, -30));
    await sleep(600);
    assert.ok((await a.pose()).z > 300, 'no way into the shut palace');
    await a.page.evaluate(() => window.__seoul.session.engine.teleport(0, -30, 0));
    await sleep(800);
    assert.ok((await a.pose()).z > 7, 'seen out before the gate');
    await a.page.evaluate(() => window.__seoul.session.engine.teleport(4, 68, Math.PI));
    await a.lookAt({ x: 4, z: 0 });
    await a.still();
    assert.equal(await show(), true, 'no light show on the shut gate at 23:30');
    await a.shot('21-palace-shut');
    // By day the doors are away and the way in is open.
    await a.goto('/?auto=1&palace=hours&time=12:00');
    await a.until((seen) => seen.phase === 'world', 'entering by day', 20_000);
    await sleep(1500);
    assert.equal(await doors(), false);
    await a.page.evaluate(() => window.__seoul.session.engine.teleport(0, -30, 0));
    await sleep(1500);
    assert.ok((await a.pose()).z < 0, 'inside the open palace');
    await a.page.evaluate(() => window.__seoul.session.engine.teleport(4, 68, Math.PI));
    await a.lookAt({ x: 4, z: 0 });
    await a.still();
    assert.equal(await show(), false, 'a light show by day');
    await a.shot('21-palace-open');
  }, [a]);

  console.log('\nThe demo visitors');
  await check('an AI passer-by says hello in a few words to whoever walks up, answers when spoken to, and is marked AI', async () => {
    await a.goto(`/?server=${encodeURIComponent(`ws://localhost:${PORTS.botWorld}`)}&auto=1`);
    const seen = await a.until((state) => state.phase === 'world', 'entering the world with demo visitors', 20_000);
    // The count in the corner is of people: the demo visitors are in the world, not in it.
    assert.equal(seen.people, 1, 'the demo visitors should not count as people online');
    const everybody = (await debug(PORTS.botWorld)).instances[0].players;
    assert.equal(everybody.length, 7, 'six demo visitors and the guest');
    const bots = everybody.filter((player) => player.name !== seen.profile.name);
    const bot = bots.find((player) => player.name === 'Emma') ?? bots[0];
    await a.page.evaluate(([x, z]) => {
      const engine = window.__seoul.session.engine;
      for (const [dx, dz] of [[2, 2], [-2, 2], [2, -2], [-2, -2], [3, 0], [0, 3]]) {
        if (engine.canStand(x + dx, z + dz)) return engine.teleport(x + dx, z + dz, 0);
      }
    }, [bot.x, bot.z] as const);
    // A few words, in the visitor's own language (nothing to translate), from somebody marked as an AI.
    const greeted = await a.until((state) => state.lines.some((line) => !line.mine), 'a greeting', 15_000);
    const hello = greeted.lines.find((line) => !line.mine)!;
    assert.ok([...hello.text].length <= 16 && /[가-힣ㅎㅇ]/.test(hello.text), `the greeting should be a few Korean words: "${hello.text}"`);
    assert.ok(await a.page.locator('.tag-ai:not([hidden])').count() >= 1, 'an AI passer-by should be marked AI beside the name');
    assert.equal(greeted.talk, null, 'demo visitors do not start voice talks');
    assert.equal(greeted.ai.usedSec, 0, 'what a demo visitor says must not use the allowance');
    // Spoken to, one of them answers (a stock line here: no Anthropic key), briefly.
    await a.page.evaluate(() => window.__seoul.session.sendChat('안녕 어디서 왔어?'));
    const answered = await a.until((state) => state.lines.filter((line) => !line.mine).length >= 2, 'an answer from the passer-by', 8000);
    const answer = answered.lines.filter((line) => !line.mine).at(-1)!;
    assert.ok([...answer.text].length <= 20, `the answer should be short: "${answer.text}"`);
    await sleep(600);
    await a.shot('14-bot-greeting');
  }, [a]);

  await check('a Boong-Uh-Pang from hand to hand: a bite, all of it and a thank-you reach the giver, an AI passer-by takes one too, and both logs keep them', async () => {
    const bots = `/?server=${encodeURIComponent(`ws://localhost:${PORTS.botWorld}`)}&auto=1`;
    await b.goto(bots);
    await b.until((state) => state.phase === 'world', 'B entering the world with demo visitors', 20_000);
    // A bakes one at the stall and gives it to B.
    await a.page.evaluate(() => window.__seoul.session.engine.teleport(-10, 406, 0));
    await b.page.evaluate(() => window.__seoul.session.engine.teleport(-8, 410, 0));
    const bake = async () => {
      await a.page.evaluate(() => window.__seoul.session.openSheet('bread'));
      await a.page.getByTestId('sheet-bread').locator('.button.primary').first().tap();
      await a.page.getByTestId('gift-share').waitFor({ timeout: 5000 });
      await a.page.getByTestId('gift-share').tap();
    };
    await bake();
    const human = await b.page.evaluate(() => window.__seoul.store.get().me!.id);
    // The AI passers-by are offered too, marked AI.
    await a.page.getByTestId(`gift-${human}`).waitFor({ timeout: 3000 });
    assert.ok((await a.page.getByTestId('sheet-bread').locator('.tag-ai').count()) >= 1, 'no AI passer-by to give to');
    await a.shot('22-pastry-people');
    await a.page.getByTestId(`gift-${human}`).tap();
    await a.page.waitForFunction(() => window.__seoul.store.get().delivery === 'sent', undefined, { timeout: 5000 });
    await a.page.getByTestId('sheet-close').tap();
    await b.page.getByTestId('gift-open').tap();
    await b.page.getByTestId('bread-eat').tap();
    await a.page.waitForFunction((word) => window.__seoul.store.get().toast?.text.includes(word) ?? false, '한 입', { timeout: 5000 });
    await b.page.getByTestId('bread-eat').tap();
    await a.page.waitForFunction((word) => window.__seoul.store.get().toast?.text.includes(word) ?? false, '다 먹었어요', { timeout: 5000 });
    await b.page.getByTestId('bread-thanks').tap();
    await a.page.waitForFunction((word) => window.__seoul.store.get().toast?.text.includes(word) ?? false, '고맙대요', { timeout: 5000 });
    await a.shot('22-pastry-thanks');
    await b.page.getByTestId('sheet-close').tap();
    // And one for the nearest AI passer-by, who eats it and says thanks to the giver.
    await sleep(1800);
    await bake();
    const ai = await a.page.evaluate(() => (window.__seoul.session.giftable() as Array<{ id: number; name: string; ai: boolean }>).find((person) => person.ai)!);
    await a.page.getByTestId(`gift-${ai.id}`).tap();
    await a.page.waitForFunction(() => window.__seoul.store.get().delivery === 'sent', undefined, { timeout: 5000 });
    await a.page.getByTestId('sheet-close').tap();
    await a.until((state) => state.lines.some((line) => !line.mine && /붕어빵|고마워/.test(line.text)), 'the AI passer-by\'s thanks', 10_000);
    await sleep(6000);
    // The giver's log: both, with what became of them; the one who got it has it too.
    await a.menu('open-pastries');
    await a.page.getByTestId('pastry-row').first().waitFor({ timeout: 5000 });
    const rows = await a.page.getByTestId('pastry-row').evaluateAll((items) => items.map((item) => ({ sent: (item as HTMLElement).dataset.sent, reply: (item as HTMLElement).dataset.reply, text: (item as HTMLElement).innerText })));
    assert.deepEqual(rows.slice(0, 2).map((row) => [row.sent, row.reply]), [['1', 'thanks'], ['1', 'thanks']], `the log reads ${JSON.stringify(rows)}`);
    assert.ok(rows[0].text.includes(ai.name) && rows[0].text.includes('AI'), `the AI's row reads ${rows[0].text}`);
    await a.still();
    await a.shot('22-pastry-log');
    await a.page.getByTestId('sheet-close').tap();
    await b.menu('open-pastries');
    await b.page.getByTestId('pastry-row').first().waitFor({ timeout: 5000 });
    assert.equal(await b.page.getByTestId('pastry-row').first().getAttribute('data-sent'), '0');
    await b.page.getByTestId('sheet-close').tap();
  }, [a, b]);

  await check("the day's question can be closed, and stays closed for the day", async () => {
    // A was asked it in an earlier visit and never answered the card: here it is again, next to somebody new
    // (up for a few seconds at a time: bring it back for the check).
    await a.page.evaluate(() => window.__seoul.store.set({ dailyDone: false }));
    await a.page.getByTestId('daily').waitFor({ timeout: 3000 });
    await a.page.getByTestId('daily-close').tap();
    await a.until((seen) => seen.dailyDone, 'the card to close');
    assert.equal(await a.page.getByTestId('daily').count(), 0);
    assert.equal(await a.page.evaluate(() => localStorage.getItem('hash-seoul:daily')), String(seoulDay()));
  }, [a]);

  await check("the day's question is up for a few seconds, then goes by itself for this visit", async () => {
    await a.page.evaluate(() => { localStorage.removeItem('hash-seoul:daily'); window.__seoul.store.set({ dailyDone: false }); });
    await a.page.getByTestId('daily').waitFor({ timeout: 3000 });
    await a.page.getByTestId('daily').waitFor({ state: 'detached', timeout: 8000 });
    assert.equal((await a.seen()).dailyDone, true);
    // Unasked: it is not put away for the day.
    assert.equal(await a.page.evaluate(() => localStorage.getItem('hash-seoul:daily')), null);
  }, [a]);

  console.log('\nOther screens');
  await check('a fish pastry sent as a link: its page previews it for a messenger, and whoever opens it walks in with the pastry in hand', async () => {
    const page = await (await fetch(`${WORLD}/b?f=c&n=Emma`)).text();
    assert.ok(page.includes('Emma sent you a warm custard Boong-Uh-Pang'), 'the page does not name the sender and the filling');
    assert.match(page, /property="og:image" content="[^"]+\/og-boong-uh-pang-custard\.jpg"/);
    assert.equal((await fetch(`${BASE}/og-boong-uh-pang-custard.jpg`)).status, 200, 'the preview picture is not served');
    await a.goto('/?auto=1&gift=c&from=Emma');
    await a.until((seen) => seen.phase === 'world' && seen.sheet === 'gift', 'the pastry to be in hand after walking in', 25_000);
    assert.ok((await a.page.getByTestId('sheet-bread').innerText()).includes('Emma'));
    assert.ok(!(await a.page.evaluate(() => location.search)).includes('gift'), 'the gift stayed in the address');
    await a.still();
    await a.shot('19-pastry-link');
    await a.page.getByTestId('sheet-close').tap();
    await a.until((seen) => seen.sheet === null, 'the sheet to close');
  }, [a]);

  await check('landscape and a small phone keep every control on screen and apart', async () => {
    for (const viewport of [{ width: 320, height: 568 }, { width: 812, height: 375 }, { width: 430, height: 932 }]) {
      await a.page.setViewportSize(viewport);
      await sleep(500);
      const boxes = await a.page.evaluate(() => {
        const read = (selector: string) => {
          const element = document.querySelector(selector);
          if (!element) return null;
          const box = element.getBoundingClientRect();
          return { left: box.left, top: box.top, right: box.right, bottom: box.bottom };
        };
        return {
          top: read('.top'),
          // The ends of the top bar: the first to be pushed off a narrow screen.
          leave: read('[data-testid="open-menu"]'),
          sound: read('[data-testid="toggle-sound"]'),
          settings: read('[data-testid="open-settings"]'),
          stick: read('[data-testid="joystick"]'),
          emote: read('[data-testid="emote-toggle"]'),
          chat: read('.chatbar'),
          input: read('[data-testid="chat-input"]'),
        };
      });
      for (const [name, box] of Object.entries(boxes)) {
        assert.ok(box, `${name} is missing at ${viewport.width}x${viewport.height}`);
        assert.ok(box.left >= -1 && box.top >= -1 && box.right <= viewport.width + 1 && box.bottom <= viewport.height + 1, `${name} sticks out at ${viewport.width}x${viewport.height}: ${JSON.stringify(box)}`);
      }
      const overlap = (first: NonNullable<typeof boxes.top>, second: NonNullable<typeof boxes.top>) => first.left < second.right && second.left < first.right && first.top < second.bottom && second.top < first.bottom;
      assert.ok(!overlap(boxes.stick!, boxes.chat!), `the joystick covers the message box at ${viewport.width}x${viewport.height}`);
      assert.ok(!overlap(boxes.stick!, boxes.emote!), `the joystick covers the gesture button at ${viewport.width}x${viewport.height}`);
      assert.ok(!overlap(boxes.top!, boxes.stick!), `the top bar covers the joystick at ${viewport.width}x${viewport.height}`);
      assert.ok(boxes.input!.right - boxes.input!.left >= 120, `the message box is only ${Math.round(boxes.input!.right - boxes.input!.left)} px wide at ${viewport.width}x${viewport.height}`);
      await a.shot(`15-${viewport.width}x${viewport.height}`);
    }
    await a.page.setViewportSize({ width: 375, height: 812 });
  }, [a]);

  await check('every language of the interface fits its buttons', async () => {
    await a.goto('/');
    await a.page.locator('.entry').waitFor();
    await a.still(); // the card slides in
    for (const lang of ['ko', 'en', 'ja', 'zh-CN', 'zh-TW', 'de', 'vi', 'ar']) {
      await a.page.evaluate((lang) => window.__seoul.session.setProfile({ lang }), lang);
      await sleep(150);
      await a.still();
      const clipped = await a.page.evaluate(() => {
        const bad: string[] = [];
        for (const element of document.querySelectorAll<HTMLElement>('.entry .button, .entry h1, .entry .field > span')) {
          if (element.scrollWidth > element.clientWidth + 1) bad.push(`${element.className}: "${element.textContent?.trim()}"`);
        }
        return bad;
      });
      assert.deepEqual(clipped, [], `text is cut off in ${lang}`);
      const enterBox = await a.box('enter-nomic');
      const viewportHeight = await a.page.evaluate(() => innerHeight);
      assert.ok(enterBox.y + enterBox.height <= viewportHeight + 0.5, `the second enter button is below the fold in ${lang}: ${JSON.stringify(enterBox)} in a ${viewportHeight}px tall screen`);
      if (lang === 'en' || lang === 'ja') await a.shot(`16-entry-${lang}`);
    }
  }, [a]);
}

async function voiceChecks(): Promise<void> {
  const korean = speechFile('speech-ko', 'Flo (Korean (South Korea))', '안녕하세요. 저는 서울에 살고 있어요. 오늘 날씨가 정말 좋네요. 같이 경복궁을 걸어 볼까요?')
    ?? speechFile('speech-ko', 'Yuna', '안녕하세요. 저는 서울에 살고 있어요. 오늘 날씨가 정말 좋네요. 같이 경복궁을 걸어 볼까요?');
  const english = speechFile('speech-en', 'Samantha', 'Hello there. This is my first time in Seoul. The palace is really beautiful today.');
  assert.ok(korean && english, 'could not make the spoken recordings (macOS `say`)');

  const a = await Visitor.open('A', { micFile: korean });
  const b = await Visitor.open('B', { micFile: english });

  console.log('\nVoice talk with live interpretation (real LiveKit, HashChat and interpreter)');
  await a.goto('/');
  await b.goto('/');
  const entered = await check('both enter with the microphone on', async () => {
    await a.enter('하늘', 'ko', true);
    await b.enter('Emma', 'en', true);
    const seen = await a.seen();
    assert.equal(seen.voiceOffered, true, 'the world server says voice is not available');
    assert.equal(seen.micOn, true);
    assert.equal(seen.ai.limitSec, AI_LIMIT_SEC);
    await a.box('toggle-mic');
  }, [a, b]);
  if (!entered) return;

  await check('walking up to each other connects a voice talk, interpreted', async () => {
    await a.place(MEET.x, MEET.z, 0);
    await b.place(MEET.x + 3, MEET.z, 0);
    const seenA = await a.until((seen) => seen.voice === 'on', 'A in the voice room', 25_000);
    const seenB = await b.until((seen) => seen.voice === 'on', 'B in the voice room', 25_000);
    assert.equal(seenA.talk?.room, seenB.talk?.room);
    assert.ok(seenA.talk?.room.startsWith('voice-seoul-0-'));
    assert.equal(seenA.interpreting, true);
    assert.equal(seenB.interpreting, true);
    const world = await debug();
    assert.deepEqual(world.instances[0].players.map((player) => [player.voice, player.interpret]), [['joined', true], ['joined', true]]);
    assert.ok((await a.page.getByTestId('interpret-badge').innerText()).includes(ko['talk.interpretOn']));
    await a.shot('v1-talk');
  }, [a, b]);

  await check("each hears the other's microphone", async () => {
    for (const visitor of [a, b]) {
      await visitor.page.waitForFunction(() => document.querySelectorAll('audio[data-seoul-voice]').length === 1, undefined, { timeout: 15_000 });
      const live = await visitor.page.evaluate(() => {
        const element = document.querySelector<HTMLAudioElement>('audio[data-seoul-voice]')!;
        const track = (element.srcObject as MediaStream | null)?.getAudioTracks()[0];
        return { state: track?.readyState, muted: track?.muted, from: element.dataset.seoulVoice };
      });
      assert.equal(live.state, 'live', `${visitor.label}: the other's audio track is ${live.state}`);
      assert.ok(!live.from?.startsWith('interpreter-'), 'subscribed to the interpreter instead of a person');
    }
  }, [a, b]);

  await check('speech turns into captions, translated into the listener\'s language', async () => {
    // A speaks Korean (the recording); B reads English. A whole sentence, not
    // the "어." the recogniser sometimes hears before the recording starts.
    const sentence = (line: { via?: string; mine?: boolean; translated?: string | null; text: string }) =>
      line.via === 'voice' && !line.mine && !!line.translated && [...line.text].length >= 8;
    const seenB = await b.until((seen) => seen.lines.some(sentence), 'a translated caption on B\'s screen', 60_000);
    const caption = seenB.lines.find(sentence)!;
    console.log(`        A said: "${caption.text}"  ->  B read: "${caption.translated}"`);
    assert.equal(caption.name, '하늘');
    assert.ok(/[가-힣]/.test(caption.text), `the caption is not Korean: "${caption.text}"`);
    assert.ok(/[A-Za-z]{3,}/.test(caption.translated!) && !/[가-힣]/.test(caption.translated!), `the translation is not English: "${caption.translated}"`);
    const seenA = await a.until((seen) => seen.lines.some(sentence), 'a translated caption on A\'s screen', 60_000);
    const back = seenA.lines.find(sentence)!;
    console.log(`        B said: "${back.text}"  ->  A read: "${back.translated}"`);
    assert.ok(/[가-힣]/.test(back.translated!), `the translation is not Korean: "${back.translated}"`);
    // Your own words show as you said them.
    assert.ok(seenA.lines.some((line) => line.via === 'voice' && line.mine && /[가-힣]/.test(line.text)), 'A does not see their own words');
    await b.shot('v2-captions-en');
    await a.shot('v2-captions-ko');
  }, [a, b]);

  await check('the microphone button mutes and unmutes', async () => {
    await a.page.getByTestId('toggle-mic').tap();
    await a.until((seen) => !seen.micOn, 'the microphone to switch off');
    await sleep(600);
    assert.equal(await a.page.evaluate(() => window.__seoul.session.voice.room.localParticipant.isMicrophoneEnabled), false);
    await a.page.getByTestId('toggle-mic').tap();
    await a.until((seen) => seen.micOn, 'the microphone to switch on');
    await sleep(600);
    assert.equal(await a.page.evaluate(() => window.__seoul.session.voice.room.localParticipant.isMicrophoneEnabled), true);
  }, [a]);

  await check('the free minutes run down during the talk, then the sign-in sheet comes and interpretation stops', async () => {
    const seen = await a.seen();
    assert.ok(seen.ai.usedSec > 0, 'no time was counted during the talk');
    const gated = await a.until((state) => state.sheet === 'gate', 'the sign-in sheet', (AI_LIMIT_SEC + 20) * 1000);
    assert.equal(gated.ai.exhausted, true);
    await a.shot('v3-gate');
    await a.page.getByTestId('gate-later').tap();
    await a.until((state) => state.sheet === null && !state.interpreting, 'interpretation to be off');
    await b.until((state) => state.ai.exhausted, 'B to run out too', 20_000);
    // They still hear each other: the voice talk is HashChat's free part.
    const after = await a.seen();
    assert.equal(after.voice, 'on');
    assert.ok((await a.page.getByTestId('interpret-badge').innerText()).includes(ko['talk.interpretOff']));
    const world = await debug();
    assert.deepEqual(world.instances[0].players.map((player) => player.interpret), [false, false]);
    // No new captions arrive.
    const count = after.lines.length;
    await sleep(12_000);
    assert.equal((await a.seen()).lines.length, count, 'captions kept coming after the allowance ran out');
  }, [a, b]);

  await check('walking away ends the voice talk', async () => {
    if ((await b.seen()).sheet) await b.page.getByTestId('gate-later').tap();
    await b.place(MEET.x + 30, MEET.z, 0);
    await a.until((seen) => seen.talk === null && seen.voice === 'off', 'A to leave the room', 10_000);
    await b.until((seen) => seen.talk === null && seen.voice === 'off', 'B to leave the room', 10_000);
    assert.equal(await a.page.locator('audio[data-seoul-voice]').count(), 0);
    assert.equal((await debug()).instances[0].talks.length, 0);
  }, [a, b]);
}

// ------------------------------------------------------------------ run

async function main(): Promise<void> {
  rmSync(out, { recursive: true, force: true });
  mkdirSync(shots, { recursive: true });
  mkdirSync(logs, { recursive: true });
  const taken: number[] = [];
  for (const port of VOICE ? [PORTS.web, PORTS.world, PORTS.backend, PORTS.agent, PORTS.livekit] : [PORTS.web, PORTS.world, PORTS.botWorld, PORTS.backend]) {
    if (await portBusy(port)) taken.push(port);
  }
  if (taken.length) throw new Error(`port(s) ${taken.join(', ')} are in use (an earlier QA run still going?)`);
  if (VOICE && !existsSync(join(root, '..', 'mingle-app', 'node_modules'))) throw new Error('mingle-app has no node_modules: the voice run needs the HashChat backend');

  const startedAt = Date.now();
  if (VOICE) await startVoiceStack();
  else await startCoreStack();
  console.log(`[qa] servers up in ${((Date.now() - startedAt) / 1000).toFixed(1)} s; running ${VOICE ? 'voice' : 'core'} checks at 375 x 812`);

  if (VOICE) await voiceChecks();
  else await coreChecks();

  await check('nothing was logged as an error in any page', async () => {
    settleWebglErrors();
    assert.deepEqual(problems, []);
  });

  const failed = results.filter((result) => !result.ok);
  const lines = [
    `# Hash Seoul QA (${VOICE ? 'voice, real stack' : 'core'})`,
    '',
    `${results.length - failed.length} of ${results.length} checks passed in ${((Date.now() - startedAt) / 1000).toFixed(0)} s. Screenshots: qa/out/shots/.`,
    '',
    ...results.map((result) => `- ${result.ok ? 'ok  ' : 'FAIL'} ${result.name} (${(result.ms / 1000).toFixed(1)} s)${result.error ? `\n  ${result.error.split('\n')[0]}` : ''}`),
    '',
  ];
  writeFileSync(join(out, VOICE ? 'report-voice.md' : 'report.md'), lines.join('\n'));
  writeFileSync(join(out, VOICE ? 'report-voice.json' : 'report.json'), JSON.stringify({ results, problems, gpuLosses }, null, 2));
  if (gpuLosses.length) console.log(`[qa] the GPU took WebGL away ${gpuLosses.length} time(s):\n  ${gpuLosses.join('\n  ')}`);
  console.log(`\n[qa] ${results.length - failed.length}/${results.length} passed${failed.length ? `, ${failed.length} FAILED` : ''}`);
  process.exitCode = failed.length ? 1 : 0;
}

main()
  .catch((error) => {
    console.error(`[qa] ${error instanceof Error ? error.stack : error}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    for (const browser of browsers) await browser.close().catch(() => undefined);
    stopAll();
    setTimeout(() => process.exit(process.exitCode ?? 0), VOICE ? 3500 : 1500);
  });
