import type { NextRequest } from "next/server";
import { isSupportedLocale } from "@/i18n";
import { resolveNativeOAuthProvider } from "@/lib/native-auth-bridge";
import { resolveNativeAuthCompletePath } from "@/lib/native-auth-return";
import { startNativeOAuth } from "@/lib/native-oauth-start";

type NativeOAuthLaunchContext = { params: Promise<{ locale: string }> };

function redirectTo(location: string): Response {
  return new Response(null, { status: 302, headers: { location, "cache-control": "no-store" } });
}

/**
 * The address the app opens in the phone's browser to sign in with Google or
 * Apple. It answers with a redirect to the provider, so the person never waits
 * on a page of ours. The apps in the stores only accept this path or
 * `/api/native-auth/start`, so it stays.
 */
export async function GET(request: NextRequest, context: NativeOAuthLaunchContext): Promise<Response> {
  const { locale } = await context.params;
  if (!isSupportedLocale(locale)) return redirectTo("/");

  const provider = resolveNativeOAuthProvider(request.nextUrl.searchParams.get("provider"));
  const completePath = resolveNativeAuthCompletePath(request.nextUrl.searchParams.get("callbackUrl"));
  if (!provider || !completePath) return redirectTo(`/${locale}`);
  return startNativeOAuth(request, { provider, completePath });
}
