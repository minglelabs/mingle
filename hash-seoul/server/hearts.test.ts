import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { Hearts } from './hearts.ts';

const dirs: string[] = [];
const dir = () => {
  const made = mkdtempSync(join(tmpdir(), 'hearts-'));
  dirs.push(made);
  return made;
};
afterEach(() => {
  for (const made of dirs.splice(0)) rmSync(made, { recursive: true, force: true });
});

describe('the square’s hearts', () => {
  it('pages all recorded hearts after restart without exposing identifiers',()=>{
    const folder=dir(), h=new Hearts(folder);
    for(let i=0;i<85;i++)h.give('user:'+i,'',i===0?'하늘':'');
    h.flush();
    const restored=new Hearts(folder),first=restored.page(),second=restored.page(first.rows.at(-1)?.id),last=restored.page(second.rows.at(-1)?.id);
    expect(first.participants).toBe(85);
    expect(first.rows[0].name).toBe('');
    expect(last.rows.at(-1)?.name).toBe('하늘');
    expect(last.more).toBe(false);
    expect(new Set([...first.rows,...second.rows,...last.rows].map(r=>r.id)).size).toBe(85);
    expect(JSON.stringify(first)).not.toContain('user:');
  });
  it('takes one heart a visitor a Seoul day, tells everybody, and keeps the count in its file', () => {
    const where = dir();
    let clock = Date.UTC(2026, 11, 12, 3);
    const hearts = new Hearts(where);
    hearts.now = () => clock;
    const seen: number[] = [];
    hearts.onChange = (total) => seen.push(total);
    expect(hearts.give('guest:a', '1.1.1.1')).toBe(true);
    expect(hearts.give('guest:a', '1.1.1.1')).toBe(false);
    expect(hearts.given('guest:a')).toBe(true);
    expect(hearts.give('guest:b', '1.1.1.1')).toBe(true);
    expect(seen).toEqual([1, 2]);
    // The next Seoul day (midnight in Seoul is 15:00 UTC), the same visitor may add one again.
    clock = Date.UTC(2026, 11, 12, 15, 1);
    expect(hearts.given('guest:a')).toBe(false);
    expect(hearts.give('guest:a', '1.1.1.1')).toBe(true);
    hearts.flush();
    const again = new Hearts(where);
    again.now = () => clock;
    expect(again.total).toBe(3);
  });

  it('lets one network address add only so many a day', () => {
    const hearts = new Hearts('');
    let taken = 0;
    for (let index = 0; index < 30; index++) if (hearts.give(`guest:${index}`, '2.2.2.2')) taken++;
    expect(taken).toBe(12);
    expect(hearts.give('guest:other', '3.3.3.3')).toBe(true);
  });
});
