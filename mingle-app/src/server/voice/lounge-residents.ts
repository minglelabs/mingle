import { prisma } from "@/lib/prisma";
import type { VoiceCallView } from "@/server/voice/voice-calls";

/**
 * People who are always in the lounge (owner, 2026-12-08): one of a few
 * operator accounts listens in its voice talk at all hours, so the lounge
 * never looks empty (residentOnShift picks which). They are not in the call itself (no phone, no seat, never on the
 * stage): they are shown as listeners wherever the lounge's people are shown
 * and counted. Their ids are kept in `app_admin_settings` under this key, as
 * a JSON array; an account deleted or switched off drops out by itself.
 */
export const VOICE_LOUNGE_RESIDENTS_SETTING_KEY = "voice_lounge_resident_user_ids";
/** The lounge's id (server/voice-lounge.ts keeps it; read here without importing it, which imports app-conversations). */
const VOICE_LOUNGE_ID_SETTING_KEY = "voice_lounge_conversation_id";

export type LoungeResident = { userId: string; name: string | null; image: string | null };
type Residents = { loungeId: string | null; residents: LoungeResident[] };

const CACHE_MS = 60_000;
let cache: { value: Residents; at: number } | null = null;

export function resetLoungeResidentsCacheForTests() {
  cache = null;
}

/**
 * Owner, 2026-12-09: not all of them at once (five people listening in a
 * lounge nobody talks in looked fake). One of them is in at a time, a random
 * one that changes every 40 minutes; every server picks the same one.
 */
const SHIFT_MS = 40 * 60_000;

export function residentOnShift<T>(pool: T[], now: number): T[] {
  if (pool.length <= 1) return pool;
  let hash = Math.imul(Math.floor(now / SHIFT_MS), 2654435761) >>> 0;
  hash = Math.imul(hash ^ (hash >>> 16), 2246822507) >>> 0;
  hash = (hash ^ (hash >>> 13)) >>> 0;
  return [pool[hash % pool.length]];
}

export async function readLoungeResidents(now: number = Date.now()): Promise<Residents> {
  if (!cache || now - cache.at >= CACHE_MS) {
    const value = await loadResidents().catch((error) => {
      console.warn("[voice-lounge] residents_read_failed", error instanceof Error ? error.name : "unknown");
      return { loungeId: null, residents: [] } satisfies Residents;
    });
    cache = { value, at: now };
  }
  return { loungeId: cache.value.loungeId, residents: residentOnShift(cache.value.residents, now) };
}

async function loadResidents(): Promise<Residents> {
  const rows = await prisma.adminSetting.findMany({
    where: { key: { in: [VOICE_LOUNGE_ID_SETTING_KEY, VOICE_LOUNGE_RESIDENTS_SETTING_KEY] } },
    select: { key: true, value: true },
  });
  const loungeValue = rows.find((row) => row.key === VOICE_LOUNGE_ID_SETTING_KEY)?.value;
  const loungeId = typeof loungeValue === "string" && loungeValue ? loungeValue : null;
  const idsValue = rows.find((row) => row.key === VOICE_LOUNGE_RESIDENTS_SETTING_KEY)?.value;
  const ids = Array.isArray(idsValue) ? [...new Set(idsValue.filter((id): id is string => typeof id === "string" && id.length > 0))] : [];
  if (!loungeId || ids.length === 0) return { loungeId, residents: [] };
  const users = await prisma.user.findMany({
    where: { id: { in: ids }, isDeleted: false, isActive: true },
    select: { id: true, name: true, image: true },
  });
  const byId = new Map(users.map((user) => [user.id, user]));
  const residents = ids.flatMap((id) => {
    const user = byId.get(id);
    return user ? [{ userId: id, name: user.name ?? null, image: user.image ?? null }] : [];
  });
  return { loungeId, residents };
}

/** The residents of this room who are not already among `presentUserIds` (none for any room but the lounge). */
export async function loungeResidentsBesides(channelId: string, presentUserIds: Iterable<string>): Promise<LoungeResident[]> {
  const { loungeId, residents } = await readLoungeResidents();
  if (!loungeId || loungeId !== channelId) return [];
  const present = new Set(presentUserIds);
  return residents.filter((resident) => !present.has(resident.userId));
}

/** The lounge's call as its people see it: the residents listening along with whoever is in it. */
export async function withLoungeResidents<T extends VoiceCallView>(call: T, channelId: string): Promise<T> {
  const extra = await loungeResidentsBesides(channelId, call.participants.map((participant) => participant.userId));
  if (extra.length === 0) return call;
  return {
    ...call,
    participants: [
      ...call.participants,
      ...extra.map((resident) => ({
        userId: resident.userId,
        name: resident.name,
        image: resident.image,
        country: "KR",
        interpretOn: false,
        speechLanguage: "ko",
        joinedAt: call.startedAt,
        role: "listener" as const,
        handRaised: false,
      })),
    ],
  };
}
