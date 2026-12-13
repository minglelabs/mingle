import { COIN_INSUFFICIENT_ERROR } from '@/lib/coin-errors'

// Speech recognition that dropped on its own comes back on its own, within
// limits (owner, 2026-12-13):
// - only while the room is on screen;
// - at most 3 attempts, and the whole try ends 30 seconds after the drop;
// - after that the room is paused and the user starts it again.
// Nothing is charged while it is down: mingle-stt bills the audio seconds it
// receives, and no audio is sent between the drop and the new session.

export const STT_AUTO_RECONNECT_MAX_ATTEMPTS = 3
export const STT_AUTO_RECONNECT_WINDOW_MS = 30_000
/**
 * Wait before attempt 1, 2 and 3. The gaps grow, and each gets a random extra,
 * so phones that dropped together (a server restart) do not all come back in
 * the same second against the speech provider's connection limit.
 */
export const STT_AUTO_RECONNECT_DELAYS_MS: readonly number[] = [1_500, 4_000, 8_000]
export const STT_AUTO_RECONNECT_JITTER_MS = 1_000
/**
 * A session that stayed up this long gets a new set of attempts on its next
 * drop. A session that keeps dying sooner (no audio reaching the server) uses
 * up the same three attempts and then stays paused.
 */
export const STT_AUTO_RECONNECT_STABLE_MS = 60_000

export type SttDropKind = 'error' | 'close'
export type SttDropDetails = Record<string, unknown> | undefined

// Refused by the speech provider for a reason a new connection repeats.
const NON_RETRYABLE_PROVIDER_CODES = new Set(['401', '402', '403'])
// The native modules' own words for a socket that failed.
const RETRYABLE_NATIVE_ERROR_PREFIXES = ['ws_receive_failed', 'ws_failure', 'ws_send_failed']
// Native close reasons that mean the connection went away. Every other reason
// is a stop somebody asked for (the user, the system capture sheet) or a
// capture failure that a new socket does not repair.
const RETRYABLE_NATIVE_CLOSE_REASONS = new Set([
  'receive_failed',
  'socket_failure',
  'socket_closing',
  'socket_closed',
  'upstream_timeout',
  'upstream_error',
  'upstream_connection_error',
  'upstream_closed',
  'audio_too_long',
  'audio_input_timeout',
])
// mingle-stt's own close codes for "the billing token was refused" and "no Hash".
const NON_RETRYABLE_SOCKET_CLOSE_CODES = new Set([4401, 4402])

/** Whether a new connection can repair this drop. */
export function isSttDropReconnectable(kind: SttDropKind, details: SttDropDetails): boolean {
  if (!details) return false
  if (details.code === COIN_INSUFFICIENT_ERROR) return false
  if (details.provider === 'soniox') {
    const code = String(details.code ?? '').trim()
    if (NON_RETRYABLE_PROVIDER_CODES.has(code)) return false
    // A bad request repeats, except the provider's limit on one stream's length.
    if (code === '400') return String(details.message ?? '').toLowerCase().includes('audio is too long')
    return true
  }
  if (details.native === true) {
    if (kind === 'error') {
      const message = typeof details.message === 'string' ? details.message.trim() : ''
      return RETRYABLE_NATIVE_ERROR_PREFIXES.some((prefix) => message.startsWith(prefix))
    }
    const reason = typeof details.reason === 'string' ? details.reason.trim() : ''
    return RETRYABLE_NATIVE_CLOSE_REASONS.has(reason)
  }
  if (typeof details.code === 'number' && NON_RETRYABLE_SOCKET_CLOSE_CODES.has(details.code)) return false
  return true
}

export type SttReconnectPlan =
  | { kind: 'retry'; attempt: number; delayMs: number; cycleStartedAtMs: number }
  | { kind: 'give_up'; reason: 'attempts_exhausted' | 'window_elapsed' }

