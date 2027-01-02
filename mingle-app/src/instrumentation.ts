/**
 * Next.js instrumentation hook: `register()` runs once per server process.
 *
 * It starts the operator-post scheduler (a 60 s tick that publishes due
 * `app_operator_post_jobs` through the unchanged `publishPost`) — only on the
 * Node.js runtime, never under tests, and not when
 * `MINGLE_OPERATOR_POST_WORKER=off`. The scheduler is imported dynamically
 * inside the `NEXT_RUNTIME === 'nodejs'` branch, so none of it (Prisma, the
 * translation engine) reaches an edge bundle.
 */

/**
 * Each check takes the runtime from `process.env.NEXT_RUNTIME` written out in
 * full: Next's bundler replaces that exact expression with its value at build
 * time and does not put NEXT_RUNTIME in the server's live environment, so
 * reading it from an `env` object always saw it unset and no worker ever
 * started in production.
 */
/** Whether this process may run the operator-post worker. */
export function operatorPostWorkerEnabled(env: NodeJS.ProcessEnv = process.env, runtime: string | undefined = process.env.NEXT_RUNTIME): boolean {
  if (runtime !== 'nodejs') return false
  if (env.VITEST || env.NODE_ENV === 'test') return false
  return env.MINGLE_OPERATOR_POST_WORKER !== 'off'
}

/**
 * Whether this process may run the operator auto-reply worker (a 30 s tick
 * that answers rooms staff left waiting longer than the delay set in
 * `/admin/settings/auto-reply`). The worker itself does nothing while that
 * setting is off; `MINGLE_OPERATOR_AUTO_REPLY_WORKER=off` keeps it from
 * starting at all.
 */
export function operatorAutoReplyWorkerEnabled(env: NodeJS.ProcessEnv = process.env, runtime: string | undefined = process.env.NEXT_RUNTIME): boolean {
  if (runtime !== 'nodejs') return false
  if (env.VITEST || env.NODE_ENV === 'test') return false
  return env.MINGLE_OPERATOR_AUTO_REPLY_WORKER !== 'off'
}

/**
 * Whether this process may run the operator post-reserve worker (a 60 s tick
 * that releases and refills operator accounts' pre-written posts). It does
 * nothing while the setting in `/admin/settings/post-reserve` is off;
 * `MINGLE_OPERATOR_POST_RESERVE_WORKER=off` keeps it from starting at all.
 */
export function operatorPostReserveWorkerEnabled(env: NodeJS.ProcessEnv = process.env, runtime: string | undefined = process.env.NEXT_RUNTIME): boolean {
  if (runtime !== 'nodejs') return false
  if (env.VITEST || env.NODE_ENV === 'test') return false
  return env.MINGLE_OPERATOR_POST_RESERVE_WORKER !== 'off'
}

/**
 * Whether this process may run the operator automation worker (a 60 s tick
 * for the photo and account rules of `/admin/settings/automation`). It does
 * nothing while both rules are off; `MINGLE_OPERATOR_AUTOMATION_WORKER=off`
 * keeps it from starting at all.
 */
export function operatorAutomationWorkerEnabled(env: NodeJS.ProcessEnv = process.env, runtime: string | undefined = process.env.NEXT_RUNTIME): boolean {
  if (runtime !== 'nodejs') return false
  if (env.VITEST || env.NODE_ENV === 'test') return false
  return env.MINGLE_OPERATOR_AUTOMATION_WORKER !== 'off'
}

/**
 * Whether this process may run Hamzzi's reply worker (a 10 s tick that
 * answers DMs to the Hamzzi mascot account). `MINGLE_HAMZZI_WORKER=off` keeps
 * it from starting; `HAMZZI_AUTO_REPLY=off` makes every run a no-op.
 */
export function hamzziWorkerEnabled(env: NodeJS.ProcessEnv = process.env, runtime: string | undefined = process.env.NEXT_RUNTIME): boolean {
  if (runtime !== 'nodejs') return false
  if (env.VITEST || env.NODE_ENV === 'test') return false
  return env.MINGLE_HAMZZI_WORKER !== 'off'
}

/**
 * Whether this process may run the reply-reminder worker (a 10 min tick: one
 * more push for a member's message left unopened for hours).
 * `MINGLE_REPLY_REMINDER_WORKER=off` keeps it from starting.
 */
export function replyReminderWorkerEnabled(env: NodeJS.ProcessEnv = process.env, runtime: string | undefined = process.env.NEXT_RUNTIME): boolean {
  if (runtime !== 'nodejs') return false
  if (env.VITEST || env.NODE_ENV === 'test') return false
  return env.MINGLE_REPLY_REMINDER_WORKER !== 'off'
}

/**
 * Whether this process may empty Royce's voice room every midnight in Korea.
 * `MINGLE_ROYCE_ROOM_RESET=off` keeps it from starting.
 */
export function royceRoomResetEnabled(env: NodeJS.ProcessEnv = process.env, runtime: string | undefined = process.env.NEXT_RUNTIME): boolean {
  if (runtime !== 'nodejs') return false
  if (env.VITEST || env.NODE_ENV === 'test') return false
  return env.MINGLE_ROYCE_ROOM_RESET !== 'off'
}

export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    // Review photos drawn in the background by the previous process will never finish.
    void import('./server/operator-review/review').then(({ releaseOrphanedDrawings }) => releaseOrphanedDrawings()).catch(() => {})
    // Once the calls that go on through a deploy are settled.
    setTimeout(() => {
      void import('./server/voice/voice-room-leave').then(({ clearLeftBehindVoiceRoomMembers }) => clearLeftBehindVoiceRoomMembers()).catch(() => {})
    }, 90_000).unref?.()
    if (royceRoomResetEnabled()) {
      const { startRoyceRoomReset } = await import('./server/voice/royce-room-reset')
      startRoyceRoomReset()
    }
    if (operatorPostWorkerEnabled()) {
      const { startOperatorPostWorker } = await import('./server/operator-posts/scheduler')
      startOperatorPostWorker()
    }
    if (operatorAutoReplyWorkerEnabled()) {
      const { startOperatorAutoReplyWorker } = await import('./server/operator-auto-reply/scheduler')
      startOperatorAutoReplyWorker()
    }
    if (hamzziWorkerEnabled()) {
      const { startHamzziWorker } = await import('./server/hamzzi/scheduler')
      startHamzziWorker()
    }
    if (operatorPostReserveWorkerEnabled()) {
      const { startOperatorPostReserveWorker } = await import('./server/operator-post-reserve/scheduler')
      startOperatorPostReserveWorker()
    }
    if (operatorAutomationWorkerEnabled()) {
      const { startOperatorAutomationWorker } = await import('./server/operator-automation/scheduler')
      startOperatorAutomationWorker()
    }
    if (replyReminderWorkerEnabled()) {
      const { startReplyReminderWorker } = await import('./server/reply-reminder/scheduler')
      startReplyReminderWorker()
    }
  }
}

/**
 * Publish due jobs now instead of at the next tick; used right after a batch
 * with due items ("바로 게시") is queued. Fire-and-forget; same guard as
 * `register()`.
 */
export function kickOperatorPostWorker(): void {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    if (!operatorPostWorkerEnabled()) return
    void import('./server/operator-posts/scheduler')
      .then(({ kickOperatorPostWorker: kick }) => kick())
      .catch((error: unknown) => {
        console.error('[operator-post-worker] kick_failed', {
          error: error instanceof Error ? error.name : 'unknown',
        })
      })
  }
}
