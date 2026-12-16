/**
 * In-process tick for reply reminders (./worker.ts), started once per server
 * process from `src/instrumentation.ts`. Runs never overlap. The state lives
 * on `globalThis`, as in the operator auto-reply scheduler.
 */
import { runReplyReminders } from './worker'

export const REPLY_REMINDER_TICK_MS = 10 * 60_000

type SchedulerState = { timer: ReturnType<typeof setInterval> | null; running: boolean }
const STATE_KEY = Symbol.for('mingle.replyReminderScheduler.v1')

function schedulerState(): SchedulerState {
  const holder = globalThis as typeof globalThis & { [STATE_KEY]?: SchedulerState }
  holder[STATE_KEY] ??= { timer: null, running: false }
  return holder[STATE_KEY]
}

async function tick(): Promise<void> {
  const state = schedulerState()
  if (state.running) return
  state.running = true
  try {
    const summary = await runReplyReminders()
    if (summary.candidates > 0) console.info('[reply-reminder] run', summary)
  } catch (error) {
    console.error('[reply-reminder] run_failed', { error: error instanceof Error ? error.name : 'unknown' })
  } finally {
    state.running = false
  }
}

export function startReplyReminderWorker(): void {
  const state = schedulerState()
  if (state.timer) return
  state.timer = setInterval(() => { void tick() }, REPLY_REMINDER_TICK_MS)
  // Never keep the process alive just for the scheduler.
  state.timer.unref?.()
}
