import { describe, expect, it } from 'vitest'
import { shouldShowIosEdgeGuard } from './ios-edge-swipe-guard'

const base = { iosApp: true, pathname: '/ko/posts/viewer', search: '?kind=author&postId=p1&authorId=u1', historyLength: 3, surfaceOpen: false }

describe('iOS edge swipe guard', () => {
  it('covers the left edge on a page the native back swipe can leave', () => {
    expect(shouldShowIosEdgeGuard(base)).toBe(true)
  })

  it('stays out of the way where the native swipe is off or the page runs its own', () => {
    expect(shouldShowIosEdgeGuard({ ...base, iosApp: false })).toBe(false)
    expect(shouldShowIosEdgeGuard({ ...base, surfaceOpen: true })).toBe(false)
    expect(shouldShowIosEdgeGuard({ ...base, historyLength: 1 })).toBe(false)
    expect(shouldShowIosEdgeGuard({ ...base, search: '?nativeTabRoot=1' })).toBe(false)
    expect(shouldShowIosEdgeGuard({ ...base, pathname: '/ko/mypage' })).toBe(false)
    expect(shouldShowIosEdgeGuard({ ...base, pathname: '/ko' })).toBe(false)
  })
})
