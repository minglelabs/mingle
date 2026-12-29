/**
 * Every screen between opening the app signed out and having an account, in
 * the order they are shown (owner, 2026-12-19: "온보딩 과정에서 이탈 … 추가해").
 * The questions are FIRST_RUN_ONBOARDING_STEPS (LanguageOnboardingModal); a
 * test keeps the two in step. "selfie-check" is the men's face check, opened from
 * the photo screen once a photo is picked (2026-12-29: was it the photo or the
 * selfie they left at?).
 */
export const ONBOARDING_FUNNEL_STEPS = [
  "language", "interest-language",
  "nationality",
  "gender", "height", "birth-date",
  "discovery-source",
  "profile-photo", "selfie-check", "bio",
  "sign-in", "signed-in",
] as const;
/** "I already have an account" was tapped: no new member, left out of the funnel. */
export const ONBOARDING_HAVE_ACCOUNT = "have-account";

export type OnboardingFunnelStep = (typeof ONBOARDING_FUNNEL_STEPS)[number];
export type OnboardingLogStep = OnboardingFunnelStep | typeof ONBOARDING_HAVE_ACCOUNT;

export const ONBOARDING_STEP_EVENT = "onboarding_step";
export const ONBOARDING_LOG_PLATFORMS = ["ios", "android", "web"] as const;
export type OnboardingLogPlatform = (typeof ONBOARDING_LOG_PLATFORMS)[number];

const RUN_ID = /^[a-z0-9]{16,40}$/;

export function isOnboardingRunId(value: unknown): value is string {
  return typeof value === "string" && RUN_ID.test(value);
}

export function isOnboardingLogStep(value: unknown): value is OnboardingLogStep {
  return value === ONBOARDING_HAVE_ACCOUNT || (ONBOARDING_FUNNEL_STEPS as readonly unknown[]).includes(value);
}
