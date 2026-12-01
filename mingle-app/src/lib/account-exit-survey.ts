/**
 * The two questions asked before an account is deleted or deactivated (owner,
 * 2026-12-01): "were you satisfied with HashChat?" (two big buttons), then why
 * they are leaving, asked of satisfied people too. The answer goes along with
 * the delete/deactivate request and is kept in the event log
 * (@/server/account-exit-survey); staff see it on the account's profile.
 */
export const ACCOUNT_EXIT_REASONS = [
  // Not many people of the nationality they want to meet.
  "no_match",
  // Could not work out how to use the app.
  "hard_to_use",
  // Too many scam or fake accounts.
  "fake_accounts",
  "expensive",
  // Translation or interpreting did not work well.
  "translation",
  // Not the look or the way of using they wanted.
  "ui",
  "other",
] as const;

export type AccountExitReason = (typeof ACCOUNT_EXIT_REASONS)[number];
export type AccountExitAction = "withdraw" | "deactivate";

export type AccountExitSurveyAnswer = {
  satisfied: boolean;
  reasons: AccountExitReason[];
};

/** What the client sent, kept only if it is a real answer: known reasons, each once. */
export function sanitizeAccountExitSurvey(raw: unknown): AccountExitSurveyAnswer | null {
  if (!raw || typeof raw !== "object") return null;
  const input = raw as { satisfied?: unknown; reasons?: unknown };
  if (typeof input.satisfied !== "boolean") return null;
  const given = Array.isArray(input.reasons) ? input.reasons : [];
  const reasons = ACCOUNT_EXIT_REASONS.filter((reason) => given.includes(reason));
  return { satisfied: input.satisfied, reasons };
}

export function toggleAccountExitReason(selected: AccountExitReason[], reason: AccountExitReason): AccountExitReason[] {
  return selected.includes(reason) ? selected.filter((item) => item !== reason) : [...selected, reason];
}
