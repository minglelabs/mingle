import { prisma } from '@/lib/prisma'
import { isReviewAccount } from '@/server/app-access'

/**
 * Before someone opens a first room with a person they have no room with yet
 * (from Home, Explore or a profile), the account needs a profile photo that
 * shows a face ('face_photo'). Not asked when everyone new in the room already
 * follows this account: they chose to hear from it.
 *
 * The verified number and the selfie check were asked of men here until
 * 2026-12-29 (owner: "남성 셀피 확인 필수요소에서 없애자. 한국인 남성 번호인증도
 * 필수에선 없애자"). Both are badges now, offered on My page.
 *
 * The face check runs on the phone (iOS Vision, ML Kit on Android); only
 * its result is stored (`User.imageFaceCheck`). A photo uploaded where no check
 * runs (a browser, an older app) is 'unchecked' and passes, so nobody is locked
 * out by the device they use. Operators, the official account and
 * store-review accounts skip it.
 * FIRST_MESSAGE_GATE=off turns the whole gate off.
 */
export type FirstMessageNeed = 'face_photo'

export type ImageFaceCheck = 'face' | 'no_face' | 'unchecked'

export function parseImageFaceCheck(value: unknown): ImageFaceCheck | null {
  return value === 'face' || value === 'no_face' || value === 'unchecked' ? value : null
}

export function isFirstMessageGateOn(env: NodeJS.ProcessEnv = process.env): boolean {
  return !['0', 'off', 'false'].includes((env.FIRST_MESSAGE_GATE ?? '').trim().toLowerCase())
}

export type FirstMessageGateUser = {
  isOperator: boolean
  isOfficial: boolean
  email: string | null
  phoneE164: string | null
  image: string | null
  imageFaceCheck: string | null
}

export function resolveFirstMessageNeeds(
  user: FirstMessageGateUser,
  options: {
    env?: NodeJS.ProcessEnv
    /** Everyone new in the room follows this account: no photo asked. */
    followedByTargets?: boolean
  } = {},
): FirstMessageNeed[] {
  const env = options.env ?? process.env
  if (!isFirstMessageGateOn(env)) return []
  if (user.isOperator || user.isOfficial || isReviewAccount(user, env)) return []
  if (options.followedByTargets) return []
  return !user.image?.trim() || parseImageFaceCheck(user.imageFaceCheck) === 'no_face' ? ['face_photo'] : []
}

/**
 * What the account still needs before putting these people in a room with it:
 * nothing when it already shares a room with every one of them (they are not
 * new), otherwise the same needs as a first message. Used by group starts and
 * by adding people to an existing room, so neither gets around the gate.
 */
export async function readFirstMessageNeedsForInvitees(userId: string, inviteeUserIds: readonly string[]): Promise<FirstMessageNeed[]> {
  if (!isFirstMessageGateOn() || inviteeUserIds.length === 0) return []
  const known = await prisma.appConversationChannelMember.findMany({
    where: { userId: { in: [...inviteeUserIds] }, channel: { members: { some: { userId } } } },
    select: { userId: true },
    distinct: ['userId'],
  })
  const knownIds = new Set(known.map((member) => member.userId))
  const newIds = [...new Set(inviteeUserIds)].filter((id) => !knownIds.has(id))
  if (newIds.length === 0) return []
  return readFirstMessageNeeds(userId, newIds)
}

/** Whether every one of these people follows this account. */
async function followedByAll(userId: string, targetUserIds: readonly string[]): Promise<boolean> {
  const ids = [...new Set(targetUserIds)].filter((id) => id && id !== userId)
  if (ids.length === 0) return false
  const count = await prisma.userFollow.count({ where: { followingId: userId, followerId: { in: ids } } })
  return count === ids.length
}

/** `targetUserIds`: the people new to this account in the room being opened. */
export async function readFirstMessageNeeds(userId: string, targetUserIds: readonly string[] = []): Promise<FirstMessageNeed[]> {
  if (!isFirstMessageGateOn()) return []
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      isOperator: true, isOfficial: true, email: true, phoneE164: true, image: true, imageFaceCheck: true,
    },
  })
  if (!user) return []
  const needs = resolveFirstMessageNeeds(user)
  if (needs.length === 0) return needs
  return resolveFirstMessageNeeds(user, { followedByTargets: await followedByAll(userId, targetUserIds) })
}
