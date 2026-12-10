/**
 * GET /admin/api/user-profile/:userId — a member's profile for staff whose
 * browser holds only the admin session (no app login). The same answer as
 * `/api/users/:userId`, which decides it by the admin session; it lives under
 * `/admin` because the admin cookie is scoped to that path and never reaches
 * `/api/users` (owner, 2026-12-10: profiles opened from the inbox said they
 * could not load).
 */
export { GET } from '@/app/api/users/[userId]/route'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
