#!/usr/bin/env node
/**
 * Opens and leaves rooms the way the app does, in a real browser engine, and
 * fails when a room does not open, the way back does not lead to the chat
 * list, or either of them asks the server for the page again.
 *
 *   node scripts/qa-room-navigation.mjs [--base <url>] [--engine webkit|chrome]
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
 * 2026-12-24-notification-tap-and-back).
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
  + `&apiNamespace=${platform}/v2.6.5&nativePlatform=${platform}&nativeClientVersion=2.6.5`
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
const KNOWN = [...LISTED, room('roomZ', 'Zulu', 4)]
const SESSION = { user: { id: 'qa-user', name: 'QA', email: null, image: null }, expires: '2099-01-01T00:00:00.000Z' }

/** The server renders the page signed out here; a member's page has these in it. */
async function answerAsSignedIn(route) {
  const response = await route.fetch()
  const conversationId = new URL(route.request().url()).searchParams.get('conversation')
  const isHtml = (response.headers()['content-type'] ?? '').includes('text/html')
  const inPage = (text) => (isHtml ? JSON.stringify(text).slice(1, -1) : text)
  let body = await response.text()
  for (const [signedOut, signedIn] of [
    ['"session":null', `"session":${JSON.stringify(SESSION)}`],
    ['"initialConversations":[]', `"initialConversations":${JSON.stringify(LISTED)}`],
    ...(conversationId ? [['"initialConversationIdToOpen":null', `"initialConversationIdToOpen":${JSON.stringify(conversationId)}`]] : []),
  ]) body = body.split(inPage(signedOut)).join(inPage(signedIn))
  await route.fulfill({ response, body })
}

