'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { buildClientApiPath } from '@/lib/api-contract'
import { postEndpoint } from '@/lib/feed-routes'
import { homeFeedRootHref } from '@/lib/home-feed-href'
import type { FeedPostImageDto, FeedPostResponse } from '@/lib/feed-post-dto'
import type { FeedCardAuthor } from '@/components/feed/feed-card-parts'
import { composeCopy } from '@/i18n/compose-copy'
import { moderationCopy } from '@/i18n/moderation-copy'
import { ComposeHeader, ComposeHeaderTextButton, ComposePrimaryButton } from './compose-chrome'
import ComposeEditor from './compose-editor'
import { composeGapCopy } from './compose-gap-copy'
import { nextBackgroundKey } from './compose-background'
import { canPublish, editSaveError, MAX_POST_LENGTH, type EditSaveError } from './compose-state'
import type { PreparedImage } from './compose-image'
import { usePhotoCrop } from './use-photo-crop'

type EditImage =
  | { kind: 'unchanged'; url: string | null; width: number | null; height: number | null }
  | { kind: 'local'; prepared: PreparedImage; url: string }
  | { kind: 'removed' }

type SaveError = EditSaveError | null

export default function EditPostScreen({ locale, postId }: { locale: string; postId: string }) {
  const copy = composeCopy(locale)
  const gapCopy = composeGapCopy(locale)
  const router = useRouter()

  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [text, setText] = useState('')
  const [backgroundKey, setBackgroundKey] = useState<string | null>(null)
  const [loadedBackgroundKey, setLoadedBackgroundKey] = useState<string | null>(null)
  const [bodyVersion, setBodyVersion] = useState<number | null>(null)
  const [image, setImage] = useState<EditImage>({ kind: 'unchanged', url: null, width: null, height: null })
  // The 2nd and later photos: shown, and left as they are by a save.
  const [otherPhotos, setOtherPhotos] = useState<FeedPostImageDto[]>([])
  const [publishedAt, setPublishedAt] = useState<string | undefined>(undefined)
  const [author, setAuthor] = useState<{ name: string | null; handle: string } & FeedCardAuthor>({
    name: null,
    handle: '',
    imageUrl: null,
  })
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<SaveError>(null)

  const objectUrl = useRef<string | null>(null)
  // A save can take up to ~15 s (re-translation). If the author left the
  // screen meanwhile, finishing must not drag them back to the feed.
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  const load = useCallback(async () => {
    setLoading(true)
    setLoadError(false)
    setSaveError(null)
    try {
      const res = await fetch(buildClientApiPath(postEndpoint(postId)), { cache: 'no-store' })
      if (!res.ok) throw new Error('post_unavailable')
      const body = (await res.json()) as FeedPostResponse
      const post = body.post
      setText(post.sourceText ?? '')
      setBackgroundKey(post.backgroundKey)
      setLoadedBackgroundKey(post.backgroundKey)
      setBodyVersion(post.bodyVersion)
      setImage({
        kind: 'unchanged',
        url: post.image?.url ?? null,
        width: post.image?.width ?? null,
        height: post.image?.height ?? null,
      })
      setOtherPhotos(post.images?.slice(1) ?? [])
      setPublishedAt(post.publishedAt)
      setAuthor({
        name: post.author.name,
        handle: post.author.handle,
        imageUrl: post.author.imageUrl,
        nationality: post.author.nationality,
        languages: post.author.languages,
      })
    } catch {
      setLoadError(true)
    } finally {
      setLoading(false)
    }
  }, [postId])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    return () => {
      if (objectUrl.current) URL.revokeObjectURL(objectUrl.current)
    }
  }, [])

  function handleChangeBackground() {
    // The key shown here is the key that gets saved (never the current one).
    setBackgroundKey((current) => nextBackgroundKey(current ?? 'warm-cream'))
  }

  function handlePickImage(prepared: PreparedImage | null): string | null {
    if (objectUrl.current) {
      URL.revokeObjectURL(objectUrl.current)
      objectUrl.current = null
    }
    if (!prepared) {
      setImage({ kind: 'removed' })
      return null
    }
    const url = URL.createObjectURL(prepared.file)
    objectUrl.current = url
    setImage({ kind: 'local', prepared, url })
    return url
  }
  const { openCrop, cropScreen } = usePhotoCrop(locale, (_index, prepared) => handlePickImage(prepared))

  const previewUrl =
    image.kind === 'local' ? image.url : image.kind === 'unchanged' ? image.url : null
  const dimensions =
    image.kind === 'local'
      ? { width: image.prepared.originalWidth, height: image.prepared.originalHeight }
      : image.kind === 'unchanged'
        ? { width: image.width, height: image.height }
        : null
  const hasImage = image.kind === 'local' || (image.kind === 'unchanged' && !!image.url)
  const publishable = canPublish({ sourceText: text, hasImage })

  async function handleSave() {
    if (!publishable || saving) return
    setSaving(true)
    setSaveError(null)
    try {
      // Upload a new image first; the image route stores it (and its size) on
      // the post, so the PATCH below does not need to mention it.
      if (image.kind === 'local') {
        const form = new FormData()
        form.append('file', image.prepared.file)
        const imgRes = await fetch(buildClientApiPath(`/posts/${encodeURIComponent(postId)}/image`), {
          method: 'POST',
          cache: 'no-store',
          body: form,
        })
        if (!imgRes.ok) {
          if (mounted.current) setSaveError(await editSaveError(imgRes))
          return
        }
        const uploaded = (await imgRes.json().catch(() => ({}))) as { width?: number; height?: number }
        // Already on the post: a retry after a failed PATCH must not upload it again.
        if (mounted.current) {
          setImage({
            kind: 'unchanged',
            url: image.url,
            width: typeof uploaded.width === 'number' ? uploaded.width : null,
            height: typeof uploaded.height === 'number' ? uploaded.height : null,
          })
        }
      }

      const patch: Record<string, unknown> = {
        sourceText: text.trim().length > 0 ? text : null,
      }
      // Optimistic lock: the server answers 409 if the post changed since load.
      if (bodyVersion !== null) patch.bodyVersion = bodyVersion
      if (backgroundKey && backgroundKey !== loadedBackgroundKey) patch.backgroundKey = backgroundKey
      if (image.kind === 'removed') patch.imageObjectKey = null

      const res = await fetch(buildClientApiPath(postEndpoint(postId)), {
        method: 'PATCH',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      })
      // A save with nothing left to change (e.g. only the photo was replaced)
      // answers 200 as a no-op, so it reads as saved here too.
      if (!res.ok) {
        if (mounted.current) setSaveError(await editSaveError(res))
        return
      }

      // Replace: back from the feed must not reopen the editor.
      if (mounted.current) router.replace(homeFeedRootHref(locale, { postId }))
    } catch {
      if (mounted.current) setSaveError('failed')
    } finally {
      if (mounted.current) setSaving(false)
    }
  }

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center" role="status" aria-live="polite">
        <span className="text-sm text-muted-foreground">…</span>
      </div>
    )
  }

  if (loadError) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
        <p className="text-sm text-muted-foreground">{copy.editLoadError}</p>
        <button
          type="button"
          onClick={() => void load()}
          className="inline-flex min-h-11 items-center rounded-lg bg-secondary px-4 py-2 text-sm"
        >
          {copy.retry}
        </button>
      </div>
    )
  }

  return (
    <div className="flex h-full flex-col bg-card text-card-foreground">
      <ComposeHeader
        leading={<ComposeHeaderTextButton onClick={() => router.back()}>{copy.cancel}</ComposeHeaderTextButton>}
        title={copy.editTitle}
        trailing={
          <div className="pr-2">
            <ComposePrimaryButton onClick={() => void handleSave()} disabled={!publishable || saving}>
              {saving ? copy.savingChanges : copy.saveChanges}
            </ComposePrimaryButton>
          </div>
        }
      />

      <div className="min-h-0 flex-1 overflow-y-auto">
        <ComposeEditor
          locale={locale}
          sourceText={text}
          onChangeText={setText}
          backgroundKey={backgroundKey}
          imagePreviewUrl={previewUrl}
          imageDimensions={dimensions}
          onPickImage={handlePickImage}
          onCropPhoto={openCrop}
          onChangeBackground={handleChangeBackground}
          author={author}
          publishedAt={publishedAt}
          keptPhotos={otherPhotos}
        />
        {text.length > MAX_POST_LENGTH || (!text.trim() && !hasImage) ? (
          <p role="status" className="px-4 pb-3 text-[13px] text-foreground/55">
            {copy.emptyBlocked}
          </p>
        ) : null}
        {saveError === 'conflict' ? (
          <div role="alert" className="flex items-center gap-2 px-4 pb-4 text-[13px] text-destructive">
            <span className="flex-1">{gapCopy.editConflict}</span>
            <button
              type="button"
              onClick={() => void load()}
              className="inline-flex min-h-9 items-center rounded-lg bg-secondary px-3 py-1.5 text-xs text-secondary-foreground"
            >
              {gapCopy.editReload}
            </button>
          </div>
        ) : saveError === 'restricted' ? (
          <p role="alert" className="px-4 pb-4 text-[13px] text-destructive">
            {moderationCopy(locale).accountRestricted}
          </p>
        ) : saveError === 'failed' ? (
          <p role="alert" className="px-4 pb-4 text-[13px] text-destructive">
            {gapCopy.editSaveFailed}
          </p>
        ) : null}
      </div>
      {cropScreen}
    </div>
  )
}
