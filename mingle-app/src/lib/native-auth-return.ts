import { resolveReturnToAppCopy } from "@/i18n/return-to-app-copy";
import { resolveSharePreviewLocale } from "@/i18n/share-preview-copy";
import { resolveSignInFailedCopy } from "@/i18n/sign-in-failed-copy";
import { getLocaleDirection } from "@/i18n/text-direction";
import type { NativeOAuthProvider } from "@/lib/native-auth-bridge";

/**
 * Getting a failed browser sign-in back into the native app.
 *
 * The app opens its sign-in in a system browser (`native-oauth-start`). If the
 * OAuth round trip fails, NextAuth sends the browser to its built-in sign-in
 * page, which must never show inside that sheet: the user would sign in to the
 * website there instead of the app. These helpers let the NextAuth route send
 * the browser to `/api/native-auth/complete` (which closes the sheet and
 * reports the error to the app) instead.
 */

export const APP_AUTH_CALLBACK_URL = "mingleauth://auth";
export const NATIVE_AUTH_COMPLETE_PATH = "/api/native-auth/complete";
/** Holds the `/api/native-auth/complete?...` path of the sign-in in progress. */
export const NATIVE_AUTH_RETURN_COOKIE = "mingle-native-auth-return";
/** Longer than NextAuth's 15 minute OAuth cookies, so it outlives a slow sign-in. */
export const NATIVE_AUTH_RETURN_COOKIE_MAX_AGE_SECONDS = 60 * 60;
/** Query parameter that tells the complete route the OAuth step failed. */
export const NATIVE_AUTH_ERROR_PARAM = "authError";
export const NATIVE_AUTH_OAUTH_FAILED_MESSAGE = "native_auth_oauth_failed";

const PARSE_ORIGIN = "https://mingle.local";

/**
 * Returns the same-origin `/api/native-auth/complete?...` path held in a
 * cookie value (a relative path or an absolute URL), or null for anything else.
 */
export function resolveNativeAuthCompletePath(rawValue: string | null | undefined): string | null {
  const trimmed = (rawValue ?? "").trim();
  if (!trimmed) return null;
  // Cookie values arrive decoded; only a still-encoded value ("%2F…") is decoded once.
  // Decoding a decoded value would unescape the nested callbackUrl and drop its parameters.
  let decoded = trimmed;
  if (trimmed.startsWith("%")) {
    try {
      decoded = decodeURIComponent(trimmed);
    } catch {
      // Keep the raw value.
    }
  }
  try {
    const parsed = new URL(decoded, PARSE_ORIGIN);
    if (parsed.pathname !== NATIVE_AUTH_COMPLETE_PATH) return null;
    return `${parsed.pathname}${parsed.search}`;
  } catch {
    return null;
  }
}

/** Adds the OAuth error code to a complete path. */
export function appendNativeAuthError(completePath: string, errorCode: string): string {
  const parsed = new URL(completePath, PARSE_ORIGIN);
  const safeCode = errorCode.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 64) || "unknown";
  parsed.searchParams.set(NATIVE_AUTH_ERROR_PARAM, safeCode);
  return `${parsed.pathname}${parsed.search}`;
}

export function buildAppAuthRedirectUrl(params: {
  status: "success" | "error";
  provider?: NativeOAuthProvider;
  callbackUrl?: string;
  token?: string;
  message?: string;
  requestId?: string;
}): string {
  const redirectUrl = new URL(APP_AUTH_CALLBACK_URL);
  redirectUrl.searchParams.set("status", params.status);
  if (params.provider) redirectUrl.searchParams.set("provider", params.provider);
  if (params.callbackUrl) redirectUrl.searchParams.set("callbackUrl", params.callbackUrl);
  if (params.token) redirectUrl.searchParams.set("token", params.token);
  if (params.message) redirectUrl.searchParams.set("message", params.message);
  if (params.requestId) redirectUrl.searchParams.set("requestId", params.requestId);
  return redirectUrl.toString();
}

/**
 * A page that hands the browser back to the app through the custom scheme.
 * Some iOS browsers keep a blank tab after a custom-scheme redirect, and
 * Samsung Internet and the Daum app do not open the app by themselves (people
 * stayed here for 23 to 36 seconds, 2026-12), so the page says how the sign-in
 * went, in the person's language, over one large button.
 */
export function renderReturnToAppResponse(redirectUrl: string, acceptLanguage?: string | null): Response {
  const params = new URL(redirectUrl).searchParams;
  // The callback is a page of the app: `/{locale}/...`.
  const locale = resolveSharePreviewLocale({ routeLocale: params.get("callbackUrl")?.split("/")[1], acceptLanguage });
  const copy = resolveReturnToAppCopy(locale);
  const title = params.get("status") === "success" ? copy.signedIn : resolveSignInFailedCopy(locale);
  const html = `<!doctype html>
<html lang="${locale}" dir="${getLocaleDirection(locale)}">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta http-equiv="refresh" content="0;url=${redirectUrl}" />
    <title>HashChat</title>
    <style>
      body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background: #fff; color: #0f172a; }
      main { box-sizing: border-box; min-height: 100vh; min-height: 100dvh; max-width: 360px; margin: 0 auto; padding: 24px; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; }
      img { border-radius: 18px; }
      h1 { margin: 20px 0 0; font-size: 22px; line-height: 1.35; word-break: keep-all; }
      p { margin: 10px 0 0; font-size: 15px; line-height: 1.5; color: #475569; word-break: keep-all; }
      a { box-sizing: border-box; display: block; width: 100%; margin-top: 28px; padding: 16px; border-radius: 14px; background: #fbbc32; color: #0f172a; font-size: 17px; font-weight: 700; text-decoration: none; }
    </style>
  </head>
  <body>
    <main>
      <img src="/mingle-icon.png" alt="" width="72" height="72" />
      <h1>${title}</h1>
      <p>${copy.hint}</p>
      <a href="${redirectUrl}" id="open-app">${copy.open}</a>
    </main>
    <script>
      const url = ${JSON.stringify(redirectUrl)};
      const tryOpen = () => { window.location.href = url; };
      tryOpen();
      setTimeout(tryOpen, 300);
      setTimeout(tryOpen, 900);
    </script>
  </body>
</html>`;
  return new Response(html, {
    status: 200,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store, max-age=0, must-revalidate",
      pragma: "no-cache",
      expires: "0",
    },
  });
}

/** `Set-Cookie` value that removes the return cookie. */
export function buildClearNativeAuthReturnCookie(secure: boolean): string {
  return `${NATIVE_AUTH_RETURN_COOKIE}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`;
}
