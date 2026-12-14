import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PHOTO_MAX_BYTES, Shares, publicOrigin } from './shares.ts';

const jpeg = (size = 4000) => {
  const data = Buffer.alloc(size, 7);
  data[0] = 0xff;
  data[1] = 0xd8;
  data[2] = 0xff;
  return data;
};

function ask(shares: Shares, path: string) {
  let status = 0;
  let body = '';
  const response = { writeHead: (code: number) => void (status = code), end: (text?: string) => void (body = text ?? '') };
  const request = { method: 'GET', headers: { host: 'hashseoul.example', 'x-forwarded-proto': 'https' } };
  const handled = shares.handle(request as never, response as never, new URL(path, 'http://localhost'), '1.1.1.1', {});
  return { handled, status, body };
}

describe('links to send outside', () => {
  it('keeps a picture under an id nobody can guess, and only a JPEG of a sane size', () => {
    const shares = new Shares(mkdtempSync(join(tmpdir(), 'seoul-shares-')));
    const saved = shares.save(jpeg(), '1.1.1.1');
    expect('id' in saved && /^[a-z0-9]{12}$/.test(saved.id)).toBe(true);
    expect(shares.file((saved as { id: string }).id)).toMatch(/\.jpg$/);
    expect(shares.file('../../etc/passwd')).toBeNull();
    expect(shares.save(Buffer.from('<html>'.repeat(400)), '1.1.1.1')).toEqual({ error: 'shape' });
    expect(shares.save(jpeg(PHOTO_MAX_BYTES + 1), '1.1.1.1')).toEqual({ error: 'shape' });
    for (let count = 0; count < 29; count++) shares.save(jpeg(), '2.2.2.2');
    expect('id' in shares.save(jpeg(), '2.2.2.2')).toBe(true);
    expect(shares.save(jpeg(), '2.2.2.2')).toEqual({ error: 'rate' });
    expect(new Shares('').save(jpeg(), '1.1.1.1')).toEqual({ error: 'off' });
  });

  it("a picture's page previews the picture and leads into the square", () => {
    const shares = new Shares(mkdtempSync(join(tmpdir(), 'seoul-shares-')));
    const { id } = shares.save(jpeg(), '1.1.1.1') as { id: string };
    const page = ask(shares, `/p/${id}`);
    expect(page.status).toBe(200);
    expect(page.body).toContain(`<meta property="og:image" content="https://hashseoul.example/photo/${id}.jpg" />`);
    expect(page.body).toContain('href="/?via=photo"');
    expect(ask(shares, '/p/aaaaaaaaaaaa').status).toBe(404);
    expect(ask(shares, '/health').handled).toBe(false);
  });

  it('a pastry\'s page names the sender and the filling, walks in with the gift, and lets no markup through', () => {
    const shares = new Shares('');
    const page = ask(shares, `/b?f=c&n=${encodeURIComponent('하늘')}`);
    expect(page.body).toContain('하늘 sent you a warm custard Boong-Uh-Pang');
    expect(page.body).toContain('og-boong-uh-pang-custard.jpg');
    expect(page.body).toContain(`location.replace("/?gift=c&from=${encodeURIComponent('하늘')}&via=gift")`);
    const sly = ask(shares, `/b?n=${encodeURIComponent('"><script>x</script>')}`);
    expect(sly.body).not.toContain('<script>x');
    expect(sly.body).toContain('og-boong-uh-pang-redbean.jpg');
  });

  it('a note and a heart have pages of their own', () => {
    const shares = new Shares('');
    shares.note = (id) => (id === 'n1' ? { name: 'Emma', text: 'Snow & <lights>' } : null);
    shares.hearts = () => 1234;
    const note = ask(shares, '/n/n1');
    expect(note.body).toContain('A line Emma left at Gwanghwamun Square');
    expect(note.body).toContain('Snow &#38; &#60;lights&#62;');
    expect(ask(shares, '/n/gone').body).toContain('The winter mailbox');
    expect(ask(shares, `/h?n=${encodeURIComponent('하늘')}`).body).toContain('1,234 hearts so far');
  });

  it('knows the address the visitor used', () => {
    expect(publicOrigin({ headers: { host: 'localhost:4311' } } as never)).toBe('http://localhost:4311');
    expect(publicOrigin({ headers: { host: 'a.example', 'x-forwarded-host': 'hashseoul.example' } } as never)).toBe('https://hashseoul.example');
  });
  it('every page leads in beside whoever sent it, when the link says where they stood', async () => {
    const shares = new Shares('');
    const page = async (path: string) => {
      let body = '';
      const response = { writeHead: () => undefined, end: (text?: string) => { body = text ?? ''; } };
      shares.handle({ method: 'GET', headers: { host: 'seoul.test' } } as never, response as never, new URL(`http://seoul.test${path}`), '1.1.1.1', {});
      return body;
    };
    expect(await page('/b?f=r&n=Mina&c=abcDEF12&i=2&x=-20.04&z=292')).toContain('location.replace("/?i=2&join=abcDEF12&near=-20,292&gift=r&from=Mina&via=gift")');
    expect(await page('/h?n=Mina&c=abcDEF12&i=0&x=1&z=300')).toContain('href="/?i=0&#38;join=abcDEF12&#38;near=1,300&#38;via=heart"');
    expect(await page('/n/abc?c=abcDEF12&i=0&x=1&z=300')).toContain('href="/?i=0&#38;join=abcDEF12&#38;near=1,300&#38;via=note"');
    expect(await page('/h?n=Mina')).toContain('href="/?via=heart"');
  });

  it('a link page passes on which link it was and the site that sent the visitor to it (the host only)', () => {
    const shares = new Shares('');
    let body = '';
    const response = { writeHead: () => undefined, end: (text?: string) => { body = text ?? ''; } };
    const open = (path: string, referer?: string) => {
      shares.handle({ method: 'GET', headers: { host: 'seoul.test', ...(referer ? { referer } : {}) } } as never, response as never, new URL(`http://seoul.test${path}`), '1.1.1.1', {});
      return body;
    };
    expect(open('/i?c=abcDEF12&i=1&x=1&z=2', 'https://www.threads.net/@someone/post/123?x=secret')).toContain('location.replace("/?i=1&join=abcDEF12&near=1,2&via=invite&ref=threads.net")');
    expect(open('/i?c=abcDEF12', 'http://seoul.test/p/aaaaaaaaaaaa')).toContain('location.replace("/?i=0&join=abcDEF12&via=invite")');
    expect(open('/h', 'not a url')).toContain('href="/?via=heart"');
  });

  it('a link\'s preview is in English only: nothing Korean but what a visitor wrote themself', () => {
    const shares = new Shares(mkdtempSync(join(tmpdir(), 'seoul-shares-')));
    const { id } = shares.save(jpeg(), '1.1.1.1') as { id: string };
    shares.hearts = () => 7;
    for (const path of [`/p/${id}`, '/p/aaaaaaaaaaaa', '/n/none', '/i', '/i?n=Emma', '/h', '/h?n=Emma', '/b', '/b?f=c&n=Emma']) {
      const head = ask(shares, path).body.split('</head>')[0];
      expect(head, path).toContain('og:title');
      expect(/[가-힣]/.test(head), path).toBe(false);
    }
  });
});