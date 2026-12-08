'use client'

import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react'
import { ArrowLeft, Camera, Check, Copy, ExternalLink, Loader2, Plus, RefreshCw, Sparkles, X } from 'lucide-react'
import LanguageLevelPicker from '@/components/language-level-picker'
import { MAX_INTEREST_LANGUAGES, type InterestLanguage } from '@/lib/interest-languages'
import type { OperatorAccountDetail } from '@/server/operators/operator-admin-query'
import type { ProfileAiDraft, ProfileAiScope } from '@/server/operators/profile-ai'
import { OPERATOR_NOTES_MAX_LENGTH, type PersonaDraftField, type PersonaFieldError } from '@/server/operators/persona-rules'
import { AdminBackLink } from '../../_components/admin-nav'
import { InactiveChip, Notice, OperatorChip } from '../_components/operator-ui'
import { ZoomableAvatar } from '../_components/zoomable-avatar'
import { PersonaFields, type PersonaFieldValues } from '../_components/persona-fields'
import { AVATAR_ACCEPT, getJson, sendJson, uploadOperatorAvatar } from '../_lib/client-api'

const SAME_FACE_ERRORS: Record<string, string> = {
  not_live: '검수를 통과해 올라간 계정에서만 쓸 수 있습니다.',
  no_face_photo: '지금 프사가 얼굴 사진이 아니라서(애니·사물·뒷모습 등) 같은 얼굴로 그릴 수 없습니다.',
  busy: '이미 새 프사를 그리는 중이거나 검수에 올라가 있습니다.',
  cannot_draw: '지금 서버에서 사진을 그릴 수 없습니다.',
  no_reference: '이 계정에 맞는 안 쓴 레퍼런스 얼굴 사진이 없습니다. 성별·나이·분위기가 맞는 얼굴 사진을 레퍼런스에 올려 주세요.',
}
import { pastedImage } from '../_lib/pasted-image'
import { bioStatusLabel, fieldErrorMessage, requestErrorMessage } from '../_lib/copy'
import { koreanLanguageName, type CountryOption, type LanguageOption } from '../_lib/options'

const CREATED_AT_FORMAT = new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Seoul' })

const SECONDARY_BUTTON = 'inline-flex h-11 items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 active:bg-slate-100 disabled:text-slate-400'

function detailToValues(detail: OperatorAccountDetail): PersonaFieldValues {
  return {
    name: detail.name ?? '',
    handle: detail.handle,
    personaCountry: detail.personaCountry ?? '',
    city: detail.city ?? '',
    birthYear: detail.birthYear ? String(detail.birthYear) : '',
    primaryLanguage: detail.primaryLanguage ?? '',
    bio: detail.bio,
    gender: '',
  }
}

/** Only the fields that changed; country and city always travel together. */
function sameInterestLanguages(a: readonly InterestLanguage[], b: readonly InterestLanguage[]): boolean {
  return a.length === b.length && a.every((entry, index) => entry.code === b[index].code && entry.level === b[index].level)
}

function buildPatch(
  base: PersonaFieldValues, next: PersonaFieldValues, baseNotes: string, nextNotes: string,
  baseInterest: readonly InterestLanguage[], nextInterest: readonly InterestLanguage[],
): Record<string, unknown> {
  const patch: Record<string, unknown> = {}
  if (!sameInterestLanguages(baseInterest, nextInterest)) patch.interestLanguages = nextInterest.filter(entry => entry.code)
  if (next.name.trim() !== base.name.trim()) patch.name = next.name
  if (next.handle.trim() !== base.handle) patch.handle = next.handle
  if (next.bio.trim() !== base.bio.trim()) patch.bio = next.bio
  if (next.primaryLanguage !== base.primaryLanguage) patch.primaryLanguage = next.primaryLanguage
  if (next.birthYear !== base.birthYear) patch.birthYear = Number(next.birthYear)
  if (next.personaCountry !== base.personaCountry || next.city !== base.city) {
    patch.personaCountry = next.personaCountry
    patch.city = next.city
  }
  if (nextNotes.trim() !== baseNotes.trim()) patch.notes = nextNotes
  return patch
}

