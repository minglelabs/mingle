import Anthropic from '@anthropic-ai/sdk'
import sharp from 'sharp'
import { prisma } from '@/lib/prisma'
import { OPERATOR_TEXT_MODEL } from '@/server/llm/generate-json'
import { getPostImage } from '@/server/posts/post-image-storage'

/**
 * What a post's photos show, in plain words, for the comment writer.
 *
 * The comment model only reads text. A post by an operator account carries the
 * plan its photo was drawn from; a real member's photo had nothing, so a
 * photo-only post reached the writer as an empty post ("Empty post?", staff,
 * 2026-12-10) and a donut photo got "what did you eat?". A vision model now
 * looks at the photos once per post and the answer is kept in memory.
 */

/** Photos looked at per post: the cover and the next two. */
export const MAX_DESCRIBED_PHOTOS = 3
const MAX_DESCRIPTION_CHARS = 900
const MAX_KEPT = 500
const CALL_TIMEOUT_MS = 30_000

export const DESCRIBE_INSTRUCTIONS = [
  'You are shown the photo or photos of one social media post. Say what they show so that someone who cannot see them could leave a fitting comment.',
  'Two or three short plain English sentences: the main subject first (the food or drink and whether the cup, plate or box is full, the place, the object, the animal, the activity), then the setting and mood, then anything a friend would remark on. Read out short text that is clearly visible.',
  'People: say how many, roughly what they are doing and wearing, and the overall impression. Never guess a name, identity, nationality, ethnicity or exact age.',
  'Only what is visible. No guesses about what happened before or after, no advice, no questions. With several photos, describe them together in order.',
  'Answer with the description only.',
].join('\n')

export type DescribePhotos = (photos: Buffer[]) => Promise<string | null>

const kept = new Map<string, string>()
const inFlight = new Map<string, Promise<string | null>>()

export function resetPostPhotoDescriptions(): void {
  kept.clear()
  inFlight.clear()
}

export function cleanPhotoDescription(text: string | null | undefined): string | null {
  const flat = (text ?? '').replace(/\s+/g, ' ').trim()
  if (!flat) return null
  return Array.from(flat).slice(0, MAX_DESCRIPTION_CHARS).join('')
}

async function describeWithClaude(photos: Buffer[]): Promise<string | null> {
  const apiKey = process.env.ANTHROPIC_API_KEY?.trim()
  if (!apiKey || !photos.length) return null
  const jpegs = await Promise.all(
    photos.map((bytes) => sharp(bytes).rotate().resize({ width: 768, height: 768, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 80 }).toBuffer()),
  )
  const client = new Anthropic({ apiKey, maxRetries: 1 })
  const message = await client.messages.create(
    {
      model: OPERATOR_TEXT_MODEL,
      max_tokens: 1000,
      system: DESCRIBE_INSTRUCTIONS,
      messages: [{
        role: 'user',
        content: [
          ...jpegs.map((jpeg) => ({ type: 'image' as const, source: { type: 'base64' as const, media_type: 'image/jpeg' as const, data: jpeg.toString('base64') } })),
          { type: 'text' as const, text: jpegs.length > 1 ? 'The photos of the post, in order.' : 'The photo of the post.' },
        ],
      }],
    },
    { timeout: CALL_TIMEOUT_MS },
  )
  if ((message.stop_reason as string) === 'refusal') return null
  return message.content.map((block) => (block.type === 'text' ? block.text : '')).join('')
}

/**
 * Describes the photos of a post (cover first). Null when the post has none or
 * the photos could not be read or described. Never throws.
 */
export async function describePostPhotos(
  post: { id: string; imageObjectKey: string | null },
  options: { describe?: DescribePhotos; load?: (key: string) => Promise<Uint8Array> } = {},
): Promise<string | null> {
  if (!post.imageObjectKey) return null
  const hit = kept.get(post.id)
  if (hit) return hit
  const running = inFlight.get(post.id)
  if (running) return running
  const made = (async () => {
    try {
      const extra = await prisma.postImage.findMany({
        where: { postId: post.id },
        orderBy: { position: 'asc' },
        take: MAX_DESCRIBED_PHOTOS,
        select: { imageObjectKey: true },
      })
      const keys = Array.from(new Set([post.imageObjectKey!, ...extra.map((row) => row.imageObjectKey)])).slice(0, MAX_DESCRIBED_PHOTOS)
      const loaded = await Promise.all(keys.map((key) => (options.load ?? getPostImage)(key).then((bytes) => Buffer.from(bytes), () => null)))
      const photos: Buffer[] = []
      for (const bytes of loaded) if (bytes) photos.push(bytes)
      if (!photos.length) return null
      const description = cleanPhotoDescription(await (options.describe ?? describeWithClaude)(photos))
      if (description) {
        kept.set(post.id, description)
        if (kept.size > MAX_KEPT) kept.delete(kept.keys().next().value as string)
      }
      return description
    } catch (error) {
      console.warn('[operator-comments] describe_photo_failed', { postId: post.id, error: error instanceof Error ? error.name : 'unknown' })
      return null
    } finally {
      inFlight.delete(post.id)
    }
  })()
  inFlight.set(post.id, made)
  return made
}
