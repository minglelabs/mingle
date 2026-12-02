import type { Metadata } from 'next'
import { requireAdmin } from '@/server/admin/guard'
import { listRecentOperatorComments, RECENT_OPERATOR_COMMENTS_LIMIT } from '@/server/operator-comments/recent'
import { AdminCard, AdminPage, AdminPageHeader } from '../_components/ui'
import { RecentCommentsList } from './recent-comments-list'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = { title: '운영 댓글' }

/** 운영 댓글: the newest comments and replies by operator accounts, to read through and delete the odd ones. */
export default async function AdminRecentCommentsPage() {
  await requireAdmin('/admin/comments')
  const comments = await listRecentOperatorComments()
  return (
    <AdminPage>
      <AdminPageHeader
        back={{ href: '/admin/more', label: '더보기' }}
        title="운영 댓글"
        description={`운영 계정이 쓴 최근 댓글·답글 ${RECENT_OPERATOR_COMMENTS_LIMIT}개. 어색한 것만 지우면 돼요.`}
      />
      <AdminCard className="py-1">
        <RecentCommentsList initialComments={comments} />
      </AdminCard>
    </AdminPage>
  )
}
