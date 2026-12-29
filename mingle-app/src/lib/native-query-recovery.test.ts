import { describe, expect, it } from 'vitest'
import { NATIVE_QUERY_RECOVERY_SCRIPT } from './native-query-recovery'

const APP = 'nativeStt=1&nativeUi=1&nativeAuth=1&apiNamespace=ios%2Fv2.6.5&nativeClientVersion=2.6.5&nativePlatform=ios'

const storageOf = (map: Map<string, string>) => ({ getItem: (key: string) => map.get(key) ?? null, setItem: (key: string, value: string) => { map.set(key, value) } })

/** Loads a page the way the web view does; returns the address it asks for instead, if any. */
function load(href: string, storage: Map<string, string>, { inApp = true, lasting = new Map<string, string>() } = {}): string | null {
  const url = new URL(href, 'https://app.example')
  let asked: string | null = null
  const window = {
    ...(inApp ? { ReactNativeWebView: { postMessage() {} } } : {}),
    location: { pathname: url.pathname, search: url.search, hash: url.hash, replace: (to: string) => { asked = to } },
    sessionStorage: storageOf(storage),
    localStorage: storageOf(lasting),
  }
  new Function('window', NATIVE_QUERY_RECOVERY_SCRIPT)(window)
  return asked
}

// Owner, 2026-12-24: after a deployment no chat had voice talk until the app was started again.
describe('the app stays the app when a page loads anew', () => {
  it('puts the parameters of the start back, next to the page\'s own', () => {
    const storage = new Map<string, string>()
    expect(load(`/ko/feed?${APP}&nativeTabRoot=1`, storage)).toBeNull()
    const asked = load('/ko/conversations?conversation=room1#x', storage)
    const to = new URL(asked ?? '', 'https://app.example')
    expect(to.pathname + to.hash).toBe('/ko/conversations#x')
    expect(to.searchParams.get('conversation')).toBe('room1')
    expect(to.searchParams.get('apiNamespace')).toBe('ios/v2.6.5')
    expect(to.searchParams.get('nativeUi')).toBe('1')
    expect(to.searchParams.has('nativeTabRoot')).toBe(false)
    expect(load(asked ?? '', storage)).toBeNull()
  })

  // Owner, 2026-12-29: a voice room was a plain chat, hours after the app had started.
  it('still knows the parameters when iOS has thrown sessionStorage away', () => {
    const lasting = new Map<string, string>()
    load(`/ko/feed?${APP}`, new Map(), { lasting })
    const asked = load('/ko/conversations?conversation=room1', new Map(), { lasting })
    expect(new URL(asked ?? '', 'https://app.example').searchParams.get('apiNamespace')).toBe('ios/v2.6.5')
  })

  it('makes what an app that is already running had kept last', () => {
    const session = new Map<string, string>()
    const lasting = new Map<string, string>()
    load(`/ko/feed?${APP}`, session)
    load('/ko/voice', session, { lasting })
    expect(load('/ko/voice', new Map(), { lasting })).not.toBeNull()
  })

  it('does not loop when a redirect drops them again', () => {
    const storage = new Map<string, string>()
    load(`/ko/feed?${APP}`, storage)
    expect(load('/ko/voice', storage)).not.toBeNull()
    expect(load('/ko/voice', storage)).toBeNull()
  })

  it('leaves the web, other pages and an app that never said who it is alone', () => {
    const storage = new Map<string, string>()
    load(`/ko/feed?${APP}`, storage)
    expect(load('/ko/voice', storage, { inApp: false })).toBeNull()
    expect(load('/admin/dashboard', storage)).toBeNull()
    expect(load('/ko/voice', new Map())).toBeNull()
  })
})
