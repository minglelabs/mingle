import { prisma } from "@/lib/prisma";

/** `app_admin_settings`: the id of @royce's always-open voice room (server/voice/royce-room.ts). */
export const ROYCE_ROOM_SETTING_KEY = "royce_voice_room_conversation_id";
/**
 * The lounge it replaced (owner, 2026-12-25: "이거 없애고"): everyone who ever came
 * in stayed a member, 27 of them, and operator accounts were shown sitting in it.
 * Both settings go once the lounge is closed.
 */
export const OLD_LOUNGE_SETTING_KEY = "voice_lounge_conversation_id";
export const OLD_LOUNGE_RESIDENTS_SETTING_KEY = "voice_lounge_resident_user_ids";

/** When the room was last emptied, in ms (server/voice/royce-room-reset.ts). */
export const ROYCE_ROOM_CLEARED_AT_SETTING_KEY = "royce_voice_room_cleared_at";

type RoomIds = { roomId: string | null; oldLoungeId: string | null; clearedAtMs: number | null };

const CACHE_MS = 60_000;
// On `globalThis`: the daily reset runs from the instrumentation hook, which loads
// its own copy of this module, and the routes have to see a reset at once.
const CACHE_KEY = Symbol.for("mingle.royceRoomIds.v1");
const holder = globalThis as typeof globalThis & { [CACHE_KEY]?: { value: RoomIds; at: number } | null };

/** Read again from the database next time (a room was made or closed). */
export function forgetRoyceRoomIds() {
  holder[CACHE_KEY] = null;
}

export async function readRoyceRoomIds(now: number = Date.now()): Promise<RoomIds> {
  const cache = holder[CACHE_KEY];
  if (cache && now - cache.at < CACHE_MS) return cache.value;
  const rows = await prisma.adminSetting.findMany({
    where: { key: { in: [ROYCE_ROOM_SETTING_KEY, OLD_LOUNGE_SETTING_KEY, ROYCE_ROOM_CLEARED_AT_SETTING_KEY] } },
    select: { key: true, value: true },
  });
  const idOf = (key: string) => {
    const value = rows.find((row) => row.key === key)?.value;
    return typeof value === "string" && value ? value : null;
  };
  const clearedAt = rows.find((row) => row.key === ROYCE_ROOM_CLEARED_AT_SETTING_KEY)?.value;
  const value = {
    roomId: idOf(ROYCE_ROOM_SETTING_KEY),
    oldLoungeId: idOf(OLD_LOUNGE_SETTING_KEY),
    clearedAtMs: typeof clearedAt === "number" && clearedAt > 0 ? clearedAt : null,
  };
  holder[CACHE_KEY] = { value, at: now };
  return value;
}

/** From when on this room's history is read, when it is Royce's; null for every other room. */
export async function readRoomClearedAtMs(conversationId: string): Promise<number | null> {
  const { roomId, clearedAtMs } = await readRoyceRoomIds();
  return roomId === conversationId ? clearedAtMs : null;
}
