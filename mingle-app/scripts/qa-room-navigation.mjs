#!/usr/bin/env node
/**
 * Opens and leaves rooms, the profile of a new follower, the notifications and
 * the lists of the My page menu the way the app does, in a real browser engine,
 * and fails when one does not open or lies hidden behind another screen, the
 * way back does not lead to the screen before it, or either of them asks the
 * server for the page again.
 *
 *   node scripts/qa-room-navigation.mjs [--base <url>] [--engine webkit|chrome] [--only <part of a name>]
 *
 * webkit is the engine of the iPhone app, chrome (the installed Google Chrome)
 * the one of the Android app. The server's page is turned into the one a
 * signed-in member with a few rooms gets, and it answers its own API calls:
 * nothing reaches the server's API, so it is safe against production (the
 * default).
 *
 * Needs Node 23.6 or later (it imports a .ts file), playwright-core and its
 * webkit build. When the package is not installed here, PLAYWRIGHT_CORE names
 * its folder.
 *
 * Why it exists: the same complaint (a notification that opens nothing, a
 * swipe back that stops halfway or shows the room again) came back several
 * times, each time from another cause (docs/ui-ux-codex-thread-history.md,
 * 2026-12-24-notification-tap-and-back, 2026-12-24-follower-over-the-screen,
 * 2026-12-29 My page lists and the way back to the notifications).
 */
import { createRequire } from 'node:module'
import { WEBVIEW_NAVIGATION_BRIDGE_SCRIPT } from '../rn/src/nativeNavigationBridge.ts'

const args = process.argv.slice(2)
const option = (name, fallback) => {
  const index = args.indexOf(`--${name}`)
  return index >= 0 ? args[index + 1] : fallback
}
const base = new URL(option('base', 'https://mingle-2-0-0-production.up.railway.app'))
const engine = option('engine', 'webkit')
const platform = engine === 'chrome' ? 'android' : 'ios'
const LIST_URL = `${base.origin}/en/conversations?nativeStt=1&nativeUi=1&nativeAuth=1`
  + `&apiNamespace=${platform}/v2.6.6&nativePlatform=${platform}&nativeClientVersion=2.6.6`
const USER_AGENT = platform === 'ios'
  ? 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148'
  : 'Mozilla/5.0 (Linux; Android 14; SM-S921N; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/140.0.0.0 Mobile Safari/537.36'

