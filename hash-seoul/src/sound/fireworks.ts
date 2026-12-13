// Now and then a distant boom for the fireworks over the palace, made on the
// spot with Web Audio (no sound files): a low thump of filtered noise and a
// falling tone, with a crackle after it for the crackling shells. It reaches
// the visitor as late as sound would (343 m/s) and softer the farther the
// burst. Only some bursts make a sound, only while the page's sound is on and
// the page is in front, and only after a tap has let the page play sound.
// The same thump, close by, is the landing of a newcomer who comes down out of
// the sky (whoosh, landing).

import type { ShellKind } from '../world/fireworks.ts';

const SPEED_OF_SOUND = 343;
/** About one burst in three is heard. */
const HEARD_SHARE = 0.35;
/** At least this long between two booms, so a volley is one rumble, not a drum roll. */
const MIN_GAP_SEC = 3;

export class FireworkSound {
  private context: AudioContext | null = null;
  private noise: AudioBuffer | null = null;
  private master: GainNode | null = null;
  private lastAt = -Infinity;

  /** Inside a tap: makes the audio context, so later booms may play. */
  unlock(): void {
    try {
      if (!this.context) {
        const AudioContextClass = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioContextClass) return;
        this.context = new AudioContextClass();
        this.master = this.context.createGain();
        this.master.gain.value = 0.5;
        this.master.connect(this.context.destination);
        const length = Math.floor(this.context.sampleRate * 2);
        this.noise = this.context.createBuffer(1, length, this.context.sampleRate);
        const data = this.noise.getChannelData(0);
        for (let index = 0; index < length; index++) data[index] = Math.random() * 2 - 1;
      }
      void this.context.resume().catch(() => undefined);
    } catch {
      this.context = null;
    }
  }

  /** A burst `distance` m away. Plays only sometimes (see HEARD_SHARE). */
  burst(distance: number, kind: ShellKind, enabled: boolean): void {
    const context = this.context;
    if (!enabled || !context || !this.noise || !this.master || context.state !== 'running') return;
    if (typeof document !== 'undefined' && document.hidden) return;
    if (Math.random() > HEARD_SHARE) return;
    const now = context.currentTime;
    if (now - this.lastAt < MIN_GAP_SEC) return;
    this.lastAt = now;
    const at = now + Math.min(1.6, distance / SPEED_OF_SOUND);
    const loud = Math.max(0.25, Math.min(1, 160 / Math.max(1, distance)));
    this.boom(context, this.master, this.noise, at, loud);
    if (kind === 'crackle') this.crackle(context, this.master, this.noise, at + 0.35, loud);
  }

  /** A newcomer's comet on its way down (see ../world/arrival.ts): a rush of air that rises for `seconds`, cut off by the landing. */
  whoosh(seconds: number, enabled: boolean): void {
    const context = this.context;
    if (!enabled || !context || !this.noise || !this.master || context.state !== 'running') return;
    if (typeof document !== 'undefined' && document.hidden) return;
    const at = context.currentTime;
    const source = context.createBufferSource();
    source.buffer = this.noise;
    source.loop = true;
    const filter = context.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 0.9;
    filter.frequency.setValueAtTime(260, at);
    filter.frequency.exponentialRampToValueAtTime(1900, at + seconds);
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(0.42, at + seconds);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + seconds + 0.09);
    source.connect(filter).connect(gain).connect(this.master);
    source.start(at);
    source.stop(at + seconds + 0.12);
  }

  /** The comet's landing, `distance` m from the camera: a thump, softer the farther, unheard from across the square. */
  landing(distance: number, enabled: boolean): void {
    const context = this.context;
    if (!enabled || !context || !this.noise || !this.master || context.state !== 'running') return;
    if (typeof document !== 'undefined' && document.hidden) return;
    if (distance > 70) return;
    this.boom(context, this.master, this.noise, context.currentTime, Math.max(0.12, Math.min(0.85, 9 / Math.max(1, distance))));
  }

  private boom(context: AudioContext, out: AudioNode, noise: AudioBuffer, at: number, loud: number): void {
    // The rumble: noise through a low filter that closes as it fades.
    const source = context.createBufferSource();
    source.buffer = noise;
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(420, at);
    filter.frequency.exponentialRampToValueAtTime(90, at + 1.4);
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(0.9 * loud, at + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 1.8);
    source.connect(filter).connect(gain).connect(out);
    source.start(at, Math.random() * 0.5, 2);
    // The thump: a low tone falling fast.
    const tone = context.createOscillator();
    tone.type = 'sine';
    tone.frequency.setValueAtTime(78, at);
    tone.frequency.exponentialRampToValueAtTime(34, at + 0.45);
    const toneGain = context.createGain();
    toneGain.gain.setValueAtTime(0.0001, at);
    toneGain.gain.exponentialRampToValueAtTime(0.7 * loud, at + 0.01);
    toneGain.gain.exponentialRampToValueAtTime(0.0001, at + 0.6);
    tone.connect(toneGain).connect(out);
    tone.start(at);
    tone.stop(at + 0.65);
  }

  private crackle(context: AudioContext, out: AudioNode, noise: AudioBuffer, from: number, loud: number): void {
    const filter = context.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 2200;
    filter.connect(out);
    for (let index = 0; index < 26; index++) {
      const at = from + Math.random() * 1.3;
      const source = context.createBufferSource();
      source.buffer = noise;
      const gain = context.createGain();
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime((0.15 + Math.random() * 0.2) * loud, at + 0.002);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.03);
      source.connect(gain).connect(filter);
      source.start(at, Math.random() * 1.5, 0.04);
    }
  }
}
