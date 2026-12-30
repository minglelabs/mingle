import { prisma } from "@/lib/prisma";
import type { MessageSearchHit } from "@/lib/message-search";

/** Results in one answer, newest first. */
export const MESSAGE_SEARCH_LIMIT = 100;
/** How many of the room's latest messages are read. The database is small: a search stays inside its room, and ends. */
const MESSAGE_SEARCH_DEPTH = 20_000;

type HitRow = { id: string; client_message_id: string | null; user_id: string | null; created_at: Date; language: string; text: string };

/**
 * The messages of one room whose original or translation has `query` in it, as
 * typed (capital letters aside). Read through the room's own index, message by
 * message: never a read of the whole table. Left out are unsent messages and
 * voice talk lines this person may not read. Null when they are not in the room.
 */
export async function searchRoomMessages(args: { conversationId: string; userId: string; query: string }): Promise<MessageSearchHit[] | null> {
  const room = await prisma.appConversationChannel.findFirst({
    where: {
      id: args.conversationId,
      OR: [{ isDeleted: false }, { isDeleted: null }],
      members: { some: { userId: args.userId, leftAt: null } },
    },
    select: { sessionKey: true },
  });
  if (!room) return null;

  const viewer = JSON.stringify([args.userId]);
  const [, rows] = await prisma.$transaction([
    prisma.$executeRaw`SET LOCAL statement_timeout = '6s'`,
    prisma.$queryRaw<HitRow[]>`
      SELECT m.id, m.client_message_id, m.user_id, m.created_at, hit.language, hit.text
      FROM (
        SELECT id, client_message_id, user_id, created_at
        FROM app.app_messages
        WHERE session_key = ${room.sessionKey}
          AND is_deleted IS NOT TRUE
          AND (metadata->'voiceCaption' IS NULL OR metadata->'voiceCaption' = 'null'::jsonb OR metadata->'voiceCaption'->'viewers' @> ${viewer}::jsonb)
        ORDER BY created_at DESC, id DESC
        LIMIT ${MESSAGE_SEARCH_DEPTH}
      ) m
      CROSS JOIN LATERAL (
        SELECT c.language, c.text
        FROM app.app_message_contents c
        WHERE c.message_id = m.id
          AND c.is_deleted IS NOT TRUE
          AND c.content_type IN ('SOURCE', 'TRANSLATION_FINAL')
          AND position(lower(${args.query}::text) in lower(c.text)) > 0
        ORDER BY (c.content_type = 'SOURCE') DESC, c.created_at
        LIMIT 1
      ) hit
      ORDER BY m.created_at DESC, m.id DESC
      LIMIT ${MESSAGE_SEARCH_LIMIT}`,
  ]);

  const speakerIds = [...new Set(rows.flatMap((row) => (row.user_id ? [row.user_id] : [])))];
  const speakers = speakerIds.length > 0
    ? await prisma.user.findMany({ where: { id: { in: speakerIds } }, select: { id: true, name: true, handle: true } })
    : [];
  const nameById = new Map(speakers.map((person) => [person.id, person.name?.trim() || person.handle?.trim() || null]));

  return rows.map((row) => ({
    id: row.client_message_id?.trim() || `db-${row.id}`,
    sentAtMs: row.created_at.getTime(),
    speakerUserId: row.user_id,
    speakerName: row.user_id ? nameById.get(row.user_id) ?? null : null,
    text: row.text,
    language: row.language,
  }));
}
