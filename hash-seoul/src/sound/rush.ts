// The sound of coming down out of the sky: a cool rush of air, made on the
// spot with Web Audio (no sound files). It follows the picture, frame by
// frame (how far into the fall, how much cloud is around the camera, the
// roll), so a dive that waits in the clouds for the server keeps blowing
// softly there, and the landing cuts it off.
//
// A soft wind rather than a hiss: it is filtered from pink noise (as much in
// every octave, as real wind has; white noise is all top and sounds like a
// radio between stations), a different noise in each ear so it is wide. Four
// wide bands of it: the wind's body (which climbs with the fall), a breath
// over it and a soft song (both drift up and down by themselves, slowly, as
// gusts do; neither is narrow enough to whine) and the air on top. Over all of
// them: slow gusts, a filter that shuts inside the clouds (muffled there,
// open the moment they are through) and a sweep from ear to ear with the roll.
//
// What it sounds like at a moment is a plain function (`rushMix`, tested
// without a sound card); `startRush` is the voice that plays it.

import { FALL_SEC } from '../world/arrival.ts';

export type RushMix = {
  /** How loud all of it is, 0..1. */
  level: number;
  /** The wind's body: the middle of its band (Hz). */
  bodyHz: number;
  /** The hiss of fast air over it, 0..1. */
  air: number;
  /** The whistle: where it sings (Hz) and how loud, 0..1. */
  whistleHz: number;
  whistle: number;
  /** Nothing above this gets through (Hz): low inside the clouds. */
  openHz: number;
  /** How deep the buffeting goes, 0..1. */
  flutter: number;
  /** -1 the left ear, 1 the right. */
  pan: number;
};

const clamp01 = (value: number) => Math.max(0, Math.min(1, value));
const smooth = (value: number) => {
  const k = clamp01(value);
  return k * k * (3 - 2 * k);
};
/** From `from` to `to` in equal steps of pitch. */
const glide = (from: number, to: number, k: number) => from * Math.pow(to / from, clamp01(k));

/**
 * The visitor's own dive `t` seconds in: `cloud` is how much of the picture is
 * cloud (0 clear, 1 inside the deck), `twirl` how far round the roll has gone
 * (radians, 0 to 2π).
 */
export function rushMix(t: number, cloud = 0, twirl = 0): RushMix {
  const k = clamp01(t / FALL_SEC);
  // The ground comes up slowly at first, then all at once.
  const rise = k * k;
  // Heard from the tap on: the jump is a gust of its own.
  const jump = Math.exp(-Math.max(0, t) / 0.45);
  // The roll, just out from under the clouds: one swoosh, from ear to ear.
  const swoosh = Math.sin(twirl / 2) ** 2;
  const inCloud = clamp01(cloud);
  return {
    level: smooth(t / 0.18) * Math.min(1, (0.5 + 0.5 * rise + 0.22 * jump + 0.2 * swoosh) * (1 - 0.25 * inCloud)),
    bodyHz: glide(330, 880, k) * (1 + 0.2 * swoosh),
    air: clamp01(0.2 + 0.55 * rise + 0.3 * jump + 0.25 * swoosh),
    whistleHz: glide(900, 2100, k * k * 0.6 + k * 0.4) * (1 + 0.22 * swoosh),
    whistle: clamp01(0.12 + 0.5 * rise + 0.3 * swoosh),
    openHz: glide(9000, 600, inCloud),
    flutter: 0.1 + 0.16 * k,
    pan: Math.max(-1, Math.min(1, 0.92 * Math.sin(twirl) + 0.08 * Math.sin(t * 1.9))),
  };
}

/**
 * A newcomer's comet as somebody on the ground hears it: `u` from 0 (it is
 * first heard) to 1 (it lands), `loud` by how near it comes down (0..1).
 * Nothing at first, then air rushing closer, its pitch climbing as it comes.
 */
export function passMix(u: number, loud: number): RushMix {
  const k = clamp01(u);
  return {
    level: clamp01(loud) * k * k * 0.85,
    bodyHz: glide(400, 1000, k),
    air: 0.25 + 0.45 * k,
    whistleHz: glide(1000, 2300, k),
    whistle: 0.2 + 0.5 * k * k,
    openHz: 9000,
    flutter: 0.06,
    pan: 0,
  };
}

/** How loud each layer is next to the others. */
const TRIM = { body: 2.6, breath: 1.5, air: 0.9, whistle: 1.3, all: 1.2 };
/** The breath sits this much over the body (a little more than an octave). */
const BREATH = 2.3;

/**
 * Four seconds of pink noise, a different one in each ear: what the wind is
 * filtered from (Paul Kellet's filter over white noise).
 */
