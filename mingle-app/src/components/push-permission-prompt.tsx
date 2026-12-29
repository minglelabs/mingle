"use client";

import { Bell } from "lucide-react";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { DEFAULT_LOCALE, isSupportedLocale } from "@/i18n";
import { resolvePushPromptCopy } from "@/i18n/push-prompt-copy";
import { whenAccountNameSettled } from "@/lib/account-name-step";
import { postNativePushRegister } from "@/lib/native-push";
import { captureMingleClientEvent } from "@/lib/posthog-client";
import { PUSH_PROMPT_CLOSED_EVENT, PUSH_PROMPT_DUE_EVENT, PUSH_PROMPT_ON_LANDING_DELAY_MS, PUSH_PROMPT_REOPEN_AWAY_MS, consumePushPromptOnLanding, isNativeShell, isPushPromptAsked, isPushPromptHeld, isWebInstallPromptDue, markPushPromptAsked, markWebInstallPromptShown, releasePushPrompt, requestPushPrompt } from "@/lib/push-prompt";
import { detectMobileOs, storeUrlFor } from "@/lib/app-store-links";
import { useNativeBannerSuppression } from "@/lib/use-native-banner-suppression";

/**
 * Says why before the system asks: "Want to know when a friend replies?",
 * shown once right after onboarding, else after a new device's first message,
 * follow or like, or when the app is opened again after a minute away (see
 * @/lib/push-prompt). In a phone's browser it asks to install the app, at
 * most once a day.
 * "Turn on notifications" lets the system prompt come up; "Not now" leaves the
 * hold to run out, and the app asks at a later launch.
 */
export default function PushPermissionPrompt() {
  const pathname = usePathname();
  const { status } = useSession();
  const pathLocale = pathname?.split("/")[1] ?? "";
  const locale = isSupportedLocale(pathLocale) ? pathLocale : DEFAULT_LOCALE;
  const copy = useMemo(() => resolvePushPromptCopy(locale), [locale]);
  const [open, setOpen] = useState(false);
  // In a phone's browser the same sheet asks to install the app.
  const [web, setWeb] = useState(false);
  useNativeBannerSuppression(open);

  useEffect(() => {
    if (status !== "authenticated") return;
    const handleDue = () => {
      if (!isNativeShell()) {
        if (!isWebInstallPromptDue()) return;
        markWebInstallPromptShown();
        setWeb(true);
        setOpen(true);
        captureMingleClientEvent("mingle_push_prompt", { step: "web_install_shown" });
        return;
      }
      if (!isPushPromptHeld() || isPushPromptAsked()) return;
      markPushPromptAsked();
      setWeb(false);
      setOpen(true);
      captureMingleClientEvent("mingle_push_prompt", { step: "shown" });
    };
    // Just after onboarding: the sheet opens by itself, once.
    let landingTimer: number | null = null;
    let left = false;
    void whenAccountNameSettled().then(() => {
      if (left || !consumePushPromptOnLanding()) return;
      landingTimer = window.setTimeout(() => { requestPushPrompt(); }, PUSH_PROMPT_ON_LANDING_DELAY_MS);
    });
    window.addEventListener(PUSH_PROMPT_DUE_EVENT, handleDue);
    // The app was left and opened again: ask now, the person may not come back tomorrow.
    let hiddenAt: number | null = null;
    const handleVisibility = () => {
      if (document.visibilityState === "hidden") {
        hiddenAt = Date.now();
        return;
      }
      if (hiddenAt !== null && Date.now() - hiddenAt >= PUSH_PROMPT_REOPEN_AWAY_MS) handleDue();
      hiddenAt = null;
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      left = true;
      if (landingTimer !== null) window.clearTimeout(landingTimer);
      window.removeEventListener(PUSH_PROMPT_DUE_EVENT, handleDue);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [status]);

  const close = useCallback((allowed: boolean) => {
    setOpen(false);
    if (web) {
      captureMingleClientEvent("mingle_push_prompt", { step: allowed ? "web_install_clicked" : "web_install_later" });
      const os = detectMobileOs(navigator.userAgent);
      if (allowed && os) window.open(storeUrlFor(os), "_blank", "noopener");
      window.dispatchEvent(new CustomEvent(PUSH_PROMPT_CLOSED_EVENT, { detail: { allowed: false } }));
      return;
    }
    captureMingleClientEvent("mingle_push_prompt", { step: allowed ? "allowed" : "later" });
    if (allowed) {
      releasePushPrompt();
      // The system prompt comes up now, on a tap that asked for it.
      postNativePushRegister();
    }
    window.dispatchEvent(new CustomEvent(PUSH_PROMPT_CLOSED_EVENT, { detail: { allowed } }));
  }, [web]);

  if (!open) return null;

  return (
    <div
      data-qa="push-permission-prompt"
      role="dialog"
      aria-modal="true"
      aria-label={copy.title}
      className="keyboard-safe fixed inset-0 z-[235] flex items-end justify-center bg-black/45"
      onClick={() => close(false)}
    >
      <div
        className="w-full max-w-[480px] rounded-t-[28px] bg-white px-5 pt-6 shadow-2xl"
        style={{ paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 20px)" }}
        onClick={(event) => event.stopPropagation()}
      >
        <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 text-[#F97316]">
          <Bell size={26} strokeWidth={2.2} aria-hidden />
        </span>
        <h2 className="mt-4 text-[1.25rem] font-extrabold leading-snug text-gray-950">{copy.title}</h2>
        <p className="mt-2 text-[0.92rem] leading-relaxed text-gray-600">{web ? copy.webBody : copy.body}</p>
        <button
          type="button"
          data-qa="push-permission-prompt-allow"
          onClick={() => close(true)}
          className="mt-5 flex h-14 w-full items-center justify-center rounded-2xl bg-[#FBBC32] text-[1rem] font-extrabold text-slate-950 active:scale-[0.985]"
        >
          {web ? copy.webAllow : copy.allow}
        </button>
        <button
          type="button"
          data-qa="push-permission-prompt-later"
          onClick={() => close(false)}
          className="mt-2 flex h-12 w-full items-center justify-center rounded-2xl text-[0.95rem] font-bold text-gray-500 active:bg-gray-100"
        >
          {copy.later}
        </button>
      </div>
    </div>
  );
}
