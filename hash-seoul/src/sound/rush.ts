// The sound of coming down out of the sky: a cool rush of air, made on the
// spot with Web Audio (no sound files). It follows the picture, frame by
// frame (how far into the fall, how much cloud is around the camera, the
// roll), so a dive that waits in the clouds for the server keeps blowing
// softly there, and the landing cuts it off.
//
// Three layers of one noise: the wind's body (a wide band that climbs), the
// air (the hiss over it: what makes it feel fast and cool) and two whistles
// (narrow bands that climb with the fall, as wind past the ears does). Over
// all of them: a flutter (the buffeting), a filter that shuts inside the
// clouds (muffled there, wide open the moment they are through) and a sweep
// from ear to ear with the roll.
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
    bodyHz: glide(430, 1150, k) * (1 + 0.2 * swoosh),
    air: clamp01(0.2 + 0.55 * rise + 0.3 * jump + 0.25 * swoosh),
    whistleHz: glide(1150, 2900, k * k * 0.6 + k * 0.4) * (1 + 0.22 * swoosh),
    whistle: clamp01(0.12 + 0.5 * rise + 0.3 * swoosh),
    openHz: glide(13000, 650, inCloud),
    flutter: 0.1 + 0.16 * k,
    pan: Math.max(-1, Math.min(1, 0.7 * Math.sin(twirl) + 0.1 * Math.sin(t * 1.9))),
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
    bodyHz: glide(520, 1400, k),
    air: 0.25 + 0.45 * k,
    whistleHz: glide(1300, 3100, k),
    whistle: 0.2 + 0.5 * k * k,
    openHz: 13000,
    flutter: 0.06,
    pan: 0,
  };
}

/** How loud each layer is next to the others: a narrow band of noise carries little, the open hiss a lot. */
const TRIM = { body: 2.1, air: 0.34, whistle: 3.4, second: 1.5, all: 1.15 };
/** The second whistle sings this much higher than the first (a fourth), softer. */
const SECOND = 1.335;

export type RushVoice = {
  /** How it sounds from `at` on (the context's clock; now by default), reached within about `ease` seconds. */
  set: (mix: RushMix, at?: number, ease?: number) => void;
  /** Over: it fades within `fade` seconds from `at` and is gone. */
  stop: (at?: number, fade?: number) => void;
  readonly over: boolean;
};

/** Starts the rush, silent until its first `set`. `noise`: a second or two of white noise. */
export function startRush(context: BaseAudioContext, out: AudioNode, noise: AudioBuffer, at = context.currentTime): RushVoice {
  const source = context.createBufferSource();
  source.buffer = noise;
  source.loop = true;

  const body = context.createBiquadFilter();
  body.type = 'bandpass';
  body.Q.value = 0.65;
  body.frequency.value = 430;
  const bodyGain = context.createGain();
  bodyGain.gain.value = TRIM.body;

  const air = context.createBiquadFilter();
  air.type = 'highpass';
  air.frequency.value = 3400;
  const airGain = context.createGain();
  airGain.gain.value = 0;

  const whistle = context.createBiquadFilter();
  whistle.type = 'bandpass';
  whistle.Q.value = 10;
  whistle.frequency.value = 1150;
  const second = context.createBiquadFilter();
  second.type = 'bandpass';
  second.Q.value = 13;
  second.frequency.value = 1150 * SECOND;
  const secondTrim = context.createGain();
  secondTrim.gain.value = TRIM.second / TRIM.whistle;
  const whistleGain = context.createGain();
  whistleGain.gain.value = 0;

  // Everything through the filter the clouds shut, the buffeting, the loudness, and from ear to ear.
  const open = context.createBiquadFilter();
  open.type = 'lowpass';
  open.Q.value = 0.5;
  open.frequency.value = 13000;
  const buffet = context.createGain();
  buffet.gain.value = 1;
  const level = context.createGain();
  level.gain.value = 0;
  const pan = typeof context.createStereoPanner === 'function' ? context.createStereoPanner() : null;

  source.connect(body).connect(bodyGain).connect(open);
  source.connect(air).connect(airGain).connect(open);
  source.connect(whistle).connect(whistleGain);
  source.connect(second).connect(secondTrim).connect(whistleGain);
  whistleGain.connect(open);
  open.connect(buffet).connect(level);
  if (pan) level.connect(pan).connect(out);
  else level.connect(out);

  // The buffeting: three slow waves that never line up twice the same way.
  const depth = context.createGain();
  depth.gain.value = 0;
  depth.connect(buffet.gain);
  const waves = [6.3, 9.7, 0.83].map((hz, index) => {
    const wave = context.createOscillator();
    wave.type = 'sine';
    wave.frequency.value = hz;
    const share = context.createGain();
    share.gain.value = index === 2 ? 0.6 : 0.5;
    wave.connect(share).connect(depth);
    wave.start(at);
    return wave;
  });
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
      to(airGain.gain, mix.air * TRIM.air);
      to(whistle.frequency, mix.whistleHz);
      to(second.frequency, mix.whistleHz * SECOND);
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
      for (const wave of waves) wave.stop(end);
    },
  };
}
