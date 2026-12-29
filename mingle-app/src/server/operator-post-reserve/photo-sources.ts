import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'

/**
 * Post photos staff had drawn again from the photo the post had then
 * (현재 사진으로, owner 2026-12-29: "원본 레퍼런스와 중간 레퍼런스가 하나씩").
 * `key`: the new photo. `from`: the photo it was drawn from (the middle
 * reference). `referenceId`: the library photo that first one came from (the
 * original), null when it had none. Kept in an admin setting (no schema change).
 */
export type PhotoSource = { key: string; from: string; referenceId: string | null }

const SETTING_KEY = 'post_photo_sources'
/** Staff redraw one photo at a time; old entries fall off. */
const MAX_ENTRIES = 5000

function parse(value: unknown): PhotoSource[] {
  const items = value && typeof value === 'object' && !Array.isArray(value) ? (value as { photos?: unknown }).photos : null
  if (!Array.isArray(items)) return []
  return items.flatMap((item): PhotoSource[] => {
    const row = item && typeof item === 'object' ? item as Record<string, unknown> : null
    if (!row || typeof row.key !== 'string' || typeof row.from !== 'string') return []
    return [{ key: row.key, from: row.from, referenceId: typeof row.referenceId === 'string' ? row.referenceId : null }]
  })
}

export async function listPhotoSources(): Promise<PhotoSource[]> {
  const row = await prisma.adminSetting.findUnique({ where: { key: SETTING_KEY }, select: { value: true } })
  return parse(row?.value)
}

async function add(find: (photos: PhotoSource[]) => PhotoSource | null): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await tx.adminSetting.upsert({ where: { key: SETTING_KEY }, create: { key: SETTING_KEY, value: { photos: [] } }, update: {} })
    await tx.$queryRaw`SELECT key FROM app.app_admin_settings WHERE key = ${SETTING_KEY} FOR UPDATE`
    const row = await tx.adminSetting.findUnique({ where: { key: SETTING_KEY }, select: { value: true } })
    const photos = parse(row?.value)
    const added = find(photos)
    if (!added) return
    const next = [...photos.filter((photo) => photo.key !== added.key), added].slice(-MAX_ENTRIES)
    await tx.adminSetting.update({ where: { key: SETTING_KEY }, data: { value: { photos: next } as unknown as Prisma.InputJsonValue } })
  }, { maxWait: 15_000, timeout: 30_000 })
}

/** Records that `key` was drawn from the photo `from`. */
export async function markPhotoSource(source: PhotoSource): Promise<void> {
  await add(() => source)
}

/** A photo staff edited (pen, blur, stickers) under a new key keeps where it came from. */
export async function movePhotoSource(from: string, to: string): Promise<void> {
  if (!from || !to || from === to) return
  if (!(await listPhotoSources()).some((photo) => photo.key === from)) return
  await add((photos) => {
    const source = photos.find((photo) => photo.key === from)
    return source ? { ...source, key: to } : null
  })
}
