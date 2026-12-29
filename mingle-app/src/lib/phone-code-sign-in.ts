import { getCsrfToken } from "next-auth/react";

/**
 * Signs in with the code that was texted to a number; null when the code is wrong.
 *
 * The same request as next-auth's `signIn("phone-code", { redirect: false })`,
 * which also turns this page into the signed-in one. The page is about to be
 * loaded anew, and a new account is asked for its name first: a home that
 * started under that question used up what is shown once after a sign-up (the
 * move to Explore, "turn on notifications") before anyone saw it.
 */
export async function signInWithPhoneCode(fields: Record<string, string>, callbackUrl: string): Promise<{ url: string } | null> {
  const csrfToken = await getCsrfToken();
  const response = await fetch("/api/auth/callback/phone-code", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ ...fields, csrfToken: csrfToken ?? "", callbackUrl, json: "true" }).toString(),
  });
  const body = await response.json().catch(() => null) as { url?: unknown } | null;
  const url = typeof body?.url === "string" ? body.url : "";
  if (!response.ok || !url || new URL(url, window.location.origin).searchParams.has("error")) return null;
  return { url };
}
