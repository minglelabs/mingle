import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

/** People further back than this in one's messages are not looked up. */
export const RECENT_CONTACTS_LIMIT = 300;

/**
 * The people this member has a one-to-one chat with, the latest message first
 * (written by either). Group chats, open chats and voice rooms do not count:
 * a message there is to nobody in particular.
 */
export async function readRecentContactIds(userId: string): Promise<string[]> {
  const rows = await prisma.$queryRaw<{ userId: string }[]>(Prisma.sql`
    WITH mine AS (
      SELECT channel.id, channel.session_key
      FROM app.app_conversation_channel_members AS me
      JOIN app.app_conversation_channels AS channel ON channel.id = me.channel_id
      WHERE me.user_id = ${userId}
        AND channel.is_deleted IS NOT TRUE
        AND channel.is_voice_room IS NOT TRUE
        AND channel.is_public IS NOT TRUE
    ), pairs AS (
      SELECT mine.session_key, other.user_id
      FROM mine
      CROSS JOIN LATERAL (
        SELECT MIN(member.user_id) AS user_id
        FROM app.app_conversation_channel_members AS member
        WHERE member.channel_id = mine.id AND member.user_id <> ${userId}
        HAVING COUNT(*) = 1
      ) AS other
    )
    SELECT pairs.user_id AS "userId"
    FROM pairs
    CROSS JOIN LATERAL (
      SELECT message.created_at
      FROM app.app_messages AS message
      WHERE message.session_key = pairs.session_key AND message.is_deleted IS NOT TRUE
      ORDER BY message.created_at DESC
      LIMIT 1
    ) AS latest
    GROUP BY pairs.user_id
    ORDER BY MAX(latest.created_at) DESC
    LIMIT ${RECENT_CONTACTS_LIMIT}
  `);
  return rows.map((row) => row.userId);
}

/**
 * The order of the invite pickers (owner, 2026-12-31): whoever one wrote with
 * last comes first; then the people one follows, then the rest of the
 * followers, each in the order given (newest follow first).
 */
export function sortForInviting<T extends { id: string; isFollowing: boolean }>(users: readonly T[], recentIds: readonly string[]): T[] {
  const place = new Map(recentIds.map((id, index) => [id, index]));
  const rank = (user: T) => place.get(user.id) ?? recentIds.length + (user.isFollowing ? 0 : 1);
  return [...users].sort((a, b) => rank(a) - rank(b));
}
