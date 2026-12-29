import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

const handlerOf = (source: string, name: string) => {
  const start = source.indexOf(name)
  expect(start).toBeGreaterThan(-1)
  return source.slice(start, start + 260)
}

// Owner, 2026-12-29: swiping back from what a notification had opened led past the notifications.
describe('what a notification opens lies over the notifications', () => {
  it('pushes the post and leaves the list open, in every place the list is shown', () => {
    for (const [file, name] of [
      ['../components/conversation-list.tsx', 'onOpenPost={(postId, commentId) =>'],
      ['../components/feed/feed-shell.tsx', 'const openNotificationPost = useCallback('],
      ['../components/notification-screen.tsx', 'const handleOpenPost = useCallback('],
    ]) {
      const handler = handlerOf(read(file), name)
      expect(handler).toContain('router.push(notifiedPostHref(locale, postId, commentId))')
      expect(handler).not.toContain('router.replace(')
    }
  })

  it('opens a profile over the list, by the id: the overlay does not take a handle with dots', () => {
    for (const [file, name] of [
      ['../components/feed/feed-shell.tsx', 'const openNotificationProfile = useCallback('],
      ['../components/notification-screen.tsx', 'const handleOpenProfile = useCallback('],
    ]) {
      expect(handlerOf(read(file), name)).toContain('openProfileOverCurrentScreen(userId, ')
    }
    expect(read('../components/notification-panel.tsx')).toContain('onOpenProfile(primaryActor.id)')
  })
})