/** Runs in the page before any of its own scripts. */
function signedInPage({ listed, known, session, noNavigationApi, coldStartRoomId }) {
  const day = new Date().toISOString().slice(0, 10)
  for (const [key, value] of Object.entries({
    'mingle_demo_language_onboarding_confirmed_v1': '1',
    'mingle.speakTrial.done': '1',
    'mingle.appLocale': 'en',
    'mingle_demo_speech_languages': '["en"]',
    'mingle_demo_languages': '["en","ko"]',
    'mingle.pushPrompt.asked': '1',
    'mingle.pushPrompt.deviceRegistered': '1',
    'mingle.webInstallPrompt.day': day,
  })) localStorage.setItem(key, value)
  if (noNavigationApi) Object.defineProperty(window, 'navigation', { value: undefined, configurable: true })

  const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
  const realFetch = window.fetch
  window.fetch = async function fetchStub(input, init) {
    const url = new URL(typeof input === 'string' ? input : input?.url ?? String(input), location.href)
    if (url.origin !== location.origin) return json({})
    if (!url.pathname.startsWith('/api/')) return realFetch.call(this, input, init)
    if (url.pathname === '/api/auth/session') return json(session)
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
  window.__qaPush = (conversationId) => window.dispatchEvent(new CustomEvent('mingle:native-push-tap', {
    detail: { path: `/en/conversations?conversation=${conversationId}`, sequence: ++sequence },
  }))
  // The app was opened by a notification: it is there before the page is.
  if (coldStartRoomId && !sessionStorage.getItem('qa-cold-start')) {
    sessionStorage.setItem('qa-cold-start', '1')
    window.__MINGLE_PENDING_NATIVE_PUSH_TAP = { path: `/en/conversations?conversation=${coldStartRoomId}`, sequence: 1 }
  }
}

async function openPhone(browser, options = {}) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'en-US', userAgent: USER_AGENT,
  })
  // What the page does not answer itself is dropped here.
  await context.route((url) => url.origin !== base.origin || url.pathname.startsWith('/api/'), (route) => route.abort())
  await context.route((url) => url.origin === base.origin && url.pathname === '/en/conversations', answerAsSignedIn)
  await context.addInitScript(signedInPage, { listed: LISTED, known: KNOWN, session: SESSION, ...options })
  const page = await context.newPage()
  // The app wraps the history once a page has loaded.
  page.on('load', () => page.evaluate(WEBVIEW_NAVIGATION_BRIDGE_SCRIPT).catch(() => {}))
  const asked = { pages: 0 }
  page.on('request', (request) => {
    const url = new URL(request.url())
    const isDocument = request.isNavigationRequest() && request.frame() === page.mainFrame()
    // Tab links are fetched ahead of time (prefetch); that holds nothing up.
    const isPageData = url.searchParams.has('_rsc') && !request.headers()['next-router-prefetch']
    if (isDocument || (isPageData && url.pathname.endsWith('/conversations'))) asked.pages += 1
  })

  const shown = () => page.evaluate(() => {
    const room = [...document.querySelectorAll('[role=main][aria-label]')].find((element) => {
      const box = element.getBoundingClientRect()
      return box.width > 0 && box.x < 385
    })
    const mark = (history.state || {}).__MINGLE_CONVERSATION_HISTORY_ROUTE__ ?? null
    return {
      screen: room ? room.getAttribute('aria-label') : 'list',
      address: new URLSearchParams(location.search).get('conversation') ?? 'list',
      mark: mark ?? 'list',
      alerts: window.__qaAlerts,
    }
  })
  const until = async (title, timeout = 6000) => {
    await page.waitForFunction((wanted) => {
      const rooms = [...document.querySelectorAll('[role=main][aria-label]')].map((element) => [element.getAttribute('aria-label'), element.getBoundingClientRect()])
      if (wanted === 'list') return !rooms.some(([, box]) => box.width > 0 && box.x < 385)
      return rooms.some(([label, box]) => label === wanted && box.width > 0 && Math.abs(box.x) < 2)
    }, title, { timeout, polling: 20 }).catch(() => {})
  }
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
    async push(conversationId, title) {
      await page.evaluate((id) => window.__qaPush(id), conversationId)
      await until(title)
      await sleep(700)
    },
    async swipeBack() {
      await page.mouse.move(6, 420)
      await page.mouse.down()
      for (let x = 6; x <= 300; x += 21) { await page.mouse.move(x, 421); await sleep(12) }
      await page.mouse.up()
      await until('list')
      await sleep(900)
    },
    /** What is on screen, in the address and on the history entry must agree. */
    async expect(where, id, step) {
      const now = await shown()
      if (now.screen !== where || now.address !== id || now.mark !== id || now.alerts.length) {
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

const checks = {
  'the app opened by a notification': (phone) => coldStart(phone, 'roomB', 'Bravo'),
  'the app opened by a notification from a room the list does not have yet': (phone) => coldStart(phone, 'roomZ', 'Zulu'),
  'a notification opens its room from the list, and a swipe leads back': async (phone) => {
    await phone.openList()
    phone.asked.pages = 0
    await phone.push('roomB', 'Bravo')
    await phone.expect('Bravo', 'roomB', 'notification')
    await phone.swipeBack()
    await phone.expect('list', 'list', 'swipe back')
  },
  'a notification tapped inside a room replaces that room': async (phone) => {
    await phone.openList()
    await phone.tapRow('Alpha')
    phone.asked.pages = 0
    await phone.push('roomB', 'Bravo')
    await phone.expect('Bravo', 'roomB', 'notification')
    await phone.swipeBack()
    await phone.expect('list', 'list', 'swipe back')
  },
  'a notification from a room the list does not have yet': async (phone) => {
    await phone.openList()
    phone.asked.pages = 0
    await phone.push('roomZ', 'Zulu')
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
    await phone.push('roomB', 'Bravo')
    await phone.expect('Bravo', 'roomB', 'notification')
    await phone.swipeBack()
    await phone.expect('list', 'list', 'swipe back')
  },
  'two notifications in a row: the later one opens': async (phone) => {
    await phone.openList()
    phone.asked.pages = 0
    await phone.page.evaluate(() => { window.__qaPush('roomZ'); setTimeout(() => window.__qaPush('roomC'), 60) })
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
}
const optionsOf = {
  'the app opened by a notification': { coldStartRoomId: 'roomB' },
  'the app opened by a notification from a room the list does not have yet': { coldStartRoomId: 'roomZ' },
  'rooms still open after leaving one with no page behind it': { noNavigationApi: true },
}

const playwright = loadPlaywright()
const browser = engine === 'chrome'
  ? await playwright.chromium.launch({ headless: true, channel: 'chrome', args: ['--mute-audio'] })
  : await playwright.webkit.launch({ headless: true })
let failed = 0
await Promise.all(Object.entries(checks).map(async ([name, check]) => {
  const phone = await openPhone(browser, optionsOf[name])
  try {
    await check(phone)
    if (phone.asked.pages > 0) throw new Error(`the page was asked for again ${phone.asked.pages} time(s)`)
    console.log(`ok    ${name}`)
  } catch (error) {
    failed += 1
    console.log(`FAIL  ${name}\n      ${String(error?.message ?? error).split('\n')[0]}`)
  }
}))
await browser.close()
console.log(`${engine}: ${Object.keys(checks).length - failed} of ${Object.keys(checks).length} passed (${base.origin})`)
process.exit(failed ? 1 : 0)
