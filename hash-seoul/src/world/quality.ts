// How much the page draws, so it stays smooth on whatever it runs on.
//
// Three tiers. `auto` (the default) starts from a guess made from what the
// browser tells about the device (cores, memory, data saver, the GPU's name),
// and from the last visit's tier if there was one, then watches the frame
// rate: when it stays low for a few seconds it steps down a tier (never up
// during a visit; the next visit starts from where this one ended). The
// visitor can also pick a tier in the settings.
//
// Phones in low-power mode run at 30 frames a second however little is
// drawn: a steady 30 is taken for that cap, not for a slow device.

export type Tier = 'high' | 'medium' | 'low';
export type QualitySetting = 'auto' | Tier;
export const TIERS: readonly Tier[] = ['high', 'medium', 'low'];
export const QUALITY_SETTINGS: readonly QualitySetting[] = ['auto', 'high', 'medium', 'low'];

export type TierSpec = {
  /** Pixels per CSS pixel: the biggest lever on a phone. */
  pixelRatio: number;
  /** Share of rain and snow drops, and of firework sparks, that are drawn. */
  particles: number;
  /** Petals in spring and the lanterns' glow (the cars always run: they stop at the crosswalks and can knock you over). */
  extras: boolean;
};

export function tierSpec(tier: Tier, devicePixelRatio: number, coarse: boolean): TierSpec {
  const dpr = devicePixelRatio || 1;
  switch (tier) {
    case 'high':
      return { pixelRatio: Math.min(dpr, coarse ? 1.75 : 2), particles: 1, extras: true };
    case 'medium':
      return { pixelRatio: Math.min(dpr, 1.35), particles: 0.6, extras: true };
    case 'low':
      return { pixelRatio: Math.min(dpr, 1), particles: 0.3, extras: false };
  }
}

export function lowerTier(tier: Tier): Tier {
  return tier === 'high' ? 'medium' : 'low';
}

export type DeviceHints = {
  /** navigator.hardwareConcurrency */
  cores?: number;
  /** navigator.deviceMemory (Chrome only), GB */
  memoryGb?: number;
  /** navigator.connection.saveData */
  saveData?: boolean;
  /** navigator.connection.effectiveType */
  effectiveType?: string;
  /** The GPU's name, if the browser tells it. */
  gpu?: string;
  maxTexture: number;
  coarse: boolean;
};

/** Small or old phone GPUs, and software rendering. */
const WEAK_GPU = /SwiftShader|llvmpipe|Software|Mali-(400|450|T\d+|G31|G51|G52)\b|Adreno \(TM\) ([2-5]\d\d|6[01]\d)\b|PowerVR/i;
/** Phone GPUs that draw the square at full detail. */
const STRONG_PHONE_GPU = /Apple GPU|Apple M\d|Adreno \(TM\) (6[4-9]\d|7\d\d|8\d\d)\b|Mali-G(7[6-9]|[89]\d\d|7\d\d)\b|Immortalis|Xclipse/i;

/** The first guess, before a single frame is measured. */
export function guessTier(hints: DeviceHints): Tier {
  if (hints.saveData || hints.effectiveType === 'slow-2g' || hints.effectiveType === '2g') return 'low';
  if (hints.maxTexture < 4096) return 'low';
  if (hints.gpu && WEAK_GPU.test(hints.gpu)) return 'low';
  if (hints.memoryGb !== undefined && hints.memoryGb <= 2) return 'low';
  if (!hints.coarse) return hints.memoryGb !== undefined && hints.memoryGb <= 4 ? 'medium' : 'high';
  if (hints.gpu && STRONG_PHONE_GPU.test(hints.gpu) && (hints.memoryGb === undefined || hints.memoryGb >= 6)) return 'high';
  if ((hints.memoryGb !== undefined && hints.memoryGb <= 4) || (hints.cores !== undefined && hints.cores <= 4)) return 'low';
  return 'medium';
}

/** Below this many frames a second, held for a window, the tier steps down. */
export const SLOW_FPS = 40;

/** Watches frame times; says when to step down. */
export class FrameJudge {
  private sinceChange = 0;
  private times: number[] = [];
  private elapsed = 0;

  constructor(
    private readonly windowMs = 3000,
    /** After a change (or the start), this long is not judged: shaders compile, textures upload. */
    private readonly settleMs = 2500,
  ) {}

  /** One frame took `ms`. Returns true when the tier should step down. */
  frame(ms: number): boolean {
    // A hidden tab, a paused page or a debugger: not the device's speed.
    if (!(ms > 0) || ms > 250) return false;
    this.sinceChange += ms;
    if (this.sinceChange < this.settleMs) return false;
    this.times.push(ms);
    this.elapsed += ms;
    if (this.elapsed < this.windowMs) return false;
    const fps = (this.times.length * 1000) / this.elapsed;
    const mean = this.elapsed / this.times.length;
    const spread = Math.sqrt(this.times.reduce((sum, time) => sum + (time - mean) ** 2, 0) / this.times.length);
    this.times = [];
    this.elapsed = 0;
    // A steady 30 is a capped screen (low-power mode), not a struggling one.
    const capped = fps > 27 && fps < 32 && spread < 4;
    if (fps < SLOW_FPS && !capped) {
      this.sinceChange = 0;
      return true;
    }
    return false;
  }

  reset(): void {
    this.sinceChange = 0;
    this.times = [];
    this.elapsed = 0;
  }
}
