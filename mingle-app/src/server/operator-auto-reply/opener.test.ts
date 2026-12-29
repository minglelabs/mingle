import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/prisma', () => ({ prisma: {} }))
vi.mock('@/lib/app-conversations', () => ({ findOrCreateDirectConversationSession: vi.fn(), materializePendingConversationInvitees: vi.fn() }))
vi.mock('@/server/operator-inbox/send', () => ({ sendOperatorMessage: vi.fn() }))
vi.mock('@/server/admin/audit', () => ({ writeAdminAudit: vi.fn() }))

import { buildOpenerCandidatesSql, openerRequestId, openerText, rankOpenerOperators } from './opener'

describe('operator openers (owner, 2026-12-17)', () => {
  it('says a plain hello in the account’s own language', () => {
    expect(['안녕하세요!', '안녕하세요~', '안녕하세요']).toContain(openerText('ko', 'u1'))
    expect(['こんにちは〜', 'こんにちは！']).toContain(openerText('ja-JP', 'u1'))
    expect(['hi!', 'hey!', 'hi there!']).toContain(openerText('xx', 'u1'))
    expect(openerText('ko', 'u1')).toBe(openerText('ko', 'u1'))
    for (const seed of ['a', 'b', 'c', 'd']) expect(openerText('en', seed)).not.toMatch(/\?|nice to meet/i)
  })

  it('sends from the other side, never an excluded account', () => {
    const operators = [
      { id: 'kr1', personaCountry: 'KR', primaryLanguages: ['ko'] },
      { id: 'jp1', personaCountry: 'JP', primaryLanguages: ['ja'] },
      { id: 'us1', personaCountry: 'US', primaryLanguages: ['en'] },
    ]
    const korean = { id: 'm1', timezone: null, nationalityCountry: 'KR', nationality: null, primaryLanguages: ['ko'] }
    const foreign = { id: 'm2', timezone: null, nationalityCountry: 'JP', nationality: null, primaryLanguages: ['ja'] }
    expect(rankOpenerOperators(korean, operators, new Set()).map((op) => op.id).sort()).toEqual(['jp1', 'us1'])
    expect(rankOpenerOperators(foreign, operators, new Set()).map((op) => op.id)).toEqual(['kr1'])
    expect(rankOpenerOperators(foreign, operators, new Set(['kr1'])).map((op) => op.id).sort()).toEqual(['jp1', 'us1'])
  })

  it('once per member, only to members with no operator room yet', () => {
    const sql = buildOpenerCandidatesSql(new Date('2026-12-17T03:00:00.000Z')).sql.replace(/\s+/g, ' ')
    expect(sql).toContain('sent.event_type = ?')
    expect(sql).toContain('JOIN app.app_users AS op ON op.id = theirs.user_id AND op.is_operator = true')
    expect(openerRequestId('cm_abc.123')).toBe('opener-cmabc123')
  })

  it('counts a member who signed up with only a phone number', () => {
    const sql = buildOpenerCandidatesSql(new Date('2026-12-29T03:00:00.000Z')).sql.replace(/\s+/g, ' ')
    expect(sql).toContain('(u.password_hash IS NOT NULL OR u.phone_verified_at IS NOT NULL OR EXISTS (SELECT 1 FROM app.auth_accounts')
  })
})
