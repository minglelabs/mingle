/**
 * In-process scheduler for operator auto-replies: a 30 s tick started once
 * per server process from `src/instrumentation.ts`. Runs never overlap (a
 * tick while a run is in flight is skipped). The state lives on `globalThis`
 * because the instrumentation hook and a route handler can load this module
 * as separate instances.
 */
import { tellStaffOfLateReplies } from '@/server/llm/late-replies'
import { runOperatorFollowUps } from './follow-up'
import { runOperatorOpeners } from './opener'
import { runOperatorAutoReplies } from './worker'

export const AUTO_REPLY_TICK_MS = 30_000
/** First run after boot: soon, but after the server is warm. */
export const AUTO_REPLY_FIRST_TICK_MS = 20_000
/** Follow-ups (./follow-up.ts) are looked for on a tick at most this often. */
export const FOLLOW_UP_EVERY_MS = 10 * 60_000

type SchedulerState = {
  timer: ReturnType<typeof setInterval> | null
  firstTimer: ReturnType<typeof setTimeout> | null
  running: Promise<void> | null
  lastFollowUpAt?: number
  /** The last run's replies that should have gone out long ago. */
  late?: number
}

const STATE_KEY = Symbol.for('mingle.operatorAutoReplyScheduler.v1')

function schedulerState(): SchedulerState {
  const holder = globalThis as typeof globalThis & { [STATE_KEY]?: SchedulerState }
  holder[STATE_KEY] ??= { timer: null, firstTimer: null, running: null }
  return holder[STATE_KEY]
}

export function runOperatorAutoReplyWorker(): Promise<void> {
  const state = schedulerState()
  if (state.running) return state.running
  state.running = (async () => {
    try {
      const summary = await runOperatorAutoReplies()
      if (summary.candidates > summary.waiting) console.info('[operator-auto-reply] run', summary)
      state.late = summary.late
      await tellStaffOfLateReplies(summary.late)
      if (Date.now() - (state.lastFollowUpAt ?? 0) >= FOLLOW_UP_EVERY_MS) {
        state.lastFollowUpAt = Date.now()
        const followUps = await runOperatorFollowUps()
        if (followUps.candidates > 0) console.info('[operator-follow-up] run', followUps)
        const openers = await runOperatorOpeners()
        if (openers.candidates > 0) console.info('[operator-opener] run', openers)
      }
    } catch (error) {
      console.error('[operator-auto-reply] run_failed', { error: error instanceof Error ? error.name : 'unknown' })
    } finally {
      state.running = null
    }
  })()
  return state.running
}

/** Replies over 15 minutes late at the last run; null before the first run of this process. */
export function lateAutoReplies(): number | null {
  return schedulerState().late ?? null
}

/** Start the tick once per process. Further calls are no-ops. */
export function startOperatorAutoReplyWorker(): void {
  const state = schedulerState()
  if (state.timer) return
  state.firstTimer = setTimeout(() => {
    state.firstTimer = null
    void runOperatorAutoReplyWorker()
  }, AUTO_REPLY_FIRST_TICK_MS)
  state.timer = setInterval(() => {
    void runOperatorAutoReplyWorker()
  }, AUTO_REPLY_TICK_MS)
  // Never keep the process alive just for the scheduler.
  state.firstTimer.unref?.()
  state.timer.unref?.()
}

/** Tests only: stop the timers and forget the state. */
export function __resetOperatorAutoReplySchedulerForTests(): void {
  const state = schedulerState()
  if (state.timer) clearInterval(state.timer)
  if (state.firstTimer) clearTimeout(state.firstTimer)
  state.timer = null
  state.firstTimer = null
  state.running = null
}
