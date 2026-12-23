import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  SIGN_IN_NEVER_LEFT_MS,
  SIGN_IN_RETURN_GRACE_MS,
  buildPhoneBrowserUrl,
  signsInWithBrowserApp,
  watchReturnFromBrowser,
} from "@/lib/native-browser-sign-in";

class Page extends EventTarget {
  visibilityState: DocumentVisibilityState = "visible";
  turn(state: DocumentVisibilityState) {
    this.visibilityState = state;
    this.dispatchEvent(new Event("visibilitychange"));
  }
}

describe("the Android app's sign-in in the browser app", () => {
  let page: Page;
  const onBack = vi.fn();
  beforeEach(() => {
    vi.useFakeTimers();
    onBack.mockReset();
    page = new Page();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  const watch = () => watchReturnFromBrowser(onBack, page as unknown as Document);

  it("waits as long as the browser is in front, then frees the buttons shortly after the return", () => {
    watch();
    page.turn("hidden");
    vi.advanceTimersByTime(10 * 60_000);
    expect(onBack).not.toHaveBeenCalled();

    page.turn("visible");
    vi.advanceTimersByTime(SIGN_IN_RETURN_GRACE_MS - 1);
    expect(onBack).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onBack).toHaveBeenCalledTimes(1);

    page.turn("hidden");
    page.turn("visible");
    vi.advanceTimersByTime(60_000);
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it("starts the wait again when the person goes back to the browser", () => {
    watch();
    page.turn("hidden");
    page.turn("visible");
    vi.advanceTimersByTime(1_000);
    page.turn("hidden");
    vi.advanceTimersByTime(60_000);
    expect(onBack).not.toHaveBeenCalled();
  });

  it("frees the buttons when no browser opened", () => {
    watch();
    vi.advanceTimersByTime(SIGN_IN_NEVER_LEFT_MS);
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it("stays quiet once the sign-in ended", () => {
    const stop = watch();
    page.turn("hidden");
    stop();
    page.turn("visible");
    vi.advanceTimersByTime(60_000);
    expect(onBack).not.toHaveBeenCalled();
  });

  it("is for the Android app only", () => {
    const shell = { ReactNativeWebView: { postMessage: () => undefined } };
    const android = "Mozilla/5.0 (Linux; Android 10; SM-G960N) AppleWebKit/537.36";
    vi.stubGlobal("navigator", { userAgent: android });
    vi.stubGlobal("window", {});
    expect(signsInWithBrowserApp()).toBe(false);
    vi.stubGlobal("window", shell);
    expect(signsInWithBrowserApp()).toBe(true);
    vi.stubGlobal("navigator", { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X)" });
    expect(signsInWithBrowserApp()).toBe(false);
  });

  it("hands the app an address whose fallback is the sign-in page, whole", () => {
    const url = "https://app.example/ko/auth/native?provider=google&callbackUrl=https%3A%2F%2Fapp.example%2Fapi%3Fa%3D1%26b%3D2;x";
    const address = buildPhoneBrowserUrl(url);

    expect(address).toMatch(/^intent:\/\//);
    // The app's own reading of it (rn/src/externalNavigation.ts).
    const fallback = /(?:^|[;#])S\.browser_fallback_url=([^;]+)/i.exec(address)?.[1] ?? "";
    expect(decodeURIComponent(fallback)).toBe(url);
  });
});
