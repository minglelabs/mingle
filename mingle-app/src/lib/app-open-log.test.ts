import { describe, expect, it } from 'vitest'
import { claimAppOpenDay, releaseAppOpenDay, utcDayKey } from './app-open-log'

function memoryStorage() {
  const map = new Map<string, string>()
  return { getItem: (key: string) => map.get(key) ?? null, setItem: (key: string, value: string) => void map.set(key, value) }
}

describe('app open log (owner, 2026-12-16: retention counts people who only looked around)', () => {
  it('reports once per account and UTC day', () => {
    const storage = memoryStorage()
    const morning = new Date('2026-12-16T01:00:00.000Z')
    expect(claimAppOpenDay('u1', morning, storage)).toBe(true)
    expect(claimAppOpenDay('u1', new Date('2026-12-16T23:00:00.000Z'), storage)).toBe(false)
    expect(claimAppOpenDay('u2', morning, storage)).toBe(true)
    expect(claimAppOpenDay('u1', new Date('2026-12-17T00:01:00.000Z'), storage)).toBe(true)
    releaseAppOpenDay('u2', storage)
    expect(claimAppOpenDay('u2', morning, storage)).toBe(true)
    expect(utcDayKey(morning)).toBe('2026-12-16')
  })
})
