import { NextRequest, NextResponse } from "next/server";
import { renewNativeAuthBridgeToken, resolveNativeAuthRequestId } from "@/lib/native-auth-bridge";
import { NATIVE_AUTH_PENDING_TTL_MS, consumePendingNativeAuthResult } from "@/lib/native-auth-pending-store";

export async function GET(request: NextRequest) {
  const requestId = resolveNativeAuthRequestId(request.nextUrl.searchParams.get("requestId"));
  if (!requestId) {
    return NextResponse.json({ error: "invalid_request_id" }, { status: 400 });
  }

  const pendingResult = await consumePendingNativeAuthResult(requestId);
  const response = !pendingResult
    ? NextResponse.json({ status: "pending" })
    : NextResponse.json(pendingResult.status === "success"
      ? {
          ...pendingResult,
          // Asked for after the token's own 90 seconds (the app was closed meanwhile): still the same sign-in.
          bridgeToken: renewNativeAuthBridgeToken(pendingResult.bridgeToken, NATIVE_AUTH_PENDING_TTL_MS / 1000)
            ?? pendingResult.bridgeToken,
        }
      : pendingResult);
  response.headers.set("cache-control", "no-store, max-age=0");
  return response;
}
