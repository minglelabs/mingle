import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const findUnique = vi.hoisted(() => vi.fn())
const updateMany = vi.hoisted(() => vi.fn())
const writeAdminAudit = vi.hoisted(() => vi.fn())
vi.mock('@/lib/prisma', () => ({ prisma: { user: { findUnique, updateMany } } }))
vi.mock('@/server/admin/audit', () => ({ writeAdminAudit }))

import { isPhotoChangeRequested, readPhotoChangeRequest, readPhotoChangeState, setPhotoChangeByStaff } from '@/server/photo-change-request'
import { isTapFreeWhilePhotoChangeDue, PHOTO_CHANGE_FREE_ATTRIBUTE } from '@/lib/photo-change-gate'
import { PHOTO_CHANGE_COPY_LOCALES, resolvePhotoChangeCopy, resolvePhotoChangeReasonText } from '@/i18n/photo-change-copy'
import { PHOTO_CHANGE_REASONS, toPhotoChangeReason } from '@/lib/photo-change-reason'

const at = new Date('2026-12-30T04:00:00Z')
const member = { photoChangeRequestedAt: null as Date | null, isOperator: false, isOfficial: false, isDeleted: false, email: 'a@b.test', phoneE164: null }
const read = (path: string) => readFileSync(join(__dirname, path), 'utf8')

beforeEach(() => { findUnique.mockReset(); updateMany.mockReset(); writeAdminAudit.mockReset() })

describe('photo change request', () => {
  it('is for members only', async () => {
    expect(isPhotoChangeRequested({ ...member, photoChangeRequestedAt: at }, {} as NodeJS.ProcessEnv)).toBe(true)
    expect(isPhotoChangeRequested(member, {} as NodeJS.ProcessEnv)).toBe(false)
    expect(isPhotoChangeRequested({ ...member, photoChangeRequestedAt: at, isOperator: true }, {} as NodeJS.ProcessEnv)).toBe(false)
    findUnique.mockResolvedValue({ ...member, isOperator: true })
    expect(await readPhotoChangeState('u1')).toBeNull()
    expect(await setPhotoChangeByStaff(null, 'u1', true)).toBeNull()
    expect(updateMany).not.toHaveBeenCalled()
  })

  it('is set once, taken back, and both are in the audit log', async () => {
    findUnique.mockResolvedValueOnce(member).mockResolvedValueOnce({ ...member, photoChangeRequestedAt: at })
    expect(await setPhotoChangeByStaff(null, 'u1', true, { staffUserId: 's1' })).toBe('requested')
    expect(updateMany.mock.calls[0][0].data.photoChangeRequestedAt).toBeInstanceOf(Date)
    expect(writeAdminAudit.mock.calls[0][1]).toMatchObject({ action: 'user.photo_change_requested', targetId: 'u1' })
    findUnique.mockReset().mockResolvedValueOnce({ ...member, photoChangeRequestedAt: at }).mockResolvedValueOnce(member)
    expect(await setPhotoChangeByStaff(null, 'u1', false)).toBe('none')
    expect(updateMany.mock.calls[1][0].data).toEqual({ photoChangeRequestedAt: null, photoChangeReason: null })
  })

  it('keeps the reason staff chose, also when asked again (owner, 2026-12-31)', async () => {
    findUnique.mockResolvedValue({ ...member, photoChangeRequestedAt: at })
    await setPhotoChangeByStaff(null, 'u1', true, { reason: 'not_you' })
    expect(updateMany.mock.calls[0][0].data.photoChangeReason).toBe('not_you')
    expect(writeAdminAudit.mock.calls[0][1]).toMatchObject({ metadata: { reason: 'not_you' } })
    expect(toPhotoChangeReason('anything')).toBeNull()
    for (const locale of PHOTO_CHANGE_COPY_LOCALES) for (const reason of PHOTO_CHANGE_REASONS) expect(resolvePhotoChangeReasonText(locale, reason)).toBeTruthy()
    expect(resolvePhotoChangeReasonText('ko', null)).toBeNull()
  })

  it('tells staff when and why it was asked (owner, 2026-12-31)', async () => {
    findUnique.mockResolvedValue({ ...member, photoChangeRequestedAt: at, photoChangeReason: 'group' })
    expect(await readPhotoChangeRequest('u1')).toEqual({ state: 'requested', reason: 'group', requestedAt: at })
    findUnique.mockResolvedValue({ ...member, photoChangeReason: 'group' })
    expect(await readPhotoChangeRequest('u1')).toEqual({ state: 'none', reason: null, requestedAt: null })
  })

  it('ends with the next photo, unless the phone found no face in it', () => {
    expect(read('../app/api/profile/image/route.ts')).toContain('...(imageFaceCheck === "no_face" ? {} : { photoChangeRequestedAt: null, photoChangeReason: null })')
  })
})

describe('photo change screen', () => {
  const tap = (free: boolean) => ({ closest: (selector: string) => (free && selector === `[${PHOTO_CHANGE_FREE_ATTRIBUTE}]` ? {} : null) }) as unknown as Element

  it('comes up at any tap except on My page and its tab', () => {
    for (const path of ['/zh-CN/explore', '/ko/feed', '/ko/conversations/c1', '/ko', '/']) expect(isTapFreeWhilePhotoChangeDue(path, tap(false))).toBe(false)
    expect(isTapFreeWhilePhotoChangeDue('/ko/feed', tap(true))).toBe(true)
    expect(isTapFreeWhilePhotoChangeDue('/ko/mypage', tap(false))).toBe(true)
    expect(isTapFreeWhilePhotoChangeDue('/admin/more', null)).toBe(true)
  })

  // Owner, 2026-12-31: closable by the arrow, Android back and the edge swipe.
  it('closes like any other screen, and the next tap brings it back', () => {
    const gate = read('../components/photo-change-gate.tsx')
    expect(gate).not.toContain('canClose')
    expect(gate).toContain('onClose={close}')
    expect(gate).toContain('data-qa="photo-change-close"')
    expect(gate).toContain('window.addEventListener("click", stop, true)')
    expect(read('../app/layout.tsx')).toContain('<PhotoChangeGate />')
  })

  it('is written in every language', () => {
    expect(PHOTO_CHANGE_COPY_LOCALES).toHaveLength(15)
    expect(new Set(PHOTO_CHANGE_COPY_LOCALES.map((locale) => resolvePhotoChangeCopy(locale).title)).size).toBe(15)
  })
})
