// The carols the square plays: old ones only, all long out of copyright (every
// tune was in print before 1929), written down as a melody over its chords.
// Each is played three ways (music.ts): bright and quiet on the square, slow on
// a gayageum inside the palace, as a fairground organ on the carousel.
//
// A song is bars split by `|`; a bar is `Chords: notes`; a note is a name with
// its octave and, after `/`, its length in beats (1 when left out); `_` rests.
// A chord is a triad (`G`, `Em`) or a seventh (`D7`, `Am7`); two or more chords
// share the bar evenly (`C G:` is half and half, `Am D D:` a third and the rest).
// A tune in 6/8 counts its eighths as beats (`beats: 6`) and is felt in two.

export type Note = { at: number; beats: number; midi: number };
export type Bar = { at: number; chord: string };
/** One chord and how long it sounds. */
export type Harmony = { at: number; beats: number; chord: string };
export type Carol = {
  id: string; title: string; beats: number; bpm: number; notes: Note[]; bars: Bar[]; chords: Harmony[]; length: number;
  /** Beats to one felt beat: 3 for a tune in 6/8, else 1. */
  pulse: number;
};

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
  {
    id: 'we-three-kings', title: 'We Three Kings', beats: 6, bpm: 180,
    score: `Em: B4/2 A4 G4/2 E4 | B7 Em: F#4 G4 F#4 E4/3 | Em: B4/2 A4 G4/2 E4 | B7 Em: F#4 G4 F#4 E4/3
      | G D: G4/2 G4 A4/2 A4 | G D7: B4/2 B4 D5 C5 B4 | Am Em B7: A4 B4 A4 G4/2 F#4 | Em: E4/3 _/3 | D7: F#4/3 A4/3
      | G: G4/2 G4 G4/2 D4 | C G: G4/2 E4 G4/3 | G: G4/2 G4 G4/2 D4 | C G: G4/2 E4 G4/3
      | Em D: G4/2 G4 A4/2 B4 | C D: C5/2 B4 A4/2 B4 | G: G4/2 G4 G4/2 D4 | C G: G4/2 E4 G4/3`,
  },
  {
    id: 'it-came-upon', title: 'It Came Upon the Midnight Clear', beats: 6, bpm: 168,
    score: `C: _/5 G4 | C Dm: E5/2 D5 D5 C5 A4 | C: G4/2 A4 G4/2 G4 | F D7: A4 B4 C5 C5 D5 E5 | G: D5/5 G4
      | C Dm: E5/2 D5 D5 C5 A4 | C: G4/2 A4 G4/2 G4 | F G7: A4/2 A4 B4 A4 G4 | C: C5/5 E5
      | E7: E5/2 E4 E4 F4 G#4 | Am: A4/2 B4 C5/2 E5 | G D7: D5 C5 B4 A4 B4 A4 | G G7: G4/5 G4
      | C Dm: E5/2 D5 D5 C5 A4 | C: G4/2 A4 G4/2 G4 | F G7: A4/2 A4 B4 A4 G4 | C: C5/6`,
  },
  {
    id: 'what-child', title: 'What Child Is This (Greensleeves)', beats: 3, bpm: 104,
    score: `Em: _/2 E4 | Em: G4/2 A4 | G: B4/1.5 C5/.5 B4 | D: A4/2 F#4 | Bm: D4/1.5 E4/.5 F#4 | Em: G4/2 E4 | Em: E4/1.5 D#4/.5 E4 | B7: F#4/2 D#4 | B7 B7 Em: B3/2 E4
      | Em: G4/2 A4 | G: B4/1.5 C5/.5 B4 | D: A4/2 F#4 | Bm: D4/1.5 E4/.5 F#4 | Em: G4/1.5 F#4/.5 E4 | B7: D#4/1.5 C#4/.5 D#4 | Em: E4/3 | Em: _/3
      | G: D5/3 | G: D5/1.5 C#5/.5 B4 | D: A4/2 F#4 | Bm: D4/1.5 E4/.5 F#4 | Em: G4/2 E4 | Em: E4/1.5 D#4/.5 E4 | B7: F#4/2 D#4 | B7: B4/3
      | G: D5/3 | G: D5/1.5 C#5/.5 B4 | D: A4/2 F#4 | Bm: D4/1.5 E4/.5 F#4 | Em: G4/1.5 F#4/.5 E4 | B7: D#4/1.5 C#4/.5 D#4 | Em: E4/3`,
  },
  {
    id: 'good-christian-men', title: 'Good Christian Men, Rejoice (In dulci jubilo)', beats: 6, bpm: 192,
    score: `G: _/5 G4 | G: G4/2 G4 B4/2 C5 | G D: D5/2 E5 D5/2 D5 | G: G4/2 G4 B4/2 C5 | G D: D5/2 E5 D5/2 D5
      | G D7: D5/2 E5 D5/2 C5 | Em: B4/2 A4 G4/2 G4 | D G: A4/2 A4 B4/2 A4 | Em: G4/2 A4 B4/2 B4
      | G D7: D5/2 E5 D5/2 C5 | Em: B4/2 A4 G4/2 G4 | D G: A4/2 A4 B4/2 A4 | Em Bm: G4/2 A4 B4/2 B4
      | C D: E4/2 E4 F#4 E4 F#4 | G D: G4/3 D5/3 | G D7: B4/2 B4 A4 G4 A4 | G: G4/6`,
  },
  {
    id: 'i-saw-three-ships', title: 'I Saw Three Ships', beats: 6, bpm: 228,
    score: `G: _/5 D4 | G D: G4/2 G4 A4/2 B4 | G D7: D5/2 B4 A4/2 C5 | G: B4/2 G4 G4/2 B4 | D: A4/2 F#4 D4/2 D4
      | G D: G4/2 G4 A4/2 B4 | G D7: D5/2 B4 A4/2 C5 | G: B4/2 G4 G4 A4 B4 | D G: A4/3 G4/2 D4
      | G D: G4/2 G4 A4/2 B4 | G D7: D5/2 B4 A4/2 C5 | G: B4/2 G4 G4/2 B4 | D: A4/2 F#4 D4/2 D4
      | G D: G4/2 G4 A4/2 B4 | G D7: D5/2 B4 A4/2 C5 | G: B4/2 G4 G4 A4 B4 | D G: A4/3 G4/3`,
  },
  {
    id: 'holly-and-ivy', title: 'The Holly and the Ivy', beats: 3, bpm: 132,
    score: `G: _/2 G4 | G G C: G4/.5 G4/.5 G4 E5 | G: D5 B4/1.5 G4/.5 | G G C: G4/.5 G4/.5 G4 E5 | D: D5/2 D5/.5 C5/.5
      | G: B4/.5 A4/.5 G4 B4/.5 B4/.5 | Am D G: E4/.5 E4/.5 D4 G4/.5 A4/.5 | G G D: B4/.5 C5/.5 B4 A4 | G: G4/2 _/.5 G4/.5
      | G G C: G4/.5 G4/.5 G4 E5 | G: D5 B4 G4/.5 G4/.5 | G G C: G4/.5 G4/.5 G4 E5 | D: D5/2 D5/.5 C5/.5
      | G: B4/.5 A4/.5 G4 B4 | Am D G: E4/.5 E4/.5 D4 G4/.5 A4/.5 | G G D: B4/.5 C5/.5 B4 A4 | G: G4/3`,
  },
  {
    id: 'il-est-ne', title: 'Il est né, le divin Enfant', beats: 4, bpm: 132,
    score: `G: D4 G4 G4 B4/.5 G4/.5 | G: D4 G4 G4/2 | G G G C: G4 G4/.5 A4/.5 B4 C5/.5 B4/.5 | D: A4 G4 A4/.5 F#4/.5 D4
      | G: D4 G4 G4 B4/.5 G4/.5 | G: D4 G4 G4/2 | G G G C: G4 G4/.5 A4/.5 B4 C5/.5 B4/.5 | D G: A4 D5 G4/2
      | G: B4 C5 D5 C5/.5 B4/.5 | C G: C5 E5 D5/2 | G G G C: B4 C5 D5 E5/.5 D5/.5 | Am G G D: C5 B4 B4 A4
      | G: B4 C5 D5 C5/.5 B4/.5 | C G: C5 E5 D5/2 | G G G C: B4 C5 D5 E5/.5 D5/.5 | Am G D D: C5 B4 A4/2
      | G: D4 G4 G4 B4/.5 G4/.5 | G: D4 G4 G4/2 | G G G C: G4 G4/.5 A4/.5 B4 C5/.5 B4/.5 | D: A4 G4 A4/.5 F#4/.5 D4
      | G: D4 G4 G4 B4/.5 G4/.5 | G: D4 G4 G4/2 | G G G C: G4 G4/.5 A4/.5 B4 C5/.5 B4/.5 | D G: A4 D5 G4/2`,
  },
  {
    id: 'once-in-royal', title: "Once in Royal David's City", beats: 4, bpm: 100,
    score: `D: _/2 D4 F#4 | G: G4/1.5 G4/.5 G4/.5 F#4/.5 G4/.5 A4/.5 | D G G G: A4 G4 G4 B4 | G G Em D: D5/1.5 B4/.5 B4/.5 A4/.5 G4/.5 F#4/.5 | G D: G4/2 D4 F#4
      | G: G4/1.5 G4/.5 G4/.5 F#4/.5 G4/.5 A4/.5 | D G G G: A4 G4 G4 B4 | G G Em D: D5/1.5 B4/.5 B4/.5 A4/.5 G4/.5 F#4/.5 | G C: G4/2 E5 E5
      | G Am: D5/1.5 G4/.5 C5 C5 | G C: B4/2 E5 E5 | G G Em D: D5/1.5 B4/.5 B4/.5 A4/.5 G4/.5 F#4/.5 | G: G4/4`,
  },
  {
    id: 'bleak-midwinter', title: 'In the Bleak Midwinter', beats: 4, bpm: 76,
    score: `G: B4/1.5 C5/.5 D5 B4 | D G: A4/2 G4/2 | Am: A4/1.5 B4/.5 A4 E4 | D: A4/4 | G: B4/1.5 C5/.5 D5 B4 | D Em: A4/2 G4/2 | Am D: A4 B4 A4/1.5 G4/.5 | G: G4/4
      | C: C5/1.5 B4/.5 C5 D5 | Am Em: E5/2 B4/2 | G Em: D5 B4 A4 G4 | D: F#4/4 | G: B4/1.5 C5/.5 D5 B4 | D G: A4/2 G4/2 | Am D: A4 B4 A4/1.5 G4/.5 | G: G4/4`,
  },
  {
    id: 'go-tell-it', title: 'Go Tell It on the Mountain', beats: 4, bpm: 112,
    score: `F Dm: A4/2 A4/.75 G4/.25 F4/.75 D4/.25 | F: C4/2 F4/2 | Gm Gm Bb C: G4/.5 G4 G4/.5 F4 G4 | F F Bb C: A4 C5 D5 C5
      | F Dm: A4/2 A4/.75 G4/.25 F4/.75 D4/.25 | F: C4/2 F4/1.5 G4/.5 | F C: A4 A4 G4/.75 F4/.25 G4 | F: F4/3 F4
      | F: A4 C5 C5 D5 | F: C5 A4/2 F4 | C C Bb C: G4 G4 F4 G4 | F: A4/3 F4 | F: A4 C5 C5 D5 | F: C5 A4/2 F4 | G7: G4 G4 F4 D4 | C C7: C4/2 Bb4/2
      | F Dm: A4/2 A4/.75 G4/.25 F4/.75 D4/.25 | F: C4/2 F4/2 | Gm Gm Bb C: G4/.5 G4 G4/.5 F4 G4 | F F Bb C: A4 C5 D5 C5
      | F Dm: A4/2 A4/.75 G4/.25 F4/.75 D4/.25 | F: C4/2 F4/1.5 G4/.5 | F C: A4 A4 G4/.75 F4/.25 G4 | F: F4/4`,
  },
  {
    id: 'infant-holy', title: 'Infant Holy, Infant Lowly', beats: 3, bpm: 104,
    score: `G: D4/.5 D4/.5 G4 G4 | D: F#4/.5 G4/.5 A4 A4 | G G C: B4/.5 C5/.5 D5 C5 | G: B4/.5 A4/.5 G4/2
      | G: D4/.5 D4/.5 G4 G4 | D: F#4/.5 G4/.5 A4 A4 | G G C: B4/.5 C5/.5 D5 C5 | G: B4/.5 A4/.5 G4/2
      | C: G4/.5 F#4/.5 E4 E4 | D: A4/.5 G4/.5 F#4 F#4 | G: B4/.5 A4/.5 G4 G4 | C D D: C5/.5 B4/.5 A4 A4
      | G G C: B4/.5 C5/.5 D5 C5 | G: B4/.5 A4/.5 G4/2 | G G C: B4/.5 C5/.5 D5 C5 | G: B4/.5 A4/.5 G4/2`,
  },
  {
    id: 'o-come-emmanuel', title: 'O Come, O Come, Emmanuel', beats: 4, bpm: 72,
    score: `Em: _/3.5 E4/.5 | Em Am: G4/.5 B4/.5 B4/.5 B4/.5 A4/.5 C5/.5 B4/.5 A4/.5 | G Em: G4/1.5 A4/.5 B4/.5 G4/.5 E4/.5 G4/.5 | D Em: A4/.5 F#4/.5 E4/.5 D4/.5 E4/1.5 A4/.5
      | Am Em: A4/.5 E4/.5 E4/.5 F#4/.5 G4 F#4/.5 E4/.5 | D G: D4/1.5 G4/.5 A4/.5 B4/.5 B4/.5 B4/.5 | Am G: A4/.5 C5/.5 B4/.5 A4/.5 G4/1.5 D5/.5
      | G Em: D5/1.5 B4/.5 B4/1.5 B4/.5 | Am G: A4/.5 C5/.5 B4/.5 A4/.5 G4/.5 A4/.5 B4/.5 G4/.5 | Em D Em Em: E4/.5 G4/.5 A4/.5 F#4/.5 E4/.5 D4/.5 E4/.5 E4/.5
      | Em Am: G4/.5 B4/.5 B4/.5 B4/.5 A4/.5 C5/.5 B4/.5 A4/.5 | G Em: G4/1.5 A4/.5 B4/.5 G4/.5 E4/.5 G4/.5 | D Em: A4/.5 F#4/.5 E4/.5 D4/.5 E4/1.5 A4/.5
      | Am Em: A4/.5 E4/.5 E4/.5 F#4/.5 G4 F#4/.5 E4/.5 | D G: D4/1.5 G4/.5 A4/.5 B4/.5 B4/.5 B4/.5 | Am G: A4/.5 C5/.5 B4/.5 A4/.5 G4/1.5 D5/.5
      | G Em: D5/1.5 B4/.5 B4/1.5 B4/.5 | Am G: A4/.5 C5/.5 B4/.5 A4/.5 G4/.5 A4/.5 B4/.5 G4/.5 | Em D Em Em: E4/.5 G4/.5 A4/.5 F#4/.5 E4/.5 D4/.5 E4`,
  },
  {
    id: 'up-on-the-housetop', title: 'Up on the Housetop', beats: 4, bpm: 120,
    score: `G: D5 D5/.5 E5/.5 D5 B4/.5 A4/.5 | G: G4 B4 D5/2 | C G: E5 E5 D5 B4 | D7: A4 D5 D5/2
      | G: D5 D5/.5 E5/.5 D5 B4/.5 A4/.5 | G: G4 B4 D5/2 | C G: E5 E5/.5 E5/.5 D5/.5 D5/.5 B4 | D7 G: A4 D5 G4/2
      | C: C5 C5 E5/2 | G: D5 D5/.5 D5/.5 B4/2 | Am: A4 C5 C5/2 | G: B4 D5/.5 D5/.5 G4 B4
      | G G7: D5 D5/.5 E5/.5 D5 B4 | C G C C: C5 D5 E5 _ | G: D5 D5/.5 E5/.5 D5/.5 D5/.5 B4 | D7 G: A4 D5 G4/2`,
  },
  {
    id: 'jolly-old-st-nicholas', title: 'Jolly Old Saint Nicholas', beats: 4, bpm: 116,
    score: `C G: E5/.5 E5/.5 E5/.5 E5/.5 D5/.5 D5/.5 D5 | Am C: C5/.5 C5/.5 C5/.5 C5/.5 E5/2 | F C: A4/.5 A4/.5 A4/.5 A4/.5 G4/.5 G4/.5 C5 | G: B4/.5 C5/.5 D5/.5 E5/.5 D5/2
      | C G: E5/.5 E5/.5 E5/.5 E5/.5 D5/.5 D5/.5 D5 | Am C: C5/.5 C5/.5 C5/.5 C5/.5 E5/2 | F C: A4/.5 A4/.5 A4/.5 A4/.5 G4/.5 G4/.5 C5 | G C: D5/.5 C5/.5 D5/.5 E5/.5 C5/2
      | C G: E5/.5 E5/.5 E5/.5 E5/.5 D5/.5 D5/.5 D5 | Am C: C5/.5 C5/.5 C5/.5 C5/.5 E5/2 | F C: A4/.5 A4/.5 A4/.5 A4/.5 G4/.5 G4/.5 C5 | G: B4/.5 C5/.5 D5/.5 E5/.5 D5/2
      | C G: E5/.5 E5/.5 E5/.5 E5/.5 D5/.5 D5/.5 D5 | Am C: C5/.5 C5/.5 C5/.5 C5/.5 E5/2 | F C: A4/.5 A4/.5 A4/.5 A4/.5 G4/.5 G4/.5 C5 | G C: D5/.5 C5/.5 D5/.5 E5/.5 C5/2`,
  },
  {
    id: 'o-little-town', title: 'O Little Town of Bethlehem', beats: 4, bpm: 84,
    score: `F: _/3 A4 | F: A4 A4 G#4 A4 | C7 Gm: C5 Bb4 D4 G4 | F C7: F4 E4/.5 F4/.5 G4 C4 | F: F4/3 A4 | F D7: A4 A4 D5 C5 | C7 Gm: C5 Bb4 D4 G4 | F F F C7: F4 E4/.5 F4/.5 A4 G4 | F: F4/3 A4
      | F F Gm Dm: A4 A4 G4 F4 | A: E4/2 E4 E4 | Dm A F Gm: D4 E4 F4 G4 | A A A A7: A4/3 A4 | F: A4 A4 G#4 A4 | Gm: C5 Bb4 D4 D5 | F Bb F C7: C5 F4 A4/1.5 G4/.5 | F: F4/4`,
  },
  {
    id: 'angels-from-the-realms', title: 'Angels from the Realms of Glory', beats: 4, bpm: 100,
    score: `C: _/2 G4 E4 | C: C5 G4 E5/1.5 D5/.5 | C F: C5 G4 A4 A4 | C G7: G4 C5 G4 F4 | C: E4/2 G4 E4 | C: C5 G4 E5/1.5 D5/.5 | Am E Am E: C5 B4 C5 B4
      | Am Am G D: A4 B4/.5 C5/.5 B4 A4 | G: G4/2 D5/1.5 D5/.5 | G C: B4 G4 E5/1.5 D5/.5 | F F Dm C: C5 A4 F5 E5 | Dm C G7 G7: D5 C5 C5 B4 | C: C5/4`,
  },
  {
    id: 'bring-a-torch', title: 'Bring a Torch, Jeannette, Isabella', beats: 6, bpm: 184,
    score: `G: D5/2 G4 G4 F#4 G4 | Am G D: A4 B4 C5 B4/2 A4 | G: D5/2 G4 G4 F#4 G4 | D G: A4 B4 A4 G4/2 _
      | G: D5/2 D5 D5 C5 B4 | Em G D: B4 A4 G4 G4/2 F#4 | C G: E4 F#4 G4 D4/2 D4 | Am Am G D: C5/2 C5 B4/2 A4
      | G D: G4/2 _ A4/2 _ | G D: B4 C5 B4 A4/2 D5 | G: B4/2 A4 G4/2 _ | D G: A4/2 _ B4 C5 B4 | D G: A4/2 D5 G4/3`,
  },
];

