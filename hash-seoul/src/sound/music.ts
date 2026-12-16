// The square's background music, made on the spot with Web Audio (no sound
// files): the carols of carols.ts, shuffled, each played the way of the place
// the visitor is in, twice through, with a second voice the second time.
//   square: quiet and bright, as a shop street plays them today: a bell-like
//           electric piano, a soft pad, a bass and sleigh bells.
//   palace: slow, on a gayageum (plucked, slid into, shaken on long notes)
//           over a janggu, as inside the palace walls.
//   fair:   a fairground organ with an oom-pah under it, on the carousel.
// A whole song is scheduled at once, so a page whose timers are slowed down
// (a tab in the back) keeps time. It plays only while the page's sound is on.

import { CAROLS, chordAt, chordNotes, type Carol } from './carols.ts';

export type MusicStyle = 'square' | 'palace' | 'fair';

/** How loud the music is under everything else; lower still while the visitor is in a talk. */
const LEVEL: Record<MusicStyle, number> = { square: 0.2, palace: 0.13, fair: 0.34 };
const TALK_SHARE = 0.3;
/** How fast each place plays a tune, against the pace it is written in. */
const PACE: Record<MusicStyle, number> = { square: 0.92, palace: 0.7, fair: 1.22 };
/** Between two songs. */
const GAP_SEC = 2.5;
const FADE_SEC = 1.2;

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

type Sink = { context: BaseAudioContext; out: AudioNode; noise: AudioBuffer; sources: AudioScheduledSourceNode[] };

function noiseBuffer(context: BaseAudioContext): AudioBuffer {
  const length = Math.floor(context.sampleRate);
  const buffer = context.createBuffer(1, length, context.sampleRate);
  const data = buffer.getChannelData(0);
  // The same hiss every time: a song drawn twice is the same song.
  let seed = 12345;
  for (let index = 0; index < length; index++) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    data[index] = seed / 2147483648 - 1;
  }
  return buffer;
}

/** One voice: an oscillator through its own loudness curve (quick in, dying away). */
function voice(sink: Sink, type: OscillatorType, freq: number, at: number, hold: number, peak: number, attack: number, tail: number, into: AudioNode = sink.out): OscillatorNode {
  const { context } = sink;
  const oscillator = context.createOscillator();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(freq, at);
  const gain = context.createGain();
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(peak, at + attack);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, peak * 0.5), at + Math.max(attack + 0.01, hold));
  gain.gain.exponentialRampToValueAtTime(0.0001, at + hold + tail);
  oscillator.connect(gain).connect(into);
  oscillator.start(at);
  oscillator.stop(at + hold + tail + 0.05);
  sink.sources.push(oscillator);
  return oscillator;
}

/** A short burst of hiss through a filter: a sleigh bell, a cymbal, the slap of a drum skin. */
function hiss(sink: Sink, at: number, length: number, peak: number, kind: BiquadFilterType, freq: number, q = 1): void {
  const { context } = sink;
  const source = context.createBufferSource();
  source.buffer = sink.noise;
  const filter = context.createBiquadFilter();
  filter.type = kind;
  filter.frequency.value = freq;
  filter.Q.value = q;
  const gain = context.createGain();
  gain.gain.setValueAtTime(peak, at);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  source.connect(filter).connect(gain).connect(sink.out);
  source.start(at, (at * 7919) % 0.5);
  source.stop(at + length + 0.02);
  sink.sources.push(source);
}

/** A low thump: the bass drum of the fair, the left hand of the janggu. */
function thump(sink: Sink, at: number, peak: number, from = 120, to = 48): void {
  const oscillator = voice(sink, 'sine', from, at, 0.09, peak, 0.004, 0.12);
  oscillator.frequency.exponentialRampToValueAtTime(to, at + 0.12);
}

// ---- the three ways ----

/** A second voice under the tune: the nearest note of the chord a third to a sixth below. */
export function harmonyUnder(midi: number, chord: number[]): number | null {
  for (let below = midi - 3; below >= midi - 9; below--) if (chord.some((note) => (note - below) % 12 === 0)) return below;
  return null;
}

/** Where in a bar the bass and the drum fall: the felt beats, and the bar's middle when it has one. */
function pulses(carol: Carol): { count: number; middle: number | null } {
  const count = carol.beats / carol.pulse;
  return { count, middle: count % 2 === 0 ? (count / 2) * carol.pulse : null };
}

/** The bass of a bar: the root as each chord comes in, its fifth at the bar's middle when the chord holds. */
function bassAt(carol: Carol, at: number): number {
  const harmony = chordAt(carol, at);
  const chord = chordNotes(harmony.chord);
  return Math.abs(harmony.at - at) < 1e-6 ? chord[0] : chord[2];
}