/** The next attempt of a cycle, or the reason there is none. */
export function planSttReconnectAttempt(input: {
  nowMs: number
  attemptsUsed: number
  /** When this cycle's drop happened; null for the first attempt of a new cycle. */
  cycleStartedAtMs: number | null
  /** 0..1 */
  jitter?: number
}): SttReconnectPlan {
  const cycleStartedAtMs = input.cycleStartedAtMs ?? input.nowMs
  if (input.attemptsUsed >= STT_AUTO_RECONNECT_MAX_ATTEMPTS) {
    return { kind: 'give_up', reason: 'attempts_exhausted' }
  }
  const jitter = Math.min(1, Math.max(0, input.jitter ?? 0))
  const delayMs = (STT_AUTO_RECONNECT_DELAYS_MS[input.attemptsUsed] ?? STT_AUTO_RECONNECT_DELAYS_MS.at(-1) ?? 0)
    + Math.round(jitter * STT_AUTO_RECONNECT_JITTER_MS)
  if (input.nowMs + delayMs - cycleStartedAtMs >= STT_AUTO_RECONNECT_WINDOW_MS) {
    return { kind: 'give_up', reason: 'window_elapsed' }
  }
  return { kind: 'retry', attempt: input.attemptsUsed + 1, delayMs, cycleStartedAtMs }
}

export type SttAutoReconnectOutcome = 'recovered' | 'cancelled' | 'gave_up'

export type SttAutoReconnectDeps = {
  now: () => number
  random: () => number
  setTimer: (callback: () => void, delayMs: number) => unknown
  clearTimer: (handle: unknown) => void
  /** The room is on screen in a foreground app. */
  canReconnectNow: () => boolean
  isOnline: () => boolean
  /** A stop is under way or was asked for: the drop is that stop, not a failure. */
  isStopRequested: () => boolean
  getConnectionStatus: () => 'idle' | 'connecting' | 'ready' | 'error'
  /** Puts the hook back to idle so that a pending error reset cannot end the new attempt. */
  prepareStart: () => void
  start: () => Promise<void>
  /** Ends an attempt that is still connecting when the cycle gives up. */
  stopAttempt: (reason: string) => void
  /** True from the drop until the cycle ends, however it ends. */
  onCycleChange: (reconnecting: boolean) => void
  onOutcome: (outcome: SttAutoReconnectOutcome, info: { reason: string; attempts: number }) => void
}

export type SttAutoReconnect = {
  /** A session error or close that nobody asked for. */
  noteDrop: (kind: SttDropKind, details: SttDropDetails, wasActiveSession: boolean) => void
  noteReady: () => void
  /** The attempt in progress was stopped without a drop (the connect watchdog). */
  noteAttemptAborted: () => void
  /** The browser went offline and the session was stopped for it. */
  noteOffline: (wasListening: boolean) => void
  noteOnline: () => void
  /** A stop the user or the app asked for, or the room left the screen or was closed. */
  cancel: (reason: string) => void
  isActive: () => boolean
  isAttempting: () => boolean
}

type Phase = 'idle' | 'waiting' | 'attempting'

