const INSTAGRAM_HOST_SUFFIX = '.instagram.com';

function normalizeExternalNavigationUrl(rawUrl: string): string {
  return rawUrl.trim();
}

export function isInstagramWebUrl(rawUrl: string): boolean {
  const normalizedUrl = normalizeExternalNavigationUrl(rawUrl);
  if (!normalizedUrl) return false;

  try {
    const url = new URL(normalizedUrl);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;

    const hostname = url.hostname.toLowerCase();
    return hostname === 'instagram.com' || hostname.endsWith(INSTAGRAM_HOST_SUFFIX);
  } catch {
    return false;
  }
}

export function isAndroidIntentUrl(rawUrl: string): boolean {
  const normalizedUrl = normalizeExternalNavigationUrl(rawUrl).toLowerCase();
  return normalizedUrl.startsWith('intent://') || normalizedUrl.startsWith('instagram://');
}

/** A profile's own SNS links (TikTok, X, Threads) open in their app or the browser, never inside the WebView. */
const SOCIAL_HOSTS = /^(www\.|m\.|mobile\.)?(tiktok\.com|x\.com|twitter\.com|threads\.net|threads\.com)$/;

export function isSocialProfileWebUrl(rawUrl: string): boolean {
  const normalizedUrl = normalizeExternalNavigationUrl(rawUrl);
  if (!normalizedUrl) return false;
  try {
    const url = new URL(normalizedUrl);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
    return SOCIAL_HOSTS.test(url.hostname.toLowerCase());
  } catch {
    return false;
  }
}

const YOUTUBE_PAGE_HOSTS = /^(www\.|m\.|music\.)?youtube\.com$|^youtu\.be$/;

/**
 * A YouTube page, reached from the player of "watch together" (its title or
 * logo): the YouTube app or the browser, or it would take the app's place in
 * the WebView. The player itself (/embed) and what it loads stay.
 */
export function isYoutubePageUrl(rawUrl: string): boolean {
  try {
    const url = new URL(normalizeExternalNavigationUrl(rawUrl));
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
    const hostname = url.hostname.toLowerCase();
    // Named with YouTube's terms beside the player.
    if (hostname === 'policies.google.com') return url.pathname === '/privacy';
    if (!YOUTUBE_PAGE_HOSTS.test(hostname)) return false;
    return hostname === 'youtu.be' || /^\/(watch|shorts|live|channel|c|user|playlist|@|t\/|results|$)/.test(url.pathname);
  } catch {
    return false;
  }
}

/** Tells the page that YouTube pages open outside, so its player may link to them. */
export const YOUTUBE_OPENS_OUTSIDE_SCRIPT = 'window.__MINGLE_YOUTUBE_OPENS_OUTSIDE__=true;';

export function shouldOpenNativeExternalUrl(rawUrl: string): boolean {
  return isYoutubePageUrl(rawUrl) || isInstagramWebUrl(rawUrl) || isSocialProfileWebUrl(rawUrl) || isAndroidIntentUrl(rawUrl);
}

export function extractAndroidIntentBrowserFallbackUrl(rawUrl: string): string {
  const match = /(?:^|[;#])S\.browser_fallback_url=([^;]+)/i.exec(rawUrl.trim());
  if (!match?.[1]) return '';

  try {
    return decodeURIComponent(match[1]);
  } catch {
    return '';
  }
}
