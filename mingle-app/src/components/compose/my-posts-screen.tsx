'use client'

import { ChevronLeft } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useCallback, useRef, useState } from 'react'
import { clearGridScroll } from '@/components/search/grid-scroll-store'
import PostGrid from '@/components/search/post-grid'
import TopPostPickerGrid from '@/components/top-posts/top-post-picker-grid'
import { forgetGridSnapshot } from '@/components/search/search-session-cache'
import SlideSurface from '@/components/slide-surface'
import { composeCopy, formatComposeCopy } from '@/i18n/compose-copy'
import { moderationCopy } from '@/i18n/moderation-copy'
import { searchCopy } from '@/i18n/search-copy'
import { isAccountRestrictedResponse } from '@/lib/account-restriction'
import { buildClientApiPath } from '@/lib/api-contract'
import type { FeedPostDto } from '@/lib/feed-post-dto'
import { myPostsEndpoint, postViewerHref, type MyPostsSection } from '@/lib/feed-routes'
import { composeGapCopy, type ComposeGapCopy } from './compose-gap-copy'
import { myPostsCopy } from './my-posts-copy'
import { trashDaysLeft } from './trash-retention'

type MyPostsScreenProps = {
  locale: string
  section: MyPostsSection
  open?: boolean
  /** Over the My page menu. Without it the list is a page of its own. */
  onClose?: () => void
  /** False when it was open already before the page was left: see SlideSurface. */
  slideInOnMount?: boolean
  /** A post went back to My page (out of the archive or the trash). */
  onRestored?: () => void
}

function gridScope(section: MyPostsSection): string {
  return `my-posts:${section}`
}

/** The list is opened from the menu: from its top, as it is now, not as it was left the last time. */
export function startMyPostsAnew(section: MyPostsSection): void {
  forgetGridSnapshot(gridScope(section))
  clearGridScroll(gridScope(section))
}

async function actionFailureText(
  res: Response,
  section: MyPostsSection,
  gapCopy: ComposeGapCopy,
  locale: string,
): Promise<string> {
  if (await isAccountRestrictedResponse(res)) return moderationCopy(locale).accountRestricted
  if (section === 'hidden') return gapCopy.unhideFailed
  try {
    const body = (await res.clone().json()) as { error?: unknown }
    if (body.error === 'restore_window_expired') return gapCopy.restoreExpired
  } catch {
    // no JSON body
  }
  return gapCopy.restoreFailed
}

/** What the button under a post does in its list; the liked and the commented posts have none. */
function actionLabel(section: MyPostsSection, copy: ReturnType<typeof composeCopy>): string | null {
  switch (section) {
    case 'archived':
      return copy.restoreToPublic
    case 'trash':
      return copy.restoreFromTrash
    case 'hidden':
      return copy.unhide
    default:
      return null
  }
}

/**
 * One list of the My page menu (liked, commented, archive, trash, hidden): the
 * Explore tab's grid under the bar the menu's other screens have, closed by its
 * chevron or a swipe from the left edge (owner, 2026-12-29).
 */