/** The form with an AI draft filled in; only the fields the draft has change. */
function withDraft(values: PersonaFieldValues, draft: ProfileAiDraft): PersonaFieldValues {
  return {
    ...values,
    ...(draft.bio !== undefined ? { bio: draft.bio } : {}),
    ...(draft.name !== undefined ? { name: draft.name } : {}),
    ...(draft.handle !== undefined ? { handle: draft.handle } : {}),
    ...(draft.city !== undefined ? { city: draft.city } : {}),
    ...(draft.birthYear !== undefined ? { birthYear: String(draft.birthYear) } : {}),
  }
}

const AI_ERROR_TEXT: Record<string, string> = {
  no_persona: '페르소나 국가가 없는 계정(스태프 계정)은 AI로 만들 수 없습니다.',
  draft_failed: 'AI가 답하지 못했습니다. 잠시 뒤 다시 눌러 주세요.',
}

/** The new photo is drawn in the background; the editor checks every 10 s for up to 6 minutes. */
const PHOTO_POLL_MS = 10_000
const PHOTO_POLL_LIMIT = 36

export function OperatorEditor({
  initial,
  countries,
  languages,
  currentYear,
  backHref = '/admin/operators',
}: {
  initial: OperatorAccountDetail
  countries: CountryOption[]
  languages: LanguageOption[]
  currentYear: number
  /** Where the back arrow goes: the list, or the review queue the editor was opened from. */
  backHref?: string
}) {
  const [account, setAccount] = useState(initial)
  const [values, setValues] = useState(() => detailToValues(initial))
  const [notes, setNotes] = useState(initial.notes ?? '')
  const [interest, setInterest] = useState<InterestLanguage[]>(initial.interestLanguages)
  const [errors, setErrors] = useState<PersonaFieldError[]>([])
  const [saving, setSaving] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null)
  const [photo, setPhoto] = useState<{ status: 'idle' | 'uploading' | 'failed'; error?: string }>({ status: 'idle' })
  const [copied, setCopied] = useState(false)
  const [aiBusy, setAiBusy] = useState<ProfileAiScope | 'photo' | 'review' | null>(null)

  const baseline = useMemo(() => detailToValues(account), [account])
  const patch = useMemo(
    () => buildPatch(baseline, values, account.notes ?? '', notes, account.interestLanguages, interest),
    [baseline, values, account.notes, notes, account.interestLanguages, interest],
  )
  const dirty = Object.keys(patch).length > 0
  const endpoint = `/admin/operators/api/${encodeURIComponent(account.id)}`
  const notesError = errors.find(error => error.field === 'notes')?.error

  const applyAccount = (next: OperatorAccountDetail) => {
    setAccount(next)
    setValues(detailToValues(next))
    setNotes(next.notes ?? '')
    setInterest(next.interestLanguages)
  }

  const editInterest = (next: InterestLanguage[]) => {
    setInterest(next)
    setErrors(current => current.filter(error => error.field !== 'interestLanguages'))
    setMessage(null)
  }

  const onFieldsChange = (next: Partial<PersonaFieldValues>, fields: PersonaDraftField[]) => {
    setValues(current => ({ ...current, ...next }))
    setErrors(current => current.filter(error => !fields.includes(error.field)))
    setMessage(null)
  }

  const save = async () => {
    if (!dirty || saving) return
    setSaving(true)
    setMessage(null)
    const result = await sendJson<{ account: OperatorAccountDetail }>(endpoint, patch, 'PATCH')
    setSaving(false)
    if (!result.ok) {
      setErrors(result.errors)
      setMessage({ tone: 'error', text: requestErrorMessage(result.error) })
      return
    }
    applyAccount(result.data.account)
    setErrors([])
    setMessage({ tone: 'success', text: patch.bio !== undefined ? '저장했습니다. 소개는 잠시 뒤 번역됩니다.' : '저장했습니다.' })
  }

  const refresh = async () => {
    setRefreshing(true)
    const result = await getJson<{ account: OperatorAccountDetail }>(endpoint)
    setRefreshing(false)
    if (!result.ok) {
      setMessage({ tone: 'error', text: requestErrorMessage(result.error) })
      return
    }
    const fresh = result.data.account
    if (dirty) setAccount(current => ({ ...current, image: fresh.image, bioStatus: fresh.bioStatus, bioLanguages: fresh.bioLanguages }))
    else applyAccount(fresh)
  }

  const changePhoto = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (file) await uploadPhoto(file)
  }

  // A photo pasted anywhere on the page (⌘V / Ctrl+V) becomes the profile photo, after a confirm.
  const uploadPhotoRef = useRef<(file: File) => Promise<void>>(async () => {})
  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const file = pastedImage(event.clipboardData)
      if (!file) return
      event.preventDefault()
      if (window.confirm('붙여넣은 사진으로 프로필 사진을 바꿀까요?')) void uploadPhotoRef.current(file)
    }
    document.addEventListener('paste', onPaste)
    return () => document.removeEventListener('paste', onPaste)
  }, [])

  // A photo dropped anywhere on the page does the same: a file from Finder, or a
  // photo dragged from another tab (Chrome then hands over only its address, so it is fetched).
  const [dropping, setDropping] = useState(false)
  useEffect(() => {
    let depth = 0
    const carriesPhoto = (event: DragEvent) => {
      const types = Array.from(event.dataTransfer?.types ?? [])
      return types.includes('Files') || types.includes('text/uri-list')
    }
    const onEnter = (event: DragEvent) => {
      if (!carriesPhoto(event)) return
      depth += 1
      setDropping(true)
    }
    const onOver = (event: DragEvent) => {
      if (!carriesPhoto(event)) return
      event.preventDefault()
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'
    }
    const onLeave = () => {
      depth = Math.max(0, depth - 1)
      if (depth === 0) setDropping(false)
    }
    const onDrop = async (event: DragEvent) => {
      if (!carriesPhoto(event)) return
      event.preventDefault()
      depth = 0
      setDropping(false)
      const data = event.dataTransfer
      let file = Array.from(data?.files ?? []).find(item => /^image\/(jpeg|png|webp)$/.test(item.type)) ?? null
      const address = data?.getData('text/uri-list').split('\n').find(line => line && !line.startsWith('#'))?.trim()
      if (!file && address) {
        try {
          const response = await fetch(address, { credentials: 'same-origin' })
          const blob = await response.blob()
          if (response.ok && /^image\/(jpeg|png|webp)$/.test(blob.type)) file = new File([blob], 'dropped-photo', { type: blob.type })
        } catch {
          file = null
        }
      }
      if (!file) {
        setPhoto({ status: 'failed', error: '이 사진은 바로 가져올 수 없어요. 저장한 뒤 파일을 끌어다 놓아 주세요.' })
        return
      }
      if (window.confirm('끌어다 놓은 사진으로 프로필 사진을 바꿀까요?')) void uploadPhotoRef.current(file)
    }
    const onDropEvent = (event: DragEvent) => { void onDrop(event) }
    document.addEventListener('dragenter', onEnter)
    document.addEventListener('dragover', onOver)
    document.addEventListener('dragleave', onLeave)
    document.addEventListener('drop', onDropEvent)
    return () => {
      document.removeEventListener('dragenter', onEnter)
      document.removeEventListener('dragover', onOver)
      document.removeEventListener('dragleave', onLeave)
      document.removeEventListener('drop', onDropEvent)
    }
  }, [])

  async function uploadPhoto(file: File) {
    if (photo.status === 'uploading') return
    setPhoto({ status: 'uploading' })
    const result = await uploadOperatorAvatar(account.id, file)
    if (result.ok) {
      setAccount(current => ({ ...current, image: result.data.image }))
      setPhoto({ status: 'idle' })
    } else {
      setPhoto({ status: 'failed', error: requestErrorMessage(result.error) })
    }
  }
  useEffect(() => { uploadPhotoRef.current = uploadPhoto })

  const requestDraft = async (scope: ProfileAiScope): Promise<ProfileAiDraft | null> => {
    const result = await sendJson<{ draft: ProfileAiDraft }>(`${endpoint}/ai`, { scope })
    if (result.ok) return result.data.draft
    setMessage({ tone: 'error', text: AI_ERROR_TEXT[result.error] ?? requestErrorMessage(result.error) })
    return null
  }

  /** 소개글만 / 소개글·프사 빼고: fills the form; staff check it and press save. */
  const fillWithAi = async (scope: 'bio' | 'profile') => {
    if (aiBusy || saving) return
    setAiBusy(scope)
    setMessage(null)
    const draft = await requestDraft(scope)
    setAiBusy(null)
    if (!draft) return
    setValues(current => withDraft(current, draft))
    if (draft.interestLanguages) setInterest(draft.interestLanguages)
    setErrors([])
    setMessage({ tone: 'success', text: 'AI가 채웠습니다. 확인하고 저장을 눌러 주세요.' })
  }

  /** Draws a new photo in the background and waits for it to land on the account. */
  const drawPhoto = async (): Promise<boolean> => {
    const before = account.image
    const started = await sendJson<{ drawing: boolean }>(`/admin/operators/api/${encodeURIComponent(account.id)}/avatar/generate?background=1`, {})
    if (!started.ok) {
      setMessage({ tone: 'error', text: requestErrorMessage(started.error) })
      return false
    }
    for (let attempt = 0; attempt < PHOTO_POLL_LIMIT; attempt += 1) {
      await new Promise(resolve => window.setTimeout(resolve, PHOTO_POLL_MS))
      const result = await getJson<{ account: OperatorAccountDetail }>(endpoint)
      if (result.ok && result.data.account.image && result.data.account.image !== before) {
        setAccount(current => ({ ...current, image: result.data.account.image }))
        return true
      }
    }
    setMessage({ tone: 'error', text: '사진을 아직 받지 못했습니다. 잠시 뒤 새로고침하거나 다시 눌러 주세요.' })
    return false
  }

  const redrawPhoto = async () => {
    if (aiBusy || saving) return
    if (!window.confirm('프로필 사진을 AI로 새로 그려서 바로 바꿉니다. 30초~2분 걸립니다.')) return
    setAiBusy('photo')
    setMessage(null)
    const done = await drawPhoto()
    setAiBusy(null)
    if (done) setMessage({ tone: 'success', text: '새 프로필 사진으로 바꿨습니다.' })
  }

  /** A live account: a new photo is drawn and waits in the review queue; the current one stays until staff take it there. */
  const photoToReview = async () => {
    if (aiBusy || saving) return
    if (!window.confirm('새 프사를 AI로 그려서 검수에 올립니다. 검수에서 \'새 프사로\'를 누를 때까지 지금 프사는 그대로입니다.')) return
    setAiBusy('review')
    setMessage(null)
    const started = await sendJson<{ state: string }>('/admin/operators/api/review', { kind: 'profile', id: account.id, action: 'regenerate' })
    setAiBusy(null)
    if (!started.ok) {
      setMessage({ tone: 'error', text: requestErrorMessage(started.error) })
      return
    }
    setMessage({ tone: 'success', text: '새 프사를 그리는 중입니다(30초~2분). 다 그려지면 검수 화면의 계정 탭에 올라옵니다.' })
  }

  /** A new photo of the same person, drawn from the current one, waiting on the review board. */
  const sameFacePhoto = async () => {
    if (aiBusy || saving) return
    if (!window.confirm('레퍼런스 사진 한 장의 옷·장소·포즈에 지금 프사의 얼굴을 넣은 새 프사를 그려 검수에 올립니다. 검수에서 \'새 프사로\'를 누를 때까지 지금 프사는 그대로입니다.')) return
    setAiBusy('review')
    setMessage(null)
    const started = await sendJson<{ state: string }>(`/admin/operators/api/${encodeURIComponent(account.id)}/avatar/refresh`, {})
    setAiBusy(null)
    if (!started.ok) {
      setMessage({ tone: 'error', text: SAME_FACE_ERRORS[started.error ?? ''] ?? requestErrorMessage(started.error) })
      return
    }
    setMessage({ tone: 'success', text: '같은 얼굴로 새 프사를 그리는 중입니다(30초~2분). 다 그려지면 검수 화면의 계정 탭에 올라옵니다.' })
  }

  /** 전체: a new profile and bio, saved right away, then a photo drawn for the new profile. */
  const remakeAll = async () => {
    if (aiBusy || saving) return
    if (!window.confirm('이름·아이디·도시·나이·관심 언어·소개글을 AI로 새로 만들어 바로 저장하고, 프로필 사진도 새로 그립니다. 국가와 성별은 그대로입니다.')) return
    setAiBusy('all')
    setMessage(null)
    const draft = await requestDraft('all')
    if (!draft) {
      setAiBusy(null)
      return
    }
    const nextValues = withDraft(values, draft)
    const nextInterest = draft.interestLanguages ?? interest
    const nextPatch = buildPatch(baseline, nextValues, account.notes ?? '', notes, account.interestLanguages, nextInterest)
    setValues(nextValues)
    setInterest(nextInterest)
    if (Object.keys(nextPatch).length) {
      const saved = await sendJson<{ account: OperatorAccountDetail }>(endpoint, nextPatch, 'PATCH')
      if (!saved.ok) {
        setAiBusy(null)
        setErrors(saved.errors)
        setMessage({ tone: 'error', text: requestErrorMessage(saved.error) })
        return
      }
      applyAccount(saved.data.account)
    }
    setMessage({ tone: 'success', text: '저장했습니다. 프로필 사진을 그리는 중입니다…' })
    const done = await drawPhoto()
    setAiBusy(null)
    if (done) setMessage({ tone: 'success', text: '전체를 새로 만들었습니다. 소개는 잠시 뒤 번역됩니다.' })
  }

  const copyLink = async () => {
    if (!account.profilePath) return
    try {
      await navigator.clipboard.writeText(new URL(account.profilePath, window.location.origin).toString())
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      setMessage({ tone: 'error', text: '복사하지 못했습니다. "프로필 열기"에서 주소를 복사하세요.' })
    }
  }

  return (
    <div>
      {dropping ? (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-sky-600/20 p-6">
          <p className="rounded-2xl border-2 border-dashed border-sky-600 bg-white/95 px-6 py-4 text-base font-semibold text-sky-800 shadow-lg">여기에 놓으면 프로필 사진으로 바꿔요</p>
        </div>
      ) : null}
      <div className="flex items-center gap-2">
        <AdminBackLink href={backHref} className="-ml-2 inline-flex h-11 w-11 items-center justify-center rounded-xl text-slate-600 active:bg-slate-200" aria-label="이전 화면으로">
          <ArrowLeft className="h-5 w-5" aria-hidden="true" />
        </AdminBackLink>
        <h1 className="min-w-0 flex-1 truncate text-xl font-bold text-slate-900">운영 계정</h1>
      </div>

      <section className="mt-3 rounded-2xl border border-slate-200 bg-white p-4" aria-label="계정 정보">
        <div className="flex items-center gap-4">
          <ZoomableAvatar image={account.image} name={account.name} size={80} languages={account.primaryLanguage ? [account.primaryLanguage] : []} />
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
              <span className="min-w-0 break-words text-lg font-semibold text-slate-900">{account.name || '이름 없음'}</span>
              <OperatorChip />
              {!account.isActive ? <InactiveChip /> : null}
            </div>
            <p className="break-all text-sm font-medium text-slate-600">
              @{account.handle}
              {account.gender === 'female' || account.gender === 'male' ? ` · ${account.gender === 'female' ? '여성' : '남성'}` : ' · 성별 없음'}
            </p>
            <p className="mt-0.5 text-xs text-slate-500">{CREATED_AT_FORMAT.format(new Date(account.createdAt))} 생성</p>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-3 gap-2">
          <label className={`${SECONDARY_BUTTON} cursor-pointer px-2 ${photo.status === 'uploading' ? 'pointer-events-none opacity-60' : ''}`}>
            {photo.status === 'uploading' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Camera className="h-4 w-4" aria-hidden="true" />}
            {photo.status === 'uploading' ? '올리는 중' : '사진'}
            <input type="file" accept={AVATAR_ACCEPT} className="sr-only" onChange={changePhoto} disabled={photo.status === 'uploading'} aria-label="프로필 사진 바꾸기" />
          </label>
          {account.profilePath ? (
            <a href={account.profilePath} target="_blank" rel="noopener noreferrer" className={`${SECONDARY_BUTTON} px-2`}>
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
              프로필
            </a>
          ) : <span />}
          <button type="button" className={`${SECONDARY_BUTTON} px-2`} onClick={copyLink} disabled={!account.profilePath}>
            {copied ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
            {copied ? '복사됨' : '링크 복사'}
          </button>
        </div>
        {photo.status === 'failed' && photo.error ? <div className="mt-3"><Notice tone="error">{photo.error}</Notice></div> : null}
        <p className="mt-3 break-words text-xs leading-5 text-slate-500">
          이 계정은 로그인할 수 없고, 앱에서 이름 옆에 항상 &lsquo;운영 계정&rsquo; 표시가 붙습니다. 사진은 정사각형으로 잘리고 위치 정보는 지워집니다. 복사한 사진을 이 화면에 붙여넣거나(⌘V) 끌어다 놓아도 프로필 사진이 바뀝니다.
        </p>
      </section>

      <section className="mt-3 rounded-2xl border border-slate-200 bg-white p-4" aria-label="AI로 다시 만들기">
        <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-slate-700">
          <Sparkles className="h-4 w-4 text-violet-500" aria-hidden="true" />
          AI로 다시 만들기
          <span className="font-normal text-slate-400">(국가·성별은 그대로)</span>
        </p>
        <div className="grid grid-cols-2 gap-2">
          {([
            ['bio', '소개글만', () => fillWithAi('bio')],
            ['photo', '프사만', redrawPhoto],
            ['profile', '소개글·프사 빼고', () => fillWithAi('profile')],
            ['all', '전체', remakeAll],
          ] as const).map(([key, label, run]) => (
            <button key={key} type="button" className={`${SECONDARY_BUTTON} px-2`} onClick={run} disabled={Boolean(aiBusy) || saving || (key !== 'bio' && key !== 'profile' && dirty)}>
              {aiBusy === key ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
              {label}
            </button>
          ))}
        </div>
        {account.isActive ? (
          <button type="button" className={`${SECONDARY_BUTTON} mt-2 w-full px-2`} onClick={photoToReview} disabled={Boolean(aiBusy) || saving}>
            {aiBusy === 'review' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
            새 프사 그려서 검수에 올리기
          </button>
        ) : null}
        {account.isActive ? (
          <button type="button" data-qa="operator-same-face-photo" className={`${SECONDARY_BUTTON} mt-2 w-full px-2`} onClick={sameFacePhoto} disabled={Boolean(aiBusy) || saving}>
            같은 얼굴로 새 프사 (검수에 올리기)
          </button>
        ) : null}
        <p className="mt-2 text-xs leading-5 text-slate-500">
          소개글만·소개글·프사 빼고는 칸만 채우고 저장은 직접 누릅니다. 프사만·전체는 바로 반영됩니다(저장 안 한 수정이 있으면 먼저 저장). 검수에 올린 새 프사는 검수에서 고를 때까지 지금 프사가 그대로입니다.
        </p>
      </section>

      <section className="mt-3 flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4" aria-label="소개 번역 상태">
        <div className="min-w-0">
          <p className="text-sm font-medium text-slate-700">{bioStatusLabel(account.bioStatus)}</p>
          {account.bioLanguages.length ? (
            <p className="mt-0.5 break-words text-xs text-slate-500">{account.bioLanguages.map(code => koreanLanguageName(code)).join(', ')}</p>
          ) : null}
        </div>
        <button type="button" className={`${SECONDARY_BUTTON} w-11 shrink-0 px-0`} onClick={refresh} disabled={refreshing} aria-label="상태 새로고침">
          <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
        </button>
      </section>

      <section className="mt-3 rounded-2xl border border-slate-200 bg-white p-4" aria-label="프로필 수정">
        <PersonaFields
          idPrefix="operator"
          values={values}
          onChange={onFieldsChange}
          errors={errors}
          countries={countries}
          languages={languages}
          currentYear={currentYear}
          disabled={saving}
        />
        <div className="mt-3">
          <p className="mb-1 text-sm font-medium text-slate-700">관심 언어 <span className="font-normal text-slate-400">(최대 {MAX_INTEREST_LANGUAGES}개, 실력은 점 1~5개)</span></p>
          <ul className="space-y-2">
            {interest.map((entry, index) => (
              <li key={index} className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 p-2">
                {/* Phone width: the language gets its own line (it was squeezed to just the arrows); level and ✕ go below. */}
                <select
                  value={entry.code}
                  onChange={event => editInterest(interest.map((item, at) => (at === index ? { ...item, code: event.target.value as InterestLanguage['code'] } : item)))}
                  disabled={saving}
                  aria-label="관심 언어"
                  className="h-11 w-full min-w-0 basis-full rounded-lg border border-slate-300 bg-white px-2 text-base sm:basis-0 sm:flex-1"
                >
                  <option value="">언어 고르기</option>
                  {languages
                    .filter(option => option.code === entry.code || (option.code !== values.primaryLanguage && !interest.some(item => item.code === option.code)))
                    .map(option => <option key={option.code} value={option.code}>{option.label}</option>)}
                </select>
                <LanguageLevelPicker level={entry.level} locale="ko" disabled={saving} onChange={level => editInterest(interest.map((item, at) => (at === index ? { ...item, level } : item)))} />
                <button type="button" onClick={() => editInterest(interest.filter((_, at) => at !== index))} disabled={saving} className="ml-auto inline-flex h-11 w-11 items-center justify-center rounded-lg text-slate-500 active:bg-slate-100" aria-label="관심 언어 빼기">
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
          {interest.length < MAX_INTEREST_LANGUAGES ? (
            <button type="button" onClick={() => editInterest([...interest, { code: '' as InterestLanguage['code'], level: 3 }])} disabled={saving} className={`${SECONDARY_BUTTON} mt-2`}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              관심 언어 추가
            </button>
          ) : null}
          {errors.some(error => error.field === 'interestLanguages') ? <p className="mt-1 text-xs text-rose-600">관심 언어를 확인해 주세요.</p> : null}
        </div>
        <div className="mt-3">
          <div className="mb-1 flex items-baseline justify-between gap-2">
            <label htmlFor="operator-notes" className="text-sm font-medium text-slate-700">메모 <span className="font-normal text-slate-400">(스태프만 봄)</span></label>
            <span className="text-xs tabular-nums text-slate-400">{notes.length}/{OPERATOR_NOTES_MAX_LENGTH}</span>
          </div>
          <textarea
            id="operator-notes"
            value={notes}
            onChange={event => {
              setNotes(event.target.value)
              setErrors(current => current.filter(error => error.field !== 'notes'))
              setMessage(null)
            }}
            maxLength={OPERATOR_NOTES_MAX_LENGTH}
            rows={3}
            disabled={saving}
            placeholder="예: 여행 이야기 담당, 답장 말투 메모"
            aria-invalid={Boolean(notesError)}
            className={`w-full rounded-xl border bg-white px-3 py-2.5 text-base leading-6 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-200 ${notesError ? 'border-rose-400' : 'border-slate-300'}`}
          />
          {notesError ? <p className="mt-1 text-xs text-rose-600">{fieldErrorMessage(notesError)}</p> : null}
        </div>
      </section>

      <div className="sticky bottom-0 -mx-4 mt-3 grid gap-2 border-t border-slate-200 bg-slate-50/95 px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] pt-3 backdrop-blur">
        {message ? <Notice tone={message.tone}>{message.text}</Notice> : null}
        <button
          type="button"
          onClick={save}
          disabled={!dirty || saving}
          className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-sky-600 px-4 text-base font-semibold text-white shadow-sm active:bg-sky-700 disabled:bg-slate-300 disabled:text-slate-500"
        >
          {saving ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> : <Check className="h-5 w-5" aria-hidden="true" />}
          {saving ? '저장하는 중…' : dirty ? '저장' : '바뀐 내용 없음'}
        </button>
      </div>
    </div>
  )
}
