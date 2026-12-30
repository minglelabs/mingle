import type { Metadata, Viewport } from "next";
import { getServerSession } from "next-auth";
import { headers } from "next/headers";
import { resolveAppSupportedLocaleTag } from "@/i18n/mingle-locales";
import { getLocaleDirection, LOCALE_REQUEST_HEADER } from "@/i18n/text-direction";
import { Analytics } from "@vercel/analytics/next";
import { AlertCircle, Check, Loader2 } from "lucide-react";
import type { ReactNode } from "react";
import { preconnect } from "react-dom";
import { Toaster } from "sonner";
import AppLocalePreferenceSync from "@/components/app-locale-preference-sync";
import CoinHost from "@/components/coins/coin-host";
import ContactSyncHost from "@/components/contacts/contact-sync-host";
import ProfileBasicsGate from "@/components/profile-basics-gate";
import PendingProfileSync from "@/components/pending-profile-sync";
import DormantAccountGate from "@/components/dormant-account-gate";
import PhotoChangeGate from "@/components/photo-change-gate";
import PostCallHost from "@/components/post-call/post-call-host";
import { CHAT_LIST_POPSTATE_SCRIPT } from "@/lib/chat-list-popstate";
import { FIRST_RUN_COVER_SCRIPT } from "@/lib/first-run-cover";
import FirstMessageGate from "@/components/first-message-gate";
import DmOpenCoinsGate from "@/components/dm-open-coins-gate";
import KeyboardInsetVar from "@/components/keyboard-inset-var";
import MicrophoneRefusedNotice from "@/components/microphone-refused-notice";
import IosEdgeSwipeGuard from "@/components/ios-edge-swipe-guard";
import PushPermissionPrompt from "@/components/push-permission-prompt";
import AppOpenLogger from "@/components/app-open-logger";
import LastSignInMethodRecorder from "@/components/last-sign-in-method-recorder";
import { AuthSessionProvider } from "@/components/auth-session-provider";
import MobileCanvasShell from "@/components/mobile-canvas-shell";
import OnBody from "@/components/on-body";
import NameStepHost from "@/components/onboarding/name-step-host";
import NativeBannerRouteGuard from "@/components/native-banner-route-guard";
import UiDiagnosticsProbe from "@/components/ui-diagnostics-probe";
import HydrationMark from "@/components/hydration-mark";
import {
  DeferredNativeConversationShareOverlay,
  DeferredNativeProfileLinkOverlay,
} from "@/components/deferred-native-overlays";
import NativePushTapReceiver from "@/components/native-push-tap-receiver";
import NativeShareInboxReceiver from "@/components/native-share-inbox-receiver";
import WebViewStateRestore from "@/components/webview-state-restore";
import NativeStartupReadyReporter from "@/components/native-startup-ready-reporter";
import RouteTransitionCurtain from "@/components/route-transition-curtain";
import PostHogAnalyticsProvider from "@/components/posthog-analytics-provider";
import { DeviceAudioCaptureSwitchProvider } from "@/context/device-audio-capture-switch";
import { TtsSettingsProvider } from "@/context/tts-settings";
import { getAuthOptions } from "@/lib/auth-options";
import { resolveDeviceAudioCaptureSwitch } from "@/lib/device-audio-capture-switch";
import { MOBILE_CANVAS_BOOTSTRAP_SCRIPT } from "@/lib/mobile-canvas-bootstrap";
import { NATIVE_QUERY_RECOVERY_SCRIPT } from "@/lib/native-query-recovery";
import { SCRIPT_LOAD_RECOVERY_SCRIPT } from "@/lib/script-load-recovery";
import { resolvePostHogBrowserConfig } from "@/lib/posthog-browser-config";
import { buildProfilePhotoRouteScript, isProfilePhotoCutOff, storedPhotoBase } from "@/lib/profile-photo-route";
import { DEFAULT_LOCALE } from "@/i18n";
import { siteLinkPreviewMetadata } from "@/lib/share-og";
import { resolveSharePreviewLocale } from "@/i18n/share-preview-copy";
import { readRequestCountry } from "@/server/request-country";
import "./globals.css";

function toMetadataBaseUrl(raw?: string): URL | undefined {
  const value = raw?.trim();
  if (!value) return undefined;
  const normalized = /^https?:\/\//i.test(value) ? value : `https://${value}`;
  try {
    return new URL(normalized);
  } catch {
    return undefined;
  }
}

const metadataBase =
  toMetadataBaseUrl(process.env.NEXT_PUBLIC_SITE_URL) ??
  toMetadataBaseUrl(process.env.NEXTAUTH_URL) ??
  toMetadataBaseUrl(process.env.VERCEL_PROJECT_PRODUCTION_URL) ??
  toMetadataBaseUrl(process.env.VERCEL_URL);

const TOAST_BOTTOM_OFFSET = "calc(env(safe-area-inset-bottom, 0px) + 108px)";

// Vercel Analytics loads /_vercel/insights/script.js, which only Vercel's edge
// serves. Elsewhere (Railway) that request renders a 404 page on the server on
// every launch, competing with the first screen's own requests.
const VERCEL_ANALYTICS_ENABLED = process.env.VERCEL === "1";

/** Origin of the public profile-image bucket (avatars on the first screen). */
function resolveProfileImageOrigin(): string | null {
  const base = storedPhotoBase();
  return base ? new URL(base).origin : null;
}

