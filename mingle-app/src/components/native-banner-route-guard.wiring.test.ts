import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  requestNativeBannerZone,
  resetNativeBannerZoneStateForTests,
  suppressNativeBanner,
} from "@/lib/native-banner-zone";

const guard = readFileSync(join(process.cwd(), "src/components/native-banner-route-guard.tsx"), "utf8");

describe("no ad over the sign-in sheet while a finished sign-in loads the next page (QA 12-12, iPhone)", () => {
  const postMessage = vi.fn<(message: string) => void>();
  const lastZone = () => {
    const message = postMessage.mock.calls.at(-1)?.[0];
    return message ? (JSON.parse(message) as { payload: { zone: string } }).payload.zone : null;
  };

  beforeEach(() => {
    postMessage.mockClear();
    resetNativeBannerZoneStateForTests();
    vi.stubGlobal("window", { location: { pathname: "/ko/conversations" }, ReactNativeWebView: { postMessage } });
  });

  afterEach(() => {
    resetNativeBannerZoneStateForTests();
    vi.unstubAllGlobals();
  });

  it("holds the banner only when this page itself went from signed out to signed in", () => {
    expect(guard).toContain('if (previousStatus !== "unauthenticated" || status !== "authenticated") return;');
    expect(guard).toContain("const release = suppressNativeBanner();");
  });

  it("takes the hold before the list's own effect can ask for its banner", () => {
    const hold = guard.slice(guard.indexOf("const previousStatusRef = useRef(status);"));
    expect(hold.split("\n")[1]).toContain("useLayoutEffect(() => {");
  });

  it("lets go by itself, in case the page was not replaced after all", () => {
    expect(guard).toContain("export const SIGN_IN_BANNER_HOLD_MS = 10_000;");
    expect(guard).toContain("const timer = window.setTimeout(release, SIGN_IN_BANNER_HOLD_MS);");
    expect(guard).toContain("window.clearTimeout(timer);\n      release();");
  });

  it("the list's request made under the hold shows no banner; it shows once the hold is let go", () => {
    const release = suppressNativeBanner();
    // The list, signed in a moment later, asks for its banner.
    requestNativeBannerZone("list");
    expect(lastZone()).toBe("hidden");
    release();
    expect(lastZone()).toBe("list");
  });
});
