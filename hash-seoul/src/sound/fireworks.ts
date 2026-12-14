// Now and then a distant boom for the fireworks over the palace, made on the
// spot with Web Audio (no sound files): a low thump of filtered noise and a
// falling tone, with a crackle after it for the crackling shells. It reaches
// the visitor as late as sound would (343 m/s) and softer the farther the
// burst. Only some bursts make a sound, only while the page's sound is on and
// the page is in front, and only after a tap has let the page play sound.
// The same thump, close by, is the landing of a newcomer who comes down out of
// the sky; the rush of air on the way down is in rush.ts (the visitor's own
// dive: `dive`, every frame; somebody else's comet: `incoming`).

import { FALL_SEC, arrivalPose, cloudiness } from '../world/arrival.ts';
import type { ShellKind } from '../world/fireworks.ts';
import { passMix, rushMix, startRush, windNoise, type RushMix, type RushVoice } from './rush.ts';

const SPEED_OF_SOUND = 343;
/** About one burst in three is heard. */
const HEARD_SHARE = 0.35;
/** At least this long between two booms, so a volley is one rumble, not a drum roll. */
const MIN_GAP_SEC = 3;
/** How loud everything here is. */
const MASTER = 0.5;
/** Somebody else's comet is heard over its last stretch, and no two within the gap (a crowd coming in is one rush, not a storm). */
const PASS_SEC = 2.2;
const PASS_GAP_SEC = 2.5;
/** Farther off than this a comet is neither heard coming nor landing. */
const COMET_HEARD_M = 70;

/** Two seconds of white noise: what the rumble, the crackle and the wind are filtered from. */
function whiteNoise(context: BaseAudioContext): AudioBuffer {
  const length = Math.floor(context.sampleRate * 2);
  const noise = context.createBuffer(1, length, context.sampleRate);
  const data = noise.getChannelData(0);
  for (let index = 0; index < length; index++) data[index] = Math.random() * 2 - 1;
  return noise;
}

export class FireworkSound {
  private context: AudioContext | null = null;
  private noise: AudioBuffer | null = null;
  /** What the wind of a dive is filtered from. */
  private wind: AudioBuffer | null = null;
  private master: GainNode | null = null;
  private lastAt = -Infinity;
  private rush: RushVoice | null = null;
  private rushIdle = 0;
  private lastPass = -Infinity;
  /** What was played, the newest last (read by the checks, which run without loudspeakers). */
  readonly heard: string[] = [];

  /** Inside a tap: makes the audio context, so later booms may play. */
  unlock(): void {
    try {
      if (!this.context) {
        const AudioContextClass = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioContextClass) return;
        this.context = new AudioContextClass();
        this.master = this.context.createGain();
        this.master.gain.value = MASTER;
        this.master.connect(this.context.destination);
        this.noise = whiteNoise(this.context);
        this.wind = windNoise(this.context);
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

  /**
   * The visitor's own dive, every frame: how its rush of air sounds now (see
   * rush.ts). It starts blowing with the first frame on which the page may
   * play sound (the tap that started the dive has only just let it), and
   * stops by itself when the frames stop coming (the page went behind
   * another).
   */
  dive(mix: RushMix, enabled: boolean): void {
    const context = this.context;
    if (!enabled || !context || !this.noise || !this.master || context.state !== 'running' || (typeof document !== 'undefined' && document.hidden)) {
      this.diveEnd();
      return;
    }
    if (!this.rush || this.rush.over) {
      this.rush = startRush(context, this.master, this.wind ?? this.noise);
      this.note('rush');
    }
    this.rush.set(mix);
    window.clearTimeout(this.rushIdle);
    this.rushIdle = window.setTimeout(() => this.diveEnd(), 600);
  }

  /** The dive is over (landed, called off, or the sound was turned off): the wind is cut. */
  diveEnd(): void {
    window.clearTimeout(this.rushIdle);
    if (!this.rush) return;
    this.rush.stop();
    this.rush = null;
  }

  /** Whether the dive's wind is blowing now. */
  get diving(): boolean {
    return !!this.rush && !this.rush.over;
  }

  /**
   * Somebody else's comet on its way down, to land `distance` m from the
   * camera in `seconds`: over its last stretch, air rushing closer, softer
   * the farther, unheard from across the square. The landing's thump ends it.
   */
  incoming(distance: number, seconds: number, enabled: boolean): void {
    const context = this.context;
    if (!enabled || !context || !this.noise || !this.master || context.state !== 'running') return;
    if (typeof document !== 'undefined' && document.hidden) return;
    if (distance > COMET_HEARD_M) return;
    const now = context.currentTime;
    if (now - this.lastPass < PASS_GAP_SEC) return;
    this.lastPass = now;
    const loud = Math.max(0.15, Math.min(0.8, 9 / Math.max(1, distance)));
    const length = Math.min(PASS_SEC, seconds);
    const from = now + seconds - length;
    const voice = startRush(context, this.master, this.wind ?? this.noise, from);
    for (let step = 0; step <= 24; step++) voice.set(passMix(step / 24, loud), from + (step / 24) * length, 0.04);
    voice.stop(from + length, 0.08);
    this.note('pass');
  }

  /**
   * The visitor's whole arrival as samples (two ears), without playing it:
   * the dive as it goes when the server answers at once, and the landing.
   * What the checks, and whoever tunes it, listen to.
   */
  async sample(rate = 44100): Promise<{ rate: number; left: Float32Array; right: Float32Array }> {
    const Offline = window.OfflineAudioContext ?? (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext }).webkitOfflineAudioContext;
    const context = new Offline(2, Math.ceil((FALL_SEC + 2) * rate), rate);
    const noise = whiteNoise(context);
    const master = context.createGain();
    master.gain.value = MASTER;
    master.connect(context.destination);
    const voice = startRush(context, master, windNoise(context), 0);
    for (let t = 0; t < FALL_SEC; t += 1 / 30) {
      const pose = arrivalPose(t, 0, 1);
      voice.set(rushMix(t, cloudiness(pose.y + 3), pose.twirl), t, 0.06);
    }
    voice.stop(FALL_SEC, 0.07);
    this.boom(context, master, noise, FALL_SEC, 0.85);
    const rendered = await context.startRendering();
    return { rate, left: rendered.getChannelData(0), right: rendered.getChannelData(1) };
  }

  private note(what: string): void {
    this.heard.push(what);
    if (this.heard.length > 30) this.heard.shift();
  }

  /** The comet's landing, `distance` m from the camera: a thump, softer the farther, unheard from across the square. */
  landing(distance: number, enabled: boolean): void {
    const context = this.context;
    if (!enabled || !context || !this.noise || !this.master || context.state !== 'running') return;
    if (typeof document !== 'undefined' && document.hidden) return;
    if (distance > COMET_HEARD_M) return;
    this.boom(context, this.master, this.noise, context.currentTime, Math.max(0.12, Math.min(0.85, 9 / Math.max(1, distance))));
    this.note('land');
  }

  private boom(context: BaseAudioContext, out: AudioNode, noise: AudioBuffer, at: number, loud: number): void {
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