// The app root's link preview, in the page's language: the route's locale the
// proxy forwards (`/ja/...`), else the visitor's Accept-Language, else English.
export async function generateMetadata(): Promise<Metadata> {
  const requestHeaders = await headers();
  const locale = resolveSharePreviewLocale({
    routeLocale: requestHeaders.get(LOCALE_REQUEST_HEADER),
    acceptLanguage: requestHeaders.get("accept-language"),
  });
  return {
    metadataBase,
    icons: {
      icon: "/favicon.ico",
    },
    ...siteLinkPreviewMetadata(locale),
  };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1.0,
  userScalable: false,
  viewportFit: "cover",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  const session = await getServerSession(getAuthOptions());
  const postHogConfig = resolvePostHogBrowserConfig();
  // Read per request (this layout is dynamic: the session reads cookies), so a
  // Railway env change turns device-audio capture off without a store release.
  const deviceAudioCaptureSwitch = resolveDeviceAudioCaptureSwitch();
  const requestHeaders = await headers();
  // Some countries block the addresses the profile photos live on.
  const country = readRequestCountry(requestHeaders);
  const profileImageOrigin = resolveProfileImageOrigin();
  // The first cards' avatars come from this origin: open its connection while
  // the page's scripts load instead of after the feed answers.
  if (profileImageOrigin && !isProfilePhotoCutOff("stored", country)) preconnect(profileImageOrigin);
  // The proxy forwards the route's locale (`/ar/...`); Arabic etc. render right to left.
  const htmlLocale =
    resolveAppSupportedLocaleTag(requestHeaders.get(LOCALE_REQUEST_HEADER) ?? "") ?? DEFAULT_LOCALE;

  return (
    <html lang={htmlLocale} dir={getLocaleDirection(htmlLocale)} suppressHydrationWarning>
      <body className="antialiased">
        <script
          id="mingle-native-query-recovery"
          dangerouslySetInnerHTML={{ __html: NATIVE_QUERY_RECOVERY_SCRIPT }}
        />
        <script
          id="mingle-profile-photo-route"
          dangerouslySetInnerHTML={{ __html: buildProfilePhotoRouteScript({ country }) }}
        />
        <script
          id="mingle-mobile-canvas-bootstrap"
          dangerouslySetInnerHTML={{ __html: MOBILE_CANVAS_BOOTSTRAP_SCRIPT }}
        />
        <script
          id="mingle-first-run-cover"
          dangerouslySetInnerHTML={{ __html: FIRST_RUN_COVER_SCRIPT }}
        />
        <script
          id="mingle-script-load-recovery"
          dangerouslySetInnerHTML={{ __html: SCRIPT_LOAD_RECOVERY_SCRIPT }}
        />
        <script
          id="mingle-chat-list-popstate"
          dangerouslySetInnerHTML={{ __html: CHAT_LIST_POPSTATE_SCRIPT }}
        />
        <HydrationMark />
        <AppLocalePreferenceSync />
        <TtsSettingsProvider>
          <AuthSessionProvider session={session}>
            <PostHogAnalyticsProvider
              projectToken={postHogConfig?.projectToken ?? null}
              host={postHogConfig?.host ?? null}
            >
              <MobileCanvasShell>
                <DeviceAudioCaptureSwitchProvider value={deviceAudioCaptureSwitch}>
                  {children}
                </DeviceAudioCaptureSwitchProvider>
                {/* What can come up over any screen, an open chat room included. */}
                <OnBody>
                  <DeferredNativeProfileLinkOverlay />
                  <DeferredNativeConversationShareOverlay />
                  <PendingProfileSync />
                  <DormantAccountGate />
                  <PhotoChangeGate />
                  <PostCallHost />
                  <FirstMessageGate />
                  <DmOpenCoinsGate />
                  <PushPermissionPrompt />
                  <NameStepHost />
                  <NativeShareInboxReceiver />
                </OnBody>
                {/* These three go to <body> by themselves. */}
                <CoinHost />
                <ContactSyncHost />
                <ProfileBasicsGate />
                <KeyboardInsetVar />
                <MicrophoneRefusedNotice />
                <IosEdgeSwipeGuard />
                <AppOpenLogger />
                <LastSignInMethodRecorder />
                <NativePushTapReceiver />
                <NativeBannerRouteGuard />
                <UiDiagnosticsProbe />
                <WebViewStateRestore />
                <NativeStartupReadyReporter />
                <RouteTransitionCurtain />
              </MobileCanvasShell>
              <Toaster
                position="bottom-center"
                closeButton={false}
                offset={{ bottom: TOAST_BOTTOM_OFFSET }}
                mobileOffset={{ bottom: TOAST_BOTTOM_OFFSET }}
                icons={{
                  success: (
                    <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
                      <Check className="h-3 w-3" strokeWidth={3} />
                    </span>
                  ),
                  error: (
                    <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-rose-100 text-rose-600">
                      <AlertCircle className="h-3 w-3" strokeWidth={2.5} />
                    </span>
                  ),
                  loading: <Loader2 className="h-4 w-4 animate-spin text-amber-500" />,
                }}
                toastOptions={{
                  classNames: {
                    toast: "!rounded-full !border !border-gray-200 !bg-white !px-4 !py-2.5 !shadow-[0_4px_16px_rgba(15,23,42,0.14),0_1px_4px_rgba(15,23,42,0.07)] !gap-2 !min-h-0",
                    content: "!flex !items-center !gap-2",
                    title: "!text-[14px] !font-medium !text-gray-800",
                    icon: "!m-0 !h-auto !w-auto",
                    success: "!text-gray-800",
                    error: "!text-gray-800",
                    loading: "!text-gray-800",
                    default: "!text-gray-800",
                  },
                  duration: 2200,
                }}
              />
            </PostHogAnalyticsProvider>
          </AuthSessionProvider>
        </TtsSettingsProvider>
        {VERCEL_ANALYTICS_ENABLED ? <Analytics /> : null}
      </body>
    </html>
  );
}
