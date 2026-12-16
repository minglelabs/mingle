'use client'

import { buildClientApiPath } from '@/lib/api-contract'
import { getOrCreateTrackingUserId } from '@/components/LivePhoneDemo/realtime-storage'

/**
 * One `app_open` row in app_event_logs per account and UTC day (owner,
 * 2026-12-16: weekly retention 40 % is the goal, and someone who only opened
 * the app and looked around left no trace, so retention read low).
 */
export const APP_OPEN_STORAGE_PREFIX = 'mingle.appOpen.'

type DayStorage = Pick<Storage, 'getItem' | 'setItem'>

export function utcDayKey(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10)
}

/** Whether this account still has to report today; marks it reported when it does. */
export function claimAppOpenDay(userId: string, now: Date = new Date(), storage: DayStorage | null = browserStorage()): boolean {
  const key = `${APP_OPEN_STORAGE_PREFIX}${userId}`
  const today = utcDayKey(now)
  try {
    if (storage?.getItem(key) === today) return false
    storage?.setItem(key, today)
  } catch {
    // Without storage it may report more than once a day; the dashboard counts days, not rows.
  }
  return true
}

/** The report did not arrive: the next open today tries again. */
export function releaseAppOpenDay(userId: string, storage: DayStorage | null = browserStorage()): void {
  try {
    storage?.setItem(`${APP_OPEN_STORAGE_PREFIX}${userId}`, '')
  } catch {
    // Nothing was stored either.
  }
}

function browserStorage(): DayStorage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage
  } catch {
    return null
  }
}

export function reportAppOpen(userId: string): void {
  if (typeof window === 'undefined' || !userId || !claimAppOpenDay(userId)) return
  try {
    void fetch(buildClientApiPath('/log/client-event'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-mingle-user-id': getOrCreateTrackingUserId() },
      body: JSON.stringify({ eventType: 'app_open', metadata: { pathname: window.location.pathname } }),
      keepalive: true,
    }).then((response) => {
      if (!response.ok) releaseAppOpenDay(userId)
    }).catch(() => releaseAppOpenDay(userId))
  } catch {
    // Counting must never affect the app.
  }
}
