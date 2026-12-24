import type { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// Owner, 2026-12-24: @royce's always-open room looks like any other voice room.
// It comes with the same list, as its first row, and only with the voice rooms.
const mocks = vi.hoisted(() => ({ list: vi.fn(), royce: vi.fn() }))
vi.mock('next-auth', () => ({ getServerSession: async () => null }))
vi.mock('@/lib/auth-options', () => ({ getAuthOptions: () => ({}) }))
vi.mock('@/lib/request-user-identity', () => ({ resolveOrCreateUserIdForRequest: async () => ({ userId: 'viewer' }) }))
vi.mock('@/lib/prisma', () => ({ prisma: { user: { findUnique: async () => ({ gender: 'male' }) } } }))
vi.mock('@/lib/app-conversations', () => ({ listOpenRooms: mocks.list }))
vi.mock('@/server/conversation-realtime', () => ({ notifyConversationMessage: vi.fn() }))
vi.mock('@/server/push-notifications', () => ({ sendPushNotificationForConversationJoinRequest: vi.fn() }))
vi.mock('@/server/reports/report-service', () => ({ createReport: vi.fn(), normalizeReportMessage: vi.fn(), normalizeReportReason: vi.fn() }))
vi.mock('@/server/voice/royce-room', () => ({ getRoyceRoom: mocks.royce }))

import { getOpenRoomsResponse } from '@/server/api/controllers/shared/public-room-controller'

const listed = async (search: string) => {
  const response = await getOpenRoomsResponse({ nextUrl: new URL(`https://app.test/api/conversations/open-rooms${search}`) } as unknown as NextRequest)
  return ((await response.json()) as { rooms: { id: string }[] }).rooms.map((room) => room.id)
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.list.mockResolvedValue([{ id: 'a' }, { id: 'b' }])
  mocks.royce.mockResolvedValue({ id: 'royce-room' })
})

describe('the always-open room in the voice rooms', () => {
  it('is the first voice room, once', async () => {
    expect(await listed('?kind=voice')).toEqual(['royce-room', 'a', 'b'])
    mocks.list.mockResolvedValue([{ id: 'a' }, { id: 'royce-room' }])
    expect(await listed('?kind=voice')).toEqual(['royce-room', 'a'])
    expect(mocks.royce).toHaveBeenCalledWith('viewer')
  })

  it('is not among the open chats, nor in a search', async () => {
    expect(await listed('')).toEqual(['a', 'b'])
    expect(await listed('?kind=voice&q=hi')).toEqual(['a', 'b'])
    expect(mocks.royce).not.toHaveBeenCalled()
  })

  it('leaves the other rooms there when it cannot be read', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    mocks.royce.mockRejectedValue(new Error('down'))
    expect(await listed('?kind=voice')).toEqual(['a', 'b'])
  })
})
