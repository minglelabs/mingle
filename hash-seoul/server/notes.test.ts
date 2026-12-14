import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { NOTES_PER_DAY, NOTE_MAX } from '../shared/protocol.ts';
import { Notes, REPORTS_TO_HIDE } from './notes.ts';

const at = (iso: string) => new Date(iso).getTime();

function book() {
  const notes = new Notes();
  let now = at('2026-12-11T12:00:00+09:00');
  notes.now = () => now;
  const leave = (place: string, sub: string, text = 'The gate at dusk is something.', more: { ip?: string; lang?: string; name?: string } = {}) =>
    notes.add({ place, sub, name: more.name ?? 'Emma', lang: more.lang ?? 'en', text, ip: more.ip });
  const taken = (result: ReturnType<typeof leave>) => {
    if (!('note' in result)) throw new Error(`refused: ${result.refused}`);
    return result.note;
  };
  return { notes, leave, taken, later: (ms: number) => (now += ms), setNow: (value: number) => (now = value) };
}

describe('the guestbook', () => {
  it('keeps what people leave at a place, newest first, and counts it', () => {
    const { notes, leave, taken, later } = book();
    const counted: Array<[string, number]> = [];
    notes.onCount = (place, count) => counted.push([place, count]);
    const first = taken(leave('sejong', 'guest-a', 'First time in Seoul!'));
    later(60_000);
    const second = taken(leave('sejong', 'guest-b', '세종대왕님 안녕하세요', { lang: 'ko', name: '하늘' }));
    taken(leave('yi', 'guest-b', 'Hello from the south end'));
    expect(notes.list('sejong', 'guest-c').map((note) => note.id)).toEqual([second.id, first.id]);
    expect(notes.list('sejong', 'guest-c', 1).map((note) => note.id)).toEqual([second.id]);
    expect(notes.counts()).toEqual({ sejong: 2, yi: 1 });
    expect(counted).toEqual([['sejong', 1], ['sejong', 2], ['yi', 1]]);
    expect(second).toMatchObject({ place: 'sejong', name: '하늘', lang: 'ko', text: '세종대왕님 안녕하세요', tr: {}, reports: [] });
  });

  it('takes one short line: no empty note, no link, no way to reach somebody, no place that is not on the map', () => {
    const { notes, leave, taken } = book();
    expect(leave('sejong', 'guest-a', ' ')).toEqual({ refused: 'text' });
    expect(leave('sejong', 'guest-a', 'a')).toEqual({ refused: 'text' });
    expect(leave('sejong', 'guest-a', 'see https://example.com')).toEqual({ refused: 'link' });
    expect(leave('sejong', 'guest-a', 'call me 010-1234-5678')).toEqual({ refused: 'link' });
    expect(leave('sejong', 'guest-a', 'add me @seoul_fan')).toEqual({ refused: 'link' });
    expect(leave('nowhere', 'guest-a', 'Hello there')).toEqual({ refused: 'far' });
    // None of those used up the day's turns.
    expect(notes.allowance('guest-a', 'sejong')).toBe('ok');
    const note = taken(leave('sejong', 'guest-a', `  two\n lines \t ${'x'.repeat(200)}`));
    expect(note.text.startsWith('two lines x')).toBe(true);
    expect([...note.text].length).toBe(NOTE_MAX);
    // A date is not a phone number.
    expect('note' in leave('yi', 'guest-a', '2026.12.11 다녀갑니다')).toBe(true);
  });

  it('lets a person leave one note per place and three a day, and again the next Seoul day', () => {
    const { notes, leave, setNow } = book();
    expect(NOTES_PER_DAY).toBe(3);
    expect('note' in leave('sejong', 'guest-a')).toBe(true);
    expect(notes.allowance('guest-a', 'sejong')).toBe('place');
    expect(leave('sejong', 'guest-a')).toEqual({ refused: 'place' });
    expect('note' in leave('yi', 'guest-a')).toBe(true);
    expect('note' in leave('gwanghwamun', 'guest-a')).toBe(true);
    expect(notes.allowance('guest-a', 'geunjeongjeon')).toBe('limit');
    expect(leave('geunjeongjeon', 'guest-a')).toEqual({ refused: 'limit' });
    // Somebody else is not held back by it.
    expect(notes.allowance('guest-b', 'sejong')).toBe('ok');
    // Still the same Seoul day at 23:59, a new one at midnight.
    setNow(at('2026-12-11T23:59:00+09:00'));
    expect(notes.allowance('guest-a', 'geunjeongjeon')).toBe('limit');
    setNow(at('2026-12-12T00:00:30+09:00'));
    expect(notes.allowance('guest-a', 'sejong')).toBe('ok');
    expect('note' in leave('sejong', 'guest-a')).toBe(true);
  });

  it('caps what one network address leaves in a day, whoever it says it is', () => {
    const { notes, leave } = book();
    const places = ['sejong', 'yi', 'gwanghwamun'];
    let left = 0;
    for (let person = 0; person < 6; person++) {
      for (const place of places) if ('note' in leave(place, `guest-${person}`, 'Hello from our cafe', { ip: '203.0.113.7' })) left++;
    }
    expect(left).toBe(NOTES_PER_DAY * 4);
    expect(notes.allowance('guest-new', 'sejong', '203.0.113.7')).toBe('limit');
    expect(notes.allowance('guest-new', 'sejong', '198.51.100.20')).toBe('ok');
    // A developer's own machine is not counted.
    expect(notes.allowance('guest-new', 'sejong', '127.0.0.1')).toBe('ok');
  });

  it('lets the writer, and only the writer, take a note back, without getting the turn back', () => {
    const { notes, leave, taken } = book();
    const note = taken(leave('sejong', 'guest-a'));
    expect(notes.remove(note.id, 'guest-b')).toBeNull();
    expect(notes.count('sejong')).toBe(1);
    expect(notes.remove(note.id, 'guest-a')?.id).toBe(note.id);
    expect(notes.count('sejong')).toBe(0);
    expect(leave('sejong', 'guest-a')).toEqual({ refused: 'place' });
  });

  it('hides a reported note from the reporter at once, and from everybody after three people', () => {
    const { notes, leave, taken } = book();
    const counted: Array<[string, number]> = [];
    const note = taken(leave('sejong', 'guest-a'));
    notes.onCount = (place, count) => counted.push([place, count]);
    expect(REPORTS_TO_HIDE).toBe(3);
    // Not one's own, and only once per person.
    expect(notes.report(note.id, 'guest-a')).toBeNull();
    expect(notes.report(note.id, 'guest-b')?.id).toBe(note.id);
    expect(notes.report(note.id, 'guest-b')).toBeNull();
    expect(notes.list('sejong', 'guest-b')).toEqual([]);
    expect(notes.list('sejong', 'guest-z').length).toBe(1);
    expect(notes.count('sejong')).toBe(1);
    notes.report(note.id, 'guest-c');
    expect(counted).toEqual([]);
    notes.report(note.id, 'guest-d');
    expect(notes.list('sejong', 'guest-z')).toEqual([]);
    expect(notes.count('sejong')).toBe(0);
    expect(counted).toEqual([['sejong', 0]]);
    // Still there for the operator to judge.
    expect(notes.all().map((entry) => [entry.id, entry.hidden, entry.reports.length])).toEqual([[note.id, 'reports', 3]]);
  });

  it('gives the operator the last word: hide, show again, delete', () => {
    const { notes, leave, taken } = book();
    const note = taken(leave('sejong', 'guest-a'));
    for (const reporter of ['guest-b', 'guest-c', 'guest-d']) notes.report(note.id, reporter);
    expect(notes.count('sejong')).toBe(0);
    expect(notes.moderate(note.id, 'show')).toBe(true);
    // Shown again and the reports settled: the people who reported it see it too.
    expect(notes.list('sejong', 'guest-b').length).toBe(1);
    expect(notes.moderate(note.id, 'hide')).toBe(true);
    expect(notes.get(note.id)?.hidden).toBe('operator');
    expect(notes.count('sejong')).toBe(0);
    expect(notes.moderate(note.id, 'delete')).toBe(true);
    expect(notes.all()).toEqual([]);
    expect(notes.moderate(note.id, 'delete')).toBe(false);
  });

  it('keeps translations with the note, one per language', () => {
    const { notes, leave, taken } = book();
    const note = taken(leave('sejong', 'guest-a', 'Beautiful at dusk'));
    notes.setTranslations(note.id, { ko: ' 해 질 녘에 아름다워요 ', ja: '', fr: 'Magnifique au crépuscule' });
    expect(notes.get(note.id)?.tr).toEqual({ ko: '해 질 녘에 아름다워요', fr: 'Magnifique au crépuscule' });
    notes.setTranslations('missing', { ko: '없음' });
  });

  it('is still there after a restart, with the day it was written on', () => {
    const dir = mkdtempSync(join(tmpdir(), 'seoul-notes-'));
    try {
      const first = new Notes(dir);
      first.now = () => at('2026-12-11T12:00:00+09:00');
      const added = first.add({ place: 'sejong', sub: 'guest-a', name: 'Emma', lang: 'en', text: 'I was here' });
      if (!('note' in added)) throw new Error('refused');
      first.setTranslations(added.note.id, { ko: '다녀갑니다' });
      first.report(added.note.id, 'guest-b');
      first.flush();

      const second = new Notes(dir);
      second.now = () => at('2026-12-11T18:00:00+09:00');
      // Left and on disk at once, with no save on a timer or at shutdown (a server killed right after loses nothing).
      const left = second.add({ place: 'yi', sub: 'guest-c', name: 'Mina', lang: 'ko', text: '또 올게요' });
      if (!('note' in left)) throw new Error('refused');
      expect(new Notes(dir).list('yi', 'guest-z').map((note) => note.text)).toEqual(['또 올게요']);
      expect(second.list('sejong', 'guest-z').map((note) => [note.text, note.tr.ko, note.name])).toEqual([['I was here', '다녀갑니다', 'Emma']]);
      expect(second.list('sejong', 'guest-b')).toEqual([]);
      expect(second.allowance('guest-a', 'sejong')).toBe('place');
      // An unreadable file is an empty guestbook, not a crash.
      expect(new Notes(join(dir, 'nothing-here')).counts()).toEqual({});
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
