import { createOpenRoom, deleteConversationChannel, listOpenRooms, retireConversationChannel } from '@/lib/app-conversations'
import { resolveNationalityCountry } from '@/lib/nationality'
import type { OpenRoomCard, OpenRoomPerson } from '@/lib/open-room'
import { prisma } from '@/lib/prisma'
import { ROYCE_ROOM_TITLE } from '@/lib/royce-room-title'
import { ROYCE_USER_ID } from '@/lib/signup-welcome-onboarding'
import {
  forgetRoyceRoomIds,
  OLD_LOUNGE_RESIDENTS_SETTING_KEY,
  OLD_LOUNGE_SETTING_KEY,
  readRoyceRoomIds,
  ROYCE_ROOM_SETTING_KEY,
} from '@/server/voice/royce-room-id'
import type { VoiceCallView } from '@/server/voice/voice-calls'

/**
 * @royce's own voice room (owner, 2026-12-25: "나 혼자 계속 들어가 있는 방"): an
 * ordinary voice room Royce made, first on the voice tab, that stays open with
 * Royce alone in it. Everybody else is in it only while in its voice talk, like
 * in every voice room (server/voice/voice-room-leave.ts); Royce is shown in it
 * always, and coming in rings that phone (server/voice/royce-room-ring.ts).
 *
 * Its id is kept in `app_admin_settings`; a room that was deleted or closed is
 * replaced by a new one on the next read.
 */

/** The host of this room's voice talk when the room is Royce's, else null (the room's own host applies). */
export async function resolveRoyceRoomHost(conversationId: string): Promise<string | null> {
  const { roomId } = await readRoyceRoomIds().catch(() => ({ roomId: null }))
  return roomId === conversationId ? ROYCE_USER_ID : null
}

type RoyceProfile = OpenRoomPerson & { languages: string[] }
let royceCache: { value: RoyceProfile | null; at: number } | null = null

/** Royce as others see them, or null when this server's database has no such account. */
async function readRoyce(now: number = Date.now()): Promise<RoyceProfile | null> {
  if (royceCache && now - royceCache.at < 60_000) return royceCache.value
  const user = await prisma.user.findFirst({
    where: { id: ROYCE_USER_ID, isDeleted: false },
    select: { name: true, image: true, nationalityCountry: true, primaryLanguages: true },
  })
  const value = user
    ? {
      userId: ROYCE_USER_ID,
      name: user.name ?? null,
      image: user.image ?? null,
      country: resolveNationalityCountry(user.nationalityCountry, user.primaryLanguages),
      languages: user.primaryLanguages.slice(0, 5),
    }
    : null
  royceCache = { value, at: now }
  return value
}

export function resetRoyceRoomForTests() {
  royceCache = null
  forgetRoyceRoomIds()
}

/**
 * The room's call as the people in it see it: Royce has the host's seat, also
 * while the phone is still ringing (`away`: in no call yet, so the seat shows no
 * open microphone). Royce's own phone is told who is really in the call.
 */
export async function withRoyceInCall<T extends VoiceCallView>(call: T, viewerUserId: string): Promise<T> {
  if (viewerUserId === ROYCE_USER_ID || call.participants.some((participant) => participant.userId === ROYCE_USER_ID)) return call
  const royce = await readRoyce()
  if (!royce) return call
  return {
    ...call,
    participants: [
      {
        userId: royce.userId,
        name: royce.name,
        image: royce.image,
        country: royce.country ?? null,
        interpretOn: false,
        speechLanguage: royce.languages[0] ?? null,
        joinedAt: call.startedAt,
        role: 'speaker' as const,
        handRaised: false,
        away: true,
      },
      ...call.participants,
    ],
  }
}

/** Royce never stops being a member of the room (the ringing push opens it). */
async function keepRoyceInRoom(channelId: string): Promise<void> {
  await prisma.appConversationChannelMember.upsert({
    where: { channelId_userId: { channelId, userId: ROYCE_USER_ID } },
    create: { channelId, userId: ROYCE_USER_ID, role: 'owner' },
    update: { leftAt: null },
  })
}