function loadPlaywright() {
  try {
    return createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE || 'playwright-core')
  } catch {
    console.error('playwright-core was not found. Set PLAYWRIGHT_CORE to its folder.')
    process.exit(2)
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

function room(id, title, minutesAgo) {
  const at = new Date(Date.now() - minutesAgo * 60_000).toISOString()
  return {
    id, title, sequenceNumber: minutesAgo, status: 'paused', sessionKey: `conv_${id}`, isMultiMember: true,
    messageCount: 1, unreadMessageCount: 0, selectedLanguages: ['en', 'ko'], viewerSelectedLanguages: ['en'],
    speechLanguages: ['en'], translationLanguagesLinked: true, defaultDisplayLanguage: 'en',
    latestMessagePreview: `hello from ${title}`, latestMessageAt: at, latestSpeaker: title,
    otherMembers: [{ userId: `user_${id}`, name: title, image: null }], voiceCallParticipantCount: 0,
    createdAt: at, updatedAt: at, pausedAt: at, shareToken: null, shareEnabled: false, isPublic: false,
  }
}
const LISTED = [room('roomA', 'Alpha', 1), room('roomB', 'Bravo', 2), room('roomC', 'Charlie', 3)]
// Zulu is not in the list: a first message from someone new.
// A voice room is on the voice tab, never in the chat list.
const KNOWN = [...LISTED, { ...room('roomV', 'Victor', 5), isPublic: true, isVoiceRoom: true }, room('roomZ', 'Zulu', 4)]
const FOLLOWER_PATH = '/en/users/user_new'
const FOLLOWER_SURFACE = '[role=dialog][aria-label="Nina"]'
const FOLLOWER = {
  id: 'user_new', name: 'Nina', readerName: null, handle: 'nina', image: null, bio: 'hi', gender: 'female',
  nationality: 'en', primaryLanguages: ['en'], interestLanguages: [], languageLevels: {}, location: null,
  followersCount: 1, followingCount: 2, isFollowing: false, isBlocked: false,
}
/** Where the member has talked with the follower before. */
const FOLLOWER_ROOM = { ...room('roomN', 'November', 6), otherMembers: [{ userId: FOLLOWER.id, name: FOLLOWER.name, image: null }] }
const FOLLOWER_POST = {
  id: 'post_new', author: { id: FOLLOWER.id, handle: FOLLOWER.handle, name: FOLLOWER.name, imageUrl: null },
  sourceText: 'good morning', sourceLanguage: 'en', bodyVersion: 1, displayText: null, displayLanguage: 'en',
  translationState: 'same_language', backgroundKey: 'warm-cream', image: null, likeCount: 0, commentCount: 0,
  likedByMe: false, followingAuthor: false, isMine: false, publishedAt: new Date().toISOString(),
  visibility: 'public', deletedAt: null,
}
const COMMENT = {
  id: 'comment_new', postId: 'post_talked', authorId: FOLLOWER.id, parentId: null, replyToUserId: null, bodyVersion: 1,
  sourceText: 'what a view', sourceLanguage: 'en', image: null, displayText: null, displayLanguage: 'en',
  translationState: 'same_language', likeCount: 0, isDeleted: false, edited: false, createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(), author: { id: FOLLOWER.id, handle: FOLLOWER.handle, name: FOLLOWER.name, image: null },
  replyToUser: null, replyCount: 0, liked: false, replies: [],
}
/** Enough of them to scroll: the three that are opened come in the middle. */
const NOTIFICATIONS = Array.from({ length: 40 }, (_, index) => {
  const [type, postId, commentId] = {
    19: ['follow', null, null], 20: ['post_like', 'post_liked', null], 21: ['comment', COMMENT.postId, COMMENT.id],
  }[index] ?? ['post_like', `post_other_${index}`, null]
  const isNina = index >= 19 && index <= 21
  const actor = isNina ? FOLLOWER : { id: `user_${index}`, handle: `person.${index}`, name: `Person ${index}` }
  return {
    id: `note_${index}`, type, postId, commentId, isRead: true, createdAt: new Date(Date.now() - index * 3_600_000).toISOString(),
    actors: [{ id: actor.id, handle: actor.handle, name: actor.name, image: null }], actorCount: 1,
    groupKey: `row:note_${index}`, actorIds: [actor.id], isFollowing: false,
  }
})
const CALL = {
  id: 'call_new', status: 'ringing', role: 'author', conversationId: 'roomCall',
  ringEndsAt: new Date(Date.now() + 600_000).toISOString(),
  peer: { userId: 'user_caller', name: 'Caller', image: null, country: 'KR', age: 30, language: 'ko' },
}
const SESSION = { user: { id: 'qa-user', name: 'QA', email: null, image: null }, expires: '2099-01-01T00:00:00.000Z' }

/**
 * The server renders the page signed out here; a member's page has these in it.
 * With `listIsLate` it is the page the server sends when the rooms take too
 * long to read (server/page-data-in-time).
 */
async function answerAsSignedIn(route, listIsLate) {
  // A connection the server had just closed is tried again; a page that never
  // comes fails its own check, not the whole run.
  const response = await route.fetch({ maxRetries: 3 }).catch(() => null)
  if (!response) return route.abort().catch(() => {})
  const conversationId = new URL(route.request().url()).searchParams.get('conversation')
  const isHtml = (response.headers()['content-type'] ?? '').includes('text/html')
  const inPage = (text) => (isHtml ? JSON.stringify(text).slice(1, -1) : text)
  let body = await response.text()
  for (const [signedOut, signedIn] of [
    ['"session":null', `"session":${JSON.stringify(SESSION)}`],
    listIsLate
      ? ['"initialConversationsRequireRefresh":false', '"initialConversationsRequireRefresh":true']
      : ['"initialConversations":[]', `"initialConversations":${JSON.stringify(LISTED)}`],
    ...(conversationId ? [['"initialConversationIdToOpen":null', `"initialConversationIdToOpen":${JSON.stringify(conversationId)}`]] : []),
  ]) body = body.split(inPage(signedOut)).join(inPage(signedIn))
  await route.fulfill({ response, body })
}

/** Runs in the page before any of its own scripts. */
function signedInPage({
  listed, known, follower, post, comment, notifications, call, session, noNavigationApi, coldStartPath, directNeverAnswers,
}) {
  const day = new Date().toISOString().slice(0, 10)
  for (const [key, value] of Object.entries({
    'mingle_demo_language_onboarding_confirmed_v1': '1',
    'mingle.appLocale': 'en',
    'mingle_demo_speech_languages': '["en"]',
    'mingle_demo_languages': '["en","ko"]',
    'mingle.pushPrompt.asked': '1',
    'mingle.pushPrompt.deviceRegistered': '1',
    'mingle.webInstallPrompt.day': day,
    'mingle:feed-swipe-hint-done': '1',
  })) localStorage.setItem(key, value)
  if (noNavigationApi) Object.defineProperty(window, 'navigation', { value: undefined, configurable: true })

  /** The same post in every list and by itself: its text is its id. */
  const postOf = (id) => ({ ...post, id, sourceText: id, likedByMe: id.startsWith('post_mine') })
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
  const realFetch = window.fetch
  window.fetch = async function fetchStub(input, init) {
    const url = new URL(typeof input === 'string' ? input : input?.url ?? String(input), location.href)
    if (url.origin !== location.origin) return json({})
    if (!url.pathname.startsWith('/api/')) return realFetch.call(this, input, init)
    if (url.pathname === '/api/auth/session') return json(session)
    if ([follower.id, follower.handle].some((name) => url.pathname.endsWith(`/users/${name}`))) return json(follower)
    if (url.pathname.endsWith(`/users/${follower.id}/posts`)) {
      return json({ posts: Array.from({ length: 30 }, (_, n) => postOf(`post_new_${n}`)), nextCursor: null })
    }
    if (url.pathname.endsWith('/post-calls')) return json(window.__qaRing ? { listening: true, call } : {})
    if (url.pathname.endsWith('/notifications')) return json({ notifications, unreadCount: 0, nextCursor: null, readBefore: null })
    if (url.pathname.endsWith('/feed')) return json({ posts: [0, 1, 2].map((n) => postOf(`post_feed_${n}`)), nextCursor: null })
    if (url.pathname.endsWith('/account/activity-posts')) {
      const from = Number(url.searchParams.get('cursor') ?? 0)
      const to = Math.min(75, from + Number(url.searchParams.get('limit')))
      await new Promise((resolve) => setTimeout(resolve, 120))
      return json({ posts: Array.from({ length: to - from }, (_, n) => postOf(`post_mine_${from + n}`)), nextCursor: to < 75 ? String(to) : null })
    }
    if (url.pathname.endsWith('/comments')) return json({ comments: [comment], commentCount: 1, displayLanguage: 'en' })
    const [, postId] = url.pathname.match(/\/posts\/([^/]+)$/) ?? []
    if (postId) return json({ post: postOf(postId) })
    // A message to the follower: the room the list does not have yet.
    if (url.pathname.endsWith('/conversations/direct')) return directNeverAnswers ? new Promise(() => {}) : json({ conversation: known[known.length - 1], reused: false })
    const match = url.pathname.match(/\/conversations(?:\/([^/]+))?(\/.*)?$/)
    if (match && !match[1]) return json({ conversations: listed })
    if (match && !match[2]) {
      await new Promise((resolve) => setTimeout(resolve, 120))
      const conversation = known.find((entry) => entry.id === match[1])
      return conversation ? json({ conversation, utterances: [], messages: [] }) : json({ error: 'not_found' }, 404)
    }
    if (url.pathname.endsWith('/account/access')) return json({ allowed: true, reason: 'open' })
    if (url.pathname.endsWith('/profile')) return json({ error: 'stub' }, 503)
    return json({})
  }
  // The app around the page. It gets every message and answers none.
  window.ReactNativeWebView = { postMessage() {} }
  navigator.sendBeacon = () => true
  XMLHttpRequest.prototype.send = function send() {}
  class SilentSocket extends EventTarget { constructor() { super(); this.readyState = 0 } send() {} close() {} }
  window.WebSocket = SilentSocket
  window.EventSource = SilentSocket
  window.__qaAlerts = []
  window.alert = (message) => window.__qaAlerts.push(String(message))

  let sequence = 100
  window.__qaPush = (path) => window.dispatchEvent(new CustomEvent('mingle:native-push-tap', {
    detail: { path, sequence: ++sequence },
  }))
  // The app was opened by a notification: it is there before the page is.
  if (coldStartPath && !sessionStorage.getItem('qa-cold-start')) {
    sessionStorage.setItem('qa-cold-start', '1')
    window.__MINGLE_PENDING_NATIVE_PUSH_TAP = { path: coldStartPath, sequence: 1 }
  }
}

const roomPath = (conversationId) => `/en/conversations?conversation=${conversationId}`
const SIGNED_IN_PAGES = new Set(['conversations', 'feed', 'mypage', 'notifications'].map((page) => `/en/${page}`))
/** A post out of a list or a notification, on a page of its own. */
const POST_PAGE = '/en/posts/viewer'
const MENU = 'Menu and settings'

async function openPhone(browser, { listIsLate = false, ...options } = {}) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'en-US', userAgent: USER_AGENT,
  })
  // What the page does not answer itself is dropped here.
  await context.route((url) => url.origin !== base.origin || url.pathname.startsWith('/api/'), (route) => route.abort())
  await context.route((url) => url.origin === base.origin && SIGNED_IN_PAGES.has(url.pathname), (route) => answerAsSignedIn(route, listIsLate))
  await context.addInitScript(signedInPage, {
    listed: LISTED, known: KNOWN, follower: FOLLOWER, post: FOLLOWER_POST, comment: COMMENT, notifications: NOTIFICATIONS,
    call: CALL, session: SESSION, ...options,
  })
  const page = await context.newPage()
  // The app wraps the history once a page has loaded.
  page.on('load', () => page.evaluate(WEBVIEW_NAVIGATION_BRIDGE_SCRIPT).catch(() => {}))
  const asked = { pages: 0 }
  page.on('request', (request) => {
    const url = new URL(request.url())
    const isDocument = request.isNavigationRequest() && request.frame() === page.mainFrame()
    // Tab links are fetched ahead of time (prefetch); that holds nothing up.
    const isPageData = url.searchParams.has('_rsc') && !request.headers()['next-router-prefetch']
    const isOfAScreen = url.pathname === new URL(page.url()).pathname || url.pathname === FOLLOWER_PATH
    if (isDocument || (isPageData && isOfAScreen)) asked.pages += 1
  })

  // Rooms, and the follower's profile where it is open.
  const SCREENS = `${FOLLOWER_SURFACE}, [role=main][aria-label]`
  const shown = () => page.evaluate((screens) => {
    const isIn = (element) => {
      const box = element.getBoundingClientRect()
      return box.width > 0 && box.x < 385
    }
    const open = [...document.querySelectorAll(screens)].filter(isIn)
    const onTop = document.elementFromPoint(innerWidth / 2, innerHeight / 2)
    const mark = (history.state || {}).__MINGLE_CONVERSATION_HISTORY_ROUTE__ ?? null
    return {
      // The one that is seen: another may lie under it, or hide it.
      screen: open.length ? open.find((element) => element.contains(onTop))?.getAttribute('aria-label') ?? 'hidden' : 'list',
      address: new URLSearchParams(location.search).get('conversation') ?? 'list',
      mark: mark ?? 'list',
      alerts: window.__qaAlerts,
      page: location.pathname,
    }
  }, SCREENS)
  const until = async (title, timeout = 6000) => {
    await page.waitForFunction(([wanted, screens]) => {
      const open = [...document.querySelectorAll(screens)].map((element) => [element.getAttribute('aria-label'), element.getBoundingClientRect()])
      if (wanted === 'list') return !open.some(([, box]) => box.width > 0 && box.x < 385)
      return open.some(([label, box]) => label === wanted && box.width > 0 && Math.abs(box.x) < 2)
    }, [title, SCREENS], { timeout, polling: 20 }).catch(() => {})
  }
  const push = (path) => page.evaluate((target) => window.__qaPush(target), path)
  return {
    page,
    asked,
    until,
    async openList() {
      await page.goto(LIST_URL, { waitUntil: 'commit' })
      await page.locator('button[aria-label^="Charlie,"]').first().waitFor({ timeout: 25_000 })
      await sleep(1500)
    },
    async tapRow(title) {
      await page.locator(`button[aria-label^="${title},"]`).first().tap({ timeout: 4000 })
      await until(title)
      await sleep(400)
    },
    push,
    async openRoomByPush(conversationId, title) {
      await push(roomPath(conversationId))
      await until(title)
      await sleep(700)
    },
    /** "… followed you" is tapped; the address stays the one of the screen under it. */
    async openFollower(under = 'list') {
      await push(FOLLOWER_PATH)
      await until('Nina', 12_000)
      await sleep(700)
      await this.expect('Nina', under, 'notification of a new follower')
    },
    async swipeBack(to = 'list') {
      // A finger that moved taps nothing; the mouse that stands in for it would.
      await page.evaluate(() => {
        window.__qaNoTap ??= (event) => { event.preventDefault(); event.stopPropagation() }
        window.addEventListener('click', window.__qaNoTap, true)
      })
      await page.mouse.move(6, 420)
      await page.mouse.down()
      for (let x = 6; x <= 300; x += 21) { await page.mouse.move(x, 421); await sleep(12) }
      await page.mouse.up()
      await page.evaluate(() => window.removeEventListener('click', window.__qaNoTap, true))
      await until(to)
      await sleep(900)
    },
    /** Android's back button: the app asks the page first. */
    async pressBack(to = 'list') {
      if (!await page.evaluate(() => window.__MINGLE_HANDLE_NATIVE_BACK__())) throw new Error('the page did not take the back button')
      await until(to)
      await sleep(900)
    },
    /** Opens a tab of the bar at the bottom. */
    async openTab(label, path) {
      await this.openList()
      await page.locator(`nav [aria-label="${label}"]`).first().tap({ timeout: 4000 })
      await this.see(path)
      await sleep(900)
    },
    /** The screen in front: the name of what lies over the page, or the page's own path. */
    async see(screen, step = `open ${screen}`) {
      const inFront = () => page.evaluate(() => {
        const surface = document.elementFromPoint(innerWidth / 2, innerHeight / 2)
          ?.closest('[data-slide-surface][aria-label], [role=dialog][aria-label], [role=main][aria-label]')
        if (surface && Math.abs(surface.getBoundingClientRect().x) > 1) return 'moving'
        return surface?.getAttribute('aria-label') ?? location.pathname
      })
      const until = Date.now() + 8000
      let now = await inFront()
      while (now !== screen && Date.now() < until) { await sleep(60); now = await inFront() }
      if (now !== screen) throw new Error(`${step}: expected ${screen}, got ${now}`)
      await sleep(500)
      if ((now = await inFront()) !== screen) throw new Error(`${step}: ${screen} did not stay, got ${now}`)
      const alerts = await page.evaluate(() => window.__qaAlerts)
      if (alerts.length) throw new Error(`${step}: ${alerts}`)
    },
    /** The post in the middle of the screen. */
    async seePost(id) {
      await page.waitForFunction((wanted) => (
        document.elementFromPoint(innerWidth / 2, innerHeight / 2)?.closest('[data-foreground-tone]')?.innerText.startsWith(wanted)
      ), id, { timeout: 8000, polling: 60 }).catch(() => { throw new Error(`the post ${id} is not in front`) })
    },
    /** The way back of the phone: a swipe from the edge, the iPhone's own on the page of a post; Android's button. */
    async goBack(to) {
      const isPostPage = new URL(page.url()).pathname === POST_PAGE
      if (platform === 'ios' && !isPostPage) await this.swipeBack()
      else if (platform === 'ios' || !await page.evaluate(() => window.__MINGLE_HANDLE_NATIVE_BACK__())) await page.evaluate(() => { history.back() })
      await this.see(to, `back to ${to}`)
    },
    /** How far the list in front is scrolled; with a number it is scrolled there first. */
    scrolled: (name, to) => page.evaluate(([label, top]) => {
      const list = [...document.querySelectorAll(`[aria-label="${label}"] .overflow-y-auto`)].find((element) => element.scrollHeight > element.clientHeight)
      if (list && top !== null) list.scrollTop = top
      return list ? Math.round(list.scrollTop) : -1
    }, [name, to ?? null]),
    /** What is on screen, in the address and on the history entry must agree. */
    async expect(where, id, step) {
      const now = await shown()
      if (now.screen !== where || now.address !== id || now.mark !== id || now.alerts.length || now.page !== '/en/conversations') {
        throw new Error(`${step}: expected ${where}, got ${JSON.stringify(now)}`)
      }
    },
  }
}

