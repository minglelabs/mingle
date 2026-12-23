import { isNativeShell } from "@/lib/push-prompt";

/**
 * Google / Apple sign-in from the Android app happens in the phone's browser
 * app, so the sign-in screen cannot see how it goes. Until 2026-12-24 its
 * buttons stayed locked for three minutes when someone came back without
 * finishing, or when no browser opened at all, and people left the app there.
 * (The iPhone shows its own sheet and reports a cancel.)
 */

/** Back in the app with no result yet: one that is on its way still gets this long. */
export const SIGN_IN_RETURN_GRACE_MS = 2_500;
/** The app never went to the background: no browser opened. */
export const SIGN_IN_NEVER_LEFT_MS = 6_000;

export function signsInWithBrowserApp(): boolean {
  return isNativeShell() && /android/i.test(navigator.userAgent);
}

type PageVisibility = Pick<Document, "visibilityState" | "addEventListener" | "removeEventListener">;

/** Calls `onBack` once, when the person is looking at the app again and nothing came. Returns a stop function. */
export function watchReturnFromBrowser(onBack: () => void, page: PageVisibility = document): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stop = () => {
    clearTimeout(timer);
    page.removeEventListener("visibilitychange", onVisibilityChange);
  };
  const waitThenGiveUp = (ms: number) => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      stop();
      onBack();
    }, ms);
  };
  function onVisibilityChange() {
    if (page.visibilityState === "hidden") clearTimeout(timer);
    else waitThenGiveUp(SIGN_IN_RETURN_GRACE_MS);
  }
  page.addEventListener("visibilitychange", onVisibilityChange);
  waitThenGiveUp(SIGN_IN_NEVER_LEFT_MS);
  return stop;
}

/** The app passes this address on to the phone, which knows no `intent:` app and opens the fallback in the browser. */
export function buildPhoneBrowserUrl(url: string): string {
  return `intent://sign-in#Intent;scheme=https;S.browser_fallback_url=${encodeURIComponent(url)};end`;
}

/**
 * Opens the sign-in page a second time while the app still waits for the first.
 * App 2.6.5 and older refuse another `native_auth_start` for three minutes
 * (`native_auth_already_in_flight`). A hidden frame, so that a failure leaves
 * the sign-in screen as it is.
 */
export function openInPhoneBrowser(url: string): void {
  const frame = document.createElement("iframe");
  frame.hidden = true;
  frame.src = buildPhoneBrowserUrl(url);
  document.body.appendChild(frame);
  setTimeout(() => frame.remove(), 5_000);
}
