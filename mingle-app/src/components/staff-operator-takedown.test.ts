import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

// Owner, 2026-12-01: staff can take an operator account down from its profile in the app.
describe('operator account takedown on the profile (staff only)', () => {
  it('sits on every profile, and shows only when the staff API says it is an operator account', () => {
    const profile = read('./public-user-profile-screen.tsx')
    expect(profile).toContain('<StaffOperatorTakedown userId={profile.id} />')
    const button = read('./staff-operator-takedown.tsx')
    expect(button).toContain('if (!state) return null;')
    expect(button).toContain('/admin/api/operator-takedown?userId=')
  })

  it('answers an admin session or a staff app account only, and uses the operator tool takedown', () => {
    const route = read('../app/admin/api/operator-takedown/route.ts')
    expect(route).toContain("if (!(await resolveStaff())) return json({ error: 'forbidden' }, 403)")
    expect(read('../server/admin/app-staff.ts')).toContain('if (!user || user.isDeleted || !user.adminNotifyTarget) return null')
    expect(route).toContain('await sendAccountBackToReview(staff.ctx, userId, { staffUserId: staff.staffUserId })')
    expect(route).toContain('await restoreAccountFromReview(staff.ctx, userId, { staffUserId: staff.staffUserId })')
    // The audit row names the staff app account when there is no admin session.
    expect(read('../server/operators/account-takedown.ts')).toContain("decision: 'back_to_review', hidden, ...(actor.staffUserId ? { staffUserId: actor.staffUserId } : {})")
  })
})
