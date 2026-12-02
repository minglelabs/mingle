import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

describe('member dormancy on the profile (staff only)', () => {
  it('shows only for staff on members, and both ways go through the staff route', () => {
    expect(read('./public-user-profile-screen.tsx')).toContain('<StaffDormancyToggle userId={profile.id} />')
    const button = read('./staff-dormancy-toggle.tsx')
    expect(button).toContain('if (!state) return null;')
    expect(button).toContain('JSON.stringify({ userId, action })')
    const route = read('../app/admin/api/user-dormancy/route.ts')
    expect(route).toContain("if (!(await resolveAppStaff())) return json({ error: 'forbidden' }, 403)")
    expect(route).toContain("action === 'sleep'")
    const server = read('../server/staff-dormancy.ts')
    expect(server).toContain('user.isOperator || user.isOfficial || user.isDeleted || isReviewAccount(user)')
  })
})
