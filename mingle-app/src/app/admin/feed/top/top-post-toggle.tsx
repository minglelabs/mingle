'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { changeTopPosts, type TopPostSegment } from '@/components/top-posts/top-posts-store'

/** Takes the post out of one pool. */
export function TopPostRemove({ postId, segment }: { postId: string; segment: TopPostSegment }) {
  const router = useRouter()
  const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle')
  return (
    <button
      type="button"
      disabled={state === 'busy'}
      onClick={async () => {
        setState('busy')
        try {
          await changeTopPosts({ postIds: [postId], segments: [segment], action: 'remove' })
          router.refresh()
        } catch {
          setState('failed')
        }
      }}
      className="min-h-9 shrink-0 rounded-full border border-slate-200 px-3 text-xs font-medium text-slate-600 disabled:opacity-50"
    >
      {state === 'busy' ? '빼는 중' : state === 'failed' ? '실패, 다시' : '빼기'}
    </button>
  )
}
