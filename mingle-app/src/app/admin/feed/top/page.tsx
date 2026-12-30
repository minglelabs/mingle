import type { Metadata } from 'next'
import Link from 'next/link'
import { Heart, MessageCircle } from 'lucide-react'
import AccountBadge from '@/components/posts/account-badge'
import PostCategoryStrip from '@/components/feed/post-category-strip'
import { formatPostTime } from '@/components/feed/feed-card-format'
import { CompactLanguageLevels } from '@/components/profile-language-levels'
import ProfileNationalityBadge from '@/components/profile-nationality-badge'
import { formatConversionRate, conversionRate } from '@/lib/operator-post-stats'
import { sanitizeInterestLanguages } from '@/lib/interest-languages'
import { resolveBackgroundPreset } from '@/lib/post-backgrounds'
import { postImageThumbnailUrl } from '@/lib/post-image-thumbnail'
import { prisma } from '@/lib/prisma'
import { requireAdmin } from '@/server/admin/guard'
import { FEED_PAGE_SELECT } from '@/server/feed/feed-service'
import { isSecondTierAuthor, loadStarterFeed, TOP_POST_AUTHOR_AWAY_DAYS, TOP_POSTS_ROTATION_START, type StarterSegment } from '@/server/feed/starter-feed'
import { compareTopPostResults, EMPTY_TOP_POST_RESULT, loadTopPostResults, TOP_POST_MIN_VIEWS, topPostScore } from '@/server/feed/top-post-results'
import { serializeFeedPost } from '@/server/posts/feed-post-serializer'
import { visiblePostWhere } from '@/server/posts/post-visibility'
import { OperatorAvatar, OperatorsMain } from '../../operators/_components/operator-ui'
import { adminProfileHref } from '../../_lib/profile-href'
import { NationalityTag } from '../_components/nationality-tag'
import { PostBody } from '../_components/post-body'
import { ZoomableImage } from '../_components/zoomable-image'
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

/** As the app reads a post for someone signed out: nothing liked, nobody followed, the text as written. */
const READER = { viewerId: null, displayLanguage: null, likedPostIds: new Set<string>(), followedAuthorIds: new Set<string>(), translationByPostId: new Map() }

/**
 * The posts staff chose to be seen first, best first, by what the people who
 * saw them did. Each shows all that its card on the Home tab shows (owner,
 * 2026-12-31), read through the app's own serializer so the two agree.
 */
