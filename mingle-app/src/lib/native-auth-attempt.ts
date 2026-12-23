const STORAGE_KEY = "mingle:native-auth-attempt:v2";

/** As long as the browser can still finish the sign-in: NextAuth's OAuth cookies last 15 minutes. */
export const NATIVE_AUTH_ATTEMPT_TTL_MS = 15 * 60 * 1000;

export type NativeAuthAttempt = {
  requestId: string;
  provider: "google" | "apple";
  startedAt: number;
};

/**
 * Kept in localStorage: Android may close the app while the browser is in
 * front, and a sign-in that finished there was lost with sessionStorage.
 */
function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

export function readNativeAuthAttempt(): NativeAuthAttempt | null {
  try {
    const value = JSON.parse(storage()?.getItem(STORAGE_KEY) || "null");
    if (value
      && typeof value.requestId === "string"
      && /^[A-Za-z0-9_-]{12,128}$/.test(value.requestId)
      && (value.provider === "google" || value.provider === "apple")
      && typeof value.startedAt === "number"
      && Date.now() >= value.startedAt
      && Date.now() - value.startedAt < NATIVE_AUTH_ATTEMPT_TTL_MS) {
      return value;
    }
    storage()?.removeItem(STORAGE_KEY);
  } catch {
    // Storage is optional; the current in-memory flow still works.
  }
  return null;
}

export function saveNativeAuthAttempt(attempt: NativeAuthAttempt): void {
  try { storage()?.setItem(STORAGE_KEY, JSON.stringify(attempt)); } catch {}
}

export function clearNativeAuthAttempt(): void {
  try { storage()?.removeItem(STORAGE_KEY); } catch {}
}
