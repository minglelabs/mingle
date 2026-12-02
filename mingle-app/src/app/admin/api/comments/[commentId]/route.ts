import { NextResponse } from 'next/server'
import { requireAdminApi } from '@/server/admin/guard'
import { deleteCommentAsStaff } from '@/server/operator-comments/recent'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** DELETE: staff delete one comment (an operator account's or a member's) from the operator tool. */
export async function DELETE(_request: Request, context: { params: Promise<{ commentId: string }> }) {
  const auth = await requireAdminApi()
  if (!auth.ok) return auth.response
  const commentId = (await context.params).commentId?.trim() ?? ''
  if (!commentId || commentId.length > 64) return NextResponse.json({ error: 'not_found' }, { status: 404 })
  const result = await deleteCommentAsStaff(auth.ctx, commentId)
  // Deleted already: the row may leave the list either way.
  if (!result.ok && result.error === 'not_found') return NextResponse.json({ error: 'not_found' }, { status: 404 })
  return NextResponse.json({ deleted: true }, { headers: { 'cache-control': 'no-store' } })
}
