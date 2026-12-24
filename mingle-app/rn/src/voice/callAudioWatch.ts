import { NativeModules, Platform } from 'react-native';

// Watches the iPhone's echo canceller during a voice talk (owner, 2026-12-25).
// Without it the other person's voice goes from the speaker back into the
// microphone. When it is found off it is switched on again, and how the call
// went is sent along when the call is left, for the server's log.

export type CallAudioState = {
  recording?: boolean;
  requested?: boolean;
  active?: boolean;
  bypassed?: boolean;
  category?: string;
  mode?: string;
  output?: string;
};

export type CallAudioSummary = {
  /** Looks at the sound while the microphone was open. */
  checks: number;
  /** Looks where Apple's canceller was not even asked for (the call library cancels in software then). */
  unasked: number;
  /** Looks that found the echo canceller off, or the session out of its call mode. */
  off: number;
  /** Tries to switch it on again, and how many of them helped. */
  repairs: number;
  repaired: number;
  /** The last output and mode it was off with, e.g. "Speaker/AVAudioSessionModeDefault". */
  offWith?: string;
  output?: string;
  mode?: string;
};

type CallAudioNative = {
  getState?: () => Promise<CallAudioState>;
  restoreSession?: () => Promise<boolean>;
};

export type CallAudioWatchDeps = {
  native: CallAudioNative | null | undefined;
  /** Takes Apple's voice processing off and puts it on again. */
  restartVoiceProcessing: () => Promise<void>;
};

const CHECK_MS = 5_000;
/** Just connected, the microphone's audio unit is still starting. */
const FIRST_CHECK_MS = 3_000;
/** Restarting the audio unit is heard as a short gap: not over and over. */
const MAX_RESTARTS = 2;
/** Something that keeps taking the session is not fought for the whole call. */
const MAX_RESTORES = 3;
const CALL_MODES = ['AVAudioSessionModeVideoChat', 'AVAudioSessionModeVoiceChat'];

export type CallAudioProblem = 'session' | 'canceller' | null;

/** What is wrong, if anything. Only while the microphone is open, and only what the phone really says. */
export function callAudioProblem(state: CallAudioState): CallAudioProblem {
  // Not asked for: the library cancels the echo itself then, in software.
  if (state.recording !== true || state.requested !== true) return null;
  if (state.mode && !CALL_MODES.includes(state.mode)) return 'session';
  if (state.active === false || state.bypassed === true) return 'canceller';
  return null;
}

export function createCallAudioWatch(deps: CallAudioWatchDeps) {
  const summary: CallAudioSummary = { checks: 0, unasked: 0, off: 0, repairs: 0, repaired: 0 };
  let timer: ReturnType<typeof setTimeout> | null = null;
  let running = false;
  let restarts = 0;
  let restores = 0;
  let repairing = false;
  // One look can fall into a change (earphones going in): two in a row count.
  let lastProblem: CallAudioProblem = null;

  async function check(): Promise<void> {
    const state = await deps.native?.getState?.().catch(() => null);
    if (!running || !state || state.recording !== true) {
      lastProblem = null;
      return;
    }
    const problem = callAudioProblem(state);
    summary.checks += 1;
    summary.output = state.output;
    summary.mode = state.mode;
    if (state.requested !== true) summary.unasked += 1;
    if (repairing) {
      repairing = false;
      if (!problem) summary.repaired += 1;
    }
    if (problem) {
      summary.off += 1;
      summary.offWith = `${state.output ?? ''}/${state.mode ?? ''}`;
    }
    const again = problem !== null && lastProblem !== null;
    lastProblem = problem;
    if (!again) return;
    if (problem === 'session') {
      if (restores >= MAX_RESTORES) return;
      restores += 1;
      summary.repairs += 1;
      repairing = true;
      await deps.native?.restoreSession?.().catch(() => false);
    } else if (restarts < MAX_RESTARTS) {
      restarts += 1;
      summary.repairs += 1;
      repairing = true;
      await deps.restartVoiceProcessing().catch(() => undefined);
    }
  }

  function next(delay: number): void {
    timer = setTimeout(() => {
      void check().finally(() => {
        if (running) next(CHECK_MS);
      });
    }, delay);
  }

  return {
    start(): void {
      if (running || !deps.native?.getState) return;
      running = true;
      next(FIRST_CHECK_MS);
    },
    /** Stops, and says how it went; null when the microphone was never open. */
    stop(): CallAudioSummary | null {
      running = false;
      if (timer) clearTimeout(timer);
      timer = null;
      return summary.checks > 0 ? { ...summary } : null;
    },
  };
}

export type CallAudioWatch = ReturnType<typeof createCallAudioWatch>;

/** The watch of a real call: iPhones only (Android's canceller belongs to its own recorder). */
export function createIosCallAudioWatch(): CallAudioWatch | null {
  if (Platform.OS !== 'ios') return null;
  return createCallAudioWatch({
    native: NativeModules.NativeCallAudioModule as CallAudioNative | undefined,
    restartVoiceProcessing: async () => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { AudioDeviceModule } = require('@livekit/react-native-webrtc') as {
        AudioDeviceModule: { setVoiceProcessingEnabled: (enabled: boolean) => Promise<void> };
      };
      try {
        await AudioDeviceModule.setVoiceProcessingEnabled(false);
      } finally {
        await AudioDeviceModule.setVoiceProcessingEnabled(true);
      }
    },
  });
}
