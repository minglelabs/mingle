import type { AdminDashboardDateRange } from "@/lib/admin-dashboard-metrics";
import { prisma } from "@/lib/prisma";

/** Accounts shown on the dashboard's 신규 가입자 tab: the newest ones made in the range. */
export const ADMIN_NEW_USER_LIST_LIMIT = 200;

export type AdminNewUserRow = {
  id: string;
  handle: string;
  name: string | null;
  createdAt: string;
  lastSeenAt: string;
  gender: string | null;
  /** Full years from the birth date given at signup. */
  age: number | null;
  nationality: string | null;
  language: string | null;
  platform: string | null;
  appVersion: string | null;
  /** The signup survey answer (hellotalk, google_search, ...). */
  discoverySource: string | null;
  /** How an invite reached the app: link, install_referrer, code. */
  referralSource: string | null;
  /** From the install_source event: the store, plus source/medium/campaign and the search term in quotes when the referrer had them. */
  installStore: string | null;
  installUtm: string | null;
  phoneVerified: boolean;
  usageSec: number;
  messageCount: number;
  voiceSeconds: number;
  postCount: number;
  roomCount: number;
  /** Sent a message or did anything logged a day or more after signing up. */
  activeAfterDay: boolean;
  state: "active" | "withdrawn" | "deleted";
};

export type AdminNewUserList = { rows: AdminNewUserRow[]; truncated: boolean };

type RawRow = {
  id: string; handle: string; name: string | null; created_at: Date; last_seen_at: Date; gender: string | null;
  age: number | null; nationality: string | null; language: string | null; platform: string | null; app_version: string | null;
  discovery_source: string | null; referral_source: string | null; install_store: string | null; install_utm: string | null;
  phone_verified: boolean; usage_sec: number; message_count: bigint | number; voice_seconds: number | null;
  post_count: bigint | number; room_count: bigint | number; active_after_day: boolean; is_deleted: boolean; withdrawn: boolean;
};

/**
 * Read-only. Real accounts (no operators) made in the range, newest first, with
 * where they came from and how much they used the app. Every per-account count
 * goes through that account's own index (user_id / author_id), never a scan of
 * app_messages (owner, 2026-11-22: the small prod DB went down on one).
 */
export async function loadAdminNewUserList(range: AdminDashboardDateRange): Promise<AdminNewUserList> {
  const rows = await prisma.$queryRaw<RawRow[]>`
    WITH u AS (
      SELECT * FROM app.app_users
      WHERE NOT is_operator AND created_at >= ${range.rangeStart} AND created_at < ${range.rangeEnd}
      ORDER BY created_at DESC
      LIMIT ${ADMIN_NEW_USER_LIST_LIMIT + 1}
    )
    SELECT u.id, u.handle, u.name, u.created_at, u.last_seen_at, u.gender,
      CASE WHEN u.birth_date IS NULL THEN NULL ELSE extract(year FROM age(u.birth_date))::int END AS age,
      coalesce(u.nationality_country, u.nationality) AS nationality,
      u.language, u.latest_client_platform AS platform, u.latest_app_version AS app_version,
      u.discovery_source, u.referral_source,
      i.metadata->>'store' AS install_store,
      nullif(concat_ws(' ', nullif(concat_ws('/', i.metadata->>'source', i.metadata->>'medium', i.metadata->>'campaign'), ''),
        '"' || (i.metadata->>'term') || '"'), '') AS install_utm,
      u.phone_verified_at IS NOT NULL AS phone_verified,
      u.total_usage_sec AS usage_sec,
      (SELECT count(*) FROM app.app_messages m WHERE m.user_id = u.id) AS message_count,
      (SELECT sum(extract(epoch FROM coalesce(p.left_at, p.joined_at) - p.joined_at))::float8
         FROM app.app_voice_call_participants p WHERE p.user_id = u.id) AS voice_seconds,
      (SELECT count(*) FROM app.app_posts p WHERE p.author_id = u.id) AS post_count,
      (SELECT count(*) FROM app.app_conversation_channel_members c WHERE c.user_id = u.id) AS room_count,
      (EXISTS (SELECT 1 FROM app.app_messages m WHERE m.user_id = u.id AND m.created_at >= u.created_at + interval '1 day')
        OR EXISTS (SELECT 1 FROM app.app_event_logs e WHERE e.user_id = u.id AND e.created_at >= u.created_at + interval '1 day')) AS active_after_day,
      u.is_deleted, u.withdrawn_at IS NOT NULL AS withdrawn
    FROM u
    LEFT JOIN LATERAL (
      SELECT e.metadata FROM app.app_event_logs e
      WHERE e.user_id = u.id AND e.event_type = 'install_source'
      ORDER BY e.created_at LIMIT 1
    ) i ON true
    ORDER BY u.created_at DESC`;
  return {
    truncated: rows.length > ADMIN_NEW_USER_LIST_LIMIT,
    rows: rows.slice(0, ADMIN_NEW_USER_LIST_LIMIT).map(toNewUserRow),
  };
}

