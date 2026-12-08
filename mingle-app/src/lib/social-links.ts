/**
 * A profile's own SNS accounts (owner, 2026-12-08): TikTok, Instagram, X and
 * Threads, shown as icons on My page and on the public profile. Stored as
 * handles only (User.socialLinks, JSON); the link is built from the handle,
 * so a stored value can never point anywhere else.
 */
export const SOCIAL_PLATFORMS = ["instagram", "tiktok", "x", "threads"] as const;
export type SocialPlatform = (typeof SOCIAL_PLATFORMS)[number];
export type SocialLinks = Partial<Record<SocialPlatform, string>>;

export const SOCIAL_PLATFORM_LABELS: Record<SocialPlatform, string> = {
  instagram: "Instagram",
  tiktok: "TikTok",
  x: "X",
  threads: "Threads",
};

const HANDLE_MAX: Record<SocialPlatform, number> = { instagram: 30, tiktok: 24, x: 15, threads: 30 };
const HANDLE_PATTERN: Record<SocialPlatform, RegExp> = {
  instagram: /^[A-Za-z0-9._]+$/,
  tiktok: /^[A-Za-z0-9._]+$/,
  x: /^[A-Za-z0-9_]+$/,
  threads: /^[A-Za-z0-9._]+$/,
};
const HOSTS: Record<SocialPlatform, RegExp> = {
  instagram: /^(www\.)?instagram\.com$/i,
  tiktok: /^(www\.|m\.)?tiktok\.com$/i,
  x: /^(www\.|mobile\.)?(x|twitter)\.com$/i,
  threads: /^(www\.)?threads\.(net|com)$/i,
};

/**
 * What the user typed (a handle, "@handle" or a profile link) → the bare
 * handle; "" for an empty field; null when it is not a valid handle.
 */
export function normalizeSocialHandle(platform: SocialPlatform, raw: unknown): string | null {
  if (typeof raw !== "string") return raw == null ? "" : null;
  let value = raw.trim();
  if (!value) return "";
  if (/^(https?:\/\/)?[^\s/]+\.[a-z]{2,}\//i.test(value)) {
    try {
      const url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
      if (!HOSTS[platform].test(url.hostname)) return null;
      value = url.pathname.split("/").filter(Boolean)[0] ?? "";
    } catch {
      return null;
    }
  }
  value = value.replace(/^@+/, "");
  if (!value || value.length > HANDLE_MAX[platform] || !HANDLE_PATTERN[platform].test(value)) return null;
  return value;
}

/** A stored or submitted value → only the valid handles. */
export function sanitizeSocialLinks(value: unknown): SocialLinks {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const links: SocialLinks = {};
  for (const platform of SOCIAL_PLATFORMS) {
    const handle = normalizeSocialHandle(platform, (value as Record<string, unknown>)[platform]);
    if (handle) links[platform] = handle;
  }
  return links;
}

/**
 * A PATCH body's `socialLinks` → the links to store, or the first platform
 * whose value is not a valid handle. A missing or empty field clears it.
 */
export function parseSocialLinksInput(value: unknown): { ok: true; links: SocialLinks } | { ok: false; platform: SocialPlatform | null } {
  if (value === null) return { ok: true, links: {} };
  if (!value || typeof value !== "object" || Array.isArray(value)) return { ok: false, platform: null };
  const links: SocialLinks = {};
  for (const platform of SOCIAL_PLATFORMS) {
    const handle = normalizeSocialHandle(platform, (value as Record<string, unknown>)[platform]);
    if (handle === null) return { ok: false, platform };
    if (handle) links[platform] = handle;
  }
  return { ok: true, links };
}

export function socialProfileUrl(platform: SocialPlatform, handle: string): string {
  const safe = encodeURIComponent(handle);
  switch (platform) {
    case "instagram": return `https://www.instagram.com/${safe}/`;
    case "tiktok": return `https://www.tiktok.com/@${safe}`;
    case "x": return `https://x.com/${safe}`;
    case "threads": return `https://www.threads.net/@${safe}`;
  }
}

export function hasSocialLinks(links: SocialLinks | null | undefined): boolean {
  return Boolean(links && SOCIAL_PLATFORMS.some((platform) => links[platform]));
}
