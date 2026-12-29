"use client";

import { useSession } from "next-auth/react";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import NameStep from "@/components/onboarding/name-step";
// The config module, not the "@/i18n" barrel (see coin-host.tsx).
import { DEFAULT_LOCALE, resolveSupportedLocaleTag } from "@/i18n/config";
import { hasOwnAccountName, registerAccountNameAsker, renewSignedInName, settleAccountName } from "@/lib/account-name-step";
import { fetchOwnProfile } from "@/lib/own-profile-request";
import { captureMingleClientEvent } from "@/lib/posthog-client";

type Question = { accountId: string; onSaved: () => void };

/** Mounted once in the root layout: shows the name screen when it is due (see @/lib/account-name-step). */
export default function NameStepHost() {
  const { data, status } = useSession();
  const pathname = usePathname() || "";
  const locale = resolveSupportedLocaleTag(pathname.split("/").filter(Boolean)[0] ?? "") ?? DEFAULT_LOCALE;
  const isAdminPath = pathname.startsWith("/admin");
  const [question, setQuestion] = useState<Question | null>(null);

  // Right after a sign-in by number, in the page that signed in.
  useEffect(() => registerAccountNameAsker((accountId) => new Promise((resolve) => {
    setQuestion({ accountId, onSaved: resolve });
    captureMingleClientEvent("mingle_first_run_step", { step: "name_shown", from: "sign_in" });
  })), []);

  // The app was opened with an account that has no name of its own yet: it was
  // left on this screen, or made before there was one.
  const accountId = (data?.user as { id?: string } | undefined)?.id ?? "";
  const nameInSession = data?.user?.name;
  useEffect(() => {
    if (status !== "authenticated" || !accountId) return;
    if (isAdminPath || hasOwnAccountName(nameInSession)) {
      settleAccountName();
      return;
    }
    let cancelled = false;
    void fetchOwnProfile()
      .then((response) => (response.ok ? response.json() : null))
      .catch(() => null)
      .then((profile: { name?: unknown; dormant?: unknown } | null) => {
        if (cancelled) return;
        // Named on My page since: the sign-in cookie still has the old name.
        if (hasOwnAccountName(profile?.name)) void renewSignedInName().catch(() => undefined);
        // Not known (offline), or the dormant screen is up: asked another time.
        else if (profile && profile.dormant !== true) {
          setQuestion({ accountId, onSaved: () => window.location.reload() });
          captureMingleClientEvent("mingle_first_run_step", { step: "name_shown", from: "app_open" });
          return;
        }
        settleAccountName();
      });
    return () => { cancelled = true; };
  }, [accountId, isAdminPath, nameInSession, status]);

  return question ? <NameStep accountId={question.accountId} locale={locale} onSaved={question.onSaved} /> : null;
}
