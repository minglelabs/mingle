import { prisma } from '@/lib/prisma'
import { writeAdminAudit } from '@/server/admin/audit'
import type { AdminContext } from '@/server/admin/guard'

/**
 * Automatic generation rules for operator accounts, edited by staff in
 * `/admin/settings/automation` and stored as one row of `app_admin_settings`.
 * Both rules are off until staff turn them on. (The third rule, latent posts,
 * has its own setting: operator-post-reserve/settings.ts.)
 */
export const AUTOMATION_SETTING_KEY = 'operator_automation'
export const AUTOMATION_STATE_KEY = 'operator_automation_state'

export type AutomationSettings = {
  avatars: {
    enabled: boolean
    /** One AI profile photo, for an account without one, every this many minutes. */
    intervalMinutes: number
  }
  accounts: {
    enabled: boolean
    /** New accounts per week, evenly spaced (owner, 2026-12-22: one or two a week). */
    perWeek: number
    /** Creation stops once this many active operator accounts exist. */
    totalTarget: number
  }
  /**
   * Once a day (Korean time), each approved operator account writes one new
   * post with this chance; it goes to the front of the review queue, its photo
   * drawn right away where the server can draw.
   */
  posts: {
    enabled: boolean
    chancePercent: number
    /** A second, separate roll the same day: with this chance the account writes one more post (0 = never). */
    secondChancePercent: number
  }
  /**
   * Likes, comments, replies and comment likes on recent operator posts from
   * other operator accounts, building up over the hours after a post goes up
   * (operator-engagement/engagement.ts).
   */
  engagement: {
    enabled: boolean
  }
  /**
   * Once a day (Korean time), this many live accounts with a face photo get a
   * new photo of the same person, put on the review board (avatar-refresh.ts).
   */
  avatarRefresh: {
    enabled: boolean
    perDay: number
  }
}

export const AUTOMATION_DEFAULTS: AutomationSettings = {
  avatars: { enabled: false, intervalMinutes: 10 },
  accounts: { enabled: false, perWeek: 2, totalTarget: 100 },
  posts: { enabled: false, chancePercent: 20, secondChancePercent: 0 },
  engagement: { enabled: false },
  // On unless staff turn it off (owner asked for it, 2026-12-02).
  avatarRefresh: { enabled: true, perDay: 2 },
}

export const AUTOMATION_LIMITS = {
  intervalMinutes: { min: 1, max: 1440 },
  perWeek: { min: 1, max: 100 },
  totalTarget: { min: 1, max: 2000 },
  chancePercent: { min: 1, max: 100 },
  secondChancePercent: { min: 0, max: 100 },
  refreshPerDay: { min: 1, max: 20 },
} as const

/** A whole number within the field's limits, or null. */
export function parseAutomationInt(value: unknown, field: keyof typeof AUTOMATION_LIMITS): number | null {
  const parsed = typeof value === 'string' && value.trim() ? Number(value) : value
  if (typeof parsed !== 'number' || !Number.isInteger(parsed)) return null
  const { min, max } = AUTOMATION_LIMITS[field]
  return parsed >= min && parsed <= max ? parsed : null
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
}

/** A stored value read defensively: anything malformed falls back to the default (off). */
export function normalizeAutomationSettings(value: unknown): AutomationSettings {
  const avatars = record(record(value).avatars)
  const accounts = record(record(value).accounts)
  const posts = record(record(value).posts)
  const engagement = record(record(value).engagement)
  const avatarRefresh = record(record(value).avatarRefresh)
  return {
    avatars: {
      enabled: avatars.enabled === true,
      intervalMinutes: parseAutomationInt(avatars.intervalMinutes, 'intervalMinutes') ?? AUTOMATION_DEFAULTS.avatars.intervalMinutes,
    },
    accounts: {
      enabled: accounts.enabled === true,
      // A row saved before 2026-12-22 has `perDay` instead: the weekly default takes its place.
      perWeek: parseAutomationInt(accounts.perWeek, 'perWeek') ?? AUTOMATION_DEFAULTS.accounts.perWeek,
      totalTarget: parseAutomationInt(accounts.totalTarget, 'totalTarget') ?? AUTOMATION_DEFAULTS.accounts.totalTarget,
    },
    posts: {
      enabled: posts.enabled === true,
      chancePercent: parseAutomationInt(posts.chancePercent, 'chancePercent') ?? AUTOMATION_DEFAULTS.posts.chancePercent,
      secondChancePercent: parseAutomationInt(posts.secondChancePercent, 'secondChancePercent') ?? AUTOMATION_DEFAULTS.posts.secondChancePercent,
    },
    engagement: { enabled: engagement.enabled === true },
    avatarRefresh: {
      enabled: typeof avatarRefresh.enabled === 'boolean' ? avatarRefresh.enabled : AUTOMATION_DEFAULTS.avatarRefresh.enabled,
      perDay: parseAutomationInt(avatarRefresh.perDay, 'refreshPerDay') ?? AUTOMATION_DEFAULTS.avatarRefresh.perDay,
    },
  }
}

