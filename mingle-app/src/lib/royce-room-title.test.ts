import { describe, expect, it } from 'vitest'
import { displayRoomTitle, ROYCE_ROOM_TITLE } from '@/lib/royce-room-title'

describe('displayRoomTitle', () => {
  it('shows the always-open room in the viewer language', () => {
    expect(displayRoomTitle(ROYCE_ROOM_TITLE, 'ko')).toBe('Royce의 방')
    expect(displayRoomTitle(ROYCE_ROOM_TITLE, 'en')).toBe('Royce’s room')
    expect(displayRoomTitle(ROYCE_ROOM_TITLE, 'ja')).toBe('Royceの部屋')
  })

  it('keeps other room titles', () => {
    expect(displayRoomTitle('K-pop fans', 'ja')).toBe('K-pop fans')
  })
})
