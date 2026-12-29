#!/usr/bin/env node
/**
 * Opens the sign-in screen in every app language on a small phone and presses
 * its buttons, and fails when a button, the terms step after it, or the email
 * form lies outside the screen or under something else.
 *
 *   node scripts/qa-sign-in-languages.mjs [--base <url>] [--only ar,he] [--size 360x640]
 *
 * It stops before "agree": nobody is signed in, no address or code is sent, and
 * the onboarding counter is answered here, so it is safe against production
 * (the default). Needs playwright-core and Google Chrome. When the package is
 * not installed here, PLAYWRIGHT_CORE names its folder.
 *
 * Why it exists: from 2026-12-02 to 12-29 every sign-in button led Arabic
 * speakers to an empty panel, and nobody could sign up in Arabic. It was only
 * noticed in the numbers of people who left (docs/ui-ux-codex-thread-history.md,
 * 2026-12-29-arabic-sign-in).
 */
import { createRequire } from 'node:module'
import { APP_SUPPORTED_LOCALES } from '../src/i18n/mingle-locales.ts'

const args = process.argv.slice(2)
const option = (name, fallback) => {
  const index = args.indexOf(`--${name}`)
  return index >= 0 ? args[index + 1] : fallback
}
const base = new URL(option('base', 'https://mingle-2-0-0-production.up.railway.app'))
const [width, height] = option('size', '360x640').split('x').map(Number)
const only = option('only', '')
const locales = only ? only.split(',') : [...APP_SUPPORTED_LOCALES]
const shots = option('shots', '')

let chromium
try {
  ({ chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE || 'playwright-core'))
} catch {
  console.error('playwright-core was not found. Set PLAYWRIGHT_CORE to its folder.')
  process.exit(2)
}

/** Why the first element that matches cannot be pressed, or null when it can. */
function whyNotPressable(selector) {
  const element = document.querySelector(selector)
  if (!element) return 'is missing'
  const { left, top, right, bottom, width, height } = element.getBoundingClientRect()
  if (width < 20 || height < 20) return 'has no size'
  if (left < -1 || right > window.innerWidth + 1) return `is off the side (${Math.round(left)} to ${Math.round(right)} of ${window.innerWidth})`
  if (top < -1 || bottom > window.innerHeight + 1) return `is off the end (${Math.round(top)} to ${Math.round(bottom)} of ${window.innerHeight})`
  const hit = document.elementFromPoint((left + right) / 2, (top + bottom) / 2)
  return hit && (element.contains(hit) || hit.contains(element)) ? null : 'is under something else'
}

const PANEL = 'section[aria-busy]'
const GOOGLE = `${PANEL} button:has(svg path[fill="#EA4335" i])`
const TERMS = `${PANEL} [role=checkbox]`
const AGREE = `${PANEL} [data-qa="auth-agree"], ${PANEL} button.h-12.w-full`

async function checkLocale(browser, locale) {
  const problems = []
  const context = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true, locale })
  try {
    // The app's own counter of onboarding screens must not count this.
    await context.route((url) => url.pathname.endsWith('/log/onboarding-step'), (route) => route.fulfill({ json: { ok: true } }))
    const page = await context.newPage()
    await page.goto(`${base.origin}/${locale}/conversations`, { waitUntil: 'domcontentloaded', timeout: 45_000 })
    // "I already have an account": straight to the sign-in screen.
    await page.locator('[data-qa="onboarding-have-account"]').first().click({ timeout: 30_000 })
    await page.waitForSelector(PANEL, { timeout: 30_000 })
    const other = page.locator('[data-qa="auth-other-ways"]')
    await page.waitForTimeout(700)
    if (await other.count()) await other.click()
    await page.waitForTimeout(300)
    const expectPressable = async (name, selector) => {
      const why = await page.evaluate(whyNotPressable, selector)
      if (why) problems.push(`${name} ${why}`)
      return !why
    }
    const buttons = await page.locator(`${PANEL} button:visible`).count()
    if (buttons < 3) problems.push(`only ${buttons} buttons`)
    if (await expectPressable('the Google button', GOOGLE)) {
      await page.locator(GOOGLE).first().click()
      await page.waitForTimeout(600)
      await expectPressable('the terms after a button', TERMS)
      await expectPressable('"agree and continue"', AGREE)
    }
    if (shots) await page.screenshot({ path: `${shots}/${locale}.png` })
  } catch (error) {
    problems.push(`could not be checked: ${String(error?.message ?? error).split('\n')[0].slice(0, 140)}`)
  } finally {
    await context.close()
  }
  return problems
}

const browser = await chromium.launch({ channel: 'chrome', headless: true })
const queue = [...locales]
let failed = 0
await Promise.all(Array.from({ length: 6 }, async () => {
  while (queue.length) {
    const locale = queue.shift()
    let problems = await checkLocale(browser, locale)
    // A slow answer is not a broken screen: once more before it counts.
    if (problems.some((problem) => problem.startsWith('could not'))) problems = await checkLocale(browser, locale)
    if (problems.length) failed++
    if (problems.length) console.log(`✗ ${locale}: ${problems.join('; ')}`)
  }
}))
await browser.close()
console.log(failed ? `${failed} of ${locales.length} languages have a problem` : `all ${locales.length} languages can sign in (${width}x${height})`)
process.exit(failed ? 1 : 0)
