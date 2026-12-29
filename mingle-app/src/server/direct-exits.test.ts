import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ query: vi.fn() }))
vi.mock('@/lib/prisma', () => ({ prisma: { $queryRaw: mocks.query } }))

import { countDirectExits, forgetDirectExits, loadDirectExits, type DirectExit } from './direct-exits'

const exit = (kind: DirectExit['kind'], targetId: string): DirectExit =>
  ({ userId: 'u', exitAt: new Date(), kind, targetId, actAt: new Date(), ko: false, aboutUserIds: [] })

describe('direct exits', () => {
  beforeEach(() => { mocks.query.mockReset(); forgetDirectExits() })

  it('counts people per target of one kind', () => {
    const counts = countDirectExits([exit('post', 'a'), exit('post', 'a'), exit('post', 'b'), exit('room', 'a')], 'post')
    expect(Object.fromEntries(counts)).toEqual({ a: 2, b: 1 })
  })

  it('asks the database once for calls close together', async () => {
    mocks.query.mockResolvedValue([exit('post', 'a')])
    await Promise.all([loadDirectExits(), loadDirectExits()])
    expect(await loadDirectExits()).toHaveLength(1)
    expect(mocks.query).toHaveBeenCalledTimes(1)
  })

  it('asks again after a failure', async () => {
    mocks.query.mockRejectedValueOnce(new Error('down')).mockResolvedValue([])
    await expect(loadDirectExits()).rejects.toThrow('down')
    expect(await loadDirectExits()).toEqual([])
  })
})