export function windNoise(context: BaseAudioContext): AudioBuffer {
  const length = Math.floor(context.sampleRate * 4);
  const noise = context.createBuffer(2, length, context.sampleRate);
  for (let channel = 0; channel < 2; channel++) {
    const data = noise.getChannelData(channel);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    for (let index = 0; index < length; index++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.969 * b2 + white * 0.153852;
      b3 = 0.8665 * b3 + white * 0.3104856;
      b4 = 0.55 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.016898;
      data[index] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
      b6 = white * 0.115926;
    }
  }
  return noise;
}

export type RushVoice = {
  /** How it sounds from `at` on (the context's clock; now by default), reached within about `ease` seconds. */
  set: (mix: RushMix, at?: number, ease?: number) => void;
  /** Over: it fades within `fade` seconds from `at` and is gone. */
  stop: (at?: number, fade?: number) => void;
  readonly over: boolean;
};

/** Starts the rush, silent until its first `set`. `noise`: what `windNoise` makes. */
export function startRush(context: BaseAudioContext, out: AudioNode, noise: AudioBuffer, at = context.currentTime): RushVoice {
  const source = context.createBufferSource();
  source.buffer = noise;
  source.loop = true;

  const band = (hz: number, q: number) => {
    const filter = context.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = q;
    filter.frequency.value = hz;
    return filter;
  };
  const gain = (value: number) => {
    const node = context.createGain();
    node.gain.value = value;
    return node;
  };

  const body = band(330, 0.8);
  const bodyGain = gain(TRIM.body);
  const breath = band(330 * BREATH, 1.3);
  const breathGain = gain(TRIM.breath);
  const air = band(4800, 0.5);
  const airGain = gain(0);
  const whistle = band(900, 3.2);
  const whistleGain = gain(0);

  // Everything through the filter the clouds shut, the gusts, the loudness, and from ear to ear.
  const open = context.createBiquadFilter();
  open.type = 'lowpass';
  open.Q.value = 0.5;
  open.frequency.value = 9000;
  const buffet = gain(1);
  const level = gain(0);
  const pan = typeof context.createStereoPanner === 'function' ? context.createStereoPanner() : null;

  source.connect(body).connect(bodyGain).connect(open);
  source.connect(breath).connect(breathGain).connect(open);
  source.connect(air).connect(airGain).connect(open);
  source.connect(whistle).connect(whistleGain).connect(open);
  open.connect(buffet).connect(level);
  if (pan) level.connect(pan).connect(out);
  else level.connect(out);

  const waves: OscillatorNode[] = [];
  const wave = (hz: number, amount: number, to: AudioNode | AudioParam) => {
    const oscillator = context.createOscillator();
    oscillator.type = 'sine';
    oscillator.frequency.value = hz;
    oscillator.connect(gain(amount)).connect(to as AudioNode);
    oscillator.start(at);
    waves.push(oscillator);
  };
  // The gusts: slow swells that never line up twice the same way (nothing fast: that would be a motor).
  const depth = gain(0);
  depth.connect(buffet.gain);
  wave(0.71, 0.6, depth);
  wave(1.63, 0.45, depth);
  wave(2.9, 0.25, depth);
  // The breath and the song wander in pitch by themselves (in cents), each at its own pace.
  wave(0.37, 260, breath.detune);
  wave(0.23, 170, whistle.detune);
  wave(0.53, 90, whistle.detune);
  source.start(at, Math.random() * Math.max(0, noise.duration - 0.1));

  let over = false;
  return {
    get over() {
      return over;
    },
    set(mix, when = context.currentTime, ease = 0.06) {
      if (over) return;
      const to = (param: AudioParam, value: number) => param.setTargetAtTime(value, when, ease);
      to(level.gain, mix.level * TRIM.all);
      to(body.frequency, mix.bodyHz);
      to(breath.frequency, mix.bodyHz * BREATH);
      to(airGain.gain, mix.air * TRIM.air);
      to(whistle.frequency, mix.whistleHz);
      to(whistleGain.gain, mix.whistle * TRIM.whistle);
      to(open.frequency, mix.openHz);
      to(depth.gain, mix.flutter);
      if (pan) to(pan.pan, mix.pan);
    },
    stop(when = context.currentTime, fade = 0.07) {
      if (over) return;
      over = true;
      level.gain.cancelScheduledValues(when);
      level.gain.setTargetAtTime(0, when, fade / 4);
      const end = when + fade + 0.05;
      source.stop(end);
      for (const oscillator of waves) oscillator.stop(end);
    },
  };
}
