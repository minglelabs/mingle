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

type RoomIds = { roomId: string | null; oldLoungeId: string | null };

const CACHE_MS = 60_000;
let cache: { value: RoomIds; at: number } | null = null;

/** Read again from the database next time (a room was made or closed). */
export function forgetRoyceRoomIds() {
  cache = null;
}

export async function readRoyceRoomIds(now: number = Date.now()): Promise<RoomIds> {
  if (cache && now - cache.at < CACHE_MS) return cache.value;
  const rows = await prisma.adminSetting.findMany({
    where: { key: { in: [ROYCE_ROOM_SETTING_KEY, OLD_LOUNGE_SETTING_KEY] } },
    select: { key: true, value: true },
  });
  const idOf = (key: string) => {
    const value = rows.find((row) => row.key === key)?.value;
    return typeof value === "string" && value ? value : null;
  };
  const value = { roomId: idOf(ROYCE_ROOM_SETTING_KEY), oldLoungeId: idOf(OLD_LOUNGE_SETTING_KEY) };
  cache = { value, at: now };
  return value;
}
