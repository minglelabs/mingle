import { describe, expect, it } from 'vitest'
import {
  clearDiscoveryPromptDue,
  completeFirstSpeak,
  isDiscoveryPromptDue,
  isFirstSpeakPending,
  shouldMoveFeedLaunchToHome,
  wasAppLeftOnFeed,
  markFirstSpeakPending,
  isDocumentLoadedOnFeed,
  shouldOpenConversationsInsteadOfFeed,
} from '@/lib/first-run'

function memoryStorage() {
  const values = new Map<string, string>()
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value) },
    removeItem: (key: string) => { values.delete(key) },
  }
}

describe('first run flags', () => {
  it('is not pending on a device that never ran the short onboarding', () => {
    const storage = memoryStorage()
    expect(isFirstSpeakPending(storage)).toBe(false)
    expect(completeFirstSpeak(storage)).toBe(false)
    expect(isDiscoveryPromptDue(storage)).toBe(false)
  })

  it('ends once on the first translation and makes the discovery question due', () => {
    const storage = memoryStorage()
    markFirstSpeakPending(storage)
    expect(isFirstSpeakPending(storage)).toBe(true)
    expect(completeFirstSpeak(storage)).toBe(true)
    expect(isFirstSpeakPending(storage)).toBe(false)
    expect(isDiscoveryPromptDue(storage)).toBe(true)
    expect(completeFirstSpeak(storage)).toBe(false)
    clearDiscoveryPromptDue(storage)
    expect(isDiscoveryPromptDue(storage)).toBe(false)
  })

  it('survives a storage that throws', () => {
    const broken = {
      getItem: () => { throw new Error('blocked') },
      setItem: () => { throw new Error('blocked') },
      removeItem: () => { throw new Error('blocked') },
    }
    expect(() => markFirstSpeakPending(broken)).not.toThrow()
    expect(isFirstSpeakPending(broken)).toBe(false)
  })
})

describe('shouldOpenConversationsInsteadOfFeed', () => {
  const base = { isNativeApp: true, launchedOnFeed: true, onboardingConfirmed: false, firstSpeakPending: false, hasPostTarget: false }

  it('sends a brand-new app install to the conversation list', () => {
    expect(shouldOpenConversationsInsteadOfFeed(base)).toBe(true)
  })

  // 2026-12-01: until the first translation a new account opens on Chats, where the "say something" card leads.
  it('opens the conversation list for a signed-in new account that has not spoken yet', () => {
    expect(shouldOpenConversationsInsteadOfFeed({ ...base, onboardingConfirmed: true, firstSpeakPending: true })).toBe(true)
    expect(shouldOpenConversationsInsteadOfFeed({ ...base, onboardingConfirmed: true, firstSpeakPending: false })).toBe(false)
  })

  it('leaves the feed as home once the first run is over, and for existing users', () => {
    expect(shouldOpenConversationsInsteadOfFeed({ ...base, onboardingConfirmed: true })).toBe(false)
  })

  it('never moves a launch that points at a post', () => {
    expect(shouldOpenConversationsInsteadOfFeed({ ...base, hasPostTarget: true })).toBe(false)
  })

  it('leaves the web feed alone', () => {
    expect(shouldOpenConversationsInsteadOfFeed({ ...base, isNativeApp: false })).toBe(false)
  })

  it('sends a signed-out device that never signed in to the sign-in screen, even after it answered the questions', () => {
    expect(shouldOpenConversationsInsteadOfFeed({ ...base, onboardingConfirmed: true, signInDue: true })).toBe(true)
    expect(shouldOpenConversationsInsteadOfFeed({ ...base, onboardingConfirmed: true, signInDue: false })).toBe(false)
  })

  it('does not move a post launch or the web for the sign-in either', () => {
    expect(shouldOpenConversationsInsteadOfFeed({ ...base, onboardingConfirmed: true, signInDue: true, hasPostTarget: true })).toBe(false)
    expect(shouldOpenConversationsInsteadOfFeed({ ...base, onboardingConfirmed: true, signInDue: true, isNativeApp: false })).toBe(false)
  })

  it('never moves the Home tab or a back step during the first run', () => {
    expect(shouldOpenConversationsInsteadOfFeed({ ...base, firstSpeakPending: true, launchedOnFeed: false })).toBe(false)
  })
})

describe('isDocumentLoadedOnFeed', () => {
  it('is true only for a page that was loaded on the feed', () => {
    expect(isDocumentLoadedOnFeed('https://x.app/ko/feed?nativeUi=1', '/ko/feed')).toBe(true)
    expect(isDocumentLoadedOnFeed('https://x.app/ko/conversations?nativeUi=1', '/ko/feed')).toBe(false)
    expect(isDocumentLoadedOnFeed('https://x.app/ko/users/abc', '/ko/feed')).toBe(false)
  })

  it('falls back to the current path without a navigation entry', () => {
    expect(isDocumentLoadedOnFeed(null, '/ko/feed')).toBe(true)
    expect(isDocumentLoadedOnFeed(null, '/ko/posts/1')).toBe(false)
  })
})

