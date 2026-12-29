import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3'

export function readConversationImageStorageConfig(env: Readonly<Record<string, string | undefined>> = process.env) {
  const read = (name: string) => (env[`CLOUDFLARE_R2_${name}`]?.trim() || env[`R2_${name}`]?.trim() || '')
  const conversationAccessKeyId = env.CLOUDFLARE_R2_CONVERSATION_ACCESS_KEY_ID?.trim()
    || env.R2_CONVERSATION_ACCESS_KEY_ID?.trim() || ''
  const conversationSecretAccessKey = env.CLOUDFLARE_R2_CONVERSATION_SECRET_ACCESS_KEY?.trim()
    || env.R2_CONVERSATION_SECRET_ACCESS_KEY?.trim() || ''
  // Never combine one private credential with one profile credential: that
  // creates a credential pair that is almost certainly invalid and obscures a
  // deployment typo. Fall back to the existing pair only when both are absent.
  if (Boolean(conversationAccessKeyId) !== Boolean(conversationSecretAccessKey)) return null
  const accountId = read('ACCOUNT_ID')
  // Conversation images may use a token scoped only to the private bucket.
  // Keep the profile credentials as a backwards-compatible fallback for
  // deployments that grant one token access to both buckets.
  const accessKeyId = conversationAccessKeyId || read('ACCESS_KEY_ID')
  const secretAccessKey = conversationSecretAccessKey || read('SECRET_ACCESS_KEY')
  const bucketName = read('CONVERSATION_BUCKET_NAME')
  // Never fall back to the public profile bucket, including on reads or deletes.
  const publicBuckets = [env.CLOUDFLARE_R2_BUCKET_NAME, env.R2_BUCKET_NAME].map(value => value?.trim()).filter(Boolean)
  if (!accountId || !accessKeyId || !secretAccessKey || !bucketName || publicBuckets.includes(bucketName)) return null
  return { accountId, accessKeyId, secretAccessKey, bucketName }
}

// Kept open between photos. Each photo used to open a connection of its own to
// the store and close it again: three trips over the network before the first
// byte, and up to a second more for each lost packet (2026-12-29).
let kept: { key: string; client: S3Client } | null = null

/** The private bucket and an open client for it. Do not destroy the client. */
export function privateImageStorage(): { client: S3Client; bucket: string } {
  const config = readConversationImageStorageConfig()
  if (!config) throw new Error('image_storage_not_configured')
  const key = [config.accountId, config.accessKeyId, config.secretAccessKey].join('\u0000')
  if (kept?.key !== key) {
    kept = { key, client: new S3Client({ region: 'auto', endpoint: `https://${config.accountId}.r2.cloudflarestorage.com`, credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey } }) }
  }
  return { client: kept.client, bucket: config.bucketName }
}

// Message clients receive only a membership-checked app URL, never an R2 URL/key.
export async function putConversationImage(key: string, body: Uint8Array, contentType = 'image/jpeg') {
  const { client, bucket } = privateImageStorage()
  await client.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: body, ContentType: contentType, CacheControl: 'private, no-store' }), { abortSignal: AbortSignal.timeout(20_000) })
}
export async function getConversationImage(key: string): Promise<Uint8Array> {
  const { client, bucket } = privateImageStorage()
  const result = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }), { abortSignal: AbortSignal.timeout(20_000) })
  if (!result.Body) throw new Error('image_not_found')
  return await result.Body.transformToByteArray()
}
export async function deleteConversationImage(key: string) {
  const { client, bucket } = privateImageStorage()
  await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }), { abortSignal: AbortSignal.timeout(10_000) })
}
