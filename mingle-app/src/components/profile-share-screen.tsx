"use client";

import { appShellCopy } from "@/i18n/app-shell-copy";
import type { AppDictionary, AppLocale } from "@/i18n";
import { buildClientApiPath } from "@/lib/api-contract";
import {
  ChevronLeft,
  Download,
  Link2,
  QrCode,
  Share2,
} from "lucide-react";
import { renderProfileQrCardDataUrl, renderStyledQrDataUrl } from "@/components/profile-qr-card";
import { useSession } from "next-auth/react";
import { formatHandle } from "@/lib/handles";
import { buildProfileLinkUrl, parseMingleProfileLink } from "@/lib/profile-link";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import SlideSurface from "@/components/slide-surface";
import { buildInviteSharedLinkMessage } from "@/i18n/invite-ticket-copy";
import { resolveInviteMessageLocale } from "@/lib/invite-message-locale";
import { useOwnInviteCode } from "@/lib/own-invite-code";
import { postNativeAndroidBackCapability } from "@/lib/native-back-handler";

type ProfileShareScreenProps = {
  dictionary: AppDictionary;
  locale: AppLocale;
  initialHandle?: string;
  initialUserId?: string;
  open?: boolean;
  onClose?: () => void;
  nativeBackPriority?: number;
  zIndex?: number;
};

type NativeBridgeWindow = Window & {
  ReactNativeWebView?: {
    postMessage?: (message: string) => void;
  };
};

type NativeQrScannerEventDetail = {
  type?: "result" | "cancel" | "error";
  value?: string;
  message?: string;
};

type NativeQrSaveEventDetail = {
  type?: "success" | "error";
  message?: string;
};

const PROFILE_SHARE_BACKGROUND = "linear-gradient(135deg, #1295e8 0%, #3569ed 52%, #7338f2 100%)";

async function copyTextToClipboard(value: string): Promise<void> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(value);
    return;
  }

  if (typeof document === "undefined") {
    throw new Error("clipboard_unavailable");
  }

  const textarea = document.createElement("textarea");
  textarea.value = value;
  textarea.setAttribute("readonly", "true");
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.appendChild(textarea);
  textarea.select();
  const copied = document.execCommand("copy");
  textarea.remove();
  if (!copied) {
    throw new Error("clipboard_copy_failed");
  }
}

const subscribeToProfileOrigin = () => () => {};
const getClientProfileOrigin = () => window.location.origin;
const getServerProfileOrigin = () => "";

