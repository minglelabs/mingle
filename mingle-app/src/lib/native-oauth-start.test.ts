import { createHash } from "crypto";
import type { NextAuthOptions } from "next-auth";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown> & { requestId: string; expiresAt: Date; status: string };

const { rows, tokenRequest, authOptions } = vi.hoisted(() => ({
  rows: new Map<string, Record<string, unknown>>(),
  tokenRequest: vi.fn(),
  authOptions: { current: null as unknown },
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    nativeAuthPendingResult: {
      upsert: async ({ where, create, update }: { where: { requestId: string }; create: Row; update: Partial<Row> }) => {
        rows.set(where.requestId, rows.has(where.requestId) ? { ...rows.get(where.requestId), ...update } : create);
      },
      findUnique: async ({ where }: { where: { requestId: string } }) => rows.get(where.requestId) ?? null,
      deleteMany: async ({ where }: { where: { requestId: string } }) => ({ count: rows.delete(where.requestId) ? 1 : 0 }),
    },
  },
}));

vi.mock("@/lib/auth-options", () => ({ getAuthOptions: () => authOptions.current }));

import { GET as launch } from "@/app/[locale]/auth/native/route";
import { GET as start } from "@/app/api/native-auth/start/route";
import { readSetCookiePairs } from "@/lib/next-auth-direct";
import { finishNativeOAuthWithoutCookies } from "@/lib/native-oauth-start";

const SITE = "https://app.example";
const COMPLETE = "/api/native-auth/complete?provider=google&callbackUrl=%2Fko%2Fconversations&requestId=rq_1234567890ab";
const cookie = (name: string) => ({ name: `__Secure-next-auth.${name}`, options: { httpOnly: true, sameSite: "lax", path: "/", secure: true, maxAge: 900 } });

/** NextAuth itself runs here; only the provider's own server is replaced. */
function buildOptions(provider: Record<string, unknown> = {}): NextAuthOptions {
  return {
    secret: "test-secret",
    session: { strategy: "jwt" },
    logger: { error: () => undefined, warn: () => undefined, debug: () => undefined },
    cookies: {
      callbackUrl: cookie("callback-url"),
      pkceCodeVerifier: cookie("pkce.code_verifier"),
      state: cookie("state"),
      nonce: cookie("nonce"),
    } as NextAuthOptions["cookies"],
    providers: [{
      id: "google",
      name: "Google",
      type: "oauth",
      clientId: "client",
      clientSecret: "secret",
      issuer: "https://idp.example",
      authorization: { url: "https://idp.example/authorize", params: { scope: "openid email", prompt: "select_account" } },
      token: { url: "https://idp.example/token", request: tokenRequest },
      userinfo: { url: "https://idp.example/me", request: async () => ({ sub: "g1", name: "Mina", email: "mina@example.com" }) },
      checks: ["pkce", "state"],
      profile: (profile: { sub: string; name: string; email: string }) => ({ id: profile.sub, name: profile.name, email: profile.email }),
      ...provider,
    }] as unknown as NextAuthOptions["providers"],
  };
}

function launchRequest(locale = "ko", query: Record<string, string> = {}, cookies = "") {
  const params = new URLSearchParams({ provider: "google", callbackUrl: `${SITE}${COMPLETE}`, ...query });
  return launch(
    new NextRequest(`${SITE}/${locale}/auth/native?${params}`, { headers: cookies ? { cookie: cookies } : {} }),
    { params: Promise.resolve({ locale }) },
  );
}

const callbackRequest = (state: string, query = "&code=c1", cookies = "") =>
  new NextRequest(`${SITE}/api/auth/callback/google?state=${encodeURIComponent(state)}${query}`, { headers: cookies ? { cookie: cookies } : {} });

