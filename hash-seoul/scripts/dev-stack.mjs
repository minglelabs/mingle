// `pnpm dev:stack`: everything Hash Seoul needs for voice and translation, on
// this computer, with nothing shared with production:
//
//   livekit   a local `livekit-server --dev` on its own ports
//   app       HashChat's backend (mingle-app, `next dev`) with the local database
//   agent     the interpreter (mingle-voice-agent) pointed at the local LiveKit
//   server    the world server, asking the local HashChat for tokens and translations
//   web       the page
//
// The provider keys (Soniox, Gemini, OpenAI) are read by the app and the agent
// from the main checkout's .env.local, as in devbox. The secrets the pieces
// share with each other are made up for this run and never printed.
//
// Ports (all changeable): WEB_PORT 4310, SEOUL_PORT 4311, APP_PORT 4320,
// AGENT_PORT 4321, LIVEKIT_PORT 7980 (+1 TCP, +2 UDP).

import { execFileSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const repo = resolve(root, '..');
const appDir = join(repo, 'mingle-app');
const agentDir = join(repo, 'mingle-voice-agent');

const port = (name, fallback) => String(Number(process.env[name]) || fallback);
const webPort = port('WEB_PORT', 4310);
const serverPort = port('SEOUL_PORT', 4311);
const appPort = port('APP_PORT', 4320);
const agentPort = port('AGENT_PORT', 4321);
const livekitPort = Number(port('LIVEKIT_PORT', 7980));
const withAgent = (process.env.SEOUL_STACK_AGENT || 'on') !== 'off';

const fail = (message) => {
  console.error(`[stack] ${message}`);
  process.exit(1);
};

/** The main checkout's .env.local: where the provider keys live (a worktree has none of its own). */
function mainEnvFile() {
  try {
    const output = execFileSync('git', ['-C', repo, 'worktree', 'list', '--porcelain'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    let path = null;
    for (const line of output.split(/\r?\n/)) {
      if (line.startsWith('worktree ')) path = line.slice('worktree '.length).trim();
      else if (line === 'branch refs/heads/main' && path) return join(path, '.env.local');
    }
  } catch {
    // Not a git checkout: fall through to this folder's own file.
  }
  return join(repo, '.env.local');
}

function readEnvValue(file, key) {
  if (!existsSync(file)) return '';
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (match && match[1] === key) return match[2].replace(/^(['"])(.*)\1$/, '$2');
  }
  return '';
}

// The app must use this checkout's local database. The main checkout's
// .env.local names the real one, and the app's env loader would pick that up
// unless the address is handed over here.
const databaseUrl = process.env.SEOUL_STACK_DATABASE_URL || readEnvValue(join(appDir, '.env'), 'DATABASE_URL');
if (!databaseUrl) fail(`no DATABASE_URL in ${join(appDir, '.env')} (the local database devbox sets up; see docs/worktree-devbox.md)`);
try {
  const host = new URL(databaseUrl).hostname;
  if (!['localhost', '127.0.0.1', '::1', '[::1]'].includes(host)) fail(`the database in mingle-app/.env is not on this computer (${host}); refusing to start HashChat against it`);
} catch {
  fail('DATABASE_URL in mingle-app/.env is not an address');
}
for (const [dir, bin] of [[appDir, 'node_modules/.bin/next'], [agentDir, 'node_modules/.bin/ts-node']]) {
  if (!existsSync(join(dir, bin)) && (dir !== agentDir || withAgent)) fail(`dependencies missing: run \`pnpm --dir ${dir} install\``);
}
const envFile = mainEnvFile();
if (!existsSync(envFile)) console.warn(`[stack] ${envFile} not found: no provider keys, so no speech-to-text or translation`);

const secret = () => randomBytes(24).toString('hex');
const shared = {
  ticket: process.env.SEOUL_TICKET_SECRET || secret(),
  internal: process.env.SEOUL_INTERNAL_SECRET || secret(),
  voice: secret(),
};
const livekit = { LIVEKIT_URL: `ws://127.0.0.1:${livekitPort}`, LIVEKIT_API_KEY: 'devkey', LIVEKIT_API_SECRET: 'secret' };

const children = [];
let stopping = false;

function run(name, command, args, { cwd = root, env = {} } = {}) {
  // Each piece in a process group of its own: stopping it must also stop what it started (`next dev` runs behind a wrapper).
  const child = spawn(command, args, { cwd, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  const print = (stream, target) => {
    let rest = '';
    stream.on('data', (chunk) => {
      const lines = (rest + chunk).split('\n');
      rest = lines.pop() ?? '';
      for (const line of lines) target.write(`[${name}] ${line}\n`);
    });
  };
  print(child.stdout, process.stdout);
  print(child.stderr, process.stderr);
  child.on('error', (error) => {
    console.error(`[${name}] could not start: ${error.message}`);
    stop(1);
  });
  child.on('exit', (code) => {
    if (!stopping) {
      console.error(`[${name}] exited (${code}); stopping the rest`);
      stop(code ?? 1);
    }
  });
  children.push(child);
  return child;
}

function signalAll(signal) {
  for (const child of children) {
    try {
      process.kill(-child.pid, signal);
    } catch {
      // already gone
    }
  }
}

function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  signalAll('SIGTERM');
  setTimeout(() => {
    signalAll('SIGKILL');
    process.exit(code);
  }, 2000);
}
process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));
process.on('SIGHUP', () => stop(0));

async function waitFor(what, check, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (stopping) return false;
    if (await check().catch(() => false)) return true;
    await new Promise((done) => setTimeout(done, 500));
  }
  console.error(`[stack] ${what} did not come up in ${Math.round(timeoutMs / 1000)} s`);
  stop(1);
  return false;
}

const ok = async (url, init) => (await fetch(url, { ...init, signal: AbortSignal.timeout(60_000) })).ok;

// 1. LiveKit: its own ports, so no other interpreter on this computer sees these talks.
run('livekit', 'livekit-server', [
  '--dev',
  '--config-body',
  `port: ${livekitPort}\nrtc:\n  tcp_port: ${livekitPort + 1}\n  udp_port: ${livekitPort + 2}\n`,
]);

// 2. HashChat's backend. Its background workers (operator posts, auto replies, ...) stay off: this is not a devbox.
run('app', 'node', ['scripts/run-with-env-local.mjs', 'node_modules/.bin/next', 'dev', '--port', appPort], {
  cwd: appDir,
  env: {
    ...livekit,
    PORT: appPort,
    DATABASE_URL: databaseUrl,
    NEXTAUTH_URL: `http://localhost:${appPort}`,
    NEXT_PUBLIC_SITE_URL: `http://localhost:${appPort}`,
    SEOUL_TICKET_SECRET: shared.ticket,
    SEOUL_INTERNAL_SECRET: shared.internal,
    SEOUL_WEB_ORIGINS: process.env.SEOUL_WEB_ORIGINS || '',
    VOICE_INTERNAL_SECRET: shared.voice,
    MINGLE_OPERATOR_POST_WORKER: 'off',
    MINGLE_OPERATOR_AUTO_REPLY_WORKER: 'off',
    MINGLE_OPERATOR_POST_RESERVE_WORKER: 'off',
    MINGLE_OPERATOR_AUTOMATION_WORKER: 'off',
    MINGLE_HAMZZI_WORKER: 'off',
  },
});

const statusUrl = `http://127.0.0.1:${appPort}/api/internal/seoul/status`;
const appReady = await waitFor(
  'HashChat (mingle-app)',
  () => ok(statusUrl, { method: 'POST', headers: { 'content-type': 'application/json', 'x-seoul-internal-secret': shared.internal }, body: '{}' }),
  240_000,
);

if (appReady) {
  // 3. The interpreter: joins a talk while somebody in it has interpretation on.
  if (withAgent) {
    run('agent', 'node', ['./node_modules/ts-node/dist/bin.js', '--transpile-only', 'service.ts'], {
      cwd: agentDir,
      env: {
        ...livekit,
        VOICE_POC_ENV_FILE: envFile,
        APP_INTERNAL_URL: `http://127.0.0.1:${appPort}`,
        VOICE_INTERNAL_SECRET: shared.voice,
        PORT: agentPort,
      },
    });
  }

  // 4. The world server.
  run('server', 'node_modules/.bin/tsx', ['watch', 'server/index.ts'], {
    env: {
      PORT: serverPort,
      HASHCHAT_API_URL: `http://127.0.0.1:${appPort}`,
      SEOUL_TICKET_SECRET: shared.ticket,
      SEOUL_INTERNAL_SECRET: shared.internal,
      SEOUL_BOTS: process.env.SEOUL_BOTS ?? '6',
      SEOUL_DEBUG: process.env.SEOUL_DEBUG ?? '1',
      SEOUL_DATA_DIR: process.env.SEOUL_DATA_DIR ?? '.data',
      // The local LiveKit is HashChat's to hand out here, not this server's.
      LIVEKIT_URL: '',
      LIVEKIT_API_KEY: '',
      LIVEKIT_API_SECRET: '',
    },
  });

  // 5. The page.
  run('web', 'node_modules/.bin/vite', ['--port', webPort, '--strictPort', '--host'], {
    // The world server's address is left to the page (same host, port 4311) unless the port was moved.
    env: { VITE_HASHCHAT_API: `http://localhost:${appPort}`, ...(serverPort === '4311' ? {} : { VITE_SEOUL_SERVER: `ws://localhost:${serverPort}` }) },
  });

  const up = await waitFor('the world server', () => ok(`http://127.0.0.1:${serverPort}/health`), 30_000)
    && await waitFor('the page', () => ok(`http://127.0.0.1:${webPort}/`), 30_000);
  if (up) console.log(`[stack] READY  http://localhost:${webPort}  (HashChat :${appPort}, world :${serverPort}, LiveKit :${livekitPort}${withAgent ? `, interpreter :${agentPort}` : ''})`);
}
