import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { staticFile } from './static.ts';

const base = mkdtempSync(join(tmpdir(), 'seoul-static-'));
const root = join(base, 'dist');
mkdirSync(join(root, 'assets'), { recursive: true });
writeFileSync(join(root, 'index.html'), '<!doctype html>');
writeFileSync(join(root, 'assets', 'app.js'), '1');
writeFileSync(join(base, 'secret.txt'), 'outside');
afterAll(() => rmSync(base, { recursive: true, force: true }));

describe('the built page, served by the world server', () => {
  it('finds the page and its files', () => {
    expect(staticFile(root, '/')).toBe(join(root, 'index.html'));
    expect(staticFile(root, '/index.html')).toBe(join(root, 'index.html'));
    expect(staticFile(root, '/assets/app.js')).toBe(join(root, 'assets', 'app.js'));
  });

  it('answers nothing for a folder or a file that is not there', () => {
    expect(staticFile(root, '/assets')).toBeNull();
    expect(staticFile(root, '/nope.js')).toBeNull();
    expect(staticFile(root, '/world')).toBeNull();
  });

  it('finds a page by its clean address: /about is about/index.html', () => {
    mkdirSync(join(root, 'about'), { recursive: true });
    writeFileSync(join(root, 'about', 'index.html'), '<!doctype html>');
    expect(staticFile(root, '/about')).toBe(join(root, 'about', 'index.html'));
    expect(staticFile(root, '/about/')).toBe(join(root, 'about', 'index.html'));
    expect(staticFile(root, '/about.js')).toBeNull();
    expect(staticFile(root, '/../dist/about')).toBe(join(root, 'about', 'index.html'));
    expect(staticFile(root, '/..')).toBeNull();
  });

  it('never leaves its folder', () => {
    expect(staticFile(root, '/../secret.txt')).toBeNull();
    expect(staticFile(root, '/%2e%2e/secret.txt')).toBeNull();
    expect(staticFile(root, '/assets/../../secret.txt')).toBeNull();
    expect(staticFile(root, '/%00')).toBeNull();
    expect(staticFile(root, '/%E0%A4%A')).toBeNull();
  });
});