function square(sink: Sink, carol: Carol, start: number, beat: number, pass: number): void {
  for (const note of carol.notes) {
    const at = start + note.at * beat;
    const hold = Math.max(0.5, note.beats * beat);
    const freq = hz(note.midi + 12);
    // A bell-like electric piano: the tone, its octave, and a glint that dies at once.
    voice(sink, 'sine', freq, at, hold, 0.34, 0.006, 0.9);
    voice(sink, 'sine', freq * 2, at, hold * 0.5, 0.09, 0.004, 0.4);
    voice(sink, 'sine', freq * 4.01, at, 0.08, 0.05, 0.003, 0.15);
    if (pass === 1) {
      // The second time through, a celesta an octave over it, and a soft second voice under the longer notes.
      voice(sink, 'sine', freq * 2, at, 0.1, 0.07, 0.002, 0.7);
      voice(sink, 'triangle', freq * 4, at, 0.03, 0.02, 0.002, 0.2);
      const under = note.beats * beat >= 0.3 ? harmonyUnder(note.midi, chordNotes(chordAt(carol, note.at).chord)) : null;
      if (under !== null) voice(sink, 'sine', hz(under + 12), at + 0.01, hold, 0.16, 0.02, 0.7);
    }
  }
  const pad = sink.context.createBiquadFilter();
  pad.type = 'lowpass';
  pad.frequency.value = 1100;
  pad.connect(sink.out);
  for (const harmony of carol.chords) {
    const at = start + harmony.at * beat;
    const chord = chordNotes(harmony.chord);
    for (const midi of chord) voice(sink, 'triangle', hz(midi), at, harmony.beats * beat * 0.9, (0.075 * 3) / chord.length, 0.12, 0.5, pad);
  }
  const { count, middle } = pulses(carol);
  for (const bar of carol.bars) {
    const at = start + bar.at * beat;
    voice(sink, 'sine', hz(bassAt(carol, bar.at) - 24), at, carol.beats * beat * 0.45, 0.3, 0.02, 0.3);
    if (middle !== null) voice(sink, 'sine', hz(bassAt(carol, bar.at + middle) - 24), at + middle * beat, beat * carol.pulse * 0.9, 0.22, 0.02, 0.25);
    // Sleigh bells on every beat, a little louder on the off-beats.
    for (let step = 0; step < count; step++) hiss(sink, at + step * carol.pulse * beat, 0.07, step % 2 ? 0.05 : 0.03, 'bandpass', 7200, 3);
  }
}

/** One pluck of a gayageum string: slid up into the note, bright at the pluck and dull after, shaken while it rings. */
function pluck(sink: Sink, midi: number, at: number, ring: number, peak: number, shake: boolean): void {
  const { context } = sink;
  const freq = hz(midi);
  const filter = context.createBiquadFilter();
  filter.type = 'lowpass';
  filter.Q.value = 2;
  filter.frequency.setValueAtTime(Math.min(6000, freq * 9), at);
  filter.frequency.exponentialRampToValueAtTime(freq * 1.6, at + 0.35);
  filter.connect(sink.out);
  for (const [type, level] of [['sawtooth', 0.55], ['triangle', 1]] as const) {
    // The string rings on: half its loudness is still there a third of the way through.
    const string = voice(sink, type, freq, at, ring * 0.35, peak * level, 0.003, ring * 0.65, filter);
    string.frequency.setValueAtTime(freq * 0.972, at);
    string.frequency.exponentialRampToValueAtTime(freq, at + 0.045);
    if (shake) {
      // Nonghyeon: the left hand shakes the string once it rings.
      const wobble = context.createOscillator();
      wobble.frequency.value = 5.2;
      const depth = context.createGain();
      depth.gain.setValueAtTime(0, at + 0.18);
      depth.gain.linearRampToValueAtTime(freq * 0.014, at + 0.5);
      wobble.connect(depth).connect(string.frequency);
      wobble.start(at + 0.15);
      wobble.stop(at + ring + 0.2);
      sink.sources.push(wobble);
    }
  }
  // The finger on the string.
  hiss(sink, at, 0.025, peak * 0.25, 'bandpass', 2400, 1.2);
}

