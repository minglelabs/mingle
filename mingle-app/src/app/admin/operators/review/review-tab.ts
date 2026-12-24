/** The review page's tabs: posts (the default), accounts, and what staff deleted. */
export type ReviewTab = 'posts' | 'accounts' | 'deleted'

export function parseReviewTab(value: string | undefined): ReviewTab {
  return value === 'accounts' || value === 'deleted' ? value : 'posts'
}

/** The queue item kind a tab lists. */
export function reviewTabKind(tab: ReviewTab): 'profile' | 'post' {
  return tab === 'accounts' ? 'profile' : 'post'
}

export function reviewTabHref(tab: ReviewTab, cursor?: string): string {
  const params = new URLSearchParams()
  if (tab !== 'posts') params.set('tab', tab)
  if (cursor) params.set('after', cursor)
  const query = params.toString()
  return `/admin/operators/review${query ? `?${query}` : ''}`
}

export function deletedPageHref(page: number): string {
  return page > 1 ? `${reviewTabHref('deleted')}&page=${page}` : reviewTabHref('deleted')
}
