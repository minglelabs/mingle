"use client";

import { Loader2 } from "lucide-react";
import { useCallback, useId, useLayoutEffect, useRef, useState, type FormEvent, type MouseEvent } from "react";
import { resolveNameStepCopy } from "@/i18n/name-step-copy";
import { resolveProfileStartCopy } from "@/i18n/profile-start-copy";
import { resolveSignupCopy } from "@/i18n/signup-copy";
import { readTypedAccountName, renewSignedInName } from "@/lib/account-name-step";
import { buildClientApiPath } from "@/lib/api-contract";
import { captureMingleClientEvent } from "@/lib/posthog-client";
import { useNativeBannerSuppression } from "@/lib/use-native-banner-suppression";
import { usePageTopPin } from "@/lib/use-page-top-pin";

const NAME_MAX_LENGTH = 40;

// A tap on the button must not close the keyboard first: the button would move
// away from under the finger (see phone-verify-sheet.tsx). The focus moves on
// mousedown; with pointerdown stopped too, WebKit's engine sent no click at all.
const keepFieldFocus = (event: MouseEvent) => event.preventDefault();

/**
 * One field: the name of an account made with a phone number (owner,
 * 2026-12-30). The keyboard is up from the start, the button stays right above
 * it, a tap beside the field closes it, and the keyboard's own Done sends the
 * name. There is no way past it: without a name everyone reads "HashChat User".
 */
export default function NameStep({ accountId, locale, onSaved }: { accountId: string; locale: string; onSaved: () => void }) {
  const copy = resolveNameStepCopy(locale);
  const titleId = useId();
  const formRef = useRef<HTMLFormElement | null>(null);
  const fieldRef = useRef<HTMLInputElement | null>(null);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const name = readTypedAccountName(typed);
  useNativeBannerSuppression(true);
  usePageTopPin(true);

  // In the same moment the number sheet's field goes away, so the keyboard stays up.
  useLayoutEffect(() => {
    fieldRef.current?.focus({ preventScroll: true });
  }, []);

  // Chrome on Android had moved its view down to the code field and stays there:
  // this screen's title and field were above the visible part (Galaxy S9,
  // 2026-12-30). It starts where the visible part starts; it ends above the
  // keyboard by `keyboard-safe`.
  useLayoutEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const follow = () => {
      if (formRef.current) formRef.current.style.top = `${Math.max(0, Math.round(viewport.offsetTop))}px`;
    };
    follow();
    viewport.addEventListener("resize", follow);
    viewport.addEventListener("scroll", follow);
    return () => {
      viewport.removeEventListener("resize", follow);
      viewport.removeEventListener("scroll", follow);
    };
  }, []);

  const submit = useCallback(async (event: FormEvent) => {
    event.preventDefault();
    if (busy || !name) return;
    setBusy(true);
    setFailed(false);
    const response = await fetch(buildClientApiPath("/profile"), {
      method: "PATCH",
      headers: { "Content-Type": "application/json", "x-mingle-expected-account-id": accountId },
      body: JSON.stringify({ name }),
    }).catch(() => null);
    // Signed out meanwhile: nothing can be saved here, and the page loaded anew shows the sign-in.
    if (!response?.ok && response?.status !== 401) {
      setBusy(false);
      setFailed(true);
      captureMingleClientEvent("mingle_first_run_step", { step: "name_failed" });
      return;
    }
    if (response.ok) {
      captureMingleClientEvent("mingle_first_run_step", { step: "name_saved" });
      await renewSignedInName().catch(() => undefined);
    }
    fieldRef.current?.blur();
    // Stays busy: the page is loaded anew.
    onSaved();
  }, [accountId, busy, name, onSaved]);

  const closeKeyboard = useCallback((event: MouseEvent) => {
    if (event.target instanceof Element && event.target.closest("input, button")) return;
    fieldRef.current?.blur();
  }, []);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      data-qa="name-step"
      // Over whatever a signed-in page opens by itself.
      className="fixed inset-0 z-[236] bg-[#fcfbf8] text-slate-950"
      onClick={closeKeyboard}
    >
      <form
        ref={formRef}
        onSubmit={(event) => void submit(event)}
        className="keyboard-safe absolute inset-0 mx-auto flex w-full max-w-[540px] flex-col"
        style={{ paddingTop: "env(safe-area-inset-top, 0px)" }}
      >
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain px-6 pb-3 pt-6">
          <h1 id={titleId} className="text-center text-[1.6rem] font-extrabold leading-tight tracking-[-0.02em]">{copy.title}</h1>
          <p className="mt-2 text-balance text-center text-[0.92rem] leading-snug text-slate-500 [html[lang=ko]_&]:break-keep">{copy.body}</p>
          <input
            ref={fieldRef}
            data-qa="name-step-field"
            value={typed}
            onChange={(event) => {
              setTyped(event.target.value);
              setFailed(false);
            }}
            // Not `disabled` while saving: that would close the keyboard, and open it again when saving fails.
            readOnly={busy}
            name="nickname"
            autoComplete="nickname"
            autoCapitalize="words"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="done"
            maxLength={NAME_MAX_LENGTH}
            dir="auto"
            placeholder={copy.placeholder}
            aria-label={copy.placeholder}
            aria-invalid={failed}
            className="mt-5 h-14 w-full shrink-0 rounded-[18px] border border-[#e6dfd2] bg-white px-4 text-[1.1rem] text-slate-900 shadow-[0_8px_24px_rgba(15,23,42,0.05)] outline-none placeholder:text-slate-400 focus:border-amber-400"
          />
          {failed ? (
            <p role="alert" data-qa="name-step-failed" className="mt-2.5 text-[0.88rem] font-semibold text-rose-600">
              {resolveProfileStartCopy(locale).failed}
            </p>
          ) : null}
        </div>
        <footer className="shrink-0 border-t border-gray-100 px-4 pb-[max(16px,env(safe-area-inset-bottom,0px))] pt-3 [html[data-keyboard-inset]_&]:pb-3">
          <button
            type="submit"
            data-qa="name-step-continue"
            disabled={busy || !name}
            aria-busy={busy}
            onMouseDown={keepFieldFocus}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-amber-500 text-[0.95rem] font-semibold text-white shadow-[0_16px_32px_rgba(245,158,11,0.28)] transition active:bg-amber-600 disabled:bg-slate-300 disabled:opacity-70 disabled:shadow-none"
          >
            {busy ? <Loader2 size={16} className="animate-spin" aria-hidden /> : null}
            {resolveSignupCopy(locale).continueAction}
          </button>
        </footer>
      </form>
    </div>
  );
}
