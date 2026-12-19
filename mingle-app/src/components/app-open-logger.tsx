"use client";

import { useSession } from "next-auth/react";
import { useEffect } from "react";
import { reportAppOpen } from "@/lib/app-open-log";
import { reportOnboardingStep } from "@/lib/onboarding-step-log";

/** Reports the first open of each UTC day for the signed-in account (src/lib/app-open-log.ts). */
export default function AppOpenLogger() {
  const { data: session, status } = useSession();
  const userId = typeof session?.user?.id === "string" ? session.user.id.trim() : "";

  useEffect(() => {
    if (status !== "authenticated" || !userId) return;
    reportAppOpen(userId);
    // Onboarding on this device ended in an account (nothing is sent without a run).
    reportOnboardingStep("signed-in");
    const handleVisible = () => {
      if (document.visibilityState !== "visible") return;
      reportAppOpen(userId);
      reportOnboardingStep("signed-in");
    };
    document.addEventListener("visibilitychange", handleVisible);
    return () => document.removeEventListener("visibilitychange", handleVisible);
  }, [status, userId]);

  return null;
}