/** The list is there first; the room must follow by itself, without another trip to the server. */
async function coldStart(phone, id, title) {
  await phone.page.goto(LIST_URL, { waitUntil: 'commit' })
  phone.asked.pages = 0
  await phone.page.locator('button[aria-label^="Charlie,"]').first().waitFor({ state: 'attached', timeout: 25_000 })
  await phone.until(title, 3000)
  await sleep(1500)
  await phone.expect(title, id, 'cold start')
  await phone.swipeBack()
  await phone.expect('list', 'list', 'swipe back')
  await phone.tapRow('Charlie')
  await phone.expect('Charlie', 'roomC', 'next room')
}

/** From the notifications to a profile, a post and a comment, and back to them at the same place each time. */
async function throughNotifications(phone, under) {
  const row = (text) => phone.page.getByRole('button', { name: text, exact: true }).first()
  const place = await phone.scrolled('Notifications', 1100)
  if (place < 1000) throw new Error(`the notifications do not scroll (${place})`)
  const backToThem = async (step) => {
    await phone.goBack('Notifications')
    const now = await phone.scrolled('Notifications')
    if (Math.abs(now - place) > 2) throw new Error(`${step}: the notifications were at ${place}, now at ${now}`)
  }
  await row('Nina followed you.').tap()
  await phone.see('Nina')
  phone.asked.pages = 0
  await backToThem('back from the profile')
  await row('Nina liked your post.').tap()
  await phone.see(POST_PAGE)
  await phone.seePost('post_liked')
  await backToThem('back from the post')
  await row('Nina commented on your post.').tap()
  await phone.page.getByText('what a view').first().waitFor({ timeout: 8000 })
  await sleep(900)
  // The comments of the post, then their author, who lies over them.
  await phone.page.getByRole('button', { name: /Nina/ }).last().tap()
  await phone.see('Nina', 'the author of the comment')
  await phone.swipeBack()
  await phone.page.getByText('what a view').first().waitFor({ state: 'visible', timeout: 5000 })
  if (platform === 'android') await phone.goBack(POST_PAGE)
  await backToThem('back from the comment')
  if (under) {
    await phone.goBack(under)
  }
}

