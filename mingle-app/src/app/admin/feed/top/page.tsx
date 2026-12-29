import type { Metadata } from 'next'
import Link from 'next/link'
import { formatConversionRate, conversionRate } from '@/lib/operator-post-stats'
import { postImageThumbnailUrl } from '@/lib/post-image-thumbnail'
import { prisma } from '@/lib/prisma'
import { requireAdmin } from '@/server/admin/guard'
import { isSecondTierAuthor, loadStarterFeed, TOP_POST_AUTHOR_AWAY_DAYS, TOP_POSTS_ROTATION_START, type StarterSegment } from '@/server/feed/starter-feed'
import { compareTopPostResults, EMPTY_TOP_POST_RESULT, loadTopPostResults, TOP_POST_MIN_VIEWS, topPostScore } from '@/server/feed/top-post-results'
import { visiblePostWhere } from '@/server/posts/post-visibility'
import { OperatorsMain } from '../../operators/_components/operator-ui'
import { adminProfileHref } from '../../_lib/profile-href'
import { TopPostRemove } from './top-post-toggle'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: '상위 노출 성과 · HashChat Admin',
  robots: { index: false, follow: false },
}

const HERE = '/admin/feed/top'
const SEGMENTS: ReadonlyArray<{ key: StarterSegment; label: string }> = [
  { key: 'ko', label: '한국인에게' },
  { key: 'foreign', label: '외국인에게' },
]
const COUNTS = [
  { key: 'likes', label: '좋아요' },
  { key: 'commenters', label: '댓글' },
  { key: 'profileVisits', label: '프로필 방문' },
  { key: 'follows', label: '팔로우' },
  { key: 'exits', label: '탈퇴 직행' },
] as const

