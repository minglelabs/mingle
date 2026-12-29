export type SpacedRefresh = {
  /** Refreshes now, or once the gap since the last one has passed. */
  request(): void
  cancel(): void
}

/**
 * For something that is asked for much more often than it has to run: the chat
 * list of somebody in 813 rooms was loaded again for every message in any of
 * them, also under the room they were waiting for (owner, 2026-12-29). The
 * first request runs at once; those within `gapMs` of it become one more.
 */
export function createSpacedRefresh(refresh: () => void, gapMs: () => number): SpacedRefresh {
  let lastAt = Number.NEGATIVE_INFINITY
  let timer: ReturnType<typeof setTimeout> | null = null
  const run = () => {
    timer = null
    lastAt = Date.now()
    refresh()
  }
  return {
    request() {
      if (timer !== null) return
      const waitMs = lastAt + gapMs() - Date.now()
      if (waitMs <= 0) run()
      else timer = setTimeout(run, waitMs)
    },
    cancel() {
      if (timer !== null) clearTimeout(timer)
      timer = null
    },
  }
}
