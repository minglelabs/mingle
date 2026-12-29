"use client";

import { useSession } from "next-auth/react";
import { useEffect, useRef } from "react";
import {
  clearPendingBirthDate,
  clearPendingDiscoverySource,
  clearPendingGender,
  clearPendingInterestLanguages,
  readPendingBirthDate,
  readPendingDiscoverySource,
  readPendingGender,
  readPendingInterestLanguages,
} from "@/components/LivePhoneDemo/live-phone-demo.preferences";
import { buildClientApiPath } from "@/lib/api-contract";
import {
  clearPendingBio,
  clearPendingHeight,
  clearPendingPhoto,
  dataUrlToFile,
  isPendingPhotoUploadedFor,
  markPendingPhotoUploaded,
  readPendingBio,
  readPendingFaceSimilarity,
  readPendingHeight,
  readPendingPhoto,
  clearPendingBlockMaleDms,
  readPendingBlockMaleDms,
} from "@/lib/pending-profile-extras";
import { PENDING_PROFILE_SYNC_EVENT } from "@/lib/pending-profile-sync-event";

export { PENDING_PROFILE_SYNC_EVENT };

type ProfileSnapshot = {
  gender?: string | null;
  birthDate?: string | null;
  heightCm?: number | null;
  interestLanguages?: unknown;
  imageObjectKey?: string | null;
  bio?: string | null;
  bioDraft?: string | null;
  faceVerified?: boolean;
};

type SendResult = "ok" | "rejected" | "failed";

const RETRY_DELAYS_MS = [1000, 3000];

/**
 * One request, tried up to three times. "rejected": the server said no to
 * what was sent (trying again cannot help). "failed": offline, a timeout or a
 * server error; tried again later.
 */
async function sendWithRetry(send: () => Promise<Response>): Promise<SendResult> {
  for (let attempt = 0; ; attempt += 1) {
    const response = await send().catch(() => null);
    if (response?.ok) return "ok";
    const status = response?.status ?? 0;
    if (status >= 400 && status < 500 && ![401, 408, 429].includes(status)) return "rejected";
    const delay = RETRY_DELAYS_MS[attempt];
    if (delay === undefined) return "failed";
    await new Promise((resolve) => window.setTimeout(resolve, delay));
  }
}

/**
 * Saves what the onboarding screens kept on the device: the first run before
 * the account existed, and since 2026-12-01 the profile questions asked later
 * (ProfileBasicsGate): gender, birth date, height, 관심 언어, the Korea trip,
 * where they heard of us, the self-introduction, and the profile photo. Runs
 * on sign-in on any page, and again when the app comes back to the front or
 * online while something is still waiting; only fills what the profile does
 * not have yet, so a returning account keeps its own.
 *
 * A photo the server refuses is dropped; the selfie check is optional, on My
 * page (owner, 2026-12-29).
 */
export default function PendingProfileSync() {
  const { status, data } = useSession();
  const userId = (data?.user as { id?: string } | undefined)?.id ?? null;
  const runningRef = useRef(false);

  useEffect(() => {
    if (status !== "authenticated" || !userId) return;

    const run = async () => {
      if (runningRef.current) return;
      const gender = readPendingGender();
      const birthDate = readPendingBirthDate();
      const heightCm = readPendingHeight();
      const interestLanguages = readPendingInterestLanguages();
      const discoverySource = readPendingDiscoverySource();
      const photo = readPendingPhoto();
      const bio = readPendingBio();
      const blockMaleDms = readPendingBlockMaleDms();
      if (!gender && !birthDate && !heightCm && interestLanguages.length === 0 && !discoverySource && !photo && !bio && !blockMaleDms) return;
      runningRef.current = true;
      try {
        const response = await fetch(buildClientApiPath("/profile"), { cache: "no-store" });
        if (!response.ok) return;
        const profile = await response.json() as ProfileSnapshot;
        const patch: Record<string, unknown> = {};
        if (gender && !profile.gender) patch.gender = gender;
        if (birthDate && !profile.birthDate) patch.birthDate = birthDate;
        if (heightCm && !profile.heightCm) patch.heightCm = heightCm;
        const hasInterest = Array.isArray(profile.interestLanguages) && profile.interestLanguages.length > 0;
        if (interestLanguages.length > 0 && !hasInterest) patch.interestLanguages = interestLanguages;
        if (bio && !profile.bioDraft?.trim() && !profile.bio?.trim()) patch.bio = bio.slice(0, 160);
        if (Object.keys(patch).length > 0) {
          const saved = await fetch(buildClientApiPath("/profile"), {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(patch),
          });
          if (!saved.ok) return;
        }
        clearPendingGender();
        clearPendingBirthDate();
        clearPendingHeight();
        clearPendingInterestLanguages();
        clearPendingBio();

        // Each of these in its own request, so a refused value never blocks the rest.
        if (discoverySource) {
          const saved = await fetch(buildClientApiPath("/profile"), {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ discoverySource }),
          }).catch(() => null);
          if (saved?.ok) clearPendingDiscoverySource();
        }
        // "Don't get new chats from men", switched on in onboarding (owner, 2026-11-29).
        if (blockMaleDms) {
          const saved = await sendWithRetry(() => fetch(buildClientApiPath("/profile"), {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ blockMaleDms: true }),
          }));
          if (saved !== "failed") clearPendingBlockMaleDms();
        }

        // The photo picked during onboarding wins over a sign-in provider's
        // picture, never over one this account uploaded itself.
        if (photo) {
          const uploadedHere = isPendingPhotoUploadedFor(userId);
          if (profile.imageObjectKey && !uploadedHere) {
            clearPendingPhoto();
            return;
          }
          if (!uploadedHere) {
            const file = await dataUrlToFile(photo, "profile.jpg");
            const uploaded = await sendWithRetry(() => {
              const form = new FormData();
              form.append("file", file);
              return fetch(buildClientApiPath("/profile/image"), { method: "POST", body: form });
            });
            // Refused: the account goes on without it and adds one when it first writes to someone.
            if (uploaded === "rejected") {
              clearPendingPhoto();
              return;
            }
            // Still on the phone: sent again when the app comes back.
            if (uploaded === "failed") return;
            markPendingPhotoUploaded(userId);
          }
          // Left by someone who passed the selfie check in an onboarding from before 2026-12-29.
          const similarity = readPendingFaceSimilarity();
          if (similarity !== null) {
            const verified = await sendWithRetry(() => fetch(buildClientApiPath("/profile/face-verification"), {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ similarity }),
            }));
            if (verified === "failed") return;
          }
          clearPendingPhoto();
        }
      } catch {
        // Offline: tried again when the app comes back.
      } finally {
        runningRef.current = false;
      }
    };

    void run();
    const again = () => {
      if (document.visibilityState === "visible") void run();
    };
    window.addEventListener(PENDING_PROFILE_SYNC_EVENT, again);
    window.addEventListener("online", again);
    document.addEventListener("visibilitychange", again);
    return () => {
      window.removeEventListener(PENDING_PROFILE_SYNC_EVENT, again);
      window.removeEventListener("online", again);
      document.removeEventListener("visibilitychange", again);
    };
  }, [status, userId]);

  return null;
}