describe('going to Explore after signing up', () => {
  function memoryStorage() {
    const map = new Map<string, string>()
    return {
      getItem: (key: string) => map.get(key) ?? null,
      setItem: (key: string, value: string) => void map.set(key, value),
      removeItem: (key: string) => void map.delete(key),
    }
  }

  it('holds from the last question until Explore is on screen, for a day at most', async () => {
    const { EXPLORE_AFTER_SIGN_UP_TTL_MS, clearExploreAfterSignUp, isExploreDueAfterSignUp, markExploreAfterSignUp } = await import('./first-run')
    const storage = memoryStorage()
    // An existing account signing in again answered nothing: it stays on Chats.
    expect(isExploreDueAfterSignUp(1_000, storage)).toBe(false)
    markExploreAfterSignUp(1_000, storage)
    expect(isExploreDueAfterSignUp(2_000, storage)).toBe(true)
    // Still true after a reload brings the page back to Chats.
    expect(isExploreDueAfterSignUp(3_000, storage)).toBe(true)
    expect(isExploreDueAfterSignUp(1_000 + EXPLORE_AFTER_SIGN_UP_TTL_MS + 1, storage)).toBe(false)
    clearExploreAfterSignUp(storage)
    expect(isExploreDueAfterSignUp(3_000, storage)).toBe(false)
  })
})

// Owner, 2026-12-01: feed -> profile -> edge-swipe back showed the explore tab.
describe('shouldMoveFeedLaunchToHome', () => {
  const launch = { launchHome: true, isNativeApp: true, launchedOnFeed: true, hasPostTarget: false }
  it('moves only an app launch that loaded the feed page itself', () => {
    expect(shouldMoveFeedLaunchToHome(launch)).toBe(true)
    expect(shouldMoveFeedLaunchToHome({ ...launch, launchedOnFeed: false })).toBe(false)
  })
  it('keeps a post link and the web on the feed', () => {
    expect(shouldMoveFeedLaunchToHome({ ...launch, hasPostTarget: true })).toBe(false)
    expect(shouldMoveFeedLaunchToHome({ ...launch, isNativeApp: false })).toBe(false)
    expect(shouldMoveFeedLaunchToHome({ ...launch, launchHome: false })).toBe(false)
  })
  // Owner, 2026-12-02: feed tab -> profile -> back still showed explore.
  it('never moves a feed loaded again by back or reload, nor the tab-bar feed', () => {
    expect(shouldMoveFeedLaunchToHome({ ...launch, navigationType: 'navigate' })).toBe(true)
    expect(shouldMoveFeedLaunchToHome({ ...launch, navigationType: 'back_forward' })).toBe(false)
    expect(shouldMoveFeedLaunchToHome({ ...launch, navigationType: 'reload' })).toBe(false)
    expect(shouldMoveFeedLaunchToHome({ ...launch, isTabRoot: true })).toBe(false)
  })
  // QA 12-12: the app closed in the background on the feed reopened on explore.
  // The shell reopens the feed at the same URL as a plain launch.
  it('keeps the feed when the app was left there and is reopened on it', () => {
    expect(shouldMoveFeedLaunchToHome({ ...launch, leftOnFeed: true })).toBe(false)
    expect(shouldMoveFeedLaunchToHome({ ...launch, leftOnFeed: false })).toBe(true)
    // Nothing saved (and no storage here): a launch like before.
    expect(shouldMoveFeedLaunchToHome(launch)).toBe(true)
  })
})

describe('wasAppLeftOnFeed', () => {
  const now = 1_800_000_000_000
  const saved = (screenKey: string, savedAtMs = now - 60_000) => JSON.stringify({
    version: 1, savedAtMs, accountKey: 'u1', screenKey, scroll: {},
  })
  it('is true only for the feed itself, in any locale', () => {
    expect(wasAppLeftOnFeed(now, saved('/ko/feed'))).toBe(true)
    expect(wasAppLeftOnFeed(now, saved('/en/feed?postId=p1'))).toBe(true)
    expect(wasAppLeftOnFeed(now, saved('/ko/explore'))).toBe(false)
    expect(wasAppLeftOnFeed(now, saved('/ko/conversations?conversation=c1'))).toBe(false)
    expect(wasAppLeftOnFeed(now, saved('/ko/posts/viewer?kind=explore&postId=p1'))).toBe(false)
    expect(wasAppLeftOnFeed(now, saved('/ko/feed/extra'))).toBe(false)
  })
  it('is false once the shell would no longer reopen the screen, or with nothing saved', () => {
    expect(wasAppLeftOnFeed(now, saved('/ko/feed', now - 12 * 60 * 60 * 1000))).toBe(true)
    expect(wasAppLeftOnFeed(now, saved('/ko/feed', now - 12 * 60 * 60 * 1000 - 1))).toBe(false)
    expect(wasAppLeftOnFeed(now, null)).toBe(false)
    expect(wasAppLeftOnFeed(now, 'not json')).toBe(false)
    expect(wasAppLeftOnFeed(now, JSON.stringify({ version: 2, savedAtMs: now, screenKey: '/ko/feed' }))).toBe(false)
  })
})
