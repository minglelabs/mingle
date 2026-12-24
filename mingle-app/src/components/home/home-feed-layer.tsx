"use client";

import { useSession } from "next-auth/react";
import { lazy, Suspense, useEffect } from "react";
import { useAppAccess } from "@/components/onboarding/invite-gate";
import { clearExploreAfterSignUp } from "@/lib/first-run";

const InviteGate = lazy(() => import("@/components/onboarding/invite-gate"));
const PhoneGate = lazy(() => import("@/components/onboarding/phone-gate"));
const BannedGate = lazy(() => import("@/components/onboarding/banned-gate"));

/**
 * What the home tab adds over the feed (home is the feed again, 2026-11-23):
 * the required phone number, the invite gate and a permanent ban stop it as
 * they stop the chat list (the "say something" card that sat here is gone,
 * owner 2026-12-01). Being on screen signed in also finishes a new account's
 * move to Explore (see isExploreDueAfterSignUp).
 */
export default function HomeFeedLayer({ locale }: { locale: string }) {
  const { status: sessionStatus } = useSession();
  const { access: appAccess, setAccess: setAppAccess } = useAppAccess(sessionStatus === "authenticated", locale);
  const gated = sessionStatus === "authenticated" && appAccess && !appAccess.allowed;
  useEffect(() => {
    if (sessionStatus === "authenticated") clearExploreAfterSignUp();
  }, [sessionStatus]);

  return (
    <>
      {gated ? (
        <Suspense fallback={null}>
          {appAccess.reason === "banned"
            ? <BannedGate locale={locale} />
            : appAccess.reason === "needs_phone" || appAccess.reason === "needs_phone_in_korea"
              ? <PhoneGate locale={locale} onAccess={setAppAccess} inKorea={appAccess.reason === "needs_phone_in_korea"} />
              : <InviteGate locale={locale} onAccess={setAppAccess} />}
        </Suspense>
      ) : null}
    </>
  );
}
