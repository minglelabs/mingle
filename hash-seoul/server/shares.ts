// Links to send to somebody outside the square: a picture taken here, or a fish
// pastry. Each link is a small page of its own whose preview (Open Graph)
// shows in a messenger, and which leads into the square.
//
//   POST /share/photo        the JPEG, as the request's body: { id }
//   GET  /photo/<id>.jpg     the picture
//   GET  /p/<id>             its page
//   GET  /b?f=r|c&n=<name>   a pastry's page (red bean or custard), which walks in with the gift
//   GET  /n/<note id>        a line left in a guestbook
//   GET  /h?n=<name>         a heart added at a giving berry
//   GET  /i?c=<code>&i=<n>&x=&z=&n=<name>   an invitation: whoever opens it lands beside the sender, in their party

import { randomBytes } from 'node:crypto';
import { createReadStream, mkdirSync, readdirSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join } from 'node:path';
import { sanitizeName, entryRef } from '../shared/protocol.ts';

/** A picture is a 3:4 JPEG of a phone's screen: well under this. */
export const PHOTO_MAX_BYTES = 900 * 1024;
/** Pictures one network address may put up in an hour. */
const PHOTOS_PER_HOUR = 30;
/** The newest this many are kept. */
const PHOTOS_KEPT = 4000;
const ID = /^[a-z0-9]{12}$/;

const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

/** The address the visitor's browser used to get here (behind the tunnel it is https, whatever this process sees). */
export function publicOrigin(request: IncomingMessage): string {
  const host = String(request.headers['x-forwarded-host'] || request.headers.host || 'localhost').split(',')[0].trim().replace(/[^A-Za-z0-9.:[\]-]/g, '');
  const local = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host);
  const proto = String(request.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'http' || local ? 'http' : 'https';
  return `${proto}://${host}`;
}

type Card = { title: string; description: string; image: string; width: number; height: number; url: string };