describe("the app's browser sign-in, driven by the server", () => {
  const previousUrl = process.env.NEXTAUTH_URL;
  beforeEach(() => {
    process.env.NEXTAUTH_URL = SITE;
    rows.clear();
    tokenRequest.mockReset().mockResolvedValue({ tokens: { access_token: "at" } });
    authOptions.current = buildOptions();
    vi.spyOn(console, "info").mockImplementation(() => undefined);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(() => {
    if (previousUrl === undefined) delete process.env.NEXTAUTH_URL;
    else process.env.NEXTAUTH_URL = previousUrl;
    vi.restoreAllMocks();
  });

  it("answers the first request with the provider's own page and the cookies of the attempt", async () => {
    const response = await launchRequest();

    expect(response.status).toBe(302);
    expect(response.headers.get("cache-control")).toContain("no-store");
    const target = new URL(response.headers.get("location") ?? "");
    expect(target.origin + target.pathname).toBe("https://idp.example/authorize");
    expect(target.searchParams.get("redirect_uri")).toBe(`${SITE}/api/auth/callback/google`);
    expect(target.searchParams.get("prompt")).toBe("select_account");
    expect(target.searchParams.get("state")).toBeTruthy();

    const setCookies = response.headers.getSetCookie();
    const names = setCookies.map((value) => value.split("=", 1)[0]);
    expect(new Set(names).size).toBe(names.length);
    expect(names).toEqual(expect.arrayContaining([
      "mingle-native-auth-return",
      "__Host-next-auth.csrf-token",
      "__Secure-next-auth.state",
      "__Secure-next-auth.pkce.code_verifier",
    ]));
    const cookies = readSetCookiePairs(setCookies);
    expect(cookies["__Secure-next-auth.callback-url"]).toBe(`${SITE}${COMPLETE}`);
    expect(cookies["mingle-native-auth-return"]).toBe(COMPLETE);
  });

  it("starts the same way from the older start address, with the app's own request id", async () => {
    const response = await start(new NextRequest(
      `${SITE}/api/native-auth/start?provider=google&callbackUrl=%2Fko%2Fconversations&requestId=rq_1234567890ab`,
    ));

    expect(response.headers.get("location")).toContain("https://idp.example/authorize");
    const completeUrl = new URL(readSetCookiePairs(response.headers.getSetCookie())["mingle-native-auth-return"], SITE);
    expect(completeUrl.pathname).toBe("/api/native-auth/complete");
    expect(completeUrl.searchParams.get("callbackUrl")).toBe("/ko/conversations");
    expect(completeUrl.searchParams.get("requestId")).toBe("rq_1234567890ab");
  });

  it("drops a website session left in this browser, and nothing else", async () => {
    const response = await launchRequest("ko", {}, "__Secure-next-auth.session-token=old; __Secure-next-auth.session-token.0=old0; theme=dark");

    const cleared = response.headers.getSetCookie().filter((value) => /Max-Age=0/i.test(value)).map((value) => value.split("=", 1)[0]);
    expect(cleared.sort()).toEqual(["__Secure-next-auth.session-token", "__Secure-next-auth.session-token.0"]);
  });

  it("finishes a sign-in whose cookies the browser deleted, once", async () => {
    const started = await launchRequest();
    const authorizeUrl = new URL(started.headers.get("location") ?? "");
    const state = authorizeUrl.searchParams.get("state") ?? "";

    // An older website session in this browser must not be what the account is linked to.
    const finished = await finishNativeOAuthWithoutCookies(callbackRequest(state, "&code=c1", "__Secure-next-auth.session-token=old"), "google");

    expect(finished?.status).toBe(302);
    expect(finished?.headers.get("location")).toBe(`${SITE}${COMPLETE}`);
    const cookies = readSetCookiePairs(finished?.headers.getSetCookie() ?? []);
    expect(cookies["__Secure-next-auth.session-token"]).toBeTruthy();
    expect(cookies["__Secure-next-auth.callback-url"]).toBe(`${SITE}${COMPLETE}`);
    // The code goes out with the very verifier and state of this attempt.
    const { params, checks } = tokenRequest.mock.calls[0][0] as { params: { code: string }; checks: { state: string; code_verifier: string } };
    expect(params.code).toBe("c1");
    expect(checks.state).toBe(state);
    expect(createHash("sha256").update(checks.code_verifier).digest("base64url")).toBe(authorizeUrl.searchParams.get("code_challenge"));

    expect(await finishNativeOAuthWithoutCookies(callbackRequest(state), "google")).toBeNull();
    expect(tokenRequest).toHaveBeenCalledTimes(1);
  });

  it("does not finish a sign-in the server did not start, or one that is too old", async () => {
    expect(await finishNativeOAuthWithoutCookies(callbackRequest("someone-elses-state"), "google")).toBeNull();
    expect(await finishNativeOAuthWithoutCookies(callbackRequest(""), "google")).toBeNull();

    const started = await launchRequest();
    const state = new URL(started.headers.get("location") ?? "").searchParams.get("state") ?? "";
    for (const row of rows.values()) row.expiresAt = new Date(Date.now() - 1);
    expect(await finishNativeOAuthWithoutCookies(callbackRequest(state), "google")).toBeNull();
    expect(tokenRequest).not.toHaveBeenCalled();
  });

  it("takes the person back to the app when the provider refuses", async () => {
    tokenRequest.mockRejectedValue(new Error("invalid_grant"));
    const started = await launchRequest();
    const state = new URL(started.headers.get("location") ?? "").searchParams.get("state") ?? "";

    const finished = await finishNativeOAuthWithoutCookies(callbackRequest(state), "google");

    const target = new URL(finished?.headers.get("location") ?? "", SITE);
    expect(target.pathname).toBe("/api/native-auth/complete");
    expect(target.searchParams.get("authError")).toBe("OAuthCallback");
    expect(target.searchParams.get("requestId")).toBe("rq_1234567890ab");
    expect(readSetCookiePairs(finished?.headers.getSetCookie() ?? [])["__Secure-next-auth.session-token"]).toBeUndefined();
  });

  it("takes the person back to the app when the sign-in cannot start", async () => {
    authOptions.current = { ...buildOptions(), providers: [] };

    const response = await launchRequest();

    const target = new URL(response.headers.get("location") ?? "", SITE);
    expect(target.pathname).toBe("/api/native-auth/complete");
    expect(target.searchParams.get("authError")).toBe("OAuthSignin");
    expect(rows.size).toBe(0);
  });

  it("starts nothing for a wrong address", async () => {
    expect((await launchRequest("zz")).headers.get("location")).toBe("/");
    expect((await launchRequest("ko", { provider: "email" })).headers.get("location")).toBe("/ko");
    expect((await launchRequest("ko", { callbackUrl: "https://evil.example/steal" })).headers.get("location")).toBe("/ko");
    // Another site's address with our path stays on our own site.
    const other = await launchRequest("ko", { callbackUrl: `https://evil.example${COMPLETE}` });
    expect(readSetCookiePairs(other.headers.getSetCookie())["__Secure-next-auth.callback-url"]).toBe(`${SITE}${COMPLETE}`);
  });

  it("keeps the saved copy out of reach of the app's result polling", async () => {
    await launchRequest();
    const [key] = [...rows.keys()];
    expect(key).toMatch(/^oauth:[0-9a-f]{64}$/);
    // resolveNativeAuthRequestId only lets these through.
    expect(key).not.toMatch(/^[A-Za-z0-9_-]{12,128}$/);
  });
});