export default async function TopPostsPage({ searchParams }: { searchParams: Promise<{ to?: string }> }) {
  await requireAdmin(HERE)
  const segment: StarterSegment = (await searchParams).to === 'foreign' ? 'foreign' : 'ko'
  const feed = await loadStarterFeed()
  const ids = feed?.[segment] ?? []
  const since = new Map(ids.map((id) => [id, new Date(feed?.addedAt?.[id] ?? TOP_POSTS_ROTATION_START)]))
  const [posts, results] = await Promise.all([
    prisma.post.findMany({
      where: { id: { in: ids }, ...visiblePostWhere(null) },
      select: {
        ...FEED_PAGE_SELECT,
        author: { select: { ...FEED_PAGE_SELECT.author.select, isActive: true, lastSeenAt: true } },
        translations: { where: { status: 'ready', text: { not: null } }, select: { bodyVersion: true, language: true, text: true }, orderBy: { language: 'asc' } },
      },
    }),
    loadTopPostResults(since),
  ])
  const rows = posts
    .map((post) => ({ post, card: serializeFeedPost(post, READER), result: results.get(post.id)?.[segment] ?? EMPTY_TOP_POST_RESULT }))
    .sort((a, b) => compareTopPostResults(a.result, b.result))
  const nationalities = new Map<string, number>()
  for (const { card } of rows) nationalities.set(card.author.nationality ?? '', (nationalities.get(card.author.nationality ?? '') ?? 0) + 1)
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
      {rows.length > 0 ? (
        <p className="mt-3 flex flex-wrap gap-1.5" aria-label="작성자 국적별 글 수">
          {[...nationalities].sort((a, b) => b[1] - a[1]).map(([country, count]) => <NationalityTag key={country} country={country} count={count} />)}
        </p>
      ) : null}
      {rows.length === 0 ? (
        <p className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-500">상위 노출 글이 없습니다. 앱에서 글을 골라 넣어 주세요.</p>
      ) : (
        tiers.map((tier) => tier.rows.length === 0 ? null : (
          <section key={tier.key} className="mt-5">
            <h2 className="text-base font-bold text-slate-900">{tier.label} <span className="tabular-nums text-slate-500">{tier.rows.length}</span></h2>
            <p className="mt-0.5 text-xs leading-5 text-slate-500">{tier.note}</p>
            <ol className="mt-2 space-y-2">
              {tier.rows.map(({ post, card, result }) => {
                const score = topPostScore(result)
                const profile = adminProfileHref(post.author.id, `${HERE}?to=${segment}`)
                const photos = card.images ?? (card.image ? [card.image] : [])
                const background = resolveBackgroundPreset(card.backgroundKey)
                const few = result.views < TOP_POST_MIN_VIEWS
                return (
                  <li key={post.id} className="rounded-2xl border border-slate-200 bg-white p-3">
                    <div className="flex items-start gap-3">
                      <Link href={profile} aria-label={`${post.author.name || post.author.handle} 프로필`} className="relative shrink-0 rounded-full">
                        <OperatorAvatar image={card.author.imageUrl} name={card.author.name} size={48} />
                        <ProfileNationalityBadge country={card.author.nationality} size={48} badgeSize={20} />
                      </Link>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <Link href={profile} className="min-w-0 truncate text-sm font-semibold text-slate-900">
                            {post.author.name || post.author.handle}{post.author.isOperator ? ' (운영 계정)' : ''}
                          </Link>
                          <NationalityTag country={card.author.nationality} />
                          {card.author.isOfficial ? <AccountBadge kind="official" locale="ko" /> : null}
                          <time dateTime={card.publishedAt} className="text-xs text-slate-500">{formatPostTime(card.publishedAt, 'ko', now.getTime())}</time>
                        </div>
                        {card.author.languages ? (
                          <CompactLanguageLevels
                            primaryLanguages={card.author.languages.primary}
                            interestLanguages={sanitizeInterestLanguages(card.author.languages.interest)}
                            locale="ko"
                            className="mt-1.5 flex-wrap"
                          />
                        ) : null}
                        {tier.key === 'second' ? (
                          <p className="mt-1 text-xs font-medium text-rose-700">{post.author.isActive ? `${Math.floor((now.getTime() - post.author.lastSeenAt.getTime()) / 86_400_000)}일째 안 들어옴` : '탈퇴·휴면 신청함'}</p>
                        ) : null}
                      </div>
                      <TopPostRemove postId={post.id} segment={segment} />
                    </div>

                    <div className="mt-3 flex flex-col gap-3 sm:flex-row">
                      {photos.length ? (
                        <div className="no-scrollbar flex shrink-0 gap-2 overflow-x-auto overscroll-x-contain sm:max-w-[45%]">
                          {photos.map((photo, index) => (
                            <div key={photo.url} className="w-32 shrink-0">
                              <ZoomableImage
                                src={photo.url}
                                thumbSrc={postImageThumbnailUrl(photo.url)}
                                alt={`글 사진 ${index + 1}`}
                                width={photo.width ?? undefined}
                                height={photo.height ?? undefined}
                                loading="lazy"
                                decoding="async"
                                className="h-auto max-h-44 w-full rounded-xl bg-slate-100 object-cover"
                              />
                              {photos.length > 1 ? <p className="mt-1 text-center text-xs tabular-nums text-slate-500">{index + 1}/{photos.length}</p> : null}
                            </div>
                          ))}
                        </div>
                      ) : (
                        <span title="사진 없는 글의 배경" aria-hidden="true" className="h-6 w-32 shrink-0 rounded-xl border border-slate-200 sm:h-32" style={{ background: background.background }} />
                      )}
                      <div className="min-w-0 flex-1">
                        {card.sourceText.trim() ? (
                          <PostBody
                            key={card.bodyVersion}
                            sourceText={card.sourceText}
                            sourceLanguage={card.sourceLanguage}
                            translations={post.translations
                              .filter((translation) => translation.bodyVersion === post.bodyVersion && translation.language !== post.sourceLanguage)
                              .map((translation) => ({ language: translation.language, text: translation.text! }))}
                            initialLanguage="ko"
                            className="text-sm leading-6"
                          />
                        ) : <p className="text-sm text-slate-500">글 없음</p>}
                        {card.callTitle ? <p className="mt-1 text-sm font-medium text-emerald-700">{card.callTitle}</p> : null}
                        <PostCategoryStrip category={card.category} expiresAt={card.expiresAt} intro={card.intro} withButton={false} locale="ko" />
                        <p className="mt-2 flex items-center gap-3 text-sm tabular-nums text-slate-600">
                          <span className="inline-flex items-center gap-1"><Heart className="h-4 w-4" aria-hidden="true" /><span className="sr-only">좋아요 </span>{card.likeCount}</span>
                          <span className="inline-flex items-center gap-1"><MessageCircle className="h-4 w-4" aria-hidden="true" /><span className="sr-only">댓글 </span>{card.commentCount}</span>
                          <span className="text-xs text-slate-500">앱에 보이는 수</span>
                        </p>
                      </div>
                    </div>

                    <div className="mt-3 border-t border-slate-100 pt-2">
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
