"use client";

import { Check, Loader2, ScanFace, ShieldCheck, X } from "lucide-react";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { profilePhotoGalleryLabels } from "@/i18n/compose-photo-copy";
import { resolveFirstMessageGateCopy } from "@/i18n/first-message-gate-copy";
import { DEFAULT_LOCALE, isSupportedLocale } from "@/i18n";
import { registerFirstMessageSetupHandler, type FirstMessageNeed } from "@/lib/first-message-setup";
import { pickProfilePhotoFromAppGallery } from "@/lib/native-photo-gallery";
import { uploadProfilePhotoWithFaceCheck } from "@/lib/profile-photo-upload";
import { captureMingleClientEvent } from "@/lib/posthog-client";
import { useNativeBannerSuppression } from "@/lib/use-native-banner-suppression";
import { registerNativeBackHandler } from "@/lib/native-back-handler";

type PendingRequest = { needs: FirstMessageNeed[]; resolve: (ok: boolean) => void };

/**
 * The sheet shown when a first room with someone new is refused with
 * `first_message_setup` (see @/lib/first-message-setup): add a profile
 * photo that shows a face. Not asked when the person follows you. (The number
 * and the selfie check are optional since 2026-12-29.)
 */
export default function FirstMessageGate() {
  const pathname = usePathname();
  const pathLocale = pathname?.split("/")[1] ?? "";
  const locale = isSupportedLocale(pathLocale) ? pathLocale : DEFAULT_LOCALE;
  const copy = useMemo(() => resolveFirstMessageGateCopy(locale), [locale]);

  const [request, setRequest] = useState<PendingRequest | null>(null);
  const requestRef = useRef<PendingRequest | null>(null);
  const [photo, setPhoto] = useState<"idle" | "busy" | "done" | "no_face" | "failed">("idle");
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  useNativeBannerSuppression(request !== null);

  useEffect(() => registerFirstMessageSetupHandler((nextNeeds) => new Promise<boolean>((resolve) => {
    // A second action while the sheet is open is dropped.
    if (requestRef.current) {
      resolve(false);
      return;
    }
    const next = { needs: nextNeeds, resolve };
    requestRef.current = next;
    setRequest(next);
    setPhoto("idle");
    captureMingleClientEvent("mingle_first_message_gate", { step: "shown", needs: nextNeeds.join(",") });
  })), []);

  const finish = useCallback((ok: boolean) => {
    const current = requestRef.current;
    requestRef.current = null;
    current?.resolve(ok);
    setRequest(null);
    captureMingleClientEvent("mingle_first_message_gate", { step: ok ? "completed" : "closed" });
  }, []);

  // Android back closes the sheet (QA 2026-11-29: it left the app).
  const sheetOpen = request !== null;
  useEffect(() => {
    if (!sheetOpen) return;
    return registerNativeBackHandler(() => {
      finish(false);
      return true;
    }, 60);
  }, [finish, sheetOpen]);

  const upload = useCallback(async (file: File) => {
    setPhoto("busy");
    const result = await uploadProfilePhotoWithFaceCheck(file);
    setPhoto(result.status === "uploaded" ? "done" : result.status);
    if (result.status === "uploaded") captureMingleClientEvent("mingle_first_message_gate", { step: "photo_added" });
  }, []);

  const pickPhoto = useCallback(async () => {
    const picked = await pickProfilePhotoFromAppGallery(profilePhotoGalleryLabels(locale));
    if (picked === "unavailable") fileInputRef.current?.click();
    else if (picked) await upload(picked);
  }, [locale, upload]);

  if (!request) return null;

  const done = photo === "done";
  const notice = photo === "no_face" ? copy.photoNoFace : photo === "failed" ? copy.photoFailed : null;

  return (
    <div
      data-qa="first-message-gate"
      role="dialog"
      aria-modal="true"
      aria-label={copy.title}
      className="keyboard-safe fixed inset-0 z-[230] flex items-end justify-center bg-black/45"
      onClick={(event) => {
        if (event.target === event.currentTarget) finish(false);
      }}
    >
      <div
        className="relative w-full max-w-[480px] rounded-t-[28px] bg-white px-5 pt-6 shadow-2xl"
        style={{ paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 20px)" }}
      >
        <button
          type="button"
          aria-label={copy.close}
          onClick={() => finish(false)}
          className="absolute end-3 top-3 flex h-10 w-10 items-center justify-center rounded-full text-gray-500 active:bg-gray-100"
        >
          <X size={20} strokeWidth={2.2} />
        </button>
        <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 text-[#F97316]">
          <ShieldCheck size={26} strokeWidth={2.2} aria-hidden />
        </span>
        <h2 className="mt-4 pe-8 text-[1.25rem] font-extrabold leading-snug text-gray-950">{copy.title}</h2>

        <div className="mt-5 space-y-3">
            <div data-qa="first-message-gate-photo" className="flex items-center gap-3 rounded-2xl border border-gray-200 px-4 py-3.5">
              <ScanFace size={22} strokeWidth={2} className="shrink-0 text-gray-700" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block text-[0.95rem] font-semibold text-gray-900">{copy.photoRow}</span>
                {!done ? <span className="mt-0.5 block text-[0.8rem] leading-snug text-gray-500">{copy.photoHint}</span> : null}
              </span>
              {!done ? (
                <button
                  type="button"
                  data-qa="first-message-gate-photo-action"
                  disabled={photo === "busy"}
                  onClick={() => void pickPhoto()}
                  className="shrink-0 rounded-full bg-gray-950 px-4 py-2 text-[0.85rem] font-bold text-white active:scale-[0.97]"
                >
                  {photo === "busy" ? <Loader2 size={16} className="animate-spin" aria-label={copy.photoChecking} /> : copy.photoAction}
                </button>
              ) : (
                <span className="flex shrink-0 items-center gap-1 text-[0.85rem] font-bold text-emerald-600">
                  <Check size={16} strokeWidth={3} aria-hidden />{copy.done}
                </span>
              )}
            </div>
        </div>

        {notice ? <p role="alert" className="mt-3 text-[0.85rem] font-semibold leading-snug text-rose-600">{notice}</p> : null}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            if (file) void upload(file);
          }}
        />

        <button
          type="button"
          data-qa="first-message-gate-continue"
          disabled={!done}
          onClick={() => finish(true)}
          className="mt-5 flex h-14 w-full items-center justify-center rounded-2xl bg-[#F97316] text-[1rem] font-extrabold text-white transition active:scale-[0.985] disabled:bg-gray-200 disabled:text-gray-400"
        >
          {copy.continueLabel}
        </button>
      </div>
    </div>
  );
}
