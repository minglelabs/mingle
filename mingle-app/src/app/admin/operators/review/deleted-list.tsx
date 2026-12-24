import Link from 'next/link'
import type { DeletedItem, DeletedKind } from '@/server/operator-review/deleted'
import { ZoomableImage } from '../../feed/_components/zoomable-image'
import { ZoomableAvatar } from '../_components/zoomable-avatar'
import { RestoreDeletedButton } from './restore-deleted-button'
import { reviewImageUrl } from './review-image-url'

const KIND_LABEL: Record<DeletedKind, string> = { reserve: '검토에서 삭제한 글', post: '올라갔다가 삭제한 글', account: '삭제한 계정' }
const DATE_FORMAT = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })

/** The record of what staff deleted: text, photos and when, each with a way back. */
export function DeletedList({ items }: { items: DeletedItem[] }) {
  return (
    <ul className="mx-auto w-full max-w-[440px] space-y-3" data-qa="admin-deleted-list">
      {items.map((item) => (
        <li key={`${item.kind}:${item.id}`} className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="mb-3 text-xs font-semibold text-slate-500">{KIND_LABEL[item.kind]} · {DATE_FORMAT.format(new Date(item.deletedAt))}</p>
          <div className="flex min-w-0 items-center gap-2">
            <ZoomableAvatar image={item.account.image} name={item.account.name} size={item.kind === 'account' ? 72 : 36} />
            <Link href={`/admin/operators/${encodeURIComponent(item.account.userId)}/profile`} className="min-w-0 active:opacity-70">
              <span className="block truncate text-sm font-semibold text-slate-900">{item.account.name || '이름 없음'}</span>
              <span className="block truncate text-xs text-slate-500">@{item.account.handle}{item.kind !== 'account' && item.account.isDeleted ? ' · 삭제된 계정' : ''}</span>
            </Link>
          </div>
          {item.photoKeys.length ? (
            <div className="mt-3 flex gap-2 overflow-x-auto">
              {item.photoKeys.map((key) => (
                <ZoomableImage key={key} src={reviewImageUrl(key)} alt="삭제한 글의 사진" loading="lazy" decoding="async" className="h-48 w-auto rounded-xl bg-slate-100 object-cover" />
              ))}
            </div>
          ) : null}
          {item.text ? <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-6 text-slate-800">{item.text}</p> : null}
          {item.feedback ? <p className="mt-2 text-xs text-slate-500">메모: {item.feedback}</p> : null}
          <div className="mt-3"><RestoreDeletedButton kind={item.kind} id={item.id} /></div>
        </li>
      ))}
    </ul>
  )
}
