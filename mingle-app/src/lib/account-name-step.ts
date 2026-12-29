import { getCsrfToken, getSession } from "next-auth/react";
import { DEFAULT_ACCOUNT_NAMES } from "@/i18n/profile-start-copy";

/**
 * The name of an account made with a phone number (owner, 2026-12-30).
 *
 * Apple, Google and an email sign-up bring a name along; a number does not, so
 * such an account was called "HashChat User" everywhere until its owner found
 * the profile. The name is asked right after the number, on a screen with one
 * field (`NameStepHost`, mounted once in the root layout):
 *
 * - in the page that signed in, before it reloads (`askForAccountName`). Android
 *   raises the keyboard by itself only in a page the person has touched;
 * - when the app is opened with an account that still has no name of its own.
 */

// Written with these alone a name shows as nothing (the Hangul fillers and the braille blank are not "spaces").
const INVISIBLE = /[\s\p{C}\p{Z}\u115F\u1160\u2800\u3164\uFFA0]/gu;

/** What is saved for what was typed; empty when it is no name of one's own. */
export function readTypedAccountName(typed: string): string {
  const name = typed.trim().replace(/\s+/g, " ");
  return hasOwnAccountName(name) ? name : "";
}

export function hasOwnAccountName(name: unknown): boolean {
  if (typeof name !== "string" || name.replace(INVISIBLE, "") === "") return false;
  const lower = name.trim().toLowerCase();
  return !DEFAULT_ACCOUNT_NAMES.some((entry) => entry.toLowerCase() === lower);
}

/** Who the sign-in cookie belongs to, read from the server; the page itself stays as it is. */
export async function readSignedInAccount(): Promise<{ id: string; name: string } | null> {
  const session = await getSession({ broadcast: false }).catch(() => null);
  const user = session?.user as { id?: unknown; name?: unknown } | undefined;
  const id = typeof user?.id === "string" ? user.id.trim() : "";
  return id ? { id, name: typeof user?.name === "string" ? user.name : "" } : null;
}

/** The sign-in cookie carries the name too: writes the saved one into it. */
export async function renewSignedInName(): Promise<void> {
  const csrfToken = await getCsrfToken();
  await fetch("/api/auth/session", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ csrfToken, data: {} }),
  });
}

type NameAsker = (accountId: string) => Promise<void>;
let asker: NameAsker | null = null;

export function registerAccountNameAsker(next: NameAsker): () => void {
  asker = next;
  return () => {
    if (asker === next) asker = null;
  };
}

/** Shows the screen; done once the name is saved. The caller then loads the page anew, and the screen stays until it is gone. */
export function askForAccountName(accountId: string): Promise<void> {
  return asker ? asker(accountId) : Promise.resolve();
}

let settle: () => void = () => {};
const settled = new Promise<void>((resolve) => { settle = resolve; });

/** Nobody is asked for a name in this page. */
export function settleAccountName(): void {
  settle();
}

/**
 * What opens by itself after a sign-in (the contacts screen, "turn on
 * notifications") waits for this. It never comes in a page that asks for a
 * name: that page is loaded anew once the name is saved.
 */
export function whenAccountNameSettled(): Promise<void> {
  return settled;
}
