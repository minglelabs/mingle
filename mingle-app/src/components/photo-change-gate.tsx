"use client";

import { Camera, ChevronLeft, Loader2 } from "lucide-react";
import { usePathname } from "next/navigation";
import { signOut, useSession } from "next-auth/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import SlideSurface from "@/components/slide-surface";
import { profilePhotoGalleryLabels } from "@/i18n/compose-photo-copy";
// The config module, not the "@/i18n" barrel (see coin-host.tsx).
import { DEFAULT_LOCALE, resolveSupportedLocaleTag } from "@/i18n/config";
import { resolveDormantAccountCopy } from "@/i18n/dormant-account-copy";
import { resolveFirstMessageGateCopy } from "@/i18n/first-message-gate-copy";
import { resolvePhotoChangeCopy, resolvePhotoChangeReasonText } from "@/i18n/photo-change-copy";
import { pickProfilePhotoFromAppGallery } from "@/lib/native-photo-gallery";
import { fetchOwnProfile } from "@/lib/own-profile-request";
import { isTapFreeWhilePhotoChangeDue } from "@/lib/photo-change-gate";
import { captureMingleClientEvent } from "@/lib/posthog-client";
import { uploadProfilePhotoWithFaceCheck } from "@/lib/profile-photo-upload";

const READ_AGAIN_AFTER_MS = 10 * 60_000;

/**
 * Staff asked this member for another profile photo (owner, 2026-12-30;
 * src/server/photo-change-request.ts). They can look around, but the first tap
 * on anything does nothing except slide this screen in. It closes like any other
 * screen (arrow, back, edge swipe; owner, 2026-12-31) and is back at the next
 * tap, until there is a new photo. My page stays open.
 */
