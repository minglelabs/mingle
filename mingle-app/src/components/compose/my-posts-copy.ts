import { resolveActivityPostsCopy } from '@/i18n/activity-posts-copy'
import { composeCopy } from '@/i18n/compose-copy'
import type { MyPostsSection } from '@/lib/feed-routes'

/** A list of the My page menu: its title (also over a post opened from it) and what it says when it is empty. */
export function myPostsCopy(section: MyPostsSection, locale: string): { title: string; empty: string } {
  const copy = composeCopy(locale)
  const activity = resolveActivityPostsCopy(locale)
  switch (section) {
    case 'liked':
      return { title: activity.likedTitle, empty: activity.likedEmpty }
    case 'commented':
      return { title: activity.commentedTitle, empty: activity.commentedEmpty }
    case 'archived':
      return { title: copy.archiveTitle, empty: copy.archiveEmpty }
    case 'trash':
      return { title: copy.trashTitle, empty: copy.trashEmpty }
    case 'hidden':
      return { title: copy.hiddenTitle, empty: copy.hiddenEmpty }
  }
}
