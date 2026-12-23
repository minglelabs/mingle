import { NextRequest, NextResponse } from "next/server";
import { resolveNativeAuthRequestId, resolveNativeOAuthProvider, resolveSafeCallbackPath } from "@/lib/native-auth-bridge";
import { NATIVE_AUTH_COMPLETE_PATH } from "@/lib/native-auth-return";
import { startNativeOAuth } from "@/lib/native-oauth-start";

function summarizeUserAgent(rawValue: string | null): string {
  const normalized = (rawValue || "").trim().replace(/\s+/g, " ");
  if (!normalized) return "unknown";
  return normalized.slice(0, 160);
}

/** Starts the app's browser sign-in: straight on to Google / Apple (`startNativeOAuth`). */
export async function GET(request: NextRequest) {
  const provider = resolveNativeOAuthProvider(request.nextUrl.searchParams.get("provider"));
  if (!provider) {
    return NextResponse.json({ error: "invalid_provider" }, { status: 400 });
  }

  const callbackPath = resolveSafeCallbackPath(request.nextUrl.searchParams.get("callbackUrl"), "/");
  const requestId = resolveNativeAuthRequestId(request.nextUrl.searchParams.get("requestId"));
  const completeQuery = new URLSearchParams({ provider, callbackUrl: callbackPath, "ngrok-skip-browser-warning": "1" });
  if (requestId) completeQuery.set("requestId", requestId);

  console.info(
    `[native-auth/start] provider=${provider} callbackPath=${callbackPath} requestId=${requestId || "-"} ua="${summarizeUserAgent(
      request.headers.get("user-agent"),
    )}"`,
  );
  return startNativeOAuth(request, { provider, completePath: `${NATIVE_AUTH_COMPLETE_PATH}?${completeQuery}` });
}
