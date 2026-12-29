import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'

const getSession = vi.fn()
vi.mock('next-auth/react', () => ({ getSession: (...args: unknown[]) => getSession(...args), getCsrfToken: async () => 'csrf' }))

import { NAME_STEP_COPY_LOCALES, resolveNameStepCopy } from '@/i18n/name-step-copy'
import { PRIMARY_UI_LOCALES } from '@/i18n/mingle-locales'
import { askForAccountName, hasOwnAccountName, readSignedInAccount, readTypedAccountName, registerAccountNameAsker, renewSignedInName } from './account-name-step'
import { signInWithPhoneCode } from './phone-code-sign-in'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

afterEach(() => {
  vi.unstubAllGlobals()
  getSession.mockReset()
})

// Owner, 2026-12-30: "전화번호로 가입한 사람한테도 이름을 묻는 단계를 하나 추가할까?"
describe('whose name is asked', () => {
  it.each(['HashChat User', 'hashchat user ', 'Mingle User', 'user', '', '   ', 'ㅤ', '\u200b\u200d', null, undefined, 7])(
    '%j is no name of one\'s own', (name) => { expect(hasOwnAccountName(name)).toBe(false) })
  it.each(['지은', 'Ana', '李伟', '🐻', 'user1', 'محمد', 'A'])('%s is', (name) => { expect(hasOwnAccountName(name)).toBe(true) })

  it('saves what was typed without the spaces around it, and nothing that is no name', () => {
    expect(readTypedAccountName('  김  지은 ')).toBe('김 지은')
    expect(readTypedAccountName('   ')).toBe('')
    expect(readTypedAccountName('HashChat User')).toBe('')
  })

  it('reads the account of the sign-in cookie, without telling other tabs', async () => {
    getSession.mockResolvedValue({ user: { id: 'u1', name: 'HashChat User' } })
    await expect(readSignedInAccount()).resolves.toEqual({ id: 'u1', name: 'HashChat User' })
    expect(getSession).toHaveBeenCalledWith({ broadcast: false })
    getSession.mockResolvedValue(null)
    await expect(readSignedInAccount()).resolves.toBeNull()
    getSession.mockRejectedValue(new Error('offline'))
    await expect(readSignedInAccount()).resolves.toBeNull()
  })

  it('asks through the screen in the layout, and lets the sign-in go on without one', async () => {
    await expect(askForAccountName('u1')).resolves.toBeUndefined()
    const asked: string[] = []
    const remove = registerAccountNameAsker(async (id) => { asked.push(id) })
    await askForAccountName('u2')
    remove()
    await askForAccountName('u3')
    expect(asked).toEqual(['u2'])
  })
})

describe('the sign-in by number', () => {
  const answer = (status: number, body: unknown) => {
    const fetcher = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () => new Response(JSON.stringify(body), { status }))
    vi.stubGlobal('fetch', fetcher)
    vi.stubGlobal('window', { location: { origin: 'https://app.test' } })
    return fetcher
  }

  it('posts the code to next-auth and says where to go', async () => {
    const fetcher = answer(200, { url: 'https://app.test/ko/conversations' })
    await expect(signInWithPhoneCode({ phone: '+821000000000', code: '123456', deviceId: 'd' }, '/ko/conversations')).resolves.toEqual({ url: 'https://app.test/ko/conversations' })
    const [url, init] = fetcher.mock.calls[0]!
    expect(url).toBe('/api/auth/callback/phone-code')
    expect(Object.fromEntries(new URLSearchParams(init.body as string))).toEqual({
      phone: '+821000000000', code: '123456', deviceId: 'd', csrfToken: 'csrf', callbackUrl: '/ko/conversations', json: 'true',
    })
  })

  it('is refused for a wrong code, whatever shape the refusal has', async () => {
    answer(401, { url: 'https://app.test/api/auth/error?error=CredentialsSignin' })
    await expect(signInWithPhoneCode({ phone: 'p', code: 'c' }, '/')).resolves.toBeNull()
    answer(200, { url: 'https://app.test/ko?error=AccessDenied' })
    await expect(signInWithPhoneCode({ phone: 'p', code: 'c' }, '/')).resolves.toBeNull()
    answer(500, 'oops')
    await expect(signInWithPhoneCode({ phone: 'p', code: 'c' }, '/')).resolves.toBeNull()
  })

  it('writes the saved name into the sign-in cookie', async () => {
    const fetcher = answer(200, {})
    await renewSignedInName()
    const [url, init] = fetcher.mock.calls[0]!
    expect(url).toBe('/api/auth/session')
    expect(JSON.parse(init.body as string)).toEqual({ csrfToken: 'csrf', data: {} })
    expect(read('./auth-options.ts')).toContain('token.name = normalizeName(named?.name) ?? token.name;')
  })
})

describe('the name screen', () => {
  const home = read('../components/mingle-home.tsx')
  const step = read('../components/onboarding/name-step.tsx')

  it('comes after the number and before the page is loaded anew', () => {
    const flow = home.slice(home.indexOf('const confirmPhoneSignIn'), home.indexOf('// Keep loading and unauthenticated states'))
    expect(flow).toContain('void askForAccountName(account.id).then(enter);')
    // The page does not turn into the signed-in one under the question.
    expect(home).not.toContain('signIn("phone-code"')
    expect(read('../app/layout.tsx')).toContain('<NameStepHost />')
  })

  it('has the keyboard up, the button above it, and a way to close the keyboard', () => {
    expect(step).toContain('fieldRef.current?.focus({ preventScroll: true });')
    expect(step).toMatch(/className="keyboard-safe absolute inset-0/)
    expect(step).toContain('formRef.current.style.top = `${Math.max(0, Math.round(viewport.offsetTop))}px`')
    expect(step).toContain('onClick={closeKeyboard}')
    expect(step).toContain('enterKeyHint="done"')
    expect(step).toContain('onMouseDown={keepFieldFocus}')
    // 16px or more: iOS zooms the page into a smaller field.
    expect(step).toMatch(/h-14[^"]*text-\[1\.1rem\]/)
  })

  it('holds back what opens by itself after a sign-in', () => {
    expect(read('../components/contacts/contact-sync-host.tsx')).toMatch(/await whenAccountNameSettled\(\);\n\s*if \(await acceptPendingInvite\(\)\) return;/)
    expect(read('../components/push-permission-prompt.tsx')).toContain('void whenAccountNameSettled().then(() => {')
  })

  it('speaks every language of the app', () => {
    expect([...NAME_STEP_COPY_LOCALES].sort()).toEqual([...PRIMARY_UI_LOCALES].sort())
    for (const locale of PRIMARY_UI_LOCALES) for (const text of Object.values(resolveNameStepCopy(locale))) expect(text.trim()).not.toBe('')
    expect(resolveNameStepCopy('ko-KR').title).toBe('이름을 알려 주세요')
  })
})
