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

export function shouldOpenNativeExternalUrl(rawUrl: string): boolean {
  return isInstagramWebUrl(rawUrl) || isSocialProfileWebUrl(rawUrl) || isAndroidIntentUrl(rawUrl);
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
