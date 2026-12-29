import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NATIVE_QUERY_STORAGE_KEY } from './native-query-recovery'

async function loadPage(input: { search: string, kept?: string, session?: string, inApp?: boolean }) {
  vi.resetModules()
  vi.stubGlobal('window', {
    location: { search: input.search },
    localStorage: { getItem: (key: string) => (key === NATIVE_QUERY_STORAGE_KEY ? input.kept ?? null : null) },
    sessionStorage: { getItem: (key: string) => (key === NATIVE_QUERY_STORAGE_KEY ? input.session ?? null : null) },
    ...(input.inApp === false ? {} : { ReactNativeWebView: { postMessage: () => {} } }),
  })
  return (await import('./api-contract')).clientApiNamespace
}

describe('the app version when the address does not say it', () => {
  beforeEach(() => {
    vi.stubEnv('NEXT_PUBLIC_API_NAMESPACE', '')
    vi.stubEnv('NEXT_PUBLIC_MINGLE_RELEASE_TARGET', '')
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  })

  it('is the one kept from the start of the app', async () => {
    expect(await loadPage({ search: '?conversation=room', kept: 'apiNamespace=ios%2Fv2.6.5&nativeUi=1' })).toBe('ios/v2.6.5')
  })

  it('is found in an app that has been running since before the update', async () => {
    expect(await loadPage({ search: '?conversation=room', session: 'apiNamespace=ios%2Fv2.6.6' })).toBe('ios/v2.6.6')
  })

  it('is the address when it does say it', async () => {
    expect(await loadPage({ search: '?apiNamespace=ios%2Fv2.6.6', kept: 'apiNamespace=ios%2Fv2.6.5' })).toBe('ios/v2.6.6')
  })

  it('is not taken from what was kept in a plain browser, nor when it is unknown', async () => {
    expect(await loadPage({ search: '', kept: 'apiNamespace=ios%2Fv2.6.5', inApp: false })).toBe('')
    expect(await loadPage({ search: '', kept: 'apiNamespace=nonsense' })).toBe('')
    expect(await loadPage({ search: '' })).toBe('')
  })
})