function palace(sink: Sink, carol: Carol, start: number, beat: number, pass: number): void {
  for (const note of carol.notes) {
    const at = start + note.at * beat;
    const long = note.beats * beat >= 0.9;
    pluck(sink, note.midi + (pass === 1 ? 12 : 0), at, Math.max(0.9, note.beats * beat * 1.6), 0.5, long);
  }
  // The low strings: each chord's root as it comes in, the fifth before the bar closes.
  for (const harmony of carol.chords) pluck(sink, chordNotes(harmony.chord)[0] - 12, start + harmony.at * beat, 2.2, 0.34, false);
  const { count } = pulses(carol);
  for (const bar of carol.bars) {
    const at = start + bar.at * beat;
    const lastBeat = (count - 1) * carol.pulse;
    if (count > 1) pluck(sink, chordNotes(chordAt(carol, bar.at + lastBeat).chord)[2] - 12, at + lastBeat * beat, 1.2, 0.2, false);
    // The janggu: both hands as the bar opens (덩), the stick alone after (덕), the palm between (쿵).
    thump(sink, at, 0.3, 110, 62);
    hiss(sink, at, 0.05, 0.1, 'bandpass', 1900, 2);
    if (count >= 2) hiss(sink, at + lastBeat * beat, 0.045, 0.07, 'bandpass', 2300, 2);
    if (count === 4) thump(sink, at + 2 * beat, 0.16, 100, 60);
  }
}

function fair(sink: Sink, carol: Carol, start: number, beat: number, pass: number): void {
  const { context } = sink;
  // The organ's pipes all breathe through one tremulant.
  const pipes = context.createGain();
  pipes.gain.value = 1;
  const tremulant = context.createOscillator();
  tremulant.frequency.value = 6.3;
  const depth = context.createGain();
  depth.gain.value = 0.12;
  tremulant.connect(depth).connect(pipes.gain);
  const length = carol.length * beat;
  tremulant.start(start);
  tremulant.stop(start + length + 1);
  sink.sources.push(tremulant);
  const tone = context.createBiquadFilter();
  tone.type = 'lowpass';
  tone.frequency.value = 3200;
  pipes.connect(tone).connect(sink.out);

  for (const note of carol.notes) {
    const at = start + note.at * beat;
    const hold = note.beats * beat * 0.86;
    const freq = hz(note.midi + 12);
    voice(sink, 'square', freq, at, hold, 0.11, 0.012, 0.06, pipes);
    voice(sink, 'triangle', freq * 2, at, hold, 0.1, 0.012, 0.06, pipes);
    if (pass === 1) {
      // Bells over the pipes the second time round, and the pipes in thirds.
      voice(sink, 'sine', freq * 4, at, 0.05, 0.07, 0.002, 0.35);
      const under = harmonyUnder(note.midi, chordNotes(chordAt(carol, note.at).chord));
      if (under !== null) voice(sink, 'square', hz(under + 12), at, hold, 0.06, 0.012, 0.06, pipes);
    }
  }
  const { count } = pulses(carol);
  for (const bar of carol.bars) {
    // Oom: the bass and the big drum. Pah: the chord and a cymbal.
    const ooms = count === 4 ? [0, 2] : [0];
    for (let step = 0; step < count; step++) {
      const beatAt = bar.at + step * carol.pulse;
      const at = start + beatAt * beat;
      if (ooms.includes(step)) {
        voice(sink, 'triangle', hz(bassAt(carol, beatAt) - 24), at, beat * carol.pulse * 0.55, 0.42, 0.008, 0.08);
        thump(sink, at, 0.34);
        continue;
      }
      for (const midi of chordNotes(chordAt(carol, beatAt).chord)) voice(sink, 'square', hz(midi), at, beat * carol.pulse * 0.3, 0.035, 0.006, 0.05, pipes);
      hiss(sink, at, 0.05, 0.05, 'highpass', 6500);
    }
  }
}

const WAYS: Record<MusicStyle, (sink: Sink, carol: Carol, start: number, beat: number, pass: number) => void> = { square, palace, fair };

/** Schedules one carol, twice through, from `start` on. Gives when it ends. */
export function scheduleCarol(sink: Sink, carol: Carol, style: MusicStyle, start: number): number {
  const beat = 60 / (carol.bpm * PACE[style]);
  const once = carol.length * beat;
  for (let pass = 0; pass < 2; pass++) WAYS[style](sink, carol, start + pass * once, beat, pass);
  return start + 2 * once + 1.5;
}

/** The carols in a new order, none twice before all were played; never the same one twice in a row. */
export function shuffled(count: number, after: number | null, random: () => number = Math.random): number[] {
  const order = Array.from({ length: count }, (_, index) => index);
  for (let index = count - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1));
    [order[index], order[other]] = [order[other], order[index]];
  }
  if (count > 1 && order[0] === after) [order[0], order[count - 1]] = [order[count - 1], order[0]];
  return order;
}

