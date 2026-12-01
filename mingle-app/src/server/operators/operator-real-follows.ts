import { prisma } from '@/lib/prisma'
import { notifyNewFollower } from '@/server/follows/follow-notification'
import { TEAM_USER_IDS } from './team-follows'

/**
 * Operator accounts now and then follow real members too (owner, 2026-12-02:
 * operators only ever followed each other, a closed circle anyone comparing
 * follow lists could spot). About once every two hours one live operator account
 * follows one recently active member, the way a real person would, and the
 * member gets the usual follow notification. A member gets at most
 * MAX_OPERATOR_FOLLOWERS of these, at least MIN_DAYS_BETWEEN apart, and never
 * from an account either side has blocked. A follower from another country is
 * preferred, since people come to HashChat to meet other countries.
 */
type Random = () => number

/**
 * The scheduler ticks every minute; about this share of ticks makes one follow
 * (~1 every 2 hours, ~12 a day). Sized to the member base (owner, 2026-12-02:
 * ~12 members active in 3 days, so ~4 an hour would follow them all at once).
 */
export const REAL_FOLLOW_CHANCE_PER_RUN = 1 / 120
/** A new member is left alone this long after signing up. */
export const MIN_MEMBER_AGE_HOURS = 6
export const MAX_OPERATOR_FOLLOWERS = 3
export const MIN_DAYS_BETWEEN = 3
const ACTIVE_WITHIN_DAYS = 3
const CANDIDATE_MEMBERS = 200
const DAY_MS = 24 * 60 * 60 * 1000

export type RealFollowMember = { id: string; nationalityCountry: string | null; operatorFollowers: number; lastOperatorFollowAt: Date | null }
export type RealFollowOperator = { id: string; nationalityCountry: string | null }

/** Members that may get an operator follow now. */
export function eligibleMembers(members: readonly RealFollowMember[], now: Date): RealFollowMember[] {
  return members.filter((member) =>
    member.operatorFollowers < MAX_OPERATOR_FOLLOWERS
    && (!member.lastOperatorFollowAt || now.getTime() - member.lastOperatorFollowAt.getTime() >= MIN_DAYS_BETWEEN * DAY_MS))
}

/** An operator for `member`, from another country when there is one. */
export function pickFollower(member: RealFollowMember, operators: readonly RealFollowOperator[], excluded: ReadonlySet<string>, random: Random): RealFollowOperator | null {
  const open = operators.filter((op) => !excluded.has(op.id))
  const foreign = open.filter((op) => op.nationalityCountry && op.nationalityCountry !== member.nationalityCountry)
  const pool = foreign.length ? foreign : open
  return pool.length ? pool[Math.floor(random() * pool.length)] : null
}

/** Maybe makes one operator → member follow. Returns true when it did. */
export async function followRealMembersByOperators(now: Date = new Date(), random: Random = Math.random): Promise<boolean> {
  if (random() >= REAL_FOLLOW_CHANCE_PER_RUN) return false
  const recent = await prisma.user.findMany({
    where: {
      isOperator: false, isOfficial: false, isDeleted: false, isActive: true, bannedAt: null, mergedIntoUserId: null,
      image: { not: null },
      lastSeenAt: { gte: new Date(now.getTime() - ACTIVE_WITHIN_DAYS * DAY_MS) },
      createdAt: { lte: new Date(now.getTime() - MIN_MEMBER_AGE_HOURS * 60 * 60 * 1000) },
    },
    select: { id: true, nationalityCountry: true, inAppNotificationsEnabled: true },
    orderBy: { lastSeenAt: 'desc' },
    take: CANDIDATE_MEMBERS,
  })
  if (recent.length === 0) return false
  const operatorFollows = await prisma.userFollow.findMany({
    where: { followingId: { in: recent.map((member) => member.id) }, follower: { isOperator: true, id: { notIn: TEAM_USER_IDS } } },
    select: { followingId: true, createdAt: true },
  })
  const members: RealFollowMember[] = recent.map((member) => {
    const mine = operatorFollows.filter((follow) => follow.followingId === member.id)
    const last = mine.reduce<Date | null>((latest, follow) => (!latest || follow.createdAt > latest ? follow.createdAt : latest), null)
    return { id: member.id, nationalityCountry: member.nationalityCountry, operatorFollowers: mine.length, lastOperatorFollowAt: last }
  })
  const eligible = eligibleMembers(members, now)
  if (eligible.length === 0) return false
  const member = eligible[Math.floor(random() * eligible.length)]

  const [operators, following, blocks] = await Promise.all([
    prisma.user.findMany({
      where: { isOperator: true, isDeleted: false, isActive: true, id: { notIn: TEAM_USER_IDS }, operatorAccount: { reviewState: 'approved', personaCountry: { not: null } } },
      select: { id: true, nationalityCountry: true },
    }),
    prisma.userFollow.findMany({ where: { followingId: member.id }, select: { followerId: true } }),
    prisma.userBlock.findMany({ where: { OR: [{ blockerId: member.id }, { blockedId: member.id }] }, select: { blockerId: true, blockedId: true } }),
  ])
  const excluded = new Set<string>([
    ...following.map((row) => row.followerId),
    ...blocks.flatMap((row) => [row.blockerId, row.blockedId]),
  ])
  const follower = pickFollower(member, operators, excluded, random)
  if (!follower) return false

  const created = await prisma.userFollow.createMany({ data: [{ followerId: follower.id, followingId: member.id, createdAt: now }], skipDuplicates: true })
  if (created.count === 0) return false
  const notificationsEnabled = recent.find((row) => row.id === member.id)?.inAppNotificationsEnabled !== false
  await notifyNewFollower({ followerId: follower.id, followingId: member.id, notificationsEnabled })
  return true
}
