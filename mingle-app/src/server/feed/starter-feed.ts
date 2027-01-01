import { prisma } from '@/lib/prisma'
import { wantedPeopleOf, type WantedPeople } from '@/server/wanted-people'
import { avoidConsecutiveAuthors, shuffleKey } from './feed-ranking'

/**
 * The posts staff chose to be seen first ("상위 노출"): one pool for Korean
 * readers and one for everyone else. The posts of a pool a reader has not seen
 * open their feed, in another random order on every refresh (owner, 2026-12-29;
 * before that the lists had a fixed order), those with the better score more
 * often first (owner, 2027-01-01, see top-post-weights.ts). A post the reader has seen goes back to its ordinary place. Stored as one row of
 * `app_admin_settings`; no row, no change.
 */
export const STARTER_FEED_SETTING_KEY = 'feed_starter'

export type StarterSegment = 'ko' | 'foreign'

export const STARTER_SEGMENTS: readonly StarterSegment[] = ['ko', 'foreign']

/** Posts chosen before the time was kept count from when the random order began. */
export const TOP_POSTS_ROTATION_START = '2026-12-29T12:00:00.000Z'

export type StarterFeed = Record<StarterSegment, string[]> & {
  /** When a post was chosen (ISO 8601), by post id: its results count from there. */
  addedAt?: Record<string, string>
}

function postIds(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string' && id.length > 0) : []
}

function parseStarterFeed(raw: unknown): StarterFeed | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const value = raw as Record<string, unknown>
  const addedAt = value.addedAt && typeof value.addedAt === 'object' && !Array.isArray(value.addedAt)
    ? Object.fromEntries(Object.entries(value.addedAt).filter((entry): entry is [string, string] => typeof entry[1] === 'string' && !Number.isNaN(Date.parse(entry[1]))))
    : {}
  return { ko: postIds(value.ko), foreign: postIds(value.foreign), addedAt }
}

export async function loadStarterFeed(): Promise<StarterFeed | null> {
  const row = await prisma.adminSetting.findUnique({ where: { key: STARTER_FEED_SETTING_KEY }, select: { value: true } })
  return parseStarterFeed(row?.value)
}

export async function saveStarterFeed(feed: StarterFeed): Promise<void> {
  await prisma.adminSetting.upsert({
    where: { key: STARTER_FEED_SETTING_KEY },
    create: { key: STARTER_FEED_SETTING_KEY, value: feed },
    update: { value: feed },
  })
}

/** The pools after `ids` are put into, or taken out of, the pools of `segments`. */
export function changeTopPosts(
  feed: StarterFeed | null,
  change: { postIds: readonly string[]; segments: readonly StarterSegment[]; action: 'add' | 'remove' },
  now: Date,
): StarterFeed {
  const next: StarterFeed = { ko: [...new Set(feed?.ko ?? [])], foreign: [...new Set(feed?.foreign ?? [])] }
  const before = new Set([...next.ko, ...next.foreign])
  for (const segment of change.segments) {
    const changed = new Set(change.postIds)
    next[segment] = change.action === 'remove'
      ? next[segment].filter((id) => !changed.has(id))
      : [...new Set([...next[segment], ...change.postIds])]
  }
  // A post out of both pools forgets its time: chosen again, it starts anew.
  const addedAt: Record<string, string> = {}
  for (const id of new Set([...next.ko, ...next.foreign])) {
    addedAt[id] = before.has(id) ? feed?.addedAt?.[id] ?? TOP_POSTS_ROTATION_START : now.toISOString()
  }
  return { ...next, addedAt }
}

/** Applies a change to the stored pools; two staff changes at once both count (the row is locked). */
export async function updateTopPosts(change: Parameters<typeof changeTopPosts>[1]): Promise<StarterFeed> {
  return prisma.$transaction(async (tx) => {
    await tx.adminSetting.createMany({ data: [{ key: STARTER_FEED_SETTING_KEY, value: { ko: [], foreign: [] } }], skipDuplicates: true })
    const rows = await tx.$queryRaw<Array<{ value: unknown }>>`
      SELECT "value" FROM "app"."app_admin_settings" WHERE "key" = ${STARTER_FEED_SETTING_KEY} FOR UPDATE`
    const next = changeTopPosts(parseStarterFeed(rows[0]?.value), change, new Date())
    await tx.adminSetting.update({ where: { key: STARTER_FEED_SETTING_KEY }, data: { value: next } })
    return next
  })
}

