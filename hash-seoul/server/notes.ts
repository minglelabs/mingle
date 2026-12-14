// The guestbook: a line a visitor leaves at a place, read later by whoever
// walks up to that place's board, each in their own language. One file on
// this server (SEOUL_DATA_DIR) holds it, shared by every copy of the map.
//
// What keeps it readable with nobody watching:
//  - one short line, no links, addresses, handles or phone numbers
//  - a person leaves three a day, one per place; a network address has a
//    daily ceiling too (a device id is only what the browser says it is)
//  - anybody can report a note: it is gone for them at once, and for
//    everybody once three people did (it stays in the file for a person to judge)
//  - the writer can take their own back
// The operator's list, hide, show and delete are in index.ts (/internal/notes).

import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { NOTE_BOARD_BY_PLACE } from '../shared/map.ts';
import { NOTES_PER_DAY, NOTES_SHOWN, NOTE_MIN, cleanNoteText, noteHasContact, sanitizeName, seoulDay, type NoteAllowance, type NoteRefusal } from '../shared/protocol.ts';

export type StoredNote = {
  id: string;
  place: string;
  /** The writer's ticket subject. Never sent to a page. */
  sub: string;
  name: string;
  lang: string;
  text: string;
  ts: number;
  /** Left right after a picture taken there. */
  photo?: true;
  /** Translations by language code, filled in as they are made. */
  tr: Record<string, string>;
  /** The subjects of the people who reported it. */
  reports: string[];
  /** Why nobody sees it any more, if so. */
  hidden?: 'reports' | 'operator';
};

/** This many different people reporting a note hides it for everybody. */
export const REPORTS_TO_HIDE = 3;
/** Notes one network address may leave in a day: several people's worth (a home or a cafe shares one). */
const ADDRESS_NOTES_PER_DAY = NOTES_PER_DAY * 4;
/** Older notes of a place than this many are dropped. */
const KEPT_PER_PLACE = 300;

type Writer = { day: number; places: string[] };
type Saved = { v: 1; notes: StoredNote[]; writers: Record<string, Writer> };

export class Notes {
  /** Oldest first. */
  private notes: StoredNote[] = [];
  private readonly writers = new Map<string, Writer>();
  private readonly addresses = new Map<string, { day: number; count: number }>();
  private readonly file: string;
  private dirty = false;
  private seq = 0;
  /** Replaced in tests to move the clock. */
  now: () => number = Date.now;
  /** Called when the number of notes people can see at a place changed. */
  onCount: ((place: string, count: number) => void) | null = null;

  constructor(dataDir = '') {
    this.file = dataDir ? join(dataDir, 'place-notes.json') : '';
    if (!this.file) return;
    try {
      const saved = JSON.parse(readFileSync(this.file, 'utf8')) as Partial<Saved>;
      for (const note of Array.isArray(saved.notes) ? saved.notes : []) {
        if (!note || typeof note.id !== 'string' || typeof note.text !== 'string' || !NOTE_BOARD_BY_PLACE[note.place]) continue;
        this.notes.push({ ...note, tr: note.tr && typeof note.tr === 'object' ? note.tr : {}, reports: Array.isArray(note.reports) ? note.reports : [] });
      }
      for (const [sub, writer] of Object.entries(saved.writers ?? {})) {
        if (writer && typeof writer.day === 'number' && Array.isArray(writer.places)) this.writers.set(sub, writer);
      }
    } catch {
      // First run, or an unreadable file: an empty guestbook.
    }
  }

  private today(): number {
    return seoulDay(this.now());
  }

  private writer(sub: string): Writer {
    const writer = this.writers.get(sub);
    return writer && writer.day === this.today() ? writer : { day: this.today(), places: [] };
  }

  private addressCount(ip: string): number {
    if (!ip || isLoopback(ip)) return 0;
    const entry = this.addresses.get(ip);
    return entry && entry.day === this.today() ? entry.count : 0;
  }

  /** A note left, taken back, hidden or shown: on disk at once (a server stopped hard before the timer must not lose it). */
  private changed(place: string): void {
    this.dirty = true;
    this.flush();
    this.onCount?.(place, this.count(place));
  }

  /** Notes of a place that people can see. */
  count(place: string): number {
    let count = 0;
    for (const note of this.notes) if (note.place === place && !note.hidden) count++;
    return count;
  }

  counts(): Record<string, number> {
    const counts: Record<string, number> = {};
    for (const note of this.notes) if (!note.hidden) counts[note.place] = (counts[note.place] ?? 0) + 1;
    return counts;
  }

  get(id: string): StoredNote | null {
    return this.notes.find((note) => note.id === id) ?? null;
  }

  /** What a reader sees of a place: newest first, without what is hidden or what they reported themselves. */
  list(place: string, viewer: string, limit = NOTES_SHOWN): StoredNote[] {
    const shown: StoredNote[] = [];
    for (let index = this.notes.length - 1; index >= 0 && shown.length < limit; index--) {
      const note = this.notes[index];
      if (note.place === place && !note.hidden && !note.reports.includes(viewer)) shown.push(note);
    }
    return shown;
  }

