// The built page, served by the world server itself when SEOUL_STATIC_DIR is
// set: one process is then the whole service (page + WebSocket on one address).
// Only files inside that folder are ever read.

import { createReadStream, statSync } from 'node:fs';
import type { ServerResponse } from 'node:http';
import { extname, resolve, sep } from 'node:path';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.map': 'application/json',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
};

/**
 * The file a request path names inside `root`, or null when it names nothing there. A path without an
 * extension also finds its page: `/about` is `about/index.html` (the plain-text pages for readers and crawlers).
 */
export function staticFile(root: string, pathname: string): string | null {
  const exact = fileAt(root, pathname);
  if (exact || pathname.endsWith('/') || extname(pathname)) return exact;
  return fileAt(root, `${pathname}/`);
}

function fileAt(root: string, pathname: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  if (decoded.includes('\0')) return null;
  const base = resolve(root);
  const file = resolve(base, `.${decoded.endsWith('/') ? `${decoded}index.html` : decoded}`);
  if (file !== base && !file.startsWith(base + sep)) return null;
  try {
    return statSync(file).isFile() ? file : null;
  } catch {
    return null;
  }
}

/** Answers the request from `root`. False when there is no such file (the caller says 404). */
export function serveStatic(root: string, pathname: string, method: string | undefined, response: ServerResponse): boolean {
  if (method !== 'GET' && method !== 'HEAD') return false;
  const file = staticFile(root, pathname);
  if (!file) return false;
  response.writeHead(200, {
    'content-type': TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream',
    'content-length': statSync(file).size,
    // Vite names built files by their content, so those never change; the page itself is always asked for again.
    'cache-control': pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
    'x-content-type-options': 'nosniff',
  });
  if (method === 'HEAD') response.end();
  else {
    const stream = createReadStream(file);
    stream.on('error', () => {
      if (response.headersSent) return response.destroy();
      response.removeHeader('content-length');
      response.writeHead(500, { 'cache-control': 'no-store', 'content-length': 0 });
      response.end();
    });
    stream.pipe(response);
  }
  return true;
}
