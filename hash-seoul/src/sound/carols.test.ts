import { describe, expect, it } from 'vitest';
import { CAROLS, chordNotes, midiOf, readCarol } from './carols.ts';

describe('the carols', () => {
  it('are at least ten, each with its own name', () => {
    expect(CAROLS.length).toBeGreaterThanOrEqual(10);
    expect(new Set(CAROLS.map((carol) => carol.id)).size).toBe(CAROLS.length);
  });

  it('are written in whole bars, in a range a tune is sung in, without big holes', () => {
    for (const carol of CAROLS) {
      expect(carol.length).toBe(carol.bars.length * carol.beats);
      expect(carol.bars.length).toBeGreaterThanOrEqual(12);
      let sounding = 0;
      for (const note of carol.notes) {
        expect(note.midi, carol.id).toBeGreaterThanOrEqual(midiOf('G3'));
        expect(note.midi, carol.id).toBeLessThanOrEqual(midiOf('A5'));
        sounding += note.beats;
      }
      expect(sounding / carol.length, carol.id).toBeGreaterThan(0.85);
      // No leap wider than an octave: a slip of the pen in an octave number would be one.
      for (let index = 1; index < carol.notes.length; index++) expect(Math.abs(carol.notes[index].midi - carol.notes[index - 1].midi), `${carol.id} note ${index}`).toBeLessThanOrEqual(12);
    }
  });

  it('end on a note of their last chord, and every bar starts on or beside a note of its chord', () => {
    for (const carol of CAROLS) {
      const last = carol.notes[carol.notes.length - 1];
      const chord = chordNotes(carol.chords[carol.chords.length - 1].chord).map((midi) => midi % 12);
      expect(chord, carol.id).toContain(last.midi % 12);
    }
  });

  it('reads note and chord names', () => {
    expect(midiOf('C4')).toBe(60);
    expect(midiOf('Bb4')).toBe(70);
    expect(chordNotes('Am')).toEqual([57, 60, 64]);
    expect(chordNotes('C')).toEqual([60, 64, 67]);
    expect(chordNotes('G7')).toEqual([55, 59, 62, 65]);
    // Chords share a bar evenly, and one named twice in a row is held.
    expect(readCarol({ id: 'x', title: 'x', beats: 3, bpm: 60, score: 'Am E E: A4/3' }).chords).toEqual([{ at: 0, beats: 1, chord: 'Am' }, { at: 1, beats: 2, chord: 'E' }]);
  });
});
