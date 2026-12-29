/**
 * Korean sign-ups. The phone number is one of the ways to sign in and nothing
 * asks for it (owner, 2026-12-30; it led the sign-in screen and was required
 * from 2026-11-21): My page offers to verify it. Someone who signs up with a
 * number passes the contact sync screen right after (allowed or refused in the
 * system dialog). The server can still require a number (PHONE_REQUIRED, off
 * since 2026-12-29; Korean by default: PHONE_REQUIRED_LOCALES).
 *
 * "Korean" is asked right after the language on the first screen ("한국인이신가요?",
 * many Koreans pick English), kept on the device and saved as the profile's
 * nationality (KR) once signed in. Without an answer (accounts from before the
 * question) the Korean app language counts.
 */

import { readPendingGender } from "@/components/LivePhoneDemo/live-phone-demo.preferences";
const ANSWER_KEY = "mingle.koreanAnswer.v1";
// The country picked after "no" (2026-11-24): the profile's 국적, shown as the
// flag on the avatar; separate from the languages.
const COUNTRY_KEY = "mingle.nationalityAnswer.v1";
const SYNCED_KEY = "mingle.koreanAnswer.synced.v1";

export type KoreanAnswer = "yes" | "no";

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

export function readKoreanAnswer(): KoreanAnswer | null {
  try {
    const value = storage()?.getItem(ANSWER_KEY);
    return value === "yes" || value === "no" ? value : null;
  } catch {
    return null;
  }
}

export function writeKoreanAnswer(answer: KoreanAnswer): void {
  try {
    storage()?.setItem(ANSWER_KEY, answer);
    storage()?.removeItem(SYNCED_KEY);
  } catch {
    // The language rule decides instead.
  }
}

export function readNationalityAnswer(): string | null {
  try {
    const value = storage()?.getItem(COUNTRY_KEY) ?? "";
    return /^[A-Z]{2}$/.test(value) ? value : null;
  } catch {
    return null;
  }
}

export function writeNationalityAnswer(country: string): void {
  try {
    storage()?.setItem(COUNTRY_KEY, country.toUpperCase());
    storage()?.removeItem(SYNCED_KEY);
  } catch {
    // The language's country is used instead.
  }
}

/** Whether the answer still has to be saved on the signed-in profile. */
export function isKoreanAnswerUnsynced(): boolean {
  try {
    return readKoreanAnswer() !== null && storage()?.getItem(SYNCED_KEY) !== "1";
  } catch {
    return false;
  }
}

export function markKoreanAnswerSynced(): void {
  try {
    storage()?.setItem(SYNCED_KEY, "1");
  } catch {
    // Saved again next time; harmless.
  }
}

export function isKoreanAppLocale(rawLocale: string | null | undefined): boolean {
  return (rawLocale ?? "").trim().toLowerCase().split(/[-_]/)[0] === "ko";
}

/** The answer when there is one, otherwise the Korean app language. */
export function resolveIsKorean(answer: KoreanAnswer | null, rawLocale: string | null | undefined): boolean {
  if (answer) return answer === "yes";
  return isKoreanAppLocale(rawLocale);
}

export function isKoreanUser(rawLocale: string | null | undefined): boolean {
  return resolveIsKorean(readKoreanAnswer(), rawLocale);
}

/** Query for /account/access: the app language, and the answer when there is one. */
export function appAccessQuery(rawLocale: string): string {
  const answer = readKoreanAnswer();
  const korean = answer ? `&korean=${answer === "yes" ? "1" : "0"}` : "";
  // The required number is for men (owner, 2026-12-04); the profile may not have the gender yet.
  const pendingGender = readPendingGender();
  const gender = pendingGender === "male" || pendingGender === "female" ? `&gender=${pendingGender}` : "";
  return `locale=${encodeURIComponent(rawLocale)}${korean}${gender}`;
}
