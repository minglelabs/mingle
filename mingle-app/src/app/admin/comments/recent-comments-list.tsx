'use client'

import Link from 'next/link'
import { useState } from 'react'
import type { RecentOperatorComment } from '@/server/operator-comments/recent'

function timeLabel(iso: string): string {
  return new Date(iso).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })
}

function clip(text: string, max: number): string {
  const line = text.replace(/\s+/g, ' ').trim()
  return line.length > max ? `${line.slice(0, max - 1)}…` : line
}

/** The newest operator comments, one tap to delete an odd one (asked once more before it goes). */
export function RecentCommentsList({ initialComments }: { initialComments: RecentOperatorComment[] }) {
  const [comments, setComments] = useState(initialComments)
  const [confirming, setConfirming] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function remove(id: string) {
    setBusy(id)
    setError(null)
    try {
      const response = await fetch(`/admin/api/comments/${encodeURIComponent(id)}`, { method: 'DELETE', credentials: 'same-origin' })
      if (!response.ok && response.status !== 404) throw new Error()
      setComments((list) => list.filter((comment) => comment.id !== id))
    } catch {
      setError('지우지 못했어요. 다시 눌러 주세요.')
    } finally {
      setBusy(null)
      setConfirming(null)
    }
  }

  if (comments.length === 0) return <p className="py-10 text-center text-sm text-slate-500">운영 계정이 쓴 댓글이 없어요.</p>

  return (
    <>
      {error ? <p className="mb-2 text-sm text-red-600">{error}</p> : null}
      <ul className="divide-y divide-slate-100">
        {comments.map((comment) => (
          <li key={comment.id} data-qa="admin-recent-comment" className="py-3">
            <p className="text-xs text-slate-500">
              <span className="font-semibold text-slate-700">@{comment.author.handle ?? comment.author.name ?? '?'}</span>
              {' · '}{timeLabel(comment.createdAt)}
              {comment.replyTo ? ' · 답글' : ''}
              {comment.post.byOperator ? '' : ' · 실제 유저 글'}
            </p>
            <p className="mt-1 whitespace-pre-wrap break-words text-[15px] font-medium text-slate-900">{comment.text}</p>
            {comment.replyTo ? (
              <p className="mt-1 break-words border-s-2 border-slate-200 ps-2 text-xs text-slate-500">
                {comment.replyTo.byOperator ? '' : '실제 유저: '}{clip(comment.replyTo.text, 90)}
              </p>
            ) : null}
            <p className="mt-1 break-words text-xs text-slate-400">글 @{comment.post.authorHandle ?? '?'}: {clip(comment.post.text, 90) || '(사진만)'}</p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <Link href={`/admin/activity/posts/${encodeURIComponent(comment.post.id)}`} prefetch={false} className="inline-flex h-9 items-center rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700">
                글 보기
              </Link>
              {confirming === comment.id ? (
                <>
                  <button type="button" disabled={busy === comment.id} onClick={() => void remove(comment.id)} className="h-9 rounded-lg bg-rose-600 px-3 text-sm font-semibold text-white disabled:opacity-50">
                    {busy === comment.id ? '지우는 중…' : '정말 지우기'}
                  </button>
                  <button type="button" disabled={busy === comment.id} onClick={() => setConfirming(null)} className="h-9 rounded-lg px-3 text-sm font-medium text-slate-500">
                    취소
                  </button>
                </>
              ) : (
                <button type="button" onClick={() => setConfirming(comment.id)} className="h-9 rounded-lg border border-rose-200 bg-white px-3 text-sm font-medium text-rose-700">
                  지우기
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
    </>
  )
}