/** A member away longer than this rarely answers (measured 2026-12-29: 2 of 42 rooms, against 54 of 101). */
export const TOP_POST_AUTHOR_AWAY_DAYS = 3

export type TopPostAuthor = { isOperator: boolean; isOfficial: boolean; isActive: boolean; lastSeenAt: Date }

/**
 * Chosen posts come in two steps ("상위 노출" and "차상위 노출", owner,
 * 2026-12-29): first those whose author is there to answer (operator accounts
 * always are), then those of members who have been away or are leaving. Decided
 * from the last visit each time, so whoever comes back moves up by themselves.
 */
export function isSecondTierAuthor(author: TopPostAuthor, at: Date): boolean {
  if (author.isOperator || author.isOfficial) return false
  return !author.isActive || at.getTime() - author.lastSeenAt.getTime() > TOP_POST_AUTHOR_AWAY_DAYS * 86_400_000
}

/** Korean readers get the Korean list; a reader whose language is unknown gets the other one. */
export function starterSegmentFor(language: string | null | undefined): StarterSegment {
  return language?.toLowerCase().startsWith('ko') ? 'ko' : 'foreign'
}

/** The reader's segment from their primary language, and the people a new Korean member wants to meet. */
export async function feedReaderOf(userId: string, at: Date): Promise<{ segment: StarterSegment; wanted: WantedPeople | null }> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { primaryLanguages: true, interestLanguages: true, nationalityCountry: true, nationality: true, createdAt: true },
  })
  return { segment: starterSegmentFor(user?.primaryLanguages[0]), wanted: wantedPeopleOf(user, at) }
}

/** The posts in their order, without one author twice in a row where another post can go between. */
export function spaceAuthors(ids: readonly string[], authorOf: (id: string) => string, avoidFirst: string | null): string[] {
  return avoidConsecutiveAuthors(
    ids.map((id) => ({ id, authorId: authorOf(id), viewed: false, isFollowed: false, tier: 0, score: 0 })),
    avoidFirst,
  )
}

/**
 * Moves the chosen posts the reader has not seen to the front, shuffled by
 * `seed` (the snapshot, so paging inside it stays stable), a post of weight 4
 * coming first four times as often as one of weight 1 (the default), and without one
 * author twice in a row where another post can go between. The posts of
 * `secondTierAuthors` come after all the others. Posts the reader may
 * not see (missing from `ranked`) are skipped; everything else keeps its order.
 */
export function applyTopPosts(
  ranked: readonly string[],
  chosen: readonly string[],
  viewed: ReadonlySet<string>,
  options: { seed: string; authorById: ReadonlyMap<string, string>; avoidFirstAuthorId?: string | null; secondTierAuthors?: ReadonlySet<string>; weights?: ReadonlyMap<string, number> },
): string[] {
  const present = new Set(ranked)
  const front = [...new Set(chosen)]
    .filter((id) => present.has(id) && !viewed.has(id))
    // The smallest of these keys belongs to each post in proportion to its weight.
    .map((id) => ({ id, key: -Math.log(1 - shuffleKey(options.seed, id) / 2 ** 32) / (options.weights?.get(id) ?? 1) }))
    .sort((a, b) => a.key - b.key || (a.id < b.id ? -1 : 1))
  if (front.length === 0) return [...ranked]
  const authorOf = (id: string) => options.authorById.get(id) ?? id
  const isSecond = (id: string) => options.secondTierAuthors?.has(authorOf(id)) ?? false
  const space = (ids: string[], avoid: string | null) => spaceAuthors(ids, authorOf, avoid)
  const chosenIds = front.map(({ id }) => id)
  const first = space(chosenIds.filter((id) => !isSecond(id)), options.avoidFirstAuthorId ?? null)
  const second = space(chosenIds.filter(isSecond), first.length > 0 ? authorOf(first[first.length - 1]) : options.avoidFirstAuthorId ?? null)
  const spaced = [...first, ...second]
  const moved = new Set(spaced)
  return [...spaced, ...ranked.filter((id) => !moved.has(id))]
}
