import { readFileSync } from 'fs';
import { callAudioProblem, createCallAudioWatch, type CallAudioState } from './callAudioWatch';

// Owner, 2026-12-25: the other person's voice came back through the microphone.
const good: CallAudioState = { recording: true, requested: true, active: true, bypassed: false, mode: 'AVAudioSessionModeVideoChat', output: 'Speaker' };

describe('the echo canceller during a voice talk', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  const tick = async (ms: number) => {
    await jest.advanceTimersByTimeAsync(ms);
  };
  function watchWith(states: CallAudioState[]) {
    const getState = jest.fn(async () => states.length > 1 ? states.shift()! : states[0]);
    const restoreSession = jest.fn(async () => true);
    const restartVoiceProcessing = jest.fn(async () => undefined);
    return { watch: createCallAudioWatch({ native: { getState, restoreSession }, restartVoiceProcessing }), getState, restoreSession, restartVoiceProcessing };
  }

  it('is only judged while the microphone is open and it was asked for', () => {
    expect(callAudioProblem(good)).toBeNull();
    expect(callAudioProblem({ ...good, mode: 'AVAudioSessionModeDefault' })).toBe('session');
    expect(callAudioProblem({ ...good, active: false })).toBe('canceller');
    expect(callAudioProblem({ ...good, recording: false, active: false })).toBeNull();
    expect(callAudioProblem({ ...good, requested: false, active: false })).toBeNull();
    // A library that no longer says: nothing is touched.
    expect(callAudioProblem({ mode: 'AVAudioSessionModeDefault' })).toBeNull();
  });

  it('leaves a good call alone and says how it went', async () => {
    const { watch, restoreSession, restartVoiceProcessing } = watchWith([good]);
    watch.start();
    await tick(18_000);
    expect(watch.stop()).toEqual({ checks: 4, unasked: 0, off: 0, repairs: 0, repaired: 0, output: 'Speaker', mode: 'AVAudioSessionModeVideoChat' });
    expect(restoreSession).not.toHaveBeenCalled();
    expect(restartVoiceProcessing).not.toHaveBeenCalled();
  });

  it('tells a canceller that was never asked for from one that is on', async () => {
    const { watch, restartVoiceProcessing } = watchWith([{ ...good, requested: false, active: false }]);
    watch.start();
    await tick(8_000);
    expect(watch.stop()).toMatchObject({ checks: 2, unasked: 2, off: 0 });
    expect(restartVoiceProcessing).not.toHaveBeenCalled();
  });

  it('puts the call mode back when something changed it, after two looks', async () => {
    const off = { ...good, mode: 'AVAudioSessionModeDefault' };
    const { watch, restoreSession } = watchWith([good, off, off, good]);
    watch.start();
    await tick(8_000);
    expect(restoreSession).not.toHaveBeenCalled();
    await tick(10_000);
    expect(restoreSession).toHaveBeenCalledTimes(1);
    expect(watch.stop()).toMatchObject({ checks: 4, off: 2, repairs: 1, repaired: 1, offWith: 'Speaker/AVAudioSessionModeDefault' });
  });

  it('does not fight over the session for a whole call', async () => {
    const { watch, restoreSession } = watchWith([{ ...good, mode: 'AVAudioSessionModeDefault' }]);
    watch.start();
    await tick(60_000);
    expect(restoreSession).toHaveBeenCalledTimes(3);
    watch.stop();
  });

  it('restarts a canceller that is off twice at most', async () => {
    const { watch, restartVoiceProcessing } = watchWith([{ ...good, active: false }]);
    watch.start();
    await tick(60_000);
    expect(restartVoiceProcessing).toHaveBeenCalledTimes(2);
    expect(watch.stop()).toMatchObject({ repairs: 2, repaired: 0 });
  });

  it('does nothing on an app without the native part, and stops with the call', async () => {
    const none = createCallAudioWatch({ native: undefined, restartVoiceProcessing: jest.fn() });
    none.start();
    await tick(10_000);
    expect(none.stop()).toBeNull();
    const { watch, getState } = watchWith([good]);
    watch.start();
    watch.stop();
    await tick(20_000);
    expect(getState).not.toHaveBeenCalled();
  });

  it('is not switched off by the app itself: reading aloud and the small window leave the call its session', () => {
    const swift = (name: string) => readFileSync(`${__dirname}/../../ios/mingle/${name}.swift`, 'utf8');
    const prepare = swift('NativeTTSModule').split('private func preparePlaybackSession')[1];
    expect(prepare.indexOf('isVoiceCallActive')).toBeGreaterThan(0);
    expect(prepare.indexOf('isVoiceCallActive')).toBeLessThan(prepare.indexOf('setCategory('));
    expect(swift('NativePictureInPictureModule')).toContain('owners.tts == 0 && !coordinator.isVoiceCallActive');
  });
});
