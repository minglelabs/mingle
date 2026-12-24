import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

type Condition = { type: string; key?: string; value: string }
type Redirect = { source: string; has?: Condition[]; destination: string; permanent?: boolean }

const { redirects } = JSON.parse(
  readFileSync(path.resolve(process.cwd(), 'public/legal/vercel.json'), 'utf8'),
) as { redirects: Redirect[] }

/** Where hashchat.minglelabs.app/get sends a phone: Vercel takes the first rule whose conditions all hold. */
function whereGetSends(userAgent: string, country: string, query: Record<string, string> = {}): string | undefined {
  const headers: Record<string, string> = { 'user-agent': userAgent, 'x-vercel-ip-country': country }
  return redirects.find((rule) => rule.source === '/get' && (rule.has ?? []).every((condition) => {
    const actual = condition.type === 'header' ? headers[condition.key ?? ''] : query[condition.key ?? '']
    return actual !== undefined && new RegExp(`^${condition.value}$`).test(actual)
  }))?.destination
}

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148'
const XIAOMI = 'Mozilla/5.0 (Linux; U; Android 14; zh-cn; 23127PN0CC) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/115.0 Mobile Safari/537.36 XiaoMi/MiuiBrowser/18'
const HARMONY_5 = 'Mozilla/5.0 (Phone; OpenHarmony 5.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/114.0.0.0 Safari/537.36 ArkWeb/4.1 Mobile'
const WINDOWS = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36'

// The chat tab opens on the app's own welcome steps; the bare address opens on an empty page with a sign-in button.
const WEB = 'https://mingle-2-0-0-production.up.railway.app/zh-CN/conversations'
const APP_STORE = 'https://apps.apple.com/app/id6759795134'
const PLAY = 'https://play.google.com/store/apps/details?id=com.minglelabs.mingle.rn'

describe('the /get link', () => {
  it('opens the web version on an Android phone in mainland China, where Google Play is closed', () => {
    expect(whereGetSends(XIAOMI, 'CN')).toBe(WEB)
    expect(whereGetSends(XIAOMI, 'CN', { src: 'hellotalk' })).toBe(WEB)
    expect(whereGetSends(HARMONY_5, 'CN')).toBe(WEB)
  })

  it('opens the App Store on an iPhone everywhere, China too', () => {
    expect(whereGetSends(IPHONE, 'CN')).toBe(APP_STORE)
    expect(whereGetSends(IPHONE, 'KR')).toBe(APP_STORE)
  })

  it('opens Google Play on an Android phone outside mainland China', () => {
    for (const country of ['KR', 'TW', 'HK', 'US']) expect(whereGetSends(XIAOMI, country)).toBe(PLAY)
    expect(whereGetSends(XIAOMI, 'KR', { src: 'hellotalk' })).toBe(`${PLAY}&referrer=utm_source%3D:src`)
  })

  it('opens the introduction page on a computer', () => {
    expect(whereGetSends(WINDOWS, 'CN')).toBe('/')
    expect(whereGetSends(WINDOWS, 'KR')).toBe('/')
  })
})