async function roomCard(id: string, royce: RoyceProfile, viewerUserId: string | null): Promise<OpenRoomCard | null> {
  const [card] = await listOpenRooms(viewerUserId, { ids: [id] })
  if (!card) return null
  if (!card.members.some((member) => member.userId === ROYCE_USER_ID)) await keepRoyceInRoom(id)
  const others = (await peopleInTalk(id)).filter((person) => person.userId !== ROYCE_USER_ID)
  const owner: OpenRoomPerson = { userId: royce.userId, name: royce.name, image: royce.image, country: royce.country }
  const members = [owner, ...others]
  return {
    ...card,
    owner,
    languages: royce.languages.length ? royce.languages : card.languages,
    members: members.slice(0, 5),
    memberCount: members.length,
    voiceCallParticipantCount: members.length,
    // As in every voice room, the viewer is "in it" only while in its talk.
    isMember: !!viewerUserId && others.some((person) => person.userId === viewerUserId),
  }
}

async function peopleInTalk(channelId: string): Promise<OpenRoomPerson[]> {
  const call = await prisma.appVoiceCall.findFirst({
    where: { channelId, status: 'live' },
    orderBy: { startedAt: 'desc' },
    select: {
      participants: {
        where: { leftAt: null },
        orderBy: { joinedAt: 'asc' },
        select: { userId: true, user: { select: { name: true, image: true, nationalityCountry: true, primaryLanguages: true } } },
      },
    },
  })
  return (call?.participants ?? []).map((participant) => ({
    userId: participant.userId,
    name: participant.user?.name ?? null,
    image: participant.user?.image ?? null,
    country: participant.user ? resolveNationalityCountry(participant.user.nationalityCountry, participant.user.primaryLanguages) : null,
  }))
}

let creating: Promise<string | null> | null = null

async function createRoyceRoom(staleId: string | null): Promise<string | null> {
  const room = await createOpenRoom({ userId: ROYCE_USER_ID, locale: 'ko', title: ROYCE_ROOM_TITLE, voiceRoom: true })
  // Another server may have made one meanwhile: keep whichever is stored first.
  const stored = await prisma.$transaction(async (tx) => {
    const current = await tx.adminSetting.findUnique({ where: { key: ROYCE_ROOM_SETTING_KEY }, select: { value: true } })
    const currentId = typeof current?.value === 'string' ? current.value : null
    if (currentId && currentId !== staleId) return currentId
    await tx.adminSetting.upsert({
      where: { key: ROYCE_ROOM_SETTING_KEY },
      create: { key: ROYCE_ROOM_SETTING_KEY, value: room.id },
      update: { value: room.id },
    })
    return room.id
  })
  forgetRoyceRoomIds()
  if (stored !== room.id) await deleteConversationChannel({ conversationId: room.id, userId: ROYCE_USER_ID }).catch(() => undefined)
  return stored
}

/** Closes the old lounge, once nobody is talking in it. */
async function retireOldLounge(id: string): Promise<void> {
  const talking = await prisma.appVoiceCallParticipant.count({ where: { leftAt: null, call: { channelId: id, status: 'live' } } })
  if (talking > 0) return
  await retireConversationChannel(id)
  await prisma.adminSetting.deleteMany({ where: { key: { in: [OLD_LOUNGE_SETTING_KEY, OLD_LOUNGE_RESIDENTS_SETTING_KEY] } } })
  forgetRoyceRoomIds()
  console.log('[royce-room] old_lounge_closed', id)
}

/** The room as an open-room card for this viewer, made on first use. Null where there is no Royce. */
export async function getRoyceRoom(viewerUserId: string | null): Promise<OpenRoomCard | null> {
  const royce = await readRoyce()
  if (!royce) return null
  const { roomId, oldLoungeId } = await readRoyceRoomIds()
  if (oldLoungeId) {
    await retireOldLounge(oldLoungeId).catch((error) => console.error('[royce-room] old_lounge_close_failed', error instanceof Error ? error.name : 'unknown'))
  }
  if (roomId) {
    const card = await roomCard(roomId, royce, viewerUserId)
    if (card) return card
  }
  creating ??= createRoyceRoom(roomId).finally(() => {
    creating = null
  })
  const newId = await creating
  return newId ? roomCard(newId, royce, viewerUserId) : null
}