  /** Whether this person may leave a note at this place now. */
  allowance(sub: string, place: string, ip = ''): NoteAllowance {
    const writer = this.writer(sub);
    if (writer.places.includes(place)) return 'place';
    if (writer.places.length >= NOTES_PER_DAY || this.addressCount(ip) >= ADDRESS_NOTES_PER_DAY) return 'limit';
    return 'ok';
  }

  add(input: { place: string; sub: string; ip?: string; name: string; lang: string; text: string; photo?: boolean }): { note: StoredNote } | { refused: NoteRefusal } {
    if (!NOTE_BOARD_BY_PLACE[input.place]) return { refused: 'far' };
    const text = cleanNoteText(input.text);
    if ([...text].length < NOTE_MIN) return { refused: 'text' };
    if (noteHasContact(text)) return { refused: 'link' };
    const ip = input.ip ?? '';
    const allowance = this.allowance(input.sub, input.place, ip);
    if (allowance !== 'ok') return { refused: allowance };
    const now = this.now();
    const note: StoredNote = {
      id: `n${now.toString(36)}${(this.seq++).toString(36)}${Math.random().toString(36).slice(2, 5)}`,
      place: input.place,
      sub: input.sub,
      name: sanitizeName(input.name, '…'),
      lang: input.lang,
      text,
      ...(input.photo ? { photo: true as const } : {}),
      ts: now,
      tr: {},
      reports: [],
    };
    this.notes.push(note);
    const writer = this.writer(input.sub);
    this.writers.set(input.sub, { day: writer.day, places: [...writer.places, input.place] });
    if (ip && !isLoopback(ip)) {
      if (this.addresses.size > 50_000) this.addresses.clear();
      this.addresses.set(ip, { day: this.today(), count: this.addressCount(ip) + 1 });
    }
    // Only the newest of a place are kept.
    let ofPlace = 0;
    for (const entry of this.notes) if (entry.place === input.place) ofPlace++;
    if (ofPlace > KEPT_PER_PLACE) {
      const oldest = this.notes.findIndex((entry) => entry.place === input.place);
      this.notes.splice(oldest, 1);
    }
    this.changed(input.place);
    return { note };
  }

  /** The writer takes their own note back. It does not give the day's turn back. */
  remove(id: string, sub: string): StoredNote | null {
    const index = this.notes.findIndex((note) => note.id === id && note.sub === sub);
    if (index < 0) return null;
    const [note] = this.notes.splice(index, 1);
    this.changed(note.place);
    return note;
  }

  /** Somebody else finds a note out of place. The note, when the report counted (once per person, never one's own). */
  report(id: string, sub: string): StoredNote | null {
    const note = this.get(id);
    if (!note || note.sub === sub || note.reports.includes(sub)) return null;
    note.reports.push(sub);
    this.dirty = true;
    if (!note.hidden && note.reports.length >= REPORTS_TO_HIDE) {
      note.hidden = 'reports';
      this.changed(note.place);
    }
    this.flush();
    return note;
  }

  setTranslations(id: string, translations: Record<string, string>): void {
    const note = this.get(id);
    if (!note) return;
    for (const [lang, text] of Object.entries(translations)) {
      if (typeof text === 'string' && text.trim()) note.tr[lang] = text.trim();
    }
    this.dirty = true;
  }

  /** The operator's decision on a note (see /internal/notes). */
  moderate(id: string, action: 'hide' | 'show' | 'delete'): boolean {
    const index = this.notes.findIndex((note) => note.id === id);
    if (index < 0) return false;
    const note = this.notes[index];
    if (action === 'delete') this.notes.splice(index, 1);
    else if (action === 'hide') note.hidden = 'operator';
    else {
      // Shown again on purpose: the reports that hid it are settled.
      delete note.hidden;
      note.reports = [];
    }
    this.changed(note.place);
    return true;
  }

  /** Everything, hidden notes and reports included: for the operator. */
  all(): StoredNote[] {
    return this.notes.slice();
  }

  /** Writes the file if anything changed (called on a timer and at shutdown). */
  flush(): void {
    if (!this.file || !this.dirty) return;
    this.dirty = false;
    try {
      const today = this.today();
      const writers: Record<string, Writer> = {};
      for (const [sub, writer] of this.writers) {
        if (writer.day === today) writers[sub] = writer;
        else this.writers.delete(sub);
      }
      mkdirSync(join(this.file, '..'), { recursive: true });
      const temporary = `${this.file}.tmp`;
      writeFileSync(temporary, JSON.stringify({ v: 1, notes: this.notes, writers } satisfies Saved));
      renameSync(temporary, this.file);
    } catch (error) {
      console.warn(`[notes] could not save: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
}

function isLoopback(ip: string): boolean {
  return ip === '::1' || ip.startsWith('127.') || ip.startsWith('::ffff:127.');
}
