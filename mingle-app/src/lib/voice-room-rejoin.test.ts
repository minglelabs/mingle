import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { voiceRoomRejoinDelayMs, voiceRoomRejoins } from '@/lib/voice-room-rejoin'

// Owner, 2026-12-25: somebody was in Royce's room and not in its talk, and heard nothing.
describe('a voice room whose talk was lost', () => {
  it('joins again unless there is no place or no permission', () => {
    expect(['network', 'http', 'disconnected', 'error', undefined].every(voiceRoomRejoins)).toBe(true)
    expect(['voice_room_full', 'forbidden'].some(voiceRoomRejoins)).toBe(false)
  })

  it('tries soon at first, then every 20 seconds', () => {
    const waits = Array.from({ length: 8 }, (_, tried) => voiceRoomRejoinDelayMs(tried))
    expect(waits[0]).toBeLessThan(1_000)
    expect([...waits].sort((a, b) => a - b)).toEqual(waits)
    expect(waits[7]).toBe(20_000)
  })

  it('does so in a voice room only, and not after leaving', () => {
    const panel = readFileSync(new URL('../components/LivePhoneDemo/VoiceTalkPanel.tsx', import.meta.url), 'utf8')
    expect(panel).toContain('const rejoining = roomVariant && callLost && !joined')
    expect(panel).toContain('setConfirmLeave(false)\n    setCallLost(false)')
  })
})
