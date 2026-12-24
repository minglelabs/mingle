/**
 * How long a page may wait for the data it could be sent with.
 *
 * The phone shows nothing of a page until its first byte, so this wait is a
 * blank white screen. On an ordinary day the chat list takes 0.4 to 0.8 s; a
 * member with hundreds of rooms waited 2 to 3 s every time, and 13 s on a day
 * the server's network was slow (owner's iPhone, 2026-12-24).
 */
export const PAGE_DATA_WAIT_MS = 800

/**
 * The page's first data, or null when it is not there in time or could not be
 * read. Only for a page that fills itself in on the phone: it goes out without
 * the data, shows what the phone has kept, and asks the API like any refresh.
 */
export async function pageDataInTime<T>(
  page: string,
  data: Promise<T>,
  waitMs: number = PAGE_DATA_WAIT_MS,
): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<null>((resolve) => {
    timer = setTimeout(() => {
      console.warn('[page-data] sent_without', { page, waitMs })
      resolve(null)
    }, waitMs)
  })
  // Handled here also when it fails after the page has gone out.
  const ready = data.catch((error: unknown) => {
    console.warn('[page-data] failed', { page, error: error instanceof Error ? error.name : 'unknown' })
    return null
  })
  try {
    return await Promise.race([ready, late])
  } finally {
    clearTimeout(timer)
  }
}
