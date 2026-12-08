import type { ProfileBioSnapshot } from '@/lib/profile-bio'

// Owner, 2026-12-08: opening a profile again translated its bio again, with a wait.
// The server keeps every translation; the wait was the screen starting from nothing.
// The last bio each reader saw is kept here (and on the device), shown at once, and
// the usual read then brings it up to date.
const STORAGE_KEY = 'mingle.profile-bio-cache.v1'
const MAX_ENTRIES = 80

type Entry = { key: string; snapshot: ProfileBioSnapshot }

const memory = new Map<string, ProfileBioSnapshot>()
let loadedFromDevice = false

export function profileBioCacheKey(viewerId: string, userId: string, locale: string) {
  return `${viewerId}:${userId}:${locale}`
}

function storage(): Storage | null {
  try { return typeof window === 'undefined' ? null : window.localStorage } catch { return null }
}

/** Read only from memory: safe during render and hydration. */
export function peekProfileBio(key: string): ProfileBioSnapshot | null {
  return memory.get(key) ?? null
}

/** Memory first, then what the device kept from an earlier launch. Call from effects only. */
export function readProfileBio(key: string): ProfileBioSnapshot | null {
  if (!loadedFromDevice) {
    loadedFromDevice = true
    try {
      const raw = storage()?.getItem(STORAGE_KEY)
      const entries = raw ? JSON.parse(raw) as Entry[] : []
      for (const entry of Array.isArray(entries) ? entries : []) {
        if (entry && typeof entry.key === 'string' && entry.snapshot && !memory.has(entry.key)) memory.set(entry.key, entry.snapshot)
      }
    } catch { /* a broken copy is just not used */ }
  }
  return memory.get(key) ?? null
}

/** Keep a finished snapshot; one still translating or detecting is not worth showing again. */
export function rememberProfileBio(key: string, snapshot: ProfileBioSnapshot) {
  if (snapshot.status === 'running' || snapshot.detecting || snapshot.updating) return
  readProfileBio(key) // merge what the device kept before writing over it
  // Never keep the owner's own draft on the device.
  const kept = { ...snapshot }
  delete kept.draft
  memory.delete(key)
  memory.set(key, kept)
  while (memory.size > MAX_ENTRIES) memory.delete(memory.keys().next().value as string)
  try {
    const entries: Entry[] = [...memory].map(([entryKey, value]) => ({ key: entryKey, snapshot: value }))
    storage()?.setItem(STORAGE_KEY, JSON.stringify(entries))
  } catch { /* storage full or off: memory still works */ }
}
