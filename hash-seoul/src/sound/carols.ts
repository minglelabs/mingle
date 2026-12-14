// The carols the square plays: sixteen old ones (all long out of copyright),
// written down as a melody over one chord a bar. Each is played three ways
// (music.ts): bright and quiet on the square, slow on a gayageum inside the
// palace, as a fairground organ on the carousel.
//
// A song is bars split by `|`; a bar is `Chord: notes`; a note is a name with
// its octave and, after `/`, its length in beats (1 when left out); `_` rests.

export type Note = { at: number; beats: number; midi: number };
export type Bar = { at: number; chord: string };
export type Carol = { id: string; title: string; beats: number; bpm: number; notes: Note[]; bars: Bar[]; length: number };

type Sheet = { id: string; title: string; beats: number; bpm: number; score: string };

const SHEETS: Sheet[] = [
  {
    id: 'jingle-bells', title: 'Jingle Bells', beats: 4, bpm: 112,
    score: `C: G3 E4 D4 C4 | C: G3/3 G3/.5 G3/.5 | C: G3 E4 D4 C4 | F: A3/4 | F: A3 F4 E4 D4 | G: B3/4 | G: G4 G4 F4 D4 | C: E4/4
      | C: G3 E4 D4 C4 | C: G3/4 | C: G3 E4 D4 C4 | F: A3/4 | Dm: A3 F4 E4 D4 | G: G4 G4 G4 G4 | G: A4 G4 F4 D4 | C: C4/2 G4/2
      | C: E4 E4 E4/2 | C: E4 E4 E4/2 | C: E4 G4 C4/1.5 D4/.5 | C: E4/4 | F: F4 F4 F4/1.5 F4/.5 | C: F4 E4 E4 E4/.5 E4/.5 | D: E4 D4 D4 E4 | G: D4/2 G4/2
      | C: E4 E4 E4/2 | C: E4 E4 E4/2 | C: E4 G4 C4/1.5 D4/.5 | C: E4/4 | F: F4 F4 F4/1.5 F4/.5 | C: F4 E4 E4 E4/.5 E4/.5 | G: G4 G4 F4 D4 | C: C4/4`,
  },
  {
    id: 'silent-night', title: 'Silent Night', beats: 3, bpm: 84,
    score: `C: G4/1.5 A4/.5 G4 | C: E4/3 | C: G4/1.5 A4/.5 G4 | C: E4/3 | G: D5/2 D5 | G: B4/3 | C: C5/2 C5 | C: G4/3
      | F: A4/2 A4 | F: C5/1.5 B4/.5 A4 | C: G4/1.5 A4/.5 G4 | C: E4/3 | F: A4/2 A4 | F: C5/1.5 B4/.5 A4 | C: G4/1.5 A4/.5 G4 | C: E4/3
      | G: D5/2 D5 | G: F5/1.5 D5/.5 B4 | C: C5/3 | C: E5/3 | C: C5 G4 E4 | G: G4/1.5 F4/.5 D4 | C: C4/3 | C: _/3`,
  },
  {
    id: 'deck-the-halls', title: 'Deck the Halls', beats: 4, bpm: 120,
    score: `C: G4/1.5 F4/.5 E4 D4 | C: C4 D4 E4 C4 | G: D4/.5 E4/.5 F4/.5 D4/.5 E4/1.5 D4/.5 | C: C4 B3 C4/2
      | C: G4/1.5 F4/.5 E4 D4 | C: C4 D4 E4 C4 | G: D4/.5 E4/.5 F4/.5 D4/.5 E4/1.5 D4/.5 | C: C4 B3 C4/2
      | G: D4/1.5 E4/.5 F4 D4 | C: E4/1.5 F4/.5 G4 D4 | G: E4/.5 F#4/.5 G4 A4/.5 B4/.5 C5 | G: B4 A4 G4/2
      | C: G4/1.5 F4/.5 E4 D4 | C: C4 D4 E4 C4 | F: A4/.5 A4/.5 A4/.5 A4/.5 G4/1.5 F4/.5 | C: E4 D4 C4/2`,
  },
  {
    id: 'joy-to-the-world', title: 'Joy to the World', beats: 2, bpm: 96,
    score: `C: C5 B4/.75 A4/.25 | C: G4/1.5 F4/.5 | G: E4 D4 | C: C4/1.5 G4/.5 | F: A4/1.5 A4/.5 | G: B4/1.5 B4/.5 | C: C5/1.5 C5/.5
      | C: C5/.5 B4/.5 A4/.5 G4/.5 | C: G4/.75 F4/.25 E4/.5 C5/.5 | C: C5/.5 B4/.5 A4/.5 G4/.5 | C: G4/.75 F4/.25 E4/.5 E4/.5
      | C: E4/.5 E4/.5 E4/.5 E4/.25 F4/.25 | C: G4/1.5 F4/.25 E4/.25 | G: D4/.5 D4/.5 D4/.5 D4/.25 E4/.25 | G: F4/1.5 E4/.25 D4/.25
      | F: C4/.5 C5 A4/.5 | C: G4/.75 F4/.25 E4/.5 F4/.5 | G: E4 D4 | C: C4/2`,
  },
  {
    id: 'we-wish-you', title: 'We Wish You a Merry Christmas', beats: 3, bpm: 132,
    score: `C: _/2 G4 | C: C5 C5/.5 D5/.5 C5/.5 B4/.5 | F: A4 A4 A4 | D: D5 D5/.5 E5/.5 D5/.5 C5/.5 | G: B4 G4 G4
      | Em: E5 E5/.5 F5/.5 E5/.5 D5/.5 | Am: C5 A4 G4/.5 G4/.5 | G: A4 D5 B4 | C: C5/2 G4
      | C: C5 C5 C5 | G: B4/2 B4 | Am: C5 B4 A4 | G: G4/2 D5 | C: E5 D5 C5 | C: G5 G4 G4/.5 G4/.5 | G: A4 D5 B4 | C: C5/3`,
  },
  {
    id: 'o-christmas-tree', title: 'O Christmas Tree', beats: 3, bpm: 100,
    score: `C: _/2 G4 | C: C5/.75 C5/.25 C5 D5 | C: E5/.75 E5/.25 E5/1.5 E5/.5 | G: D5/.5 E5/.5 F5 B4 | C: D5 C5 G4
      | C: C5/.75 C5/.25 C5 D5 | C: E5/.75 E5/.25 E5/1.5 E5/.5 | G: D5/.5 E5/.5 F5 B4 | C: D5 C5 _/.5 G5/.5
      | C: G5/.5 E5/.5 A5/1.5 G5/.5 | Dm: G5/.5 F5/.5 F5/1.5 F5/.5 | G: F5/.5 D5/.5 G5/1.5 F5/.5 | C: F5/.5 E5/.5 E5 G4
      | C: C5/.75 C5/.25 C5 D5 | C: E5/.75 E5/.25 E5/1.5 E5/.5 | G: D5/.5 E5/.5 F5 B4 | C: D5 C5 _`,
  },
  {
    id: 'first-noel', title: 'The First Noel', beats: 3, bpm: 96,
    score: `C: _/2 E4/.5 D4/.5 | C: C4/1.5 D4/.5 E4/.5 F4/.5 | C: G4/2 A4/.5 B4/.5 | F: C5 B4 A4 | C: G4/2 A4/.5 B4/.5 | F: C5 B4 A4 | G: G4 A4 B4 | C: C5 G4 F4 | C: E4/2 E4/.5 D4/.5
      | C: C4/1.5 D4/.5 E4/.5 F4/.5 | C: G4/2 A4/.5 B4/.5 | F: C5 B4 A4 | C: G4/2 A4/.5 B4/.5 | F: C5 B4 A4 | G: G4 A4 B4 | C: C5 G4 F4 | C: E4/2 E4/.5 D4/.5
      | C: C4/1.5 D4/.5 E4/.5 F4/.5 | C: G4/2 C5/.5 B4/.5 | F: A4/2 A4 | C: G4/3 | F: C5 B4 A4 | G: G4 A4 B4 | C: C5 G4 F4 | C: E4/3`,
  },
  {
    id: 'hark-the-herald', title: 'Hark! The Herald Angels Sing', beats: 4, bpm: 108,
    score: `C: G3 C4 C4/1.5 B3/.5 | C: C4 E4 E4 D4 | C: G4 G4 G4/1.5 F4/.5 | G: E4 D4 E4/2 | C: G3 C4 C4/1.5 B3/.5 | C: C4 E4 E4 D4 | G: G4 D4 D4/1.5 B3/.5 | G: B3 A3 G3/2
      | C: G4 G4 G4 C4 | G: F4 E4 E4 D4 | C: G4 G4 G4 C4 | G: F4 E4 E4 D4 | F: A4 A4 A4 G4 | Dm: F4 E4 F4/2 | C: D4 E4/.5 F4/.5 G4/1.5 C4/.5 | G: C4 D4 E4/2
      | F: A4/1.5 A4/.5 A4 G4 | Dm: F4 E4 F4/2 | C: D4 E4/.5 F4/.5 G4/1.5 C4/.5 | C: C4 D4 C4/2`,
  },
  {
    id: 'o-come-all-ye-faithful', title: 'O Come, All Ye Faithful', beats: 4, bpm: 104,
    score: `C: _/3 C4 | C: C4/2 G3 C4 | G: D4/2 G3/2 | C: E4 D4 E4 F4 | G: E4/2 D4 C4 | Am: C4/2 B3 A3 | G: B3 C4 D4 E4 | D: B3/2 A3/1.5 G3/.5 | G: G3/3 _
      | C: G4/2 F4 E4 | C: F4/2 E4/2 | G: D4 E4 C4 D4 | G: B3/1.5 A3/.5 G3 C4 | C: C4 B3 C4 D4 | C: C4/2 G3 E4 | C: E4 D4 E4 F4 | G: E4/2 D4 E4
      | F: F4 E4 D4 C4 | G: B3/2 C4 F4 | C: E4/2 D4/1.5 C4/.5 | C: C4/4`,
  },
  {
    id: 'angels-we-have-heard', title: 'Angels We Have Heard on High', beats: 4, bpm: 112,
    score: `C: E4 E4 E4 G4 | C: G4/1.5 F4/.5 E4/2 | C: E4 D4 E4 G4 | C: E4/1.5 D4/.5 C4/2 | C: E4 E4 E4 G4 | C: G4/1.5 F4/.5 E4/2 | C: E4 D4 E4 G4 | C: E4/1.5 D4/.5 C4/2
      | Am: G4/2 A4/.5 G4/.5 F4/.5 E4/.5 | Dm: F4/2 G4/.5 F4/.5 E4/.5 D4/.5 | C: E4/2 F4/.5 E4/.5 D4/.5 C4/.5 | G: D4/1.5 G3/.5 G3/2 | C: C4 D4 E4 F4 | G: E4/2 D4/2
      | Am: G4/2 A4/.5 G4/.5 F4/.5 E4/.5 | Dm: F4/2 G4/.5 F4/.5 E4/.5 D4/.5 | C: E4/2 F4/.5 E4/.5 D4/.5 C4/.5 | G: D4/1.5 G3/.5 G3/2 | C: C4 D4 E4 F4 | G: E4/2 D4/2 | C: C4/4`,
  },
  {
    id: 'god-rest-ye', title: 'God Rest Ye Merry, Gentlemen', beats: 4, bpm: 116,
    score: `Am: _/3 A3 | Am: A3 E4 E4 D4 | Am: C4 B3 A3 G3 | F: A3 B3 C4 D4 | E: E4/3 A3 | Am: A3 E4 E4 D4 | Am: C4 B3 A3 G3 | F: A3 B3 C4 D4 | E: E4/3 E4
      | F: F4 D4 E4 F4 | C: G4 A4 E4 D4 | Am: C4 A3 B3 C4 | G: D4/2 C4 D4 | C: E4/2 F4 E4 | E: E4 D4 C4 B3 | Am: A3/2 C4/.5 B3/.5 A3 | G: D4/2 C4 D4
      | C: E4 F4 G4 A4 | E: E4 D4 C4 B3 | Am: A3/4`,
  },
  {
    id: 'away-in-a-manger', title: 'Away in a Manger', beats: 3, bpm: 92,
    score: `C: _/2 G4 | C: G4/1.5 F4/.5 E4 | C: E4 D4 C4 | F: C4 B3 A3 | C: G3/2 G3 | G: G3/1.5 A3/.5 G3 | G: G3 D4 B3 | G: A3 G3 C4 | C: E4/2 G4
      | C: G4/1.5 F4/.5 E4 | C: E4 D4 C4 | F: C4 B3 A3 | C: G3/2 G3 | G: F4/1.5 E4/.5 D4 | C: E4 D4 C4 | G: D4 A3 B3 | C: C4/3`,
  },
  {
    id: 'good-king-wenceslas', title: 'Good King Wenceslas', beats: 4, bpm: 116,
    score: `C: C4 C4 C4 D4 | C: C4 C4 G3/2 | F: A3 G3 A3 B3 | C: C4/2 C4/2 | C: C4 C4 C4 D4 | C: C4 C4 G3/2 | F: A3 G3 A3 B3 | C: C4/2 C4/2
      | C: G4 F4 E4 D4 | C: E4 D4 C4/2 | F: A3 G3 A3 B3 | C: C4/2 C4/2 | G: G3 G3 A3 B3 | G: C4 C4 D4/2 | C: G4 F4 E4 D4 | F: C4/2 F4/2 | C: C4/4`,
  },
  {
    id: 'auld-lang-syne', title: 'Auld Lang Syne', beats: 4, bpm: 96,
    score: `C: _/3 G3 | C: C4/1.5 C4/.5 C4 E4 | G: D4/1.5 C4/.5 D4 E4 | C: C4/1.5 C4/.5 E4 G4 | F: A4/3 A4 | C: G4/1.5 E4/.5 E4 C4 | G: D4/1.5 C4/.5 D4 E4 | F: C4/1.5 A3/.5 A3 G3 | C: C4/3 A4
      | C: G4/1.5 E4/.5 E4 C4 | G: D4/1.5 C4/.5 D4 A4 | C: G4/1.5 E4/.5 E4 G4 | F: A4/3 C5 | C: G4/1.5 E4/.5 E4 C4 | G: D4/1.5 C4/.5 D4 E4 | F: C4/1.5 A3/.5 A3 G3 | C: C4/4`,
  },
  {
    id: 'carol-of-the-bells', title: 'Carol of the Bells', beats: 3, bpm: 152,
    score: `Gm: Bb4 A4/.5 Bb4/.5 G4 | Gm: Bb4 A4/.5 Bb4/.5 G4 | Gm: Bb4 A4/.5 Bb4/.5 G4 | Gm: Bb4 A4/.5 Bb4/.5 G4
      | Gm: Bb4 A4/.5 Bb4/.5 G4 | F: Bb4 A4/.5 Bb4/.5 G4 | Eb: Bb4 A4/.5 Bb4/.5 G4 | Dm: Bb4 A4/.5 Bb4/.5 G4
      | Gm: D5 C5/.5 D5/.5 Bb4 | F: D5 C5/.5 D5/.5 Bb4 | Eb: D5 C5/.5 D5/.5 Bb4 | Dm: D5 C5/.5 D5/.5 Bb4
      | Gm: Bb4 A4/.5 Bb4/.5 G4 | F: Bb4 A4/.5 Bb4/.5 G4 | Eb: Bb4 A4/.5 Bb4/.5 G4 | Gm: G4/3`,
  },
  {
    id: 'ding-dong-merrily', title: 'Ding Dong Merrily on High', beats: 4, bpm: 120,
    score: `C: C5 C5 D5/.5 C5/.5 B4/.5 A4/.5 | G: G4/3 G4 | F: A4 C5 C5 B4 | C: C5/2 C5/2 | C: C5 C5 D5/.5 C5/.5 B4/.5 A4/.5 | G: G4/3 G4 | F: A4 C5 C5 B4 | C: C5/2 C5/2
      | C: G5/1.5 F5/.5 E5/.5 F5/.5 G5/.5 E5/.5 | F: F5/1.5 E5/.5 D5/.5 E5/.5 F5/.5 D5/.5 | Am: E5/1.5 D5/.5 C5/.5 D5/.5 E5/.5 C5/.5 | G: D5/1.5 C5/.5 B4/.5 C5/.5 D5/.5 B4/.5
      | F: C5/1.5 B4/.5 A4/.5 B4/.5 C5/.5 A4/.5 | G: B4/1.5 A4/.5 G4 G4 | F: A4 C5 C5 B4 | C: C5/2 C5/2`,
  },
];

