import { prisma } from "@/lib/prisma";
import type { ConversationSearchAnswer } from "@/lib/conversation-search";

/**
 * How many of a member's latest messages, over all of their rooms, are read in
 * one search. 98 of 100 active members have fewer than this in all (measured
 * 2026-12-31), so for them it is everything they ever wrote or got.
 */
export const CONVERSATION_SEARCH_DEPTH = 5_000;

type HitRow = { conversation_id: string; id: string; client_message_id: string | null; created_at: Date; text: string };

/** The search a member has running, and the number of their newest one: a small database reads for one at a time. */
const running = new Map<string, { newest: number; job: Promise<unknown> }>();

/**
 * Looks through all of one member's rooms: the newest message of each room with
 * `query` in its original or a translation, and the rooms with somebody whose
 * name or handle has it. It starts from the rooms the member is in and goes
 * through the indexes, never over the whole message table. Null when a newer
 * search of the same member took its place while it waited.
 */
export async function searchOwnRooms(args: { userId: string; query: string }): Promise<ConversationSearchAnswer | null> {
  const before = running.get(args.userId);
  const turn = (before?.newest ?? 0) + 1;
  const job = (async () => {
    if (before) {
      await before.job.catch(() => {});
      if (running.get(args.userId)?.newest !== turn) return null;
    }
    return read(args);
  })();
  running.set(args.userId, { newest: turn, job });
  try {
    return await job;
  } finally {
    if (running.get(args.userId)?.newest === turn) running.delete(args.userId);
  }
}

async function read({ userId, query }: { userId: string; query: string }): Promise<ConversationSearchAnswer> {
  const viewer = JSON.stringify([userId]);
  const [, people, rows] = await prisma.$transaction([
    prisma.$executeRaw`SET LOCAL statement_timeout = '6s'`,
    prisma.$queryRaw<{ id: string }[]>`
      WITH others AS MATERIALIZED (
        SELECT mine.channel_id, other.user_id
        FROM app.app_conversation_channel_members mine
        JOIN app.app_conversation_channel_members other ON other.channel_id = mine.channel_id AND other.left_at IS NULL
        WHERE mine.user_id = ${userId} AND mine.left_at IS NULL
        UNION
        -- Invited, but nobody has written yet.
        SELECT mine.channel_id, invited.user_id
        FROM app.app_conversation_channel_members mine
        JOIN app.app_conversation_channels c ON c.id = mine.channel_id
        CROSS JOIN LATERAL unnest(c.pending_invitee_user_ids) AS invited(user_id)
        WHERE mine.user_id = ${userId} AND mine.left_at IS NULL
      )
      SELECT DISTINCT others.channel_id AS id
      FROM others
      JOIN app.app_users person ON person.id = others.user_id
      WHERE others.user_id <> ${userId}
        AND (position(lower(${query}::text) in lower(coalesce(person.name, ''))) > 0 OR position(lower(${query}::text) in lower(coalesce(person.handle, ''))) > 0
          -- The name as written in a reader's language (앨리샤 for Alysia).
          OR EXISTS (SELECT 1 FROM app.app_user_name_transliterations t WHERE t.user_id = person.id AND t.source_name = btrim(person.name) AND position(lower(${query}::text) in lower(t.text)) > 0))`,
    prisma.$queryRaw<HitRow[]>`
      WITH rooms AS MATERIALIZED (
        SELECT c.id, c.session_key
        FROM app.app_conversation_channel_members mine
        JOIN app.app_conversation_channels c ON c.id = mine.channel_id
        WHERE mine.user_id = ${userId} AND mine.left_at IS NULL AND c.is_deleted IS NOT TRUE
      ), latest AS MATERIALIZED (
        SELECT rooms.id AS conversation_id, m.id, m.client_message_id, m.created_at
        FROM rooms
        CROSS JOIN LATERAL (
          SELECT id, client_message_id, created_at
          FROM app.app_messages
          WHERE session_key = rooms.session_key
            AND is_deleted IS NOT TRUE
            AND (metadata->'voiceCaption' IS NULL OR metadata->'voiceCaption' = 'null'::jsonb OR metadata->'voiceCaption'->'viewers' @> ${viewer}::jsonb)
          ORDER BY created_at DESC
          LIMIT ${CONVERSATION_SEARCH_DEPTH}
        ) m
        ORDER BY m.created_at DESC
        LIMIT ${CONVERSATION_SEARCH_DEPTH}
      )
      SELECT DISTINCT ON (latest.conversation_id) latest.conversation_id, latest.id, latest.client_message_id, latest.created_at, hit.text
      FROM latest
      CROSS JOIN LATERAL (
        SELECT c.text
        FROM app.app_message_contents c
        WHERE c.message_id = latest.id
          AND c.is_deleted IS NOT TRUE
          AND c.content_type IN ('SOURCE', 'TRANSLATION_FINAL')
          AND position(lower(${query}::text) in lower(c.text)) > 0
        ORDER BY (c.content_type = 'SOURCE') DESC, c.created_at
        LIMIT 1
      ) hit
      ORDER BY latest.conversation_id, latest.created_at DESC`,
  ]);

  return {
    people: people.map((row) => row.id),
    hits: rows
      .sort((a, b) => b.created_at.getTime() - a.created_at.getTime())
      .map((row) => ({
        conversationId: row.conversation_id,
        id: row.client_message_id?.trim() || `db-${row.id}`,
        sentAtMs: row.created_at.getTime(),
        text: row.text,
      })),
  };
}
