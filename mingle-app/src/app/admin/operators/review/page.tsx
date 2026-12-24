import type { Metadata } from 'next'
import { requireAdmin } from '@/server/admin/guard'
import { listReviewQueue } from '@/server/operator-review/review'
import { countDeletedItems, listDeletedItems } from '@/server/operator-review/deleted'
import { AdminEmptyState, AdminFilterLink, AdminPage, AdminPageHeader, AdminPagination } from '../../_components/ui'
import { ReviewBoard } from './review-board'
import { DeletedList } from './deleted-list'
import { deletedPageHref, parseReviewTab, reviewTabHref, reviewTabKind } from './review-tab'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: '계정·글 검토 · HashChat Admin',
  robots: { index: false, follow: false },
}

type ReviewPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

function takeFirst(value: string | string[] | undefined): string {
  if (typeof value === 'string') return value
  return Array.isArray(value) ? value[0] ?? '' : ''
}

export default async function OperatorReviewPage({ searchParams }: ReviewPageProps) {
  await requireAdmin('/admin/operators/review')
  const params = await searchParams
  const tab = parseReviewTab(takeFirst(params.tab).trim())
  const cursor = takeFirst(params.after).trim()
  const page = Math.min(1000, Math.max(1, Number.parseInt(takeFirst(params.page), 10) || 1))
  const [queue, totalDeleted, deleted] = await Promise.all([
    listReviewQueue({ cursor: tab === 'deleted' ? undefined : cursor || undefined, kind: reviewTabKind(tab) }),
    countDeletedItems(),
    tab === 'deleted' ? listDeletedItems(page) : null,
  ])
  const accounts = tab === 'accounts'

  return (
    <AdminPage>
      <AdminPageHeader
        title={deleted ? '삭제한 기록' : accounts ? '계정 검토' : '글 검토'}
        description={deleted ? '삭제한 글과 계정이 최근 순으로 남아 있어요. 언제든 되돌릴 수 있어요.' : "'맨 앞으로' 고정한 것이 먼저, 나머지는 기본 순서예요."}
        back={cursor ? { href: reviewTabHref(tab), label: '처음부터' } : undefined}
      />
      <nav aria-label="검토 종류" className="mx-auto mb-4 flex w-full max-w-[440px] gap-2">
        <AdminFilterLink href={reviewTabHref('posts')} active={tab === 'posts'}>글 {queue.totalPosts}</AdminFilterLink>
        <AdminFilterLink href={reviewTabHref('accounts')} active={accounts}>계정 {queue.totalProfiles}</AdminFilterLink>
        <AdminFilterLink href={reviewTabHref('deleted')} active={tab === 'deleted'}>삭제됨 {totalDeleted}</AdminFilterLink>
      </nav>
      {deleted ? (
        deleted.items.length === 0 ? (
          <AdminEmptyState title="삭제한 기록이 없어요" description="삭제한 글과 계정이 여기에 남아요." />
        ) : (
          <>
            <DeletedList items={deleted.items} />
            <div className="mx-auto mt-4 w-full max-w-[440px]">
              <AdminPagination
                label="삭제한 기록 쪽"
                summary={`${page}쪽`}
                previousHref={page > 1 ? deletedPageHref(page - 1) : undefined}
                nextHref={deleted.hasMore ? deletedPageHref(page + 1) : undefined}
              />
            </div>
          </>
        )
      ) : queue.items.length === 0 ? (
        <>
          <AdminEmptyState
            title={accounts ? '검토할 계정이 없어요' : '검토할 글이 없어요'}
            description={accounts ? '새로 만든 계정이 여기에 모여요.' : '새로 만든 글이 여기에 모여요.'}
          />
          {/* Still picks up items made while the page is open. */}
          {!cursor ? <ReviewBoard key={`${tab}:empty`} items={[]} more={{ cursor: null, kind: reviewTabKind(tab) }} live /> : null}
        </>
      ) : (
        <>
          <ReviewBoard
            key={`${tab}:${cursor}:${queue.items.map((item) => item.key).join(',')}`}
            items={queue.items}
            more={{ cursor: queue.nextCursor, kind: reviewTabKind(tab) }}
            live={!cursor}
          />
        </>
      )}
    </AdminPage>
  )
}
