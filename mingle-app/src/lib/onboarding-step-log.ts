"use client";

import { buildClientApiPath } from "@/lib/api-contract";
import { isOnboardingRunId, type OnboardingLogPlatform, type OnboardingLogStep } from "@/lib/onboarding-funnel-steps";
import { isNativeShell } from "@/lib/push-prompt";

/**
 * Which onboarding screens were reached, before there is an account. A run is
 * a random id kept on the device until sign-in; only the id, the screen and
 * the platform are sent, never an answer or an account.
 */
const RUN_KEY = "mingle.onboarding.run.v1";

type RunStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

// Already sent by this page: going back and forth reports a screen once.
const sentSteps = new Set<string>();

function browserStorage(): RunStorage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

function newRunId(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(12)), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** The run on this device; made now when `start` is set. Null without one, or without storage. */
export function onboardingRunId(start: boolean, storage: RunStorage | null = browserStorage()): string | null {
  try {
    const kept = storage?.getItem(RUN_KEY);
    if (isOnboardingRunId(kept)) return kept;
    if (!start || !storage) return null;
    const run = newRunId();
    storage.setItem(RUN_KEY, run);
    return run;
  } catch {
    return null;
  }
}

export function endOnboardingRun(run: string, storage: RunStorage | null = browserStorage()): void {
  try {
    if (storage?.getItem(RUN_KEY) === run) storage.removeItem(RUN_KEY);
  } catch {
    // Nothing was kept.
  }
}

function currentPlatform(): OnboardingLogPlatform {
  if (!isNativeShell()) return "web";
  return /android/i.test(navigator.userAgent) ? "android" : "ios";
}

/**
 * Only the questions start a run (`start`). The screens after them, and the
 * sign-in itself, count only for a device that went through the questions.
 */
export function reportOnboardingStep(step: OnboardingLogStep, options: { start?: boolean } = {}): void {
  if (typeof window === "undefined") return;
  try {
    const run = onboardingRunId(options.start === true);
    if (!run) return;
    const key = `${run}:${step}`;
    if (sentSteps.has(key)) return;
    sentSteps.add(key);
    void fetch(buildClientApiPath("/log/onboarding-step"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ run, step, platform: currentPlatform() }),
      keepalive: true,
    }).then((response) => {
      if (!response.ok) sentSteps.delete(key);
      else if (step === "signed-in") endOnboardingRun(run);
    }).catch(() => sentSteps.delete(key));
  } catch {
    // Counting must never affect onboarding.
  }
}