/** The posts staff chose to be seen first, best first, by what the people who saw them did. */
export default async function TopPostsPage({ searchParams }: { searchParams: Promise<{ to?: string }> }) {
  await requireAdmin(HERE)
  const segment: StarterSegment = (await searchParams).to === 'foreign' ? 'foreign' : 'ko'
  const feed = await loadStarterFeed()
  const ids = feed?.[segment] ?? []
  const since = new Map(ids.map((id) => [id, new Date(feed?.addedAt?.[id] ?? TOP_POSTS_ROTATION_START)]))
  const [posts, results] = await Promise.all([
    prisma.post.findMany({
      where: { id: { in: ids }, ...visiblePostWhere(null) },
      select: { id: true, sourceText: true, imageObjectKey: true, author: { select: { id: true, name: true, handle: true, isOperator: true, isOfficial: true, isActive: true, lastSeenAt: true } } },
    }),
    loadTopPostResults(since),
  ])
  const rows = posts
    .map((post) => ({ post, result: results.get(post.id)?.[segment] ?? EMPTY_TOP_POST_RESULT }))
    .sort((a, b) => compareTopPostResults(a.result, b.result))
  const now = new Date()
  const tiers = [
    { key: 'first', label: '상위 노출', note: '운영 계정 글과, 최근에 들어온 유저의 글입니다. 피드 맨 앞에 나옵니다.', rows: rows.filter(({ post }) => !isSecondTierAuthor(post.author, now)) },
    { key: 'second', label: '차상위 노출', note: `작성자가 ${TOP_POST_AUTHOR_AWAY_DAYS}일 넘게 안 들어왔거나 탈퇴·휴면을 신청한 글입니다. 상위 노출 글을 다 본 뒤에 나오고, 작성자가 다시 들어오면 저절로 상위로 올라갑니다.`, rows: rows.filter(({ post }) => isSecondTierAuthor(post.author, now)) },
  ]

  return (
    <OperatorsMain>
      <Link href="/admin/feed" className="text-sm font-medium text-sky-700">피드로</Link>
      <h1 className="mt-1 text-xl font-bold text-slate-900">상위 노출 성과</h1>
      <p className="mt-1 text-sm leading-6 text-slate-500">
        상위 노출에 넣은 뒤 처음 본 실사용자만 셉니다. 점수는 100명이 봤을 때의 반응이고 팔로우 4점, 프로필 방문과 댓글 2점, 좋아요 1점입니다. 탈퇴 직행은 이 글을 마지막으로 보고 30분 안에 탈퇴나 휴면을 신청한 사람이고 점수에는 넣지 않습니다. {TOP_POST_MIN_VIEWS}명 넘게 본 글끼리 비교하세요.
      </p>

      <nav className="mt-3 flex gap-2" aria-label="누구에게 보이는 글인지">
        {SEGMENTS.map(({ key, label }) => (
          <Link
            key={key}
            href={`${HERE}?to=${key}`}
            aria-current={segment === key ? 'page' : undefined}
            className={`rounded-full border px-4 py-2 text-sm font-medium ${segment === key ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-600'}`}
          >
            {label} {feed?.[key].length ?? 0}
          </Link>
        ))}
      </nav>

      {ids.length > posts.length ? (
        <p className="mt-3 text-xs text-slate-500">내려가거나 삭제돼서 안 보이는 글 {ids.length - posts.length}개는 목록에서 뺐습니다.</p>
      ) : null}
      {rows.length === 0 ? (
        <p className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-500">상위 노출 글이 없습니다. 앱에서 글을 골라 넣어 주세요.</p>
      ) : (
        tiers.map((tier) => tier.rows.length === 0 ? null : (
          <section key={tier.key} className="mt-5">
            <h2 className="text-base font-bold text-slate-900">{tier.label} <span className="tabular-nums text-slate-500">{tier.rows.length}</span></h2>
            <p className="mt-0.5 text-xs leading-5 text-slate-500">{tier.note}</p>
            <ol className="mt-2 space-y-2">
              {tier.rows.map(({ post, result }) => {
                const score = topPostScore(result)
                const few = result.views < TOP_POST_MIN_VIEWS
                return (
                  <li key={post.id} className="flex gap-3 rounded-2xl border border-slate-200 bg-white p-3">
                    {post.imageObjectKey ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={postImageThumbnailUrl(`/api/posts/${post.id}/image?k=${encodeURIComponent(post.imageObjectKey.slice(-16))}`)} alt="" loading="lazy" className="h-24 w-20 shrink-0 rounded-xl bg-slate-100 object-cover" />
                    ) : null}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start gap-2">
                        <div className="min-w-0 flex-1">
                          <Link href={adminProfileHref(post.author.id, `${HERE}?to=${segment}`)} className="block truncate text-sm font-semibold text-slate-900">
                            {post.author.name || post.author.handle}{post.author.isOperator ? ' (운영 계정)' : ''}
                          </Link>
                          <p className="truncate text-xs text-slate-500">{post.sourceText?.trim() || '글 없음'}</p>
                          {tier.key === 'second' ? (
                            <p className="text-xs font-medium text-rose-700">{post.author.isActive ? `${Math.floor((now.getTime() - post.author.lastSeenAt.getTime()) / 86_400_000)}일째 안 들어옴` : '탈퇴·휴면 신청함'}</p>
                          ) : null}
                        </div>
                        <TopPostRemove postId={post.id} segment={segment} />
                      </div>
                      <p className="mt-1 text-sm text-slate-900">
                        <span className="font-semibold tabular-nums">{score === null ? '-' : `${score.toFixed(0)}점`}</span>
                        <span className="ml-2 text-xs tabular-nums text-slate-500">{result.views}명이 봄{few ? ' (아직 적음)' : ''}</span>
                      </p>
                      <dl className="mt-1 grid grid-cols-2 gap-x-3 gap-y-0.5 text-xs text-slate-600 sm:grid-cols-5">
                        {COUNTS.map(({ key, label }) => (
                          <div key={key} className="flex gap-1">
                            <dt>{label}</dt>
                            <dd className="tabular-nums"><span className="font-semibold text-slate-900">{result[key]}</span> {formatConversionRate(conversionRate(result[key], result.views))}</dd>
                          </div>
                        ))}
                      </dl>
                    </div>
                  </li>
                )
              })}
            </ol>
          </section>
        ))
      )}
    </OperatorsMain>
  )
}