export class Music {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private enabled = false;
  private talking = false;
  private style: MusicStyle = 'square';
  private queue: number[] = [];
  private last: number | null = null;
  /** The song that plays: its own loudness (to fade it out), what was started for it, when it ends. */
  private song: { gain: GainNode; sources: AudioScheduledSourceNode[]; end: number } | null = null;
  private timer = 0;
  /** What was played, the newest last ('square:silent-night'): read by the checks, which run without loudspeakers. */
  readonly played: string[] = [];

  /** Inside a tap: makes the audio context, so music may play. */
  unlock(): void {
    try {
      if (!this.context) {
        const AudioContextClass = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioContextClass) return;
        this.context = new AudioContextClass();
        const limiter = this.context.createDynamicsCompressor();
        limiter.threshold.value = -14;
        limiter.ratio.value = 6;
        this.master = this.context.createGain();
        this.master.gain.value = 0;
        this.master.connect(limiter).connect(this.context.destination);
        this.noise = noiseBuffer(this.context);
      }
      void this.context.resume().catch(() => undefined);
    } catch {
      this.context = null;
    }
    this.apply();
  }

  /** On while the page's sound is on and the visitor is in the world. */
  setEnabled(enabled: boolean): void {
    if (this.enabled === enabled) return;
    this.enabled = enabled;
    this.apply();
  }

  /** In a voice talk the music steps back. */
  setTalking(talking: boolean): void {
    if (this.talking === talking) return;
    this.talking = talking;
    this.level();
  }

  /** Where the visitor is: the song that plays fades out and one in the new place's way begins. */
  setStyle(style: MusicStyle): void {
    if (this.style === style) return;
    this.style = style;
    this.level();
    if (this.enabled) this.next(true);
  }

  get playing(): MusicStyle | null {
    return this.enabled && this.song ? this.style : null;
  }

  private level(): void {
    if (!this.context || !this.master) return;
    const target = this.enabled ? LEVEL[this.style] * (this.talking ? TALK_SHARE : 1) : 0;
    this.master.gain.setTargetAtTime(target, this.context.currentTime, 0.4);
  }

  private apply(): void {
    this.level();
    window.clearInterval(this.timer);
    if (!this.enabled || !this.context) {
      this.stop();
      return;
    }
    if (!this.song) this.next(false);
    // Looked at once a second: the next song is put on before this one ends.
    this.timer = window.setInterval(() => {
      if (this.context && this.song && this.context.currentTime > this.song.end - 0.5) this.next(false);
    }, 1000);
  }

  private stop(): void {
    const { context, song } = this;
    this.song = null;
    if (!context || !song) return;
    const now = context.currentTime;
    song.gain.gain.cancelScheduledValues(now);
    song.gain.gain.setTargetAtTime(0, now, FADE_SEC / 4);
    for (const source of song.sources) {
      try {
        source.stop(now + FADE_SEC);
      } catch {
        // already over
      }
    }
    window.setTimeout(() => song.gain.disconnect(), (FADE_SEC + 0.3) * 1000);
  }

  private next(cut: boolean): void {
    const { context, master, noise } = this;
    if (!context || !master || !noise) return;
    this.stop();
    if (this.queue.length === 0) this.queue = shuffled(CAROLS.length, this.last);
    this.last = this.queue.shift()!;
    const carol = CAROLS[this.last];
    const gain = context.createGain();
    gain.connect(master);
    const sink: Sink = { context, out: gain, noise, sources: [] };
    const start = context.currentTime + (cut ? FADE_SEC * 0.6 : this.played.length ? GAP_SEC : 0.4);
    const end = scheduleCarol(sink, carol, this.style, start);
    this.song = { gain, sources: sink.sources, end };
    this.played.push(`${this.style}:${carol.id}`);
    if (this.played.length > 30) this.played.shift();
  }

  /**
   * A carol as samples, without playing it: what the checks, and whoever tunes it, listen to.
   * `seconds`: how much of it, from its start.
   */
  static async sample(index: number, style: MusicStyle, seconds = 12, rate = 22050): Promise<Float32Array> {
    const Offline = window.OfflineAudioContext ?? (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext }).webkitOfflineAudioContext;
    const context = new Offline(1, Math.ceil(seconds * rate), rate);
    const master = context.createGain();
    master.gain.value = LEVEL[style];
    master.connect(context.destination);
    scheduleCarol({ context, out: master, noise: noiseBuffer(context), sources: [] }, CAROLS[index % CAROLS.length], style, 0.05);
    return (await context.startRendering()).getChannelData(0);
  }
}

/** Which way the music is played where the visitor is. */
export function musicStyleAt(z: number, riding: boolean): MusicStyle {
  // North of Gwanghwamun (the gate stands at z = 0) is the palace.
  return riding ? 'fair' : z < -2 ? 'palace' : 'square';
}