export function createSttAutoReconnect(deps: SttAutoReconnectDeps): SttAutoReconnect {
  let phase: Phase = 'idle'
  let attemptsUsed = 0
  let cycleStartedAtMs: number | null = null
  let lastRecoveredAtMs: number | null = null
  let waitingForOnline = false
  let attemptTimer: unknown = null
  let deadlineTimer: unknown = null

  const clearAttemptTimer = () => {
    if (attemptTimer === null) return
    deps.clearTimer(attemptTimer)
    attemptTimer = null
  }
  const clearDeadlineTimer = () => {
    if (deadlineTimer === null) return
    deps.clearTimer(deadlineTimer)
    deadlineTimer = null
  }

  const endCycle = (outcome: SttAutoReconnectOutcome, reason: string) => {
    const wasInCycle = phase !== 'idle'
    const attempts = attemptsUsed
    clearAttemptTimer()
    clearDeadlineTimer()
    phase = 'idle'
    cycleStartedAtMs = null
    waitingForOnline = false
    if (outcome === 'recovered') {
      lastRecoveredAtMs = deps.now()
    } else {
      // The next session is one the user starts: it gets all its attempts.
      attemptsUsed = 0
      lastRecoveredAtMs = null
    }
    if (wasInCycle) {
      deps.onCycleChange(false)
    } else if (outcome !== 'gave_up') {
      return
    }
    // Also told when no cycle began: a drop that found no attempt left.
    deps.onOutcome(outcome, { reason, attempts })
  }

  const beginCycleIfNeeded = () => {
    if (phase !== 'idle') return
    cycleStartedAtMs = deps.now()
    deadlineTimer = deps.setTimer(handleDeadline, STT_AUTO_RECONNECT_WINDOW_MS)
    deps.onCycleChange(true)
  }

  function handleDeadline() {
    deadlineTimer = null
    if (phase === 'idle') return
    const status = deps.getConnectionStatus()
    if (phase === 'attempting' && status === 'ready') {
      endCycle('recovered', 'ready_at_deadline')
      return
    }
    const attemptInProgress = phase === 'attempting' && status === 'connecting'
    endCycle('gave_up', 'window_elapsed')
    if (attemptInProgress) deps.stopAttempt('auto_reconnect_gave_up')
  }

  const scheduleNextAttempt = () => {
    clearAttemptTimer()
    const plan = planSttReconnectAttempt({
      nowMs: deps.now(),
      attemptsUsed,
      cycleStartedAtMs,
      jitter: deps.random(),
    })
    if (plan.kind === 'give_up') {
      endCycle('gave_up', plan.reason)
      return
    }
    beginCycleIfNeeded()
    phase = 'waiting'
    waitingForOnline = false
    attemptTimer = deps.setTimer(runAttempt, plan.delayMs)
  }

  function runAttempt() {
    attemptTimer = null
    if (phase !== 'waiting') return
    if (!deps.canReconnectNow()) {
      endCycle('gave_up', 'not_on_screen')
      return
    }
    // A background app holds timers back: this may run long after it was due.
    if (cycleStartedAtMs !== null && deps.now() - cycleStartedAtMs >= STT_AUTO_RECONNECT_WINDOW_MS) {
      endCycle('gave_up', 'window_elapsed')
      return
    }
    if (!deps.isOnline()) {
      // The deadline still runs; `noteOnline` picks the attempt up again.
      waitingForOnline = true
      return
    }
    phase = 'attempting'
    attemptsUsed += 1
    deps.prepareStart()
    void deps.start().catch(() => undefined).then(() => {
      if (phase !== 'attempting') return
      const status = deps.getConnectionStatus()
      if (status === 'ready') {
        endCycle('recovered', 'ready')
        return
      }
      // Connecting: the result arrives as `noteReady` or `noteDrop`.
      if (status === 'connecting') return
      if (status === 'error') {
        scheduleNextAttempt()
        return
      }
      // Still idle: the start was refused (no Hash, the usage limit).
      endCycle('cancelled', 'start_refused')
    })
  }

  const noteOnline = () => {
    if (phase !== 'waiting' || !waitingForOnline) return
    scheduleNextAttempt()
  }

  const startBudgetAfterStableSession = () => {
    if (lastRecoveredAtMs !== null && deps.now() - lastRecoveredAtMs >= STT_AUTO_RECONNECT_STABLE_MS) {
      attemptsUsed = 0
    }
  }

  return {
    noteDrop(kind, details, wasActiveSession) {
      // One drop is reported more than once (the server's error, then the
      // socket that closes after it): the first report planned the attempt.
      if (phase === 'waiting') return
      const retryable = isSttDropReconnectable(kind, details)
      if (phase === 'attempting') {
        if (retryable) {
          scheduleNextAttempt()
        } else if (details?.code === COIN_INSUFFICIENT_ERROR) {
          // The "out of Hash" sheet says why.
          endCycle('cancelled', 'coin_insufficient')
        } else {
          endCycle('gave_up', 'not_retryable')
        }
        return
      }
      if (!wasActiveSession || !retryable) return
      if (deps.isStopRequested() || !deps.canReconnectNow()) return
      startBudgetAfterStableSession()
      scheduleNextAttempt()
    },
    noteReady() {
      // Also while waiting: something else started the session meanwhile.
      if (phase !== 'idle') endCycle('recovered', 'ready')
    },
    noteAttemptAborted() {
      if (phase === 'attempting') scheduleNextAttempt()
    },
    noteOffline(wasListening) {
      if (phase === 'idle') {
        if (!wasListening || !deps.canReconnectNow()) return
        startBudgetAfterStableSession()
        if (attemptsUsed >= STT_AUTO_RECONNECT_MAX_ATTEMPTS) return
        beginCycleIfNeeded()
      }
      clearAttemptTimer()
      phase = 'waiting'
      waitingForOnline = true
      if (deps.isOnline()) noteOnline()
    },
    noteOnline,
    cancel(reason) {
      endCycle('cancelled', reason)
    },
    isActive: () => phase !== 'idle',
    isAttempting: () => phase === 'attempting',
  }
}
