import type { NextRequest } from "next/server";
import { getAuthOptions } from "@/lib/auth-options";
import type { NativeOAuthProvider } from "@/lib/native-auth-bridge";
import {
  NATIVE_AUTH_RETURN_COOKIE,
  NATIVE_AUTH_RETURN_COOKIE_MAX_AGE_SECONDS,
  appendNativeAuthError,
} from "@/lib/native-auth-return";
import { saveNativeOAuthHandshake, takeNativeOAuthHandshake } from "@/lib/native-oauth-handshake-store";
import { readNextAuthRedirectError, readSetCookiePairs, runNextAuthAction } from "@/lib/next-auth-direct";

/**
 * The app's Google / Apple sign-in in the phone's browser, driven by the server.
 *
 * `startNativeOAuth` answers the very first request with a redirect to the
 * provider. A page used to do this: it stayed blank while about 40 scripts
 * loaded, up to 20 seconds on slow Android phones, and some people closed it
 * before Google appeared (2026-12-19 to 12-23).
 *
 * `finishNativeOAuthWithoutCookies` completes the callback of a browser that
 * came back without the OAuth cookies (see `native-oauth-handshake-store`).
 */

const FORWARDED_HEADERS = ["host", "x-forwarded-host", "x-forwarded-proto"] as const;

function siteOrigin(request: NextRequest): string {
  return (process.env.NEXTAUTH_URL || process.env.NEXT_PUBLIC_SITE_URL || request.nextUrl.origin).trim();
}

function nextAuthHeaders(request: NextRequest): Record<string, string> {
  return Object.fromEntries(FORWARDED_HEADERS.flatMap((name) => {
    const value = request.headers.get(name);
    return value ? [[name, value]] : [];
  }));
}

function serializeCookie(name: string, value: string, maxAgeSeconds: number, secure: boolean): string {
  return `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=${maxAgeSeconds}; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`;
}

/** A cookie that is set twice keeps its last value, as in a browser. */
function redirectWithCookies(location: string, setCookies: readonly string[]): Response {
  const headers = new Headers({ location, "cache-control": "no-store, max-age=0" });
  const byName = new Map(setCookies.map((value) => [value.split("=", 1)[0], value]));
  for (const value of byName.values()) headers.append("set-cookie", value);
  return new Response(null, { status: 302, headers });
}

function isOtherSite(location: string, request: NextRequest): boolean {
  try {
    const url = new URL(location);
    return url.protocol === "https:" && url.host !== new URL(siteOrigin(request)).host;
  } catch {
    return false;
  }
}

/** `completePath` is the `/api/native-auth/complete?...` of this sign-in (`resolveNativeAuthCompletePath`). */
export async function startNativeOAuth(
  request: NextRequest,
  { provider, completePath }: { provider: NativeOAuthProvider; completePath: string },
): Promise<Response> {
  const secure = siteOrigin(request).startsWith("https://");
  const requestCookies = request.cookies.getAll();
  const ownCookies = [
    // Remembers where to return if the OAuth step fails, so the NextAuth route
    // can hand the person back to the app instead of showing a page of its own.
    serializeCookie(NATIVE_AUTH_RETURN_COOKIE, completePath, NATIVE_AUTH_RETURN_COOKIE_MAX_AGE_SECONDS, secure),
    // This browser may hold a website session (Safari shares its cookies with
    // the app's sheet). It would ride along to the OAuth callback: NextAuth then
    // refuses a different Google account (OAuthAccountNotLinked) or links it to
    // that old user. The app signs in through the bridge token, never this
    // cookie, so drop it.
    ...requestCookies
      .filter(({ name }) => name.includes("next-auth.session-token"))
      .map(({ name }) => serializeCookie(name, "", 0, secure || name.startsWith("__Secure-"))),
  ];

  try {
    const baseOptions = getAuthOptions(provider);
    const options = { ...baseOptions, providers: baseOptions.providers.filter(({ id }) => id === provider) };
    const headers = nextAuthHeaders(request);
    const csrfCookies = Object.fromEntries(
      requestCookies.filter(({ name }) => name.includes("next-auth.csrf-token")).map(({ name, value }) => [name, value]),
    );
    const csrf = await runNextAuthAction(options, { action: "csrf", method: "GET", cookies: csrfCookies, headers });
    const csrfToken = (csrf.body as { csrfToken?: unknown } | null)?.csrfToken;
    const signIn = await runNextAuthAction(options, {
      action: "signin",
      provider,
      method: "POST",
      cookies: { ...csrfCookies, ...readSetCookiePairs(csrf.setCookies) },
      headers,
      body: { csrfToken: typeof csrfToken === "string" ? csrfToken : "", callbackUrl: completePath, json: "true" },
    });

    if (!signIn.location || !isOtherSite(signIn.location, request)) {
      throw new Error(readNextAuthRedirectError(signIn.location) ?? "no_provider_url");
    }
    const state = new URL(signIn.location).searchParams.get("state");
    const saved = state
      ? await saveNativeOAuthHandshake(state, { provider, completePath, cookies: readSetCookiePairs(signIn.setCookies) })
      : false;
    console.info(`[native-oauth] start provider=${provider} handshake=${saved ? "1" : "0"}`);
    return redirectWithCookies(signIn.location, [...ownCookies, ...csrf.setCookies, ...signIn.setCookies]);
  } catch (error) {
    const reason = error instanceof Error ? error.message.slice(0, 160) : "unknown";
    console.error(`[native-oauth] start failed provider=${provider} reason=${reason}`);
    return redirectWithCookies(appendNativeAuthError(completePath, "OAuthSignin"), ownCookies);
  }
}

/**
 * Null when this callback does not belong to a sign-in the server remembers,
 * so the caller keeps NextAuth's own answer.
 */
export async function finishNativeOAuthWithoutCookies(
  request: NextRequest,
  provider: NativeOAuthProvider,
): Promise<Response | null> {
  const query = Object.fromEntries(request.nextUrl.searchParams);
  const state = (query.state ?? "").trim();
  if (!state) return null;
  const handshake = await takeNativeOAuthHandshake(state);
  if (!handshake || handshake.provider !== provider) return null;

  // Only the cookies of the start go in. A website session of this browser must
  // not: the chosen account would be linked to it (see startNativeOAuth).
  const result = await runNextAuthAction(getAuthOptions(provider), {
    action: "callback",
    provider,
    method: "GET",
    query,
    cookies: handshake.cookies,
    headers: nextAuthHeaders(request),
  });
  const error = readNextAuthRedirectError(result.location) ?? (result.location ? null : "OAuthCallback");
  console.info(`[native-oauth] finished without cookies provider=${provider} error=${error ?? "-"}`);
  if (error || !result.location) {
    return redirectWithCookies(appendNativeAuthError(handshake.completePath, error ?? "OAuthCallback"), result.setCookies);
  }
  const secure = siteOrigin(request).startsWith("https://");
  return redirectWithCookies(result.location, [
    ...result.setCookies,
    // The browser may load the callback again (going back to Google's page);
    // the NextAuth route then needs to know this sign-in belongs to the app.
    ...Object.entries(handshake.cookies)
      .filter(([name]) => name.endsWith("next-auth.callback-url"))
      .map(([name, value]) => serializeCookie(name, value, 15 * 60, secure)),
  ]);
}