const STEPS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** 'F#4' → 66, 'Bb3' → 58. */
export function midiOf(name: string): number {
  const match = /^([A-G])([#b]?)(-?\d)$/.exec(name);
  if (!match) throw new Error(`not a note: ${name}`);
  return STEPS[match[1]] + (match[2] === '#' ? 1 : match[2] === 'b' ? -1 : 0) + 12 * (Number(match[3]) + 1);
}

/** The three notes of a chord, from its root in the octave of middle C downward: 'Am' → A3 C4 E4 as midi. */
export function chordNotes(chord: string): [number, number, number] {
  const match = /^([A-G][#b]?)(m?)$/.exec(chord);
  if (!match) throw new Error(`not a chord: ${chord}`);
  let root = midiOf(`${match[1]}3`);
  if (root < 53) root += 12;
  return [root, root + (match[2] ? 3 : 4), root + 7];
}

export function readCarol(sheet: Sheet): Carol {
  const notes: Note[] = [];
  const bars: Bar[] = [];
  let at = 0;
  for (const [index, raw] of sheet.score.split('|').entries()) {
    const [chord, body] = raw.split(':').map((part) => part.trim());
    chordNotes(chord);
    bars.push({ at, chord });
    let used = 0;
    for (const token of body.split(/\s+/)) {
      const [name, length] = token.split('/');
      const beats = length === undefined ? 1 : Number(length);
      if (!(beats > 0)) throw new Error(`${sheet.id}, bar ${index + 1}: a length of ${length}`);
      if (name !== '_') notes.push({ at: at + used, beats, midi: midiOf(name) });
      used += beats;
    }
    if (Math.abs(used - sheet.beats) > 1e-6) throw new Error(`${sheet.id}, bar ${index + 1}: ${used} beats in a bar of ${sheet.beats}`);
    at += sheet.beats;
  }
  return { id: sheet.id, title: sheet.title, beats: sheet.beats, bpm: sheet.bpm, notes, bars, length: at };
}

export const CAROLS: Carol[] = SHEETS.map(readCarol);