function page(card: Card, body: string): string {
  const { title, description, image, url } = card;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
<title>${escapeHtml(title)}</title>
<meta property="og:site_name" content="Hash Seoul" />
<meta property="og:type" content="website" />
<meta property="og:title" content="${escapeHtml(title)}" />
<meta property="og:description" content="${escapeHtml(description)}" />
<meta property="og:url" content="${escapeHtml(url)}" />
<meta property="og:image" content="${escapeHtml(image)}" />
<meta property="og:image:type" content="image/jpeg" />
<meta property="og:image:width" content="${card.width}" />
<meta property="og:image:height" content="${card.height}" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:image" content="${escapeHtml(image)}" />
<meta name="description" content="${escapeHtml(description)}" />
<link rel="icon" type="image/png" href="/hamzzi.png" />
<style>
html,body{margin:0;min-height:100%;background:#101626;color:#fffdf7;font-family:-apple-system,BlinkMacSystemFont,"Pretendard","Apple SD Gothic Neo","Noto Sans KR",sans-serif}
main{min-height:100dvh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;padding:24px;box-sizing:border-box;text-align:center}
img{max-width:min(86vw,380px);max-height:64dvh;border-radius:22px;box-shadow:0 18px 50px #0008}
h1{font-size:20px;margin:0}p{margin:0;opacity:.75;font-size:14px}
a{display:inline-block;padding:15px 30px;border-radius:999px;background:#ffb52e;color:#1b1407;font-weight:800;text-decoration:none;font-size:16px}
</style>
</head>
<body>${body}</body>
</html>`;
}

export class Shares {
  private readonly dir: string;
  private readonly recent = new Map<string, number[]>();

  /** What a guestbook note says (null: gone or hidden), and the square's hearts so far. */
  note: (id: string) => { name: string; text: string } | null = () => null;
  hearts: () => number = () => 0;

  /** `dataDir` empty: pictures are not kept, so no picture gets a link. */
  constructor(dataDir: string) {
    this.dir = dataDir ? join(dataDir, 'photos') : '';
    if (this.dir) {
      try {
        mkdirSync(this.dir, { recursive: true });
      } catch {
        this.dir = '';
      }
    }
  }

  private allowed(ip: string, now: number): boolean {
    const times = (this.recent.get(ip) ?? []).filter((at) => now - at < 60 * 60_000);
    if (times.length >= PHOTOS_PER_HOUR) return false;
    times.push(now);
    this.recent.set(ip, times);
    if (this.recent.size > 5000) this.recent.clear();
    return true;
  }

  /** Keeps a picture: its id, or why not. */
  save(data: Buffer, ip: string, now = Date.now()): { id: string } | { error: 'off' | 'shape' | 'rate' } {
    if (!this.dir) return { error: 'off' };
    // A JPEG begins FF D8 FF and ends FF D9.
    if (data.length < 1000 || data.length > PHOTO_MAX_BYTES || data[0] !== 0xff || data[1] !== 0xd8 || data[2] !== 0xff) return { error: 'shape' };
    if (!this.allowed(ip, now)) return { error: 'rate' };
    const id = randomBytes(9).toString('base64url').toLowerCase().replace(/[^a-z0-9]/g, 'x').slice(0, 12);
    writeFileSync(join(this.dir, `${id}.jpg`), data);
    this.prune();
    return { id };
  }

  private saved = 0;
  /** Now and then: the oldest pictures beyond the newest PHOTOS_KEPT go. */
  private prune(): void {
    if (++this.saved % 50 !== 0) return;
    try {
      const files = readdirSync(this.dir).filter((name) => name.endsWith('.jpg')).map((name) => ({ name, at: statSync(join(this.dir, name)).mtimeMs }));
      files.sort((a, b) => b.at - a.at);
      for (const file of files.slice(PHOTOS_KEPT)) unlinkSync(join(this.dir, file.name));
    } catch {
      // next time
    }
  }

  file(id: string): string | null {
    if (!this.dir || !ID.test(id)) return null;
    const path = join(this.dir, `${id}.jpg`);
    try {
      return statSync(path).isFile() ? path : null;
    } catch {
      return null;
    }
  }

  /** Answers the share routes. False: not one of them. */
  handle(request: IncomingMessage, response: ServerResponse, url: URL, ip: string, cors: Record<string, string>): boolean {
    const origin = publicOrigin(request);
    const html = (status: number, body: string) => {
      response.writeHead(status, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff' });
      response.end(request.method === 'HEAD' ? undefined : body);
    };
    const json = (status: number, body: unknown) => {
      response.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', ...cors });
      response.end(JSON.stringify(body));
    };
    if (url.pathname === '/share/photo') {
      if (request.method !== 'POST') return json(405, { error: 'method' }), true;
      const chunks: Buffer[] = [];
      let size = 0;
      let refused = false;
      request.on('data', (chunk: Buffer) => {
        size += chunk.length;
        if (size > PHOTO_MAX_BYTES) {
          if (!refused) json(413, { error: 'shape' });
          refused = true;
          request.destroy();
          return;
        }
        chunks.push(chunk);
      });
      request.on('end', () => {
        if (refused) return;
        const result = this.save(Buffer.concat(chunks), ip);
        if ('id' in result) return json(200, { id: result.id, url: `${origin}/p/${result.id}` });
        json(result.error === 'rate' ? 429 : result.error === 'off' ? 503 : 400, result);
      });
      request.on('error', () => undefined);
      return true;
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') return false;
    // Every link somebody sends says where they stood (`c` their invitation, `i` the copy of the map, `x`, `z`):
    // whoever opens it lands beside them, in their party.
    const code = (url.searchParams.get('c') ?? '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 16);
    const copy = /^\d{1,3}$/.test(url.searchParams.get('i') ?? '') ? Number(url.searchParams.get('i')) : 0;
    const place = [url.searchParams.get('x'), url.searchParams.get('z')].map((value) => (value === null ? NaN : Math.round(Number(value) * 10) / 10));
    const beside = `${code ? `&join=${code}` : ''}${place.every(Number.isFinite) ? `&near=${place[0]},${place[1]}` : ''}`;
    /** The way into the square from a page: beside the sender when the link says where. */
    // Which of our links it was, and the site that sent the visitor to it (the host only): counted, nothing else.
    const sent = (() => {
      try {
        const from = new URL(String(request.headers.referer ?? '')).host;
        return from && from !== String(request.headers.host ?? '') ? entryRef(from) : null;
      } catch {
        return null;
      }
    })();
    const tag = (via: string) => `&via=${via}${sent ? `&ref=${encodeURIComponent(sent)}` : ''}`;
    const way = (via: string, more = '') => `/?${(beside ? `i=${copy}${beside}` : '') + more + tag(via)}`.replace('/?&', '/?');
    const picture = /^\/photo\/([a-z0-9]{12})\.jpg$/.exec(url.pathname);
    if (picture) {
      const path = this.file(picture[1]);
      if (!path) return json(404, { error: 'not_found' }), true;
      response.writeHead(200, { 'content-type': 'image/jpeg', 'content-length': statSync(path).size, 'cache-control': 'public, max-age=31536000, immutable', 'x-content-type-options': 'nosniff' });
      if (request.method === 'HEAD') response.end();
      else createReadStream(path).on('error', () => response.destroy()).pipe(response);
      return true;
    }
    const shown = /^\/p\/([a-z0-9]{12})$/.exec(url.pathname);
    if (shown) {
      if (!this.file(shown[1])) {
        html(404, page({ title: 'Hash Seoul', description: 'Meet friends from around the world at Gwanghwamun Square, Seoul.', image: `${origin}/og-seoul-winter-v1.jpg`, width: 1734, height: 907, url: `${origin}/` },
          '<main><h1>This photo is no longer here</h1><a href="/">Enter Gwanghwamun Square</a></main>'));
        return true;
      }
      const image = `${origin}/photo/${shown[1]}.jpg`;
      html(200, page({ title: 'A photo from Gwanghwamun Square · Hash Seoul', description: 'Walk Gwanghwamun Square and Gyeongbokgung Palace and take photos with friends from around the world.', image, width: 1080, height: 1656, url: `${origin}/p/${shown[1]}` },
        `<main><img src="/photo/${shown[1]}.jpg" alt="" /><h1>A photo from Gwanghwamun Square, Seoul</h1><a href="${escapeHtml(way('photo'))}" data-testid="enter">Enter</a></main>`));
      return true;
    }
    const winter = { image: `${origin}/og-seoul-winter-v1.jpg`, width: 1734, height: 907 };
    const noted = /^\/n\/([A-Za-z0-9_-]{1,40})$/.exec(url.pathname);
    if (noted) {
      const note = this.note(noted[1]);
      const title = note ? `A line ${note.name} left at Gwanghwamun Square` : 'The winter mailbox at Gwanghwamun Square';
      const line = note ? `“${note.text}”` : 'Visitors to Gwanghwamun Square each left a line here.';
      html(200, page({ title, description: `${line} · Come to Gwanghwamun Square in Seoul and leave yours.`, ...winter, url: `${origin}/n/${noted[1]}` },
        `<main><h1>${escapeHtml(title)}</h1><h1>${escapeHtml(line)}</h1><p>A line left at Gwanghwamun Square, Seoul</p><a href="${escapeHtml(way('note'))}" data-testid="enter">Leave yours</a></main>`));
      return true;
    }
    if (url.pathname === '/i') {
      const name = sanitizeName(url.searchParams.get('n'), '');
      const into = `/?i=${copy}${beside}${tag('invite')}`;
      const title = name ? `${name} is waiting for you at Gwanghwamun Square` : 'Meet me at Gwanghwamun Square';
      html(200, page({ title, description: 'Open the link to land right beside them at Gwanghwamun Square, Seoul.', ...winter, url: `${origin}/i` },
        `<main><h1>${escapeHtml(title)}</h1><p>Open to land right beside them at Gwanghwamun Square</p><a href="${escapeHtml(into)}" data-testid="enter">Join</a></main><script>location.replace(${JSON.stringify(into)})</script>`));
      return true;
    }
    if (url.pathname === '/h') {
      const name = sanitizeName(url.searchParams.get('n'), '');
      const total = this.hearts();
      const title = name ? `${name} gave a heart to the Giving Berry at Gwanghwamun ❤️` : 'Hearts are gathering at the Giving Berry at Gwanghwamun ❤️';
      const description = `${total > 0 ? `${total.toLocaleString('en-US')} ${total === 1 ? 'heart' : 'hearts'} so far. ` : ''}Come to Gwanghwamun Square in Seoul and add yours.`;
      html(200, page({ title, description, ...winter, url: `${origin}/h${name ? `?n=${encodeURIComponent(name)}` : ''}` },
        `<main><h1>${escapeHtml(title)}</h1><p>${escapeHtml(description)}</p><a href="${escapeHtml(way('heart'))}" data-testid="enter">Add yours</a></main>`));
      return true;
    }
    if (url.pathname === '/b') {
      const cream = url.searchParams.get('f') === 'c';
      const name = sanitizeName(url.searchParams.get('n'), '');
      const filling = cream ? 'custard' : 'red bean';
      const title = name ? `${name} sent you a warm ${filling} Boong-Uh-Pang 🐟` : `A warm ${filling} Boong-Uh-Pang is here for you 🐟`;
      const into = way('gift', `&gift=${cream ? 'c' : 'r'}${name ? `&from=${encodeURIComponent(name)}` : ''}`);
      html(200, page({ title, description: 'Come and get it at Gwanghwamun Square in Seoul before it gets cold.', image: `${origin}/og-boong-uh-pang-${cream ? 'custard' : 'redbean'}.jpg`, width: 1200, height: 630, url: `${origin}/b?f=${cream ? 'c' : 'r'}${name ? `&n=${encodeURIComponent(name)}` : ''}` },
        `<main><img src="/og-boong-uh-pang-${cream ? 'custard' : 'redbean'}.jpg" alt="" /><h1>${escapeHtml(title)}</h1><p>A warm Boong-Uh-Pang is waiting for you in Seoul</p><a href="${escapeHtml(into)}" data-testid="enter">Get it</a></main><script>location.replace(${JSON.stringify(into)})</script>`));
      return true;
    }
    return false;
  }
}