export default function PhotoChangeGate() {
  const { status, data } = useSession();
  const userId = (data?.user as { id?: string } | undefined)?.id ?? null;
  const locale = resolveSupportedLocaleTag((usePathname() || "").split("/")[1] ?? "") ?? DEFAULT_LOCALE;
  const copy = resolvePhotoChangeCopy(locale);
  const photoCopy = resolveFirstMessageGateCopy(locale);
  // Whose photo is asked for, and the photo to change.
  const [request, setRequest] = useState<{ userId: string; image: string | null; reason: string | null } | null>(null);
  const [open, setOpen] = useState(false);
  const [photo, setPhoto] = useState<"idle" | "busy" | "no_face" | "failed">("idle");
  const inputRef = useRef<HTMLInputElement | null>(null);
  const readAtRef = useRef(0);
  const due = status === "authenticated" && request !== null && request.userId === userId;

  // As the app opens, and when it comes back after a while: the web view can live for days.
  useEffect(() => {
    if (status !== "authenticated" || !userId) return;
    let cancelled = false;
    const read = async () => {
      readAtRef.current = Date.now();
      const response = await fetchOwnProfile().catch(() => null);
      const profile = response?.ok ? await response.json().catch(() => null) as { photoChangeRequested?: unknown; image?: unknown; photoChangeReason?: unknown } | null : null;
      // Offline: what is known stays.
      if (cancelled || !profile) return;
      setRequest(profile.photoChangeRequested === true ? { userId, image: typeof profile.image === "string" ? profile.image : null, reason: typeof profile.photoChangeReason === "string" ? profile.photoChangeReason : null } : null);
      if (profile.photoChangeRequested !== true) setOpen(false);
    };
    const back = () => {
      if (!document.hidden && Date.now() - readAtRef.current > READ_AGAIN_AFTER_MS) void read();
    };
    void read();
    document.addEventListener("visibilitychange", back);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", back);
    };
  }, [status, userId]);

  // Before any of the page's own handlers.
  useEffect(() => {
    if (!due || open) return;
    const stop = (event: MouseEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      if (isTapFreeWhilePhotoChangeDue(window.location.pathname, target)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      setPhoto("idle");
      setOpen(true);
      captureMingleClientEvent("mingle_photo_change_gate", { step: "shown" });
    };
    window.addEventListener("click", stop, true);
    return () => window.removeEventListener("click", stop, true);
  }, [due, open]);

  const upload = useCallback(async (file: File) => {
    setPhoto("busy");
    const result = await uploadProfilePhotoWithFaceCheck(file, userId);
    if (result.status !== "uploaded") {
      setPhoto(result.status);
      captureMingleClientEvent("mingle_photo_change_gate", { step: result.status });
      return;
    }
    captureMingleClientEvent("mingle_photo_change_gate", { step: "changed" });
    setPhoto("idle");
    setOpen(false);
    setRequest((current) => (current ? { ...current, userId: "" } : null));
    toast(copy.changed);
  }, [copy.changed, userId]);

  const close = useCallback(() => {
    setOpen(false);
    captureMingleClientEvent("mingle_photo_change_gate", { step: "closed" });
  }, []);

  const pick = useCallback(async () => {
    const picked = await pickProfilePhotoFromAppGallery(profilePhotoGalleryLabels(locale));
    if (picked === "unavailable") inputRef.current?.click();
    else if (picked) await upload(picked);
  }, [locale, upload]);

  // Kept while it slides out.
  if (!request) return null;
  const reasonText = resolvePhotoChangeReasonText(locale, request.reason);
  const notice = photo === "no_face" ? photoCopy.photoNoFace : photo === "failed" ? photoCopy.photoFailed : null;

  return (
    <SlideSurface
      open={due && open}
      nativeBackPriority={100}
      onClose={close}
      ariaLabel={copy.title}
      className="fixed inset-0 z-[228] flex min-h-0 w-full flex-col overflow-hidden bg-white text-slate-950"
    >
      <header
        className="flex shrink-0 items-center px-4"
        style={{ height: "calc(54px + env(safe-area-inset-top, 0px))", paddingTop: "env(safe-area-inset-top, 0px)" }}
      >
        <button
          type="button"
          data-qa="photo-change-close"
          aria-label={photoCopy.close}
          onClick={close}
          className="flex h-10 w-10 items-center justify-center rounded-full transition active:bg-gray-100"
        >
          <ChevronLeft className="rtl:-scale-x-100" size={25} strokeWidth={2.1} aria-hidden="true" />
        </button>
      </header>
      <div
        data-qa="photo-change-gate"
        className="flex min-h-0 flex-1 flex-col overflow-y-auto px-7 text-center"
        style={{ paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 16px)" }}
      >
        <div className="my-auto flex w-full flex-col items-center py-6">
          <button
            type="button"
            aria-label={copy.action}
            disabled={photo === "busy"}
            onClick={() => void pick()}
            className="relative h-36 w-36 rounded-full border-2 border-dashed border-amber-300 bg-amber-50 p-1.5"
          >
            {request.image ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={request.image} alt="" className="h-full w-full rounded-full object-cover opacity-60" />
            ) : null}
            <span className="absolute -bottom-0.5 -end-0.5 flex h-11 w-11 items-center justify-center rounded-full border-[3px] border-white bg-[#F97316] text-white" aria-hidden="true">
              <Camera size={20} strokeWidth={2.2} />
            </span>
          </button>
          <h1 className="mt-7 text-[24px] font-bold leading-tight">{copy.title}</h1>
          {reasonText ? <p data-qa="photo-change-reason" className="mt-4 max-w-[340px] text-balance rounded-2xl bg-amber-50 px-4 py-3 text-[15.5px] font-semibold leading-snug text-amber-900">{reasonText}</p> : null}
          <p className="mt-3 max-w-[340px] text-balance text-[15.5px] leading-relaxed text-slate-600">{copy.body}</p>
          {notice ? <p role="alert" className="mt-4 text-[14px] font-semibold leading-snug text-rose-600">{notice}</p> : null}
        </div>
        <input
          ref={inputRef}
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
          data-qa="photo-change-pick"
          disabled={photo === "busy"}
          onClick={() => void pick()}
          className="mx-auto flex h-14 w-full max-w-[420px] shrink-0 items-center justify-center gap-2 rounded-2xl bg-[#F97316] px-5 text-[16px] font-bold text-white transition active:scale-[0.985] disabled:opacity-60"
        >
          {photo === "busy" ? <Loader2 size={18} className="animate-spin" aria-hidden="true" /> : null}
          {photo === "busy" ? photoCopy.photoChecking : copy.action}
        </button>
        <button
          type="button"
          data-qa="photo-change-sign-out"
          onClick={() => void signOut({ callbackUrl: `/${locale}` })}
          className="mx-auto mt-2 h-11 shrink-0 px-4 text-[14px] font-semibold text-slate-500 underline-offset-4 active:underline"
        >
          {resolveDormantAccountCopy(locale).signOut}
        </button>
      </div>
    </SlideSurface>
  );
}