const STEPS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** 'F#4' → 66, 'Bb3' → 58. */
export function midiOf(name: string): number {
  const match = /^([A-G])([#b]?)(-?\d)$/.exec(name);
  if (!match) throw new Error(`not a note: ${name}`);
  return STEPS[match[1]] + (match[2] === '#' ? 1 : match[2] === 'b' ? -1 : 0) + 12 * (Number(match[3]) + 1);
}

/** The notes of a chord, from its root in the octave of middle C downward: 'Am' → A3 C4 E4, 'G7' → G3 B3 D4 F4 as midi. */
export function chordNotes(chord: string): number[] {
  const match = /^([A-G][#b]?)(m?)(7?)$/.exec(chord);
  if (!match) throw new Error(`not a chord: ${chord}`);
  let root = midiOf(`${match[1]}3`);
  if (root < 53) root += 12;
  const notes = [root, root + (match[2] ? 3 : 4), root + 7];
  if (match[3]) notes.push(root + 10);
  return notes;
}

export function readCarol(sheet: Sheet): Carol {
  const notes: Note[] = [];
  const bars: Bar[] = [];
  const chords: Harmony[] = [];
  let at = 0;
  for (const [index, raw] of sheet.score.split('|').entries()) {
    const [head, body] = raw.split(':').map((part) => part.trim());
    // The bar's chords share it evenly; one named twice in a row is held.
    const names = head.split(/\s+/);
    for (const [step, chord] of names.entries()) {
      chordNotes(chord);
      const beats = sheet.beats / names.length;
      const last = chords[chords.length - 1];
      if (step > 0 && last.chord === chord) last.beats += beats;
      else chords.push({ at: at + step * beats, beats, chord });
    }
    bars.push({ at, chord: names[0] });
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
  const pulse = sheet.beats % 3 === 0 && sheet.beats > 3 ? 3 : 1;
  return { id: sheet.id, title: sheet.title, beats: sheet.beats, bpm: sheet.bpm, notes, bars, chords, length: at, pulse };
}

/** The chord that sounds at a beat of the song. */
export function chordAt(carol: Carol, at: number): Harmony {
  let found = carol.chords[0];
  for (const harmony of carol.chords) {
    if (harmony.at > at + 1e-6) break;
    found = harmony;
  }
  return found;
}

export const CAROLS: Carol[] = SHEETS.map(readCarol);