export default function ProfileShareScreen({
  dictionary,
  locale,
  initialHandle = "",
  initialUserId = "",
  open = true,
  onClose,
  nativeBackPriority = 50,
  zIndex = 100,
}: ProfileShareScreenProps) {
  const router = useRouter();
  const { data: session } = useSession();
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [profileName, setProfileName] = useState("");
  const [rawHandle, setRawHandle] = useState(initialHandle.trim());
  const [profileRecordId, setProfileRecordId] = useState("");
  const [qrData, setQrData] = useState<{ profileUrl: string; dataUrl: string } | null>(null);
  const statusTimeoutRef = useRef<number | null>(null);

  const sessionUserId = session?.user?.id ?? "";
  const requestedUserId = initialUserId.trim();
  const profileUserId = requestedUserId || profileRecordId || sessionUserId;
  const fallbackUserName = dictionary.connect.userFallbackLabel
    ?? (locale === "ko" ? "HashChat 사용자" : "HashChat user");
  const name = profileName
    || (requestedUserId ? fallbackUserName : session?.user?.name?.trim() || dictionary.titles.my);
  const profileHandle = formatHandle(rawHandle);
  const profileOrigin = useSyncExternalStore(
    subscribeToProfileOrigin,
    getClientProfileOrigin,
    getServerProfileOrigin,
  );
  const profileUrl = useMemo(() => {
    if (!profileOrigin || !profileUserId) return "";
    return buildProfileLinkUrl(profileOrigin, profileUserId) ?? "";
  }, [profileOrigin, profileUserId]);
  const qrDataUrl = qrData?.profileUrl === profileUrl ? qrData.dataUrl : null;
  // Pasted under the profile link, so a friend who installs first can still type it in.
  const ownInviteCode = useOwnInviteCode(open && session?.user?.id != null);
  const shell = appShellCopy(locale);
  const cameraCopy = {
    permissionTitle: shell.cameraPermissionTitle,
    permissionBody: shell.cameraPermissionBody,
    unavailableTitle: shell.cameraUnavailableTitle,
    unavailableBody: shell.cameraUnavailableBody,
    retryLabel: shell.retry,
  };
  const copy = {
    copyLink: dictionary.profile.profileShareCopyLinkLabel ?? "Copy link",
    copied: dictionary.profile.profileShareCopiedMessage ?? "Profile link copied.",
    copyFailed: dictionary.profile.profileShareCopyFailedMessage ?? "Could not copy the profile link.",
    download: dictionary.profile.profileShareDownloadLabel ?? "Download",
    qrScan: dictionary.profile.profileShareQrScanLabel ?? "Scan QR code",
    qrLoading: dictionary.profile.profileShareQrLoadingLabel ?? "Creating your QR code...",
    qrUnavailable: dictionary.profile.profileShareQrUnavailableMessage ?? "Your profile link is not ready yet.",
    qrScannerUnavailable: dictionary.profile.profileShareQrScannerUnavailableMessage
      ?? "QR scanning is not available on this device.",
    qrInvalid: dictionary.profile.profileShareQrInvalidMessage ?? "This is not a HashChat profile QR code.",
    qrScanFailed: dictionary.profile.profileShareQrScanFailedMessage ?? "Could not process this QR code.",
    qrSaving: dictionary.profile.profileShareQrSavingLabel ?? "Saving your QR code...",
    qrDownloaded: dictionary.profile.profileShareQrDownloadedMessage ?? "QR code downloaded.",
    qrDownloadFailed: dictionary.profile.profileShareQrDownloadFailedMessage ?? "Could not download the QR code.",
    qrInstruction: dictionary.profile.profileShareQrInstruction ?? "Place the profile QR code inside the frame.",
    qrSettings: dictionary.profile.profileShareQrSettingsLabel ?? "Open settings",
    back: dictionary.profile.profileShareBackLabel ?? "Back",
  };

  useEffect(() => {
    if (!requestedUserId && !sessionUserId) return;

    let cancelled = false;
    const endpoint = requestedUserId
      ? buildClientApiPath(`/users/${encodeURIComponent(requestedUserId)}`)
      : buildClientApiPath("/profile");
    void fetch(endpoint, { cache: "no-store" })
      .then(async (response) => (response.ok
        ? response.json() as Promise<{ id?: unknown; name?: unknown; handle?: unknown }>
        : null))
      .then((data) => {
        if (cancelled || !data) return;
        if (typeof data.id === "string") setProfileRecordId(data.id.trim());
        if (typeof data.name === "string") setProfileName(data.name.trim());
        if (typeof data.handle === "string") setRawHandle(data.handle.trim());
      })
      .catch(() => {
        // The session name remains available when profile hydration fails.
      });

    return () => {
      cancelled = true;
    };
  }, [initialHandle, requestedUserId, sessionUserId]);

  useEffect(() => {
    if (!profileUrl) {
      return;
    }

    let cancelled = false;
    void renderStyledQrDataUrl(profileUrl)
      .then((dataUrl) => {
        if (!cancelled) setQrData({ profileUrl, dataUrl });
      })
      .catch(() => {
        if (!cancelled) setQrData((current) => (current?.profileUrl === profileUrl ? null : current));
      });

    return () => {
      cancelled = true;
    };
  }, [profileUrl]);

  const showStatus = useCallback((message: string) => {
    setStatusMessage(message);
    if (statusTimeoutRef.current) {
      window.clearTimeout(statusTimeoutRef.current);
    }
    statusTimeoutRef.current = window.setTimeout(() => {
      setStatusMessage(null);
      statusTimeoutRef.current = null;
    }, 2400);
  }, []);

  const navigateBack = useCallback(() => {
    if (onClose) {
      onClose();
      return;
    }
    if (window.history.length > 1) {
      router.back();
      return;
    }
    router.push(`/${locale}/mypage`);
  }, [locale, onClose, router]);

  useEffect(() => {
    if (!open) return;
    postNativeAndroidBackCapability(true);
    return () => {
      postNativeAndroidBackCapability(false);
    };
  }, [open]);

  const handleCopyLink = useCallback(async () => {
    if (!profileUrl) {
      showStatus(copy.qrUnavailable);
      return;
    }
    try {
      await copyTextToClipboard(buildInviteSharedLinkMessage(resolveInviteMessageLocale(locale), profileUrl, ownInviteCode));
      showStatus(copy.copied);
    } catch {
      showStatus(copy.copyFailed);
    }
  }, [copy.copyFailed, copy.copied, copy.qrUnavailable, locale, ownInviteCode, profileUrl, showStatus]);

  const handleOpenQrScanner = useCallback(() => {
    if (typeof window === "undefined") return;
    const bridgeWindow = window as NativeBridgeWindow;
    if (typeof bridgeWindow.ReactNativeWebView?.postMessage !== "function") {
      showStatus(copy.qrScannerUnavailable);
      return;
    }

    bridgeWindow.ReactNativeWebView.postMessage(JSON.stringify({
      type: "native_qr_scanner_open",
      payload: {
        title: copy.qrScan,
        instruction: copy.qrInstruction,
        cancelLabel: copy.back,
        settingsLabel: copy.qrSettings,
        ...cameraCopy,
      },
    }));
  }, [copy.back, copy.qrInstruction, copy.qrScan, copy.qrScannerUnavailable, copy.qrSettings, showStatus, locale]);

  const handleDownloadQr = useCallback(async () => {
    if (!qrDataUrl) {
      showStatus(copy.qrUnavailable);
      return;
    }

    let cardDataUrl: string;
    try {
      cardDataUrl = await renderProfileQrCardDataUrl({ value: profileUrl, handle: profileHandle, name });
    } catch {
      showStatus(copy.qrDownloadFailed);
      return;
    }

    const fileName = `mingle-profile-${profileUserId || "profile"}.png`;
    const bridgeWindow = window as NativeBridgeWindow;
    if (typeof bridgeWindow.ReactNativeWebView?.postMessage === "function") {
      try {
        showStatus(copy.qrSaving);
        bridgeWindow.ReactNativeWebView.postMessage(JSON.stringify({
          type: "native_qr_save",
          payload: {
            dataUrl: cardDataUrl,
            fileName,
          },
        }));
      } catch {
        showStatus(copy.qrDownloadFailed);
      }
      return;
    }

    try {
      const anchor = document.createElement("a");
      anchor.href = cardDataUrl;
      anchor.download = fileName;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      showStatus(copy.qrDownloaded);
    } catch {
      showStatus(copy.qrDownloadFailed);
    }
  }, [copy.qrDownloadFailed, copy.qrDownloaded, copy.qrSaving, copy.qrUnavailable, name, profileHandle, profileUrl, profileUserId, qrDataUrl, showStatus]);

  const handleShareProfile = useCallback(async () => {
    if (!profileUrl) {
      showStatus(copy.qrUnavailable);
      return;
    }

    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({
          title: name,
          text: dictionary.profile.shareProfile,
          url: profileUrl,
        });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }
      }
    }

    await handleCopyLink();
  }, [copy.qrUnavailable, dictionary.profile.shareProfile, name, handleCopyLink, profileUrl, showStatus]);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const handleNativeQrScannerEvent = (event: Event) => {
      const detail = (event as CustomEvent<NativeQrScannerEventDetail>).detail;
      if (!detail || detail.type !== "result" || typeof detail.value !== "string") return;

      const parsed = parseMingleProfileLink(detail.value, [window.location.origin]);
      if (!parsed) {
        showStatus(copy.qrInvalid);
        return;
      }

      router.push(`/${locale}/users/${encodeURIComponent(parsed.userId)}`);
    };

    window.addEventListener("mingle:native-qr-scanner", handleNativeQrScannerEvent);
    return () => window.removeEventListener("mingle:native-qr-scanner", handleNativeQrScannerEvent);
  }, [copy.qrInvalid, locale, router, showStatus]);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const handleNativeQrSaveEvent = (event: Event) => {
      const detail = (event as CustomEvent<NativeQrSaveEventDetail>).detail;
      if (!detail) return;
      if (detail.type === "success") {
        showStatus(copy.qrDownloaded);
      } else if (detail.type === "error") {
        showStatus(copy.qrDownloadFailed);
      }
    };

    window.addEventListener("mingle:native-qr-save", handleNativeQrSaveEvent);
    return () => window.removeEventListener("mingle:native-qr-save", handleNativeQrSaveEvent);
  }, [copy.qrDownloadFailed, copy.qrDownloaded, showStatus]);

  useEffect(() => {
    if (typeof window === "undefined") return;

    void router.prefetch(`/${locale}/mypage`);
  }, [locale, router]);

  useEffect(() => () => {
    if (statusTimeoutRef.current) {
      window.clearTimeout(statusTimeoutRef.current);
    }
  }, []);

  return (
    <SlideSurface
      open={open}
      onClose={navigateBack}
      ariaLabel={dictionary.profile.shareProfile}
      nativeBackPriority={nativeBackPriority}
      zIndex={zIndex}
      className="fixed inset-0 z-[100] flex min-h-0 w-full flex-col overflow-hidden text-slate-950"
      style={{ background: PROFILE_SHARE_BACKGROUND, touchAction: "pan-y" }}
    >
      <header
        className="grid shrink-0 grid-cols-[44px_1fr_44px] items-center px-4 text-white"
        style={{
          height: "calc(62px + env(safe-area-inset-top, 44px))",
          paddingTop: "env(safe-area-inset-top, 44px)",
        }}
      >
        <button
          type="button"
          onClick={navigateBack}
          className="flex h-11 w-11 items-center justify-center rounded-full transition active:bg-white/15"
          aria-label={copy.back}
        >
          <ChevronLeft className="rtl:-scale-x-100" size={30} strokeWidth={2.2} aria-hidden="true" />
        </button>
        <h1 className="truncate text-center text-[18px] font-semibold">{dictionary.profile.shareProfile}</h1>
        <button
          type="button"
          onClick={handleOpenQrScanner}
          className="flex h-11 w-11 items-center justify-center rounded-full bg-white/35 transition active:bg-white/50"
          aria-label={copy.qrScan}
        >
          <QrCode size={24} strokeWidth={2.1} aria-hidden="true" />
        </button>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-8 pt-8">
        <div className="mx-auto flex min-h-[300px] w-full max-w-[360px] flex-col items-center justify-center rounded-[28px] bg-white px-6 py-8 shadow-[0_16px_40px_rgba(22,50,140,0.18)]">
          {qrDataUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={qrDataUrl}
              alt={`${name} · QR`}
              className="h-60 w-60"
            />
          ) : (
            <QrCode size={92} strokeWidth={1.35} className="text-indigo-500" aria-hidden="true" />
          )}
          {qrDataUrl ? (
            <>
              <span
                className="mt-6 max-w-full truncate bg-clip-text text-center text-[24px] font-bold text-transparent"
                style={{ backgroundImage: PROFILE_SHARE_BACKGROUND }}
              >
                {profileHandle || name}
              </span>
              {profileHandle ? (
                <span className="mt-1 max-w-full truncate text-center text-[14px] font-medium text-gray-500">{name}</span>
              ) : null}
            </>
          ) : (
            <span className="mt-6 text-center text-[15px] font-semibold text-gray-500">{copy.qrLoading}</span>
          )}
        </div>

        <div className="mx-auto mt-7 grid w-full max-w-[360px] grid-cols-3 gap-3">
          <button
            type="button"
            onClick={() => void handleShareProfile()}
            className="flex min-h-[112px] flex-col items-center justify-center rounded-[22px] bg-white px-2 py-4 text-[14px] font-semibold text-slate-900 shadow-[0_12px_30px_rgba(22,50,140,0.16)] transition active:bg-white/90"
          >
            <Share2 size={30} strokeWidth={1.8} aria-hidden="true" />
            <span className="mt-3">{dictionary.profile.shareProfile}</span>
          </button>
          <button
            type="button"
            onClick={() => void handleCopyLink()}
            className="flex min-h-[112px] flex-col items-center justify-center rounded-[22px] bg-white px-2 py-4 text-[14px] font-semibold text-slate-900 shadow-[0_12px_30px_rgba(22,50,140,0.16)] transition active:bg-white/90"
          >
            <Link2 size={30} strokeWidth={1.8} aria-hidden="true" />
            <span className="mt-3">{copy.copyLink}</span>
          </button>
          <button
            type="button"
            onClick={() => void handleDownloadQr()}
            className="flex min-h-[112px] flex-col items-center justify-center rounded-[22px] bg-white px-2 py-4 text-[14px] font-semibold text-slate-900 shadow-[0_12px_30px_rgba(22,50,140,0.16)] transition active:bg-white/90"
          >
            <Download size={30} strokeWidth={1.8} aria-hidden="true" />
            <span className="mt-3">{copy.download}</span>
          </button>
        </div>
      </div>

      {statusMessage ? (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none absolute bottom-6 left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-full bg-black/70 px-4 py-2 text-[13px] font-medium text-white shadow-lg"
        >
          {statusMessage}
        </div>
      ) : null}
    </SlideSurface>
  );
}
