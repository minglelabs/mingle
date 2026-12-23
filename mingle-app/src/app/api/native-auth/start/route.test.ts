import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { startMock } = vi.hoisted(() => ({ startMock: vi.fn() }));

vi.mock("@/lib/native-oauth-start", () => ({ startNativeOAuth: startMock }));

import { GET } from "@/app/api/native-auth/start/route";

// What the start itself answers is covered in src/lib/native-oauth-start.test.ts.
describe("/api/native-auth/start", () => {
  beforeEach(() => {
    startMock.mockReset().mockResolvedValue(new Response(null, { status: 302 }));
    vi.spyOn(console, "info").mockImplementation(() => undefined);
  });

  it("refuses an unknown provider", async () => {
    const response = await GET(new NextRequest("https://app.example/api/native-auth/start?provider=email"));

    expect(response.status).toBe(400);
    expect(startMock).not.toHaveBeenCalled();
  });

  it("returns to our own complete route, whatever callback the request names", async () => {
    await GET(new NextRequest(
      "https://app.example/api/native-auth/start?provider=google&callbackUrl=https%3A%2F%2Fevil.example&requestId=short",
    ));

    const { provider, completePath } = startMock.mock.calls[0][1] as { provider: string; completePath: string };
    const complete = new URL(completePath, "https://app.example");
    expect(provider).toBe("google");
    expect(complete.pathname).toBe("/api/native-auth/complete");
    expect(complete.searchParams.get("callbackUrl")).toBe("/");
    expect(complete.searchParams.has("requestId")).toBe(false);
  });
});