const checks = {
  'the notifications over the feed, and back to them from what they open': async (phone) => {
    await phone.openTab('Feed', '/en/feed')
    await phone.page.locator('header button[aria-label^="Notifications"]').first().tap()
    await phone.see('Notifications')
    await throughNotifications(phone, '/en/feed')
  },
  'the notifications over the chats, and back to them from what they open': async (phone) => {
    await phone.openList()
    await phone.page.locator('header button[aria-label^="Notifications"]').first().tap()
    await phone.see('Notifications')
    await throughNotifications(phone, '/en/conversations')
  },
  'the notifications as a page, and back to them from what they open': async (phone) => {
    await phone.page.goto(LIST_URL.replace('/en/conversations', '/en/notifications'), { waitUntil: 'commit' })
    await phone.see('Notifications')
    await throughNotifications(phone, null)
  },
  'a list of the My page menu: more by scrolling, a post, and all the way back': async (phone) => {
    await phone.openTab('My', '/en/mypage')
    await phone.page.locator('button[aria-label="Menu"]').first().tap()
    await phone.see(MENU)
    await phone.page.getByTestId('menu-liked-posts').tap()
    await phone.see('Liked posts')
    const tiles = phone.page.locator('[aria-label="Liked posts"] .post-grid-tile')
    for (let tries = 0; tries < 40 && await tiles.count() < 75; tries += 1) { await phone.scrolled('Liked posts', 100_000); await sleep(150) }
    if (await tiles.count() !== 75) throw new Error(`scrolling to the end shows ${await tiles.count()} of 75 posts`)
    const place = await phone.scrolled('Liked posts', 1500)
    await sleep(300)
    await tiles.nth(40).tap()
    await phone.see(POST_PAGE)
    await phone.seePost('post_mine_40')
    phone.asked.pages = 0
    await phone.goBack('Liked posts')
    const now = await phone.scrolled('Liked posts')
    if (Math.abs(now - place) > 2) throw new Error(`back from the post: the list was at ${place}, now at ${now}`)
    await phone.goBack(MENU)
    await phone.goBack('/en/mypage')
  },
  'the page loaded again with a list of the My page menu open': async (phone) => {
    await phone.openTab('My', '/en/mypage')
    await phone.page.locator('button[aria-label="Menu"]').first().tap()
    await phone.see(MENU)
    await phone.page.getByTestId('menu-commented-posts').tap()
    await phone.see('Posts you commented on')
    await phone.page.reload({ waitUntil: 'commit' })
    await phone.see('Posts you commented on', 'loaded again')
    await sleep(1500)
    phone.asked.pages = 0
    await phone.goBack(MENU)
    await phone.goBack('/en/mypage')
  },
  'the app opened by a notification': (phone) => coldStart(phone, 'roomB', 'Bravo'),
  'the app opened by a notification from a room the list does not have yet': (phone) => coldStart(phone, 'roomZ', 'Zulu'),
  'a notification opens its room from the list, and a swipe leads back': async (phone) => {
    await phone.openList()
    phone.asked.pages = 0
    await phone.openRoomByPush('roomB', 'Bravo')
    await phone.expect('Bravo', 'roomB', 'notification')
    await phone.swipeBack()
    await phone.expect('list', 'list', 'swipe back')
  },
  'a notification tapped inside a room replaces that room': async (phone) => {
    await phone.openList()
    await phone.tapRow('Alpha')
    phone.asked.pages = 0
    await phone.openRoomByPush('roomB', 'Bravo')
    await phone.expect('Bravo', 'roomB', 'notification')
    await phone.swipeBack()
    await phone.expect('list', 'list', 'swipe back')
  },
  'a notification from a room the list does not have yet': async (phone) => {
    await phone.openList()
    phone.asked.pages = 0
    await phone.openRoomByPush('roomZ', 'Zulu')
    await phone.expect('Zulu', 'roomZ', 'notification')
    await phone.swipeBack()
    await phone.expect('list', 'list', 'swipe back')
  },
  'a notification while the room menu is open': async (phone) => {
    await phone.openList()
    await phone.tapRow('Alpha')
    await phone.page.locator('[role=main][aria-label="Alpha"] button[aria-label="Menu"]').first().tap()
    await sleep(700)
    phone.asked.pages = 0
    await phone.openRoomByPush('roomB', 'Bravo')
    await phone.expect('Bravo', 'roomB', 'notification')
    await phone.swipeBack()
    await phone.expect('list', 'list', 'swipe back')
  },
  'two notifications in a row: the later one opens': async (phone) => {
    await phone.openList()
    phone.asked.pages = 0
    await phone.page.evaluate(([first, second]) => {
      window.__qaPush(first)
      setTimeout(() => window.__qaPush(second), 60)
    }, [roomPath('roomZ'), roomPath('roomC')])
    await phone.until('Charlie')
    await sleep(900)
    await phone.expect('Charlie', 'roomC', 'second notification')
  },
  'a swipe back after the page was loaded inside a room': async (phone) => {
    await phone.openList()
    await phone.tapRow('Alpha')
    await phone.page.reload({ waitUntil: 'commit' })
    await phone.until('Alpha', 25_000)
    await sleep(2500)
    phone.asked.pages = 0
    await phone.swipeBack()
    await sleep(1500)
    await phone.expect('list', 'list', 'swipe back')
    await phone.tapRow('Charlie')
    await phone.expect('Charlie', 'roomC', 'next room')
  },
  'rooms still open after leaving one with no page behind it': async (phone) => {
    await phone.page.goto(`${LIST_URL}&conversation=roomA`, { waitUntil: 'commit' })
    await phone.until('Alpha', 25_000)
    await sleep(1500)
    // A closed menu leaves an entry ahead, which looks like one behind; the back then does nothing.
    await phone.page.evaluate(() => { history.pushState({ ...history.state }, ''); history.back() })
    await sleep(500)
    await phone.page.evaluate(() => { history.back = () => {} })
    phone.asked.pages = 0
    await phone.page.locator('[role=main][aria-label="Alpha"] button').first().tap()
    await phone.until('list')
    await sleep(1000)
    await phone.expect('list', 'list', 'back button')
    await phone.tapRow('Bravo')
    await phone.expect('Bravo', 'roomB', 'next room')
  },
  'the app opened by a new follower': async (phone) => {
    await phone.page.goto(LIST_URL, { waitUntil: 'commit' })
    phone.asked.pages = 0
    await phone.until('Nina', 25_000)
    await sleep(1500)
    await phone.expect('Nina', 'list', 'cold start')
    await phone.swipeBack()
    await phone.expect('list', 'list', 'swipe back')
    await phone.tapRow('Charlie')
    await phone.expect('Charlie', 'roomC', 'next room')
  },
  'a new follower opens over the list, and a swipe leads back to it': async (phone) => {
    await phone.openList()
    phone.asked.pages = 0
    await phone.openFollower()
    await phone.swipeBack()
    await phone.expect('list', 'list', 'swipe back')
    await phone.tapRow('Charlie')
    await phone.expect('Charlie', 'roomC', 'next room')
  },
  'a new follower opens over the list on a slow network too': async (phone) => {
    // The code of the profile comes six seconds late.
    await phone.page.route('**/_next/static/**/*.js', async (route) => {
      const response = await route.fetch({ maxRetries: 3 })
      const code = await response.text()
      if (code.includes('profile_surface_close_failed')) await sleep(6000)
      await route.fulfill({ response, body: code })
    })
    await phone.openList()
    phone.asked.pages = 0
    await phone.openFollower()
    await phone.swipeBack()
    await phone.expect('list', 'list', 'swipe back')
  },
  'a new follower opens over a room, and a swipe leads back to the room': async (phone) => {
    await phone.openList()
    await phone.tapRow('Alpha')
    phone.asked.pages = 0
    await phone.openFollower('roomA')
    await phone.swipeBack('Alpha')
    await phone.expect('Alpha', 'roomA', 'swipe back')
    await phone.swipeBack()
    await phone.expect('list', 'list', 'second swipe back')
  },
  'the back button closes the follower first, then the room': async (phone) => {
    await phone.openList()
    await phone.tapRow('Alpha')
    phone.asked.pages = 0
    await phone.openFollower('roomA')
    await phone.pressBack('Alpha')
    await phone.expect('Alpha', 'roomA', 'back button')
    await phone.pressBack()
    await phone.expect('list', 'list', 'second back button')
  },
  'the page loaded again with the follower open': async (phone) => {
    await phone.openList()
    await phone.openFollower()
    await phone.page.reload({ waitUntil: 'commit' })
    await phone.until('Nina', 25_000)
    await sleep(1500)
    phone.asked.pages = 0
    await phone.expect('Nina', 'list', 'loaded again')
    await phone.swipeBack()
    await phone.expect('list', 'list', 'swipe back')
  },
  'a notification of a message while the follower is open': async (phone) => {
    await phone.openList()
    phone.asked.pages = 0
    await phone.openFollower()
    await phone.openRoomByPush('roomB', 'Bravo')
    await phone.expect('Bravo', 'roomB', 'notification')
    await phone.swipeBack()
    await phone.expect('list', 'list', 'swipe back')
  },
  'a message to the follower opens its room, and a swipe leads back to the list': async (phone) => {
    await phone.openList()
    phone.asked.pages = 0
    await phone.openFollower()
    await phone.page.locator(FOLLOWER_SURFACE).getByRole('button', { name: 'Message', exact: true }).tap()
    await phone.until('Zulu')
    await sleep(700)
    await phone.expect('Zulu', 'roomZ', 'message')
    await phone.swipeBack()
    await phone.expect('list', 'list', 'swipe back')
  },
  // The phone has the room: it asked the server for it all the same, seconds on a slow network.
  'a message to someone there is a room with waits for no server': async (phone) => {
    await phone.openList()
    await phone.page.locator('button[aria-label^="November,"]').first().waitFor({ timeout: 8000 })
    phone.asked.pages = 0
    await phone.openFollower()
    await phone.page.locator(FOLLOWER_SURFACE).getByRole('button', { name: 'Message', exact: true }).tap()
    await phone.page.getByRole('button', { name: 'Continue', exact: true }).tap({ timeout: 3000 })
    await phone.until('November')
    await sleep(700)
    await phone.expect('November', 'roomN', 'message')
    await phone.swipeBack()
    await phone.expect('list', 'list', 'swipe back')
  },
  'a post of the follower, and back to the follower and to the list': async (phone) => {
    await phone.openList()
    await phone.openFollower()
    // Far down: placed by a height the posts did not have yet, the one after it opened.
    await phone.page.locator(`${FOLLOWER_SURFACE} .post-grid-tile`).nth(27).tap()
    await phone.page.waitForURL(/\/posts\/viewer/, { timeout: 15_000 })
    await phone.until('list')
    await phone.seePost('post_new_27')
    await sleep(700)
    phone.asked.pages = 0
    // On this page the swipe is the iPhone's own.
    await phone.page.evaluate(() => { history.back() })
    await phone.until('Nina')
    await sleep(900)
    await phone.expect('Nina', 'list', 'back from the post')
    await phone.swipeBack()
    await phone.expect('list', 'list', 'swipe back')
  },
  'a new follower under an open sheet opens as a page instead': async (phone) => {
    await phone.openList()
    // Stands in for the store, the language list, a photo.
    await phone.page.evaluate(() => {
      const sheet = document.createElement('div')
      sheet.style.cssText = 'position:fixed;inset:0;z-index:140;background:#fff'
      document.body.append(sheet)
    })
    // Asked in the same moment, WebKit still sees the screen without it.
    await sleep(500)
    await phone.push(FOLLOWER_PATH)
    await phone.page.waitForURL((url) => url.pathname === FOLLOWER_PATH, { timeout: 15_000 })
    phone.asked.pages = 0
  },
  // The app tells its version in the first address only; without it a voice room was a plain chat.
  'a voice room keeps its stage when its page is loaded again': async (phone) => {
    const stage = (when) => phone.page.locator('[data-qa="voice-room-stage"]').filter({ visible: true }).first()
      .waitFor({ timeout: 20_000 }).catch(() => { throw new Error(`${when}: no stage, only the chat`) })
    await phone.openList()
    await phone.push(roomPath('roomV'))
    await stage('opened')
    await sleep(1000)
    // As on the phone: a screen on the way had dropped the rest of the address,
    // and iOS had thrown the page away with its sessionStorage.
    await phone.page.evaluate((path) => {
      sessionStorage.clear()
      history.replaceState(history.state, '', path)
      location.reload()
    }, roomPath('roomV'))
    await sleep(1000)
    await phone.page.locator('[data-qa="live-demo-root"]').filter({ visible: true }).first().waitFor({ timeout: 25_000 })
    await stage('loaded again')
    phone.asked.pages = 0
  },
  'an incoming call is seen inside a room': async (phone) => {
    await phone.openList()
    await phone.tapRow('Alpha')
    phone.asked.pages = 0
    await phone.page.evaluate(() => { window.__qaRing = true; document.dispatchEvent(new Event('visibilitychange')) })
    await phone.page.waitForFunction(() => (
      document.elementFromPoint(innerWidth / 2, innerHeight / 2)?.closest('[data-qa="incoming-post-call"]')
    ), null, { timeout: 5000, polling: 50 }).catch(() => { throw new Error('the call is not seen') })
  },
  'the list page that came without its list': async (phone) => {
    await phone.openList()
    await phone.tapRow('Alpha')
    await phone.page.reload({ waitUntil: 'commit' })
    await phone.until('Alpha', 25_000)
    await sleep(2500)
    phone.asked.pages = 0
    await phone.swipeBack()
    await phone.expect('list', 'list', 'swipe back')
    await phone.tapRow('Charlie')
    await phone.expect('Charlie', 'roomC', 'next room')
  },
}
const optionsOf = {
  'the app opened by a notification': { coldStartPath: roomPath('roomB') },
  'the app opened by a notification from a room the list does not have yet': { coldStartPath: roomPath('roomZ') },
  'the app opened by a new follower': { coldStartPath: FOLLOWER_PATH },
  'the list page that came without its list': { listIsLate: true },
  'a message to someone there is a room with waits for no server': {
    listed: [...LISTED, FOLLOWER_ROOM], known: [...KNOWN, FOLLOWER_ROOM], directNeverAnswers: true,
  },
  'rooms still open after leaving one with no page behind it': { noNavigationApi: true },
}

const playwright = loadPlaywright()
const browser = engine === 'chrome'
  ? await playwright.chromium.launch({ headless: true, channel: 'chrome', args: ['--mute-audio'] })
  : await playwright.webkit.launch({ headless: true })
let failed = 0
const chosen = Object.entries(checks).filter(([name]) => name.includes(option('only', '')))
const waiting = [...chosen]
// Eight phones at a time: with all of them at once a page loads as slowly as on no phone.
await Promise.all(Array.from({ length: 8 }, async () => {
  for (let next = waiting.shift(); next; next = waiting.shift()) {
    const [name, check] = next
    const phone = await openPhone(browser, optionsOf[name])
    try {
      await check(phone)
      if (phone.asked.pages > 0) throw new Error(`the page was asked for again ${phone.asked.pages} time(s)`)
      console.log(`ok    ${name}`)
    } catch (error) {
      failed += 1
      console.log(`FAIL  ${name}\n      ${String(error?.message ?? error).split('\n')[0]}`)
    }
  }
}))
// Chrome sometimes never says that it has closed.
await Promise.race([browser.close(), sleep(5000)])
console.log(`${engine}: ${chosen.length - failed} of ${chosen.length} passed (${base.origin})`)
process.exit(failed ? 1 : 0)
