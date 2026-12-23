import { createHash } from "crypto";
import type { NativeOAuthProvider } from "@/lib/native-auth-bridge";
import { prisma } from "@/lib/prisma";

/**
 * What the app's browser sign-in needs to finish, kept on the server.
 *
 * NextAuth keeps the OAuth state and PKCE verifier in cookies of the browser.
 * On an iPhone those cookies can be gone when Google sends the browser back:
 * Safari treats a page that moves on to google.com without a tap as a tracking
 * hop and deletes all its cookies about five seconds later, at most once an
 * hour. So the first Google sign-in failed with "State cookie was missing" for
 * 7 of 17 people (2026-12-19 to 12-23), and the second attempt worked.
 *
 * The start route saves the same (encrypted) cookies here under the `state` it
 * sent to Google, and the callback uses them when the browser has none. An
 * entry works once and for as long as the cookies themselves (15 minutes).
 */

export const NATIVE_OAUTH_HANDSHAKE_TTL_MS = 15 * 60 * 1000;

const STATUS = "oauth";

export type NativeOAuthHandshake = {
  provider: NativeOAuthProvider;
  /** `/api/native-auth/complete?...` of this sign-in. */
  completePath: string;
  cookies: Record<string, string>;
};

/**
 * The table is the one of `native-auth-pending-store`. The colon is not allowed
 * in a request id, so `/api/native-auth/pending` can never read an entry.
 */
function handshakeKey(state: string): string {
  return `oauth:${createHash("sha256").update(state).digest("hex")}`;
}

function parseCookies(raw: string | null): Record<string, string> | null {
  try {
    const value = JSON.parse(raw ?? "null") as unknown;
    if (!value || typeof value !== "object" || Array.isArray(value)) return null;
    const entries = Object.entries(value).filter((entry): entry is [string, string] => typeof entry[1] === "string");
    return entries.length > 0 ? Object.fromEntries(entries) : null;
  } catch {
    return null;
  }
}

function warn(action: string, error: unknown): void {
  console.warn(`[native-oauth-handshake] ${action} failed: ${error instanceof Error ? error.message.slice(0, 160) : "unknown"}`);
}

/** Never throws: without an entry the sign-in still works from the browser's cookies. */
export async function saveNativeOAuthHandshake(state: string, handshake: NativeOAuthHandshake): Promise<boolean> {
  const requestId = handshakeKey(state);
  const data = {
    status: STATUS,
    provider: handshake.provider,
    callbackUrl: handshake.completePath,
    bridgeToken: JSON.stringify(handshake.cookies),
    message: null,
    expiresAt: new Date(Date.now() + NATIVE_OAUTH_HANDSHAKE_TTL_MS),
  };
  try {
    await prisma.nativeAuthPendingResult.upsert({ where: { requestId }, create: { requestId, ...data }, update: data });
    return true;
  } catch (error) {
    warn("save", error);
    return false;
  }
}

/** Reads and removes the entry, so one `state` finishes at most one sign-in. */
export async function takeNativeOAuthHandshake(state: string): Promise<NativeOAuthHandshake | null> {
  const requestId = handshakeKey(state);
  try {
    const row = await prisma.nativeAuthPendingResult.findUnique({ where: { requestId } });
    if (!row || row.status !== STATUS) return null;
    const removed = await prisma.nativeAuthPendingResult.deleteMany({ where: { requestId } });
    if (removed.count !== 1 || row.expiresAt.getTime() <= Date.now()) return null;
    const cookies = parseCookies(row.bridgeToken);
    if (!cookies || (row.provider !== "google" && row.provider !== "apple")) return null;
    return { provider: row.provider, completePath: row.callbackUrl, cookies };
  } catch (error) {
    warn("read", error);
    return null;
  }
}

/** The sign-in finished from the browser's own cookies: the entry is no longer needed. */
export async function dropNativeOAuthHandshake(state: string): Promise<void> {
  try {
    await prisma.nativeAuthPendingResult.deleteMany({ where: { requestId: handshakeKey(state) } });
  } catch (error) {
    warn("drop", error);
  }
}
