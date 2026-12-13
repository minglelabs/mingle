import { describe, expect, it } from 'vitest'
import { COIN_INSUFFICIENT_ERROR } from '@/lib/coin-errors'
import {
  STT_AUTO_RECONNECT_DELAYS_MS,
  STT_AUTO_RECONNECT_JITTER_MS,
  STT_AUTO_RECONNECT_MAX_ATTEMPTS,
  STT_AUTO_RECONNECT_STABLE_MS,
  STT_AUTO_RECONNECT_WINDOW_MS,
  createSttAutoReconnect,
  isSttDropReconnectable,
  planSttReconnectAttempt,
  type SttAutoReconnectOutcome,
} from './stt-auto-reconnect'

describe('isSttDropReconnectable', () => {
  it('retries a socket that failed, on the browser and in both native modules', () => {
    expect(isSttDropReconnectable('error', { native: false })).toBe(true)
    expect(isSttDropReconnectable('close', { native: false, code: 1006 })).toBe(true)
    expect(isSttDropReconnectable('error', { native: true, message: 'ws_receive_failed: Socket is not connected' })).toBe(true)
    expect(isSttDropReconnectable('error', { native: true, message: 'ws_failure: timeout' })).toBe(true)
    expect(isSttDropReconnectable('close', { native: true, reason: 'receive_failed' })).toBe(true)
    expect(isSttDropReconnectable('close', { native: true, reason: 'socket_closed' })).toBe(true)
    expect(isSttDropReconnectable('close', { native: true, reason: 'upstream_closed' })).toBe(true)
  })

  it('never retries when there is no Hash or the billing token was refused', () => {
    expect(isSttDropReconnectable('error', { native: true, code: COIN_INSUFFICIENT_ERROR })).toBe(false)
    expect(isSttDropReconnectable('close', { native: false, code: 4402 })).toBe(false)
    expect(isSttDropReconnectable('close', { native: false, code: 4401 })).toBe(false)
    expect(isSttDropReconnectable('close', { native: true, reason: 'coin_insufficient' })).toBe(false)
  })

  it('leaves a stop somebody asked for, and a capture failure, alone', () => {
    for (const reason of ['stopped', 'forced_stop', 'device_audio_stopped', 'audio_recovery_failed', 'host_destroyed']) {
      expect(isSttDropReconnectable('close', { native: true, reason })).toBe(false)
    }
    for (const message of ['mic_permission_denied', 'device_audio_unavailable', 'audio_read_failed: -3', 'native_stt_start_failed: x']) {
      expect(isSttDropReconnectable('error', { native: true, message })).toBe(false)
    }
    expect(isSttDropReconnectable('error', undefined)).toBe(false)
  })

  it('reads the speech provider error: refusals repeat, outages and the stream length limit do not', () => {
    const soniox = (code: string, message = 'x') => ({ native: true, provider: 'soniox', code, message })
    expect(isSttDropReconnectable('error', soniox('401'))).toBe(false)
    expect(isSttDropReconnectable('error', soniox('402'))).toBe(false)
    expect(isSttDropReconnectable('error', soniox('400'))).toBe(false)
    expect(isSttDropReconnectable('error', soniox('400', 'Audio is too long.'))).toBe(true)
    expect(isSttDropReconnectable('error', soniox('408'))).toBe(true)
    expect(isSttDropReconnectable('error', soniox('429'))).toBe(true)
    expect(isSttDropReconnectable('error', soniox('502'))).toBe(true)
  })
})

describe('planSttReconnectAttempt', () => {
  it('spaces three attempts out and gives up on the fourth', () => {
    for (let used = 0; used < STT_AUTO_RECONNECT_MAX_ATTEMPTS; used += 1) {
      expect(planSttReconnectAttempt({ nowMs: 1_000, attemptsUsed: used, cycleStartedAtMs: 1_000 })).toEqual({
        kind: 'retry',
        attempt: used + 1,
        delayMs: STT_AUTO_RECONNECT_DELAYS_MS[used],
        cycleStartedAtMs: 1_000,
      })
    }
    expect(planSttReconnectAttempt({
      nowMs: 1_000, attemptsUsed: STT_AUTO_RECONNECT_MAX_ATTEMPTS, cycleStartedAtMs: 1_000,
    })).toEqual({ kind: 'give_up', reason: 'attempts_exhausted' })
  })

  it('adds the random extra and starts a new cycle at now', () => {
    expect(planSttReconnectAttempt({ nowMs: 500, attemptsUsed: 0, cycleStartedAtMs: null, jitter: 1 })).toEqual({
      kind: 'retry',
      attempt: 1,
      delayMs: STT_AUTO_RECONNECT_DELAYS_MS[0] + STT_AUTO_RECONNECT_JITTER_MS,
      cycleStartedAtMs: 500,
    })
  })

  it('gives up when the attempt would start after the 30 second window', () => {
    expect(planSttReconnectAttempt({
      nowMs: STT_AUTO_RECONNECT_WINDOW_MS - 1_000, attemptsUsed: 1, cycleStartedAtMs: 0,
    })).toEqual({ kind: 'give_up', reason: 'window_elapsed' })
  })
})

