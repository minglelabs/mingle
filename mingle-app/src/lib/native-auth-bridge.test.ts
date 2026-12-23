import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createNativeAuthBridgeToken,
  renewNativeAuthBridgeToken,
  resolveNativeAuthRequestId,
  resolveNativeOAuthProvider,
  resolveSafeCallbackPath,
  verifyNativeAuthBridgeToken,
} from "@/lib/native-auth-bridge";

describe("native-auth-bridge", () => {
  it("accepts only the supported native OAuth providers", () => {
    expect(resolveNativeOAuthProvider("apple")).toBe("apple");
    expect(resolveNativeOAuthProvider(" GOOGLE ")).toBe("google");
    expect(resolveNativeOAuthProvider("email")).toBeNull();
    expect(resolveNativeOAuthProvider("")).toBeNull();
  });

  it("keeps callback paths on-origin and falls back when the input is unsafe", () => {
    expect(resolveSafeCallbackPath("/api/native-auth/complete?requestId=req_123")).toBe(
      "/api/native-auth/complete?requestId=req_123",
    );
    expect(resolveSafeCallbackPath("https://example.com/escape", "/ko")).toBe("/ko");
    expect(resolveSafeCallbackPath("//evil.example.com", "/ko")).toBe("/ko");
  });

  it("accepts only bounded request ids for native auth polling", () => {
    expect(resolveNativeAuthRequestId("rq_1234567890ab")).toBe("rq_1234567890ab");
    expect(resolveNativeAuthRequestId("short")).toBeNull();
    expect(resolveNativeAuthRequestId("bad space request")).toBeNull();
  });
});

describe("a bridge token the app picks up late", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });
  const create = () => {
    vi.stubEnv("AUTH_SECRET", "test-secret");
    vi.useFakeTimers({ now: new Date("2026-12-24T00:00:00Z") });
    return createNativeAuthBridgeToken({ sub: "u1", name: "Mina", email: "mina@example.com", provider: "google", callbackUrl: "/ko/conversations" });
  };

  it("is the same one while it is fresh", () => {
    const token = create();
    vi.advanceTimersByTime(10_000);
    expect(renewNativeAuthBridgeToken(token, 600)).toBe(token);
  });

  it("works again for the same person after its 90 seconds, until the result expires", () => {
    const token = create();
    vi.advanceTimersByTime(5 * 60_000);
    expect(verifyNativeAuthBridgeToken(token)).toBeNull();
    const renewed = renewNativeAuthBridgeToken(token, 600) ?? "";
    expect(verifyNativeAuthBridgeToken(renewed)).toMatchObject({
      sub: "u1", name: "Mina", email: "mina@example.com", provider: "google", callbackUrl: "/ko/conversations",
    });

    vi.advanceTimersByTime(5 * 60_000 + 1_000);
    expect(renewNativeAuthBridgeToken(token, 600)).toBeNull();
  });

  it("is never made from a token we did not sign", () => {
    const [payload] = create().split(".");
    expect(renewNativeAuthBridgeToken(`${payload}.${"A".repeat(43)}`, 600)).toBeNull();
    expect(renewNativeAuthBridgeToken("not-a-token", 600)).toBeNull();
  });
});
