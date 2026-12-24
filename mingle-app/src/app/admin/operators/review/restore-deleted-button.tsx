'use client'

import { useState } from 'react'
import type { DeletedKind } from '@/server/operator-review/deleted'
import { AdminButton } from '../../_components/ui'

/** 되돌리기 on a deleted post or account; a published post is up in the app again, the rest go back to review. */
export function RestoreDeletedButton({ kind, id }: { kind: DeletedKind; id: string }) {
  const [state, setState] = useState<'idle' | 'busy' | 'done'>('idle')
  const [error, setError] = useState<string | null>(null)

  async function restore() {
    if (kind === 'post' && !window.confirm('이 글을 앱에 다시 올릴까요?')) return
    setState('busy')
    setError(null)
    try {
      const response = await fetch('/admin/operators/api/review/deleted', {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind, id }),
      })
      if (!response.ok) {
        const body = await response.json().catch(() => null) as { error?: string } | null
        throw new Error(body?.error)
      }
      setState('done')
    } catch (cause) {
      setState('idle')
      setError(cause instanceof Error && cause.message === 'account_deleted' ? '계정이 삭제돼 있어요. 계정을 먼저 되돌려 주세요.' : '되돌리지 못했어요.')
    }
  }

  if (state === 'done') return <p className="text-sm font-medium text-sky-700">{kind === 'post' ? '앱에 다시 올렸어요' : '검토로 돌려보냈어요'}</p>
  return (
    <div className="flex flex-wrap items-center gap-2">
      <AdminButton disabled={state === 'busy'} onClick={() => void restore()}>
        {state === 'busy' ? '처리 중…' : kind === 'post' ? '다시 올리기' : '검토로 되돌리기'}
      </AdminButton>
      {error ? <span className="text-xs text-red-600">{error}</span> : null}
    </div>
  )
}
