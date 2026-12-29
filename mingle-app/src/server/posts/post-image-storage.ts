/**
 * Post image storage.
 *
 * Reuses the same private R2 bucket and sharp pipeline as conversation images.
 * Object keys are namespaced under `post-images/` to keep them separate.
 */

import { privateImageStorage } from '@/server/conversation-image-storage'
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3'
import { createKeptPhotos } from './kept-photos'

export const POST_IMAGE_MAX_BYTES = 10 * 1024 * 1024 // 10 MB

/** The photos asked for last: the top of the feed is the same few dozen for everybody. */
const KEPT_BYTES = 96 * 1024 * 1024
const keptPhotos = createKeptPhotos(KEPT_BYTES)

export async function putPostImage(key: string, body: Uint8Array): Promise<void> {
  const { client, bucket } = privateImageStorage()
  await client.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: body,
      ContentType: 'image/jpeg',
      CacheControl: 'private, no-store',
    }),
    { abortSignal: AbortSignal.timeout(20_000) },
  )
  keptPhotos.forget(key)
}

export async function getPostImage(key: string): Promise<Uint8Array> {
  return keptPhotos.get(key, async () => {
    const { client, bucket } = privateImageStorage()
    const result = await client.send(
      new GetObjectCommand({ Bucket: bucket, Key: key }),
      { abortSignal: AbortSignal.timeout(20_000) },
    )
    if (!result.Body) throw new Error('image_not_found')
    return result.Body.transformToByteArray()
  })
}

export async function deletePostImage(key: string): Promise<void> {
  keptPhotos.forget(key)
  const { client, bucket } = privateImageStorage()
  await client.send(
    new DeleteObjectCommand({ Bucket: bucket, Key: key }),
    { abortSignal: AbortSignal.timeout(10_000) },
  )
}