export function toNewUserRow(row: RawRow): AdminNewUserRow {
  return {
    id: row.id,
    handle: row.handle,
    name: row.name?.trim() || null,
    createdAt: row.created_at.toISOString(),
    lastSeenAt: row.last_seen_at.toISOString(),
    gender: row.gender,
    age: row.age,
    nationality: row.nationality,
    language: row.language,
    platform: row.platform,
    appVersion: row.app_version,
    discoverySource: row.discovery_source,
    referralSource: row.referral_source,
    installStore: row.install_store,
    installUtm: row.install_utm,
    phoneVerified: row.phone_verified,
    usageSec: row.usage_sec,
    messageCount: Number(row.message_count),
    voiceSeconds: Math.round(row.voice_seconds ?? 0),
    postCount: Number(row.post_count),
    roomCount: Number(row.room_count),
    activeAfterDay: Boolean(row.active_after_day),
    state: row.is_deleted ? "deleted" : row.withdrawn ? "withdrawn" : "active",
  };
}

export type NewUserFunnelStep = { key: "signup" | "acted" | "engaged" | "returned"; label: string; count: number; base: number };

const DAY_MS = 24 * 60 * 60 * 1000;

/** 5+ messages or a minute+ of voice. */
export function isEngagedNewUser(row: AdminNewUserRow): boolean {
  return row.messageCount >= 5 || row.voiceSeconds >= 60;
}

/**
 * Signup → used it → used it properly → came back a day later, over the rows
 * shown. "Came back" only counts accounts at least a day old, so today's
 * signups do not pull it down.
 */
export function newUserFunnel(rows: readonly AdminNewUserRow[], now: Date = new Date()): NewUserFunnelStep[] {
  const total = rows.length;
  const acted = rows.filter((row) => row.messageCount > 0 || row.voiceSeconds > 0 || row.postCount > 0).length;
  const old = rows.filter((row) => now.getTime() - Date.parse(row.createdAt) >= DAY_MS);
  return [
    { key: "signup", label: "가입", count: total, base: total },
    { key: "acted", label: "써 봄", count: acted, base: total },
    { key: "engaged", label: "제대로 씀", count: rows.filter(isEngagedNewUser).length, base: total },
    { key: "returned", label: "다음 날 이후 다시 옴", count: old.filter((row) => row.activeAfterDay).length, base: old.length },
  ];
}

/** Labels for the signup survey answers; an unknown answer shows as is. */
export const DISCOVERY_SOURCE_LABELS: Record<string, string> = {
  friend: "지인",
  hellotalk: "헬로톡",
  threads: "스레드",
  online_ad: "광고",
  social_media: "SNS",
  search: "검색",
  app_store: "앱스토어",
  google_search: "구글 검색",
  app_store_search: "앱스토어 검색",
  ai_recommendation: "AI 추천",
  social_media_other: "SNS",
  community: "커뮤니티",
  dont_remember: "기억 안 남",
  other: "기타",
};

export function discoveryLabel(value: string | null): string {
  if (!value) return "-";
  return DISCOVERY_SOURCE_LABELS[value] ?? value;
}
