import { NextResponse } from 'next/server'
import { requireAdminApi } from '@/server/admin/guard'
import { restoreDeletedItem } from '@/server/operator-review/deleted'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** POST `{ kind: 'reserve' | 'post' | 'account', id }`: 되돌리기 for something staff deleted. */
export async function POST(request: Request) {
  const auth = await requireAdminApi()
  if (!auth.ok) return auth.response
  const body = await request.json().catch(() => null) as { kind?: unknown; id?: unknown } | null
  const kind = body?.kind
  const id = typeof body?.id === 'string' ? body.id.trim() : ''
  if ((kind !== 'reserve' && kind !== 'post' && kind !== 'account') || !id) return NextResponse.json({ error: 'invalid_request' }, { status: 400 })
  const result = await restoreDeletedItem(auth.ctx, kind, id)
  return NextResponse.json(result.ok ? { ok: true } : { error: result.error }, {
    status: result.ok ? 200 : result.error === 'account_deleted' ? 409 : 404, headers: { 'Cache-Control': 'no-store' },
  })
}
