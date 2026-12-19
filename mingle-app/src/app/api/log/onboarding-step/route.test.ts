import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const createMany = vi.hoisted(() => vi.fn())
vi.mock('@/lib/prisma', () => ({ prisma: { appEventLog: { createMany } } }))

import { POST } from './route'

const run = 'a1b2c3d4e5f6a1b2c3d4e5f6'
const post = (body: unknown, userAgent = 'Mozilla/5.0 (iPhone)') => POST(new NextRequest('https://app.test/api/log/onboarding-step', {
  method: 'POST',
  headers: { 'user-agent': userAgent, 'x-forwarded-for': '203.0.113.9' },
  body: JSON.stringify(body),
}))

describe('POST /api/log/onboarding-step', () => {
  beforeEach(() => createMany.mockReset())

  it('keeps one row per run and screen, with no address, agent or account', async () => {
    expect((await post({ run, step: 'gender', platform: 'ios', userId: 'someone' })).status).toBe(200)
    expect(createMany).toHaveBeenCalledWith({
      data: [{ id: `onb_${run}_gender`, eventType: 'onboarding_step', platform: 'ios', metadata: { run, step: 'gender' } }],
      skipDuplicates: true,
    })
  })

  it('refuses unknown screens and skips crawlers', async () => {
    expect((await post({ run, step: 'nope', platform: 'ios' })).status).toBe(400)
    expect((await post({ run, step: 'language', platform: 'web' }, 'Googlebot/2.1')).status).toBe(200)
    expect(createMany).not.toHaveBeenCalled()
  })
})