export default function MyPostsScreen({
  locale,
  section,
  open = true,
  onClose,
  slideInOnMount = true,
  onRestored,
}: MyPostsScreenProps) {
  const copy = composeCopy(locale)
  const gapCopy = composeGapCopy(locale)
  const { title, empty } = myPostsCopy(section, locale)
  const router = useRouter()
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const [takenOutIds, setTakenOutIds] = useState<ReadonlySet<string>>(() => new Set())
  const [actionError, setActionError] = useState<string | null>(null)

  const close = useCallback(() => {
    if (onClose) onClose()
    else if (window.history.length > 1) router.back()
    else router.replace(`/${locale}/mypage`)
  }, [locale, onClose, router])

  const isInList = useCallback(
    // A like taken back in the viewer takes the post out of this list too.
    (post: FeedPostDto) => !takenOutIds.has(post.id) && (section !== 'liked' || post.likedByMe),
    [section, takenOutIds],
  )

  const runAction = async (postId: string) => {
    setActionError(null)
    // Out of the grid at once; back in its place, with the reason, when it fails.
    setTakenOutIds((current) => new Set(current).add(postId))
    const post = `/posts/${encodeURIComponent(postId)}` as const
    let failure: string | null
    try {
      const res = await fetch(
        buildClientApiPath(section === 'hidden' ? `${post}/hide` : `${post}/restore`),
        { method: section === 'hidden' ? 'DELETE' : 'POST', cache: 'no-store' },
      )
      failure = res.ok ? null : await actionFailureText(res, section, gapCopy, locale)
    } catch {
      failure = section === 'hidden' ? gapCopy.unhideFailed : gapCopy.restoreFailed
    }
    if (failure === null) {
      if (section !== 'hidden') onRestored?.()
      return
    }
    setTakenOutIds((current) => new Set([...current].filter((id) => id !== postId)))
    setActionError(failure)
  }

  const action = actionLabel(section, copy)
  // Staff pick posts to be seen first from the lists of other people's public posts.
  const Grid = section === 'liked' || section === 'commented' ? TopPostPickerGrid : PostGrid

  return (
    <SlideSurface
      open={open}
      onClose={close}
      ariaLabel={title}
      nativeBackPriority={30}
      slideInOnMount={slideInOnMount}
      className="fixed inset-0 z-[100] flex min-h-0 w-full flex-col bg-white text-slate-950"
      style={{ touchAction: 'pan-y' }}
    >
      <header
        className="grid shrink-0 grid-cols-[44px_1fr_44px] items-center border-b border-gray-100 px-4"
        style={{
          height: 'calc(54px + env(safe-area-inset-top, 44px))',
          paddingTop: 'env(safe-area-inset-top, 44px)',
        }}
      >
        <button
          type="button"
          onClick={close}
          className="flex h-10 w-10 items-center justify-center rounded-full transition active:bg-gray-100"
          aria-label={searchCopy(locale).back}
        >
          <ChevronLeft className="rtl:-scale-x-100" size={25} strokeWidth={2.1} aria-hidden="true" />
        </button>
        <h1 className="truncate text-center text-[17px] font-bold">{title}</h1>
        <div aria-hidden="true" />
      </header>

      {actionError ? (
        <p role="alert" className="bg-gray-100 px-4 py-2.5 text-[13px] text-slate-900">
          {actionError}
        </p>
      ) : null}

      <div
        ref={scrollRef}
        className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain px-0.5 pt-0.5"
        style={{ paddingBottom: 'max(env(safe-area-inset-bottom, 0px), 16px)' }}
      >
        <Grid
          locale={locale}
          endpoint={myPostsEndpoint(section, {})}
          scrollScope={gridScope(section)}
          onSelectPost={(postId) => router.push(postViewerHref(locale, { kind: 'mine', section }, postId))}
          scrollContainerRef={scrollRef}
          emptyLabel={empty}
          cacheResults
          isInList={isInList}
          failure={{ message: copy.loadError, retryLabel: copy.retry }}
          renderBadge={section === 'trash'
            ? (post) => (
                <span className="rounded bg-black/60 px-1.5 py-0.5 text-[11px] text-white">
                  {formatComposeCopy(copy.trashDaysLeft, { days: trashDaysLeft(post.deletedAt) })}
                </span>
              )
            : undefined}
          renderFooter={action === null
            ? undefined
            : (post) => (
                <button
                  type="button"
                  onClick={() => void runAction(post.id)}
                  className="mt-1 flex min-h-9 w-full items-center justify-center rounded-lg bg-secondary px-2 py-1.5 text-xs font-medium text-secondary-foreground transition active:opacity-80"
                >
                  {action}
                </button>
              )}
        />
      </div>
    </SlideSurface>
  )
}