type Status = 'idle' | 'connecting' | 'ready' | 'error'

function createHarness(options?: { startStatus?: Status }) {
  let nowMs = 0
  let nextTimerId = 1
  const timers = new Map<number, { at: number; callback: () => void }>()
  const state = {
    status: 'ready' as Status,
    onScreen: true,
    online: true,
    stopRequested: false,
    startStatus: options?.startStatus ?? ('connecting' as Status),
    starts: 0,
    stoppedAttempts: [] as string[],
    reconnecting: [] as boolean[],
    outcomes: [] as Array<{ outcome: SttAutoReconnectOutcome; reason: string; attempts: number }>,
  }
  const reconnect = createSttAutoReconnect({
    now: () => nowMs,
    random: () => 0,
    setTimer: (callback, delayMs) => {
      const id = nextTimerId
      nextTimerId += 1
      timers.set(id, { at: nowMs + delayMs, callback })
      return id
    },
    clearTimer: (handle) => { timers.delete(handle as number) },
    canReconnectNow: () => state.onScreen,
    isOnline: () => state.online,
    isStopRequested: () => state.stopRequested,
    getConnectionStatus: () => state.status,
    prepareStart: () => { state.status = 'idle' },
    start: async () => {
      state.starts += 1
      state.status = state.startStatus
    },
    stopAttempt: (reason) => {
      state.stoppedAttempts.push(reason)
      state.status = 'idle'
    },
    onCycleChange: (reconnecting) => { state.reconnecting.push(reconnecting) },
    onOutcome: (outcome, info) => { state.outcomes.push({ outcome, ...info }) },
  })
  /** Moves the clock, running the timers that come due in order, and lets promises settle. */
  const advance = async (ms: number) => {
    const target = nowMs + ms
    for (;;) {
      const due = [...timers.entries()].filter(([, timer]) => timer.at <= target).sort((a, b) => a[1].at - b[1].at)[0]
      if (!due) break
      timers.delete(due[0])
      nowMs = due[1].at
      due[1].callback()
      await Promise.resolve()
      await Promise.resolve()
    }
    nowMs = target
    await Promise.resolve()
  }
  const drop = (wasActiveSession = true) => {
    state.status = 'error'
    reconnect.noteDrop('error', { native: true, message: 'ws_receive_failed: gone' }, wasActiveSession)
  }
  const becomeReady = () => {
    state.status = 'ready'
    reconnect.noteReady()
  }
  return { reconnect, state, advance, drop, becomeReady }
}

