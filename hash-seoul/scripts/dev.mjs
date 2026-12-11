// `pnpm dev`: the world server (with a few wandering demo visitors) and the
// web page, together. Open http://localhost:4310 — on a phone in the same
// network, http://<this computer's address>:4310.
//
// Voice and translation need the HashChat backend; `pnpm dev:stack` starts
// that too. Without it you can still walk, meet the bots and chat.

import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
// PORT is the web page's (what a preview pane hands us); the world server has its own.
const webPort = process.env.WEB_PORT || process.env.PORT || '4310';
const serverPort = process.env.SEOUL_PORT || '4311';
const children = [];

function run(name, command, args, env = {}) {
  const child = spawn(command, args, { cwd: root, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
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
  child.on('exit', (code) => {
    if (!stopping) {
      console.error(`[${name}] exited (${code}); stopping the rest`);
      stop(code ?? 1);
    }
  });
  children.push(child);
}

let stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  // Each piece runs in its own process group, so its helpers (tsx's watcher, esbuild) go with it.
  for (const child of children) {
    try {
      process.kill(-child.pid, 'SIGTERM');
    } catch {
      // already gone
    }
  }
  setTimeout(() => process.exit(code), 600);
}
process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));
process.on('SIGHUP', () => stop(0));

run('server', 'node_modules/.bin/tsx', ['watch', 'server/index.ts'], {
  PORT: serverPort,
  SEOUL_BOTS: process.env.SEOUL_BOTS ?? '6',
  SEOUL_DEBUG: process.env.SEOUL_DEBUG ?? '1',
  SEOUL_DATA_DIR: process.env.SEOUL_DATA_DIR ?? '.data',
});
run('web', 'node_modules/.bin/vite', ['--port', webPort, '--strictPort', '--host']);
