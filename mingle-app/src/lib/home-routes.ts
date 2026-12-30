import { feedHref } from '@/lib/feed-routes'

/**
 * Home, where the app lands on launch and after sign-in, is the post feed
 * (owner, 2026-12-31: "모든 유저의 첫 화면 홈탭으로"). It was the explore tab
 * from 2026-11-25, and the voice rooms for a day before that.
 */
export function homeHref(locale: string): string {
  return feedHref(locale)
}

/** The explore tab: cards of people to talk to, two per row, with search on top. */
export function exploreHref(locale: string): string {
  return `/${locale}/explore`
}