describe('createSttAutoReconnect', () => {
  it('starts again after a drop and reports the recovery', async () => {
    const { reconnect, state, advance, drop, becomeReady } = createHarness()
    drop()
    expect(reconnect.isActive()).toBe(true)
    expect(state.reconnecting).toEqual([true])
    expect(state.starts).toBe(0)

    await advance(STT_AUTO_RECONNECT_DELAYS_MS[0])
    expect(state.starts).toBe(1)
    expect(reconnect.isAttempting()).toBe(true)

    becomeReady()
    expect(reconnect.isActive()).toBe(false)
    expect(state.reconnecting).toEqual([true, false])
    expect(state.outcomes).toEqual([{ outcome: 'recovered', reason: 'ready', attempts: 1 }])
  })

  it('counts one drop once when the error and the close both report it', async () => {
    const { reconnect, state, advance, drop } = createHarness()
    drop()
    reconnect.noteDrop('close', { native: true, reason: 'receive_failed' }, false)
    await advance(STT_AUTO_RECONNECT_DELAYS_MS[0])
    expect(state.starts).toBe(1)
  })

  it('tries three times, then pauses and says so', async () => {
    const { reconnect, state, advance, drop } = createHarness()
    drop()
    for (let attempt = 0; attempt < STT_AUTO_RECONNECT_MAX_ATTEMPTS; attempt += 1) {
      await advance(STT_AUTO_RECONNECT_DELAYS_MS[attempt])
      expect(state.starts).toBe(attempt + 1)
      drop(false)
    }
    expect(reconnect.isActive()).toBe(false)
    expect(state.outcomes).toEqual([{ outcome: 'gave_up', reason: 'attempts_exhausted', attempts: 3 }])
    expect(state.reconnecting).toEqual([true, false])
  })

  it('gives up 30 seconds after the drop and ends an attempt that is still connecting', async () => {
    const { reconnect, state, advance, drop } = createHarness()
    drop()
    await advance(STT_AUTO_RECONNECT_WINDOW_MS)
    expect(state.starts).toBe(1)
    expect(reconnect.isActive()).toBe(false)
    expect(state.stoppedAttempts).toEqual(['auto_reconnect_gave_up'])
    expect(state.outcomes).toEqual([{ outcome: 'gave_up', reason: 'window_elapsed', attempts: 1 }])
  })

  it('does not start for a drop that was never listening, was asked for, or is off screen', async () => {
    const first = createHarness()
    first.drop(false)
    expect(first.reconnect.isActive()).toBe(false)

    const second = createHarness()
    second.state.stopRequested = true
    second.drop()
    expect(second.reconnect.isActive()).toBe(false)

    const third = createHarness()
    third.state.onScreen = false
    third.drop()
    expect(third.reconnect.isActive()).toBe(false)
    expect(third.state.outcomes).toEqual([])
  })

  it('gives up when the room left the screen before the attempt', async () => {
    const { reconnect, state, advance, drop } = createHarness()
    drop()
    state.onScreen = false
    await advance(STT_AUTO_RECONNECT_DELAYS_MS[0])
    expect(state.starts).toBe(0)
    expect(reconnect.isActive()).toBe(false)
    expect(state.outcomes).toEqual([{ outcome: 'gave_up', reason: 'not_on_screen', attempts: 0 }])
  })

  it('is cancelled by a stop, without a paused notice', async () => {
    const { reconnect, state, advance, drop } = createHarness()
    drop()
    reconnect.cancel('stop')
    await advance(STT_AUTO_RECONNECT_WINDOW_MS)
    expect(state.starts).toBe(0)
    expect(state.outcomes).toEqual([{ outcome: 'cancelled', reason: 'stop', attempts: 0 }])
    expect(state.reconnecting).toEqual([true, false])
  })

  it('ends without a paused notice when the attempt finds no Hash', async () => {
    const { reconnect, state, advance, drop } = createHarness()
    drop()
    await advance(STT_AUTO_RECONNECT_DELAYS_MS[0])
    reconnect.noteDrop('error', { native: true, code: COIN_INSUFFICIENT_ERROR }, false)
    expect(state.outcomes).toEqual([{ outcome: 'cancelled', reason: 'coin_insufficient', attempts: 1 }])
  })

  it('ends when the start is refused and the hook stays idle', async () => {
    const { reconnect, state, advance, drop } = createHarness({ startStatus: 'idle' })
    drop()
    await advance(STT_AUTO_RECONNECT_DELAYS_MS[0])
    expect(reconnect.isActive()).toBe(false)
    expect(state.outcomes).toEqual([{ outcome: 'cancelled', reason: 'start_refused', attempts: 1 }])
  })

  it('waits for the network to come back, inside the same 30 seconds', async () => {
    const { reconnect, state, advance, becomeReady } = createHarness()
    state.online = false
    state.status = 'idle'
    reconnect.noteOffline(true)
    expect(reconnect.isActive()).toBe(true)
    await advance(10_000)
    expect(state.starts).toBe(0)

    state.online = true
    reconnect.noteOnline()
    await advance(STT_AUTO_RECONNECT_DELAYS_MS[0])
    expect(state.starts).toBe(1)
    becomeReady()
    expect(state.outcomes).toEqual([{ outcome: 'recovered', reason: 'ready', attempts: 1 }])
  })

  it('pauses when the network stays away for 30 seconds', async () => {
    const { reconnect, state, advance } = createHarness()
    state.online = false
    state.status = 'idle'
    reconnect.noteOffline(true)
    await advance(STT_AUTO_RECONNECT_WINDOW_MS)
    expect(state.starts).toBe(0)
    expect(state.outcomes).toEqual([{ outcome: 'gave_up', reason: 'window_elapsed', attempts: 0 }])
  })

  it('keeps one set of attempts for a session that keeps dying, and a new set after a stable one', async () => {
    const { reconnect, state, advance, drop, becomeReady } = createHarness()
    // Three recoveries, each dying again before it was stable.
    for (let round = 0; round < STT_AUTO_RECONNECT_MAX_ATTEMPTS; round += 1) {
      drop()
      await advance(STT_AUTO_RECONNECT_DELAYS_MS[round])
      becomeReady()
      await advance(5_000)
    }
    expect(state.starts).toBe(3)
    drop()
    expect(reconnect.isActive()).toBe(false)
    expect(state.outcomes.at(-1)).toEqual({ outcome: 'gave_up', reason: 'attempts_exhausted', attempts: 3 })

    // A session the user started again, recovered once, then stable.
    drop()
    await advance(STT_AUTO_RECONNECT_DELAYS_MS[0])
    becomeReady()
    await advance(STT_AUTO_RECONNECT_STABLE_MS)
    drop()
    await advance(STT_AUTO_RECONNECT_DELAYS_MS[0])
    expect(state.starts).toBe(5)
    expect(reconnect.isAttempting()).toBe(true)
  })

  it('takes the connect watchdog ending an attempt as a failed attempt', async () => {
    const { reconnect, state, advance, drop } = createHarness()
    drop()
    await advance(STT_AUTO_RECONNECT_DELAYS_MS[0])
    state.status = 'idle'
    reconnect.noteAttemptAborted()
    await advance(STT_AUTO_RECONNECT_DELAYS_MS[1])
    expect(state.starts).toBe(2)
  })
})
