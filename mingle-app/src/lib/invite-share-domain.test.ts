import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { buildInviteLinkUrl } from './referral-code'

const read = (path: string) => readFileSync(join(process.cwd(), path), 'utf8')
const APP = 'https://mingle-2-0-0-production.up.railway.app'
const host = new URL(buildInviteLinkUrl(APP, 'ab3de')!).host

// A link on a domain the app does not claim opens the browser, not the app.
describe('the domain invite links are sent on', () => {
  it('passes /i/{code} on to the app server, and its app-link files too', () => {
    const config = JSON.parse(read('public/legal/vercel.json'))
    expect(config.redirects[0]).toEqual({ source: '/i/:code([A-Za-z0-9]{5})', destination: `${APP}/i/:code`, permanent: false })
    expect(config.rewrites[0]).toEqual({
      source: '/.well-known/:file(apple-app-site-association|assetlinks.json)',
      destination: `${APP}/.well-known/:file`,
    })
  })

  it('is claimed by the iPhone and Android apps and read by the shell', () => {
    expect(read('rn/ios/mingle/mingle.entitlements')).toContain(`<string>applinks:${host}</string>`)
    expect(read('rn/android/app/src/main/AndroidManifest.xml')).toMatch(new RegExp(`android:host="${host}"\\s+android:pathPrefix="/i/"`))
    expect(read('rn/src/inviteLink.ts')).toContain(`'https://${host}'`)
  })
})
