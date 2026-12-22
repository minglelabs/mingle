/**
 * `AbortSignal.timeout(ms)` for the browser. iOS 15 has no such function and
 * the app installs from iOS 15.1: calling it there throws before the request
 * is made, so the request never happens (2026-12-22: rooms on iOS 15 loaded no
 * message from the server). Client code uses this instead.
 */
export function timeoutSignal(ms: number): AbortSignal {
  if (typeof AbortSignal.timeout === "function") return AbortSignal.timeout(ms);
  const controller = new AbortController();
  setTimeout(() => controller.abort(), ms);
  return controller.signal;
}