/** A full settings body from staff, or the first invalid field. */
export function parseAutomationSettings(value: unknown): { ok: true; settings: AutomationSettings } | { ok: false; error: string } {
  const avatars = record(record(value).avatars)
  const accounts = record(record(value).accounts)
  if (typeof avatars.enabled !== 'boolean' || typeof accounts.enabled !== 'boolean') return { ok: false, error: 'invalid_enabled' }
  const intervalMinutes = parseAutomationInt(avatars.intervalMinutes, 'intervalMinutes')
  if (intervalMinutes === null) return { ok: false, error: 'invalid_interval' }
  const perWeek = parseAutomationInt(accounts.perWeek, 'perWeek')
  if (perWeek === null) return { ok: false, error: 'invalid_per_week' }
  const totalTarget = parseAutomationInt(accounts.totalTarget, 'totalTarget')
  if (totalTarget === null) return { ok: false, error: 'invalid_total_target' }
  const posts = record(record(value).posts)
  if (typeof posts.enabled !== 'boolean') return { ok: false, error: 'invalid_enabled' }
  const chancePercent = parseAutomationInt(posts.chancePercent, 'chancePercent')
  if (chancePercent === null) return { ok: false, error: 'invalid_chance' }
  // Optional: a body from before the second roll existed leaves it off.
  const secondChancePercent = posts.secondChancePercent === undefined ? 0 : parseAutomationInt(posts.secondChancePercent, 'secondChancePercent')
  if (secondChancePercent === null) return { ok: false, error: 'invalid_chance' }
  // Optional: a body from before this rule existed leaves it off.
  const engagement = record(record(value).engagement)
  if (engagement.enabled !== undefined && typeof engagement.enabled !== 'boolean') return { ok: false, error: 'invalid_enabled' }
  // Optional: a body from before this rule existed keeps the default.
  const refresh = record(record(value).avatarRefresh)
  if (refresh.enabled !== undefined && typeof refresh.enabled !== 'boolean') return { ok: false, error: 'invalid_enabled' }
  const refreshPerDay = refresh.perDay === undefined ? AUTOMATION_DEFAULTS.avatarRefresh.perDay : parseAutomationInt(refresh.perDay, 'refreshPerDay')
  if (refreshPerDay === null) return { ok: false, error: 'invalid_per_day' }
  return {
    ok: true,
    settings: {
      avatars: { enabled: avatars.enabled, intervalMinutes },
      accounts: { enabled: accounts.enabled, perWeek, totalTarget },
      posts: { enabled: posts.enabled, chancePercent, secondChancePercent },
      engagement: { enabled: engagement.enabled === true },
      avatarRefresh: { enabled: typeof refresh.enabled === 'boolean' ? refresh.enabled : AUTOMATION_DEFAULTS.avatarRefresh.enabled, perDay: refreshPerDay },
    },
  }
}

export async function getAutomationSettings(): Promise<AutomationSettings> {
  const row = await prisma.adminSetting.findUnique({ where: { key: AUTOMATION_SETTING_KEY }, select: { value: true } })
  return normalizeAutomationSettings(row?.value)
}

export async function updateAutomationSettings(ctx: AdminContext, next: AutomationSettings): Promise<AutomationSettings> {
  await prisma.adminSetting.upsert({
    where: { key: AUTOMATION_SETTING_KEY },
    create: { key: AUTOMATION_SETTING_KEY, value: next, updatedBySessionId: ctx.sessionId },
    update: { value: next, updatedBySessionId: ctx.sessionId },
  })
  await writeAdminAudit(ctx, {
    action: 'settings.automation',
    targetType: 'setting',
    targetId: AUTOMATION_SETTING_KEY,
    metadata: { avatars: next.avatars, accounts: next.accounts, posts: next.posts, engagement: next.engagement, avatarRefresh: next.avatarRefresh },
  })
  return next
}

/** When each automatic rule last ran (so the pace survives a restart). */
export type AutomationState = {
  lastAvatarAt: string | null
  lastAccountAt: string | null
  /** The Korean calendar day ("2026-11-01") the daily posts last ran for. */
  lastPostsDay: string | null
  lastEngagementAt: string | null
  /** The Korean calendar day the profile photo refresh last ran for. */
  lastAvatarRefreshDay: string | null
}

function isoOrNull(value: unknown): string | null {
  const ms = typeof value === 'string' ? Date.parse(value) : Number.NaN
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null
}

export async function getAutomationState(): Promise<AutomationState> {
  const row = await prisma.adminSetting.findUnique({ where: { key: AUTOMATION_STATE_KEY }, select: { value: true } })
  const value = record(row?.value)
  return {
    lastAvatarAt: isoOrNull(value.lastAvatarAt),
    lastAccountAt: isoOrNull(value.lastAccountAt),
    lastPostsDay: typeof value.lastPostsDay === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.lastPostsDay) ? value.lastPostsDay : null,
    lastEngagementAt: isoOrNull(value.lastEngagementAt),
    lastAvatarRefreshDay: typeof value.lastAvatarRefreshDay === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.lastAvatarRefreshDay) ? value.lastAvatarRefreshDay : null,
  }
}

export async function saveAutomationState(patch: Partial<AutomationState>): Promise<void> {
  const next = { ...(await getAutomationState()), ...patch }
  await prisma.adminSetting.upsert({
    where: { key: AUTOMATION_STATE_KEY },
    create: { key: AUTOMATION_STATE_KEY, value: next },
    update: { value: next },
  })
}
