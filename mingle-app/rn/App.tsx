import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  AppState,
  BackHandler,
  Image,
  Linking,
  NativeModules,
  PermissionsAndroid,
  Platform,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { WebView, type WebViewMessageEvent, type WebViewNavigation } from 'react-native-webview';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  addNativeSttListener,
  getNativeSttMicrophonePermissionStatus,
  requestNativeSttMicrophonePermission,
  isNativeMicPermissionRequestAvailable,
  getNativeSttStatus,
  isNativeDeviceAudioCaptureAvailable,
  isNativeEarphoneMicrophoneChoiceAvailable,
  isNativeSttAvailable,
  normalizeNativeSttCaptureSource,
  qaClearNativeSttAudioInjection,
  qaInjectNativeSttAudio,
  sendNativeSttAgentText,
  setNativeSttAec,
  setNativeSttEarphoneMicrophone,
  startNativeStt,
  stopNativeStt,
  type NativeSttQaAudioInjectionEvent,
  type NativeSttQaAudioInjectionOptions,
} from './src/nativeStt';
import { addNativePipListener, type NativePipEvent } from './src/nativePip';
import {
  isNativeSttServerReadyMessage,
  resolveNativeSttStatusAfterStart,
  resolveNativeSttStatusAfterStopAccepted,
} from './src/nativeSttStatus';

import {
  addNativeTtsListener,
  appendNativeTtsStream,
  buildNativeTtsStoppedEvent,
  endNativeTtsStream,
  isNativeTtsAvailable,
  isNativeTtsStreamAvailable,
  playNativeTts,
  resolveNativeTtsPlayRequest,
  resolveNativeTtsStartedEvent,
  resolveNativeTtsStreamStartRequest,
  startNativeTtsStream,
  stopNativeTts,
} from './src/nativeTts';
import {
  addNativeAudioRouteListener,
  buildNativeAudioRouteScript,
  createNativeAudioRouteRelay,
  getNativeAudioRoute,
  isNativeAudioRouteAvailable,
  resolveNativeAudioRoutePlatform,
  type NativeAudioRouteRelay,
} from './src/nativeAudioRoute';
import {
  buildNativeShellCapabilities,
  NATIVE_SHELL_CAPABILITIES_STATE_KEY,
  type NativeShellCapabilities,
} from './src/nativeCapabilities';
import {
  buildNativeInviteEventScript,
  parseInstallReferrerInvite,
  buildNativeInstallSourceEventScript,
  parseNativeInviteLink,
  type NativeInvite,
} from './src/inviteLink';
import {
  NATIVE_CONTACTS_EVENT,
  createNativeContactsBridge,
  isNativeContactsAvailable,
  type NativeContactsBridge,
  type NativeContactsEvent,
} from './src/nativeContacts';
import {
  NATIVE_IAP_EVENT,
  createNativeIapBridge,
  sanitizeIapProductIds,
  type NativeIapBridge,
} from './src/nativeIap';
import {
  startNativeBrowserAuthSession,
  type NativeAuthProvider,
} from './src/nativeAuth';
import { validateRnApiNamespace } from './src/apiNamespace';
import {
  buildNativeAccountHintScript,
  buildNativeQaBridgeBootstrapScript,
  WEBVIEW_NAVIGATION_BRIDGE_SCRIPT,
} from './src/nativeNavigationBridge';
import {
  appendNativeRuntimeWebViewParams,
  normalizeNativeBottomBarClearancePx,
  parseWebPathname,
  resolveNativeBannerContentHeightPx,
  resolveNativeBottomBannerContentInsetPx,
  resolveNativeBottomBannerWebInsetPx,
  shouldEnableIosWebViewBackForwardNavigation,
  shouldEnableNativeWebViewDebugging,
  shouldDisableIosWebViewScrolling,
  shouldHideIosKeyboardAccessoryView,
} from './src/webViewLayout';
import {
  WEB_SUPPORTED_LOCALE_SEGMENTS,
  getVersionPolicyFallbackCopy,
  resolveVersionPolicyLocale,
  resolveWebLocaleSegment,
} from './src/i18n';
import { getPipAlertCopy } from './src/pip-alert-copy';
import { pickLoadingMessage, resolveBrandTagline } from '../src/i18n/loading-messages';
import {
  createCheckingNativeAppUpdateSnapshot,
  createUnknownNativeAppUpdateSnapshot,
  normalizeClientVersion,
  resolveNativeAppUpdateSnapshot,
  resolveRuntimeInstallSource,
  type NativeAppUpdateSnapshot,
} from './src/appUpdateStatus';
import {
  readPreferredRuntimeBoolean,
  readPreferredRuntimeValue,
} from './src/runtimeConfig';
import {
  isOfflineWebViewLoadError,
  isWebViewPageLoadFailureHttpStatus,
  resolveWebViewRetryUrl,
} from './src/webViewLoadErrors';
import {
  WEBVIEW_RETRY_STALL_TIMEOUT_MS,
  createWebViewLoadAttemptTracker,
  type WebViewLoadAttemptTracker,
} from './src/webViewLoadAttempt';
import {
  extractAndroidIntentBrowserFallbackUrl,
  shouldOpenNativeExternalUrl,
  YOUTUBE_OPENS_OUTSIDE_SCRIPT,
} from './src/externalNavigation';
import {
  buildWebRestoreWebUrl,
  classifyConversationWebUrl,
  readNativeWebRestorePayload,
  resolveConversationRestorePayloadFromUrl,
  resolveWebRestorePayloadFromUrl,
  type NativeWebRestorePayload,
} from './src/webViewRestore';
import {
  applyWebNativeBannerZoneRequest,
  resolveNativeBannerNavigationState,
  type NativeBannerZone as BannerZone,
  type StableNativeBannerZone,
} from './src/nativeBannerZone';
import NativeQrScanner, {
  type NativeQrScannerRequest,
} from './src/nativeQrScanner';
import PhotoGalleryModal, { type PhotoGalleryAnswer, type PhotoGalleryLabels, type PhotoGalleryRequest } from './src/photoGallery/PhotoGalleryModal';
import {
  buildNativeProfileLinkEventScript,
  parseNativeProfileLink,
} from './src/profileLink';
import {
  buildNativePushTapEventScript,
  resolvePushTapPath,
  type PushTapPayload,
} from './src/pushNavigation';
import {
  addNativePushOpenedListener,
  createSerialTaskRunner,
} from './src/pushNavigationEvents';
import { resolveInitialWebRoute } from './src/initialWebRoute';
import {
  buildNativeConversationShareEventScript,
  parseNativeConversationShareLink,
} from './src/conversationShareLink';
import {
  buildNativeShareInboxEventScript,
  isNativeShareInboxLink,
  normalizeNativeShareInboxPayload,
  normalizeNativeShareTargetConversationId,
  normalizeNativeShareTargetDonation,
  type NativeShareInboxPayload,
} from './src/nativeShareInbox';
import InAppReview from 'react-native-in-app-review';
import { VoiceRoomHost, type VoiceRoomHostHandle } from './src/voice/VoiceRoomHost';
import {
  buildVoiceEventScript,
  parseVoiceBridgeCommand,
  type VoiceBridgeEventDetail,
} from './src/voice/voiceBridge';
import { resolveVoiceConfig } from './src/voice/voiceConfig';

type RuntimeEnvMap = Record<string, string | undefined>;
type WebViewLoadErrorEvent = { nativeEvent: { description?: string; code?: number; domain?: string } };
type WebViewHttpStatusEvent = { nativeEvent: { statusCode: number } };
type NativeRuntimeConfig = {
  webAppBaseUrl?: string;
  defaultWsUrl?: string;
  apiNamespace?: string;
  clientVersion?: string;
  clientBuild?: string;
  // app_store | testflight | play_store | local | other, detected natively.
  installSource?: string;
  // One account per person: the keychain id (iOS) or ANDROID_ID, see src/nativeCapabilities.ts.
  deviceId?: string;
  deviceKind?: string;
  // iOS: the keychain note that this phone already has an account (survives deleting the app).
  accountHint?: string;
  qaBridgeEnabled?: string | boolean;
  deviceLocaleTag?: string;
  devicePreferredLanguages?: string[];
  adBannerPosition?: string;
  adBannerUnitIdIos?: string;
  adBannerUnitIdAndroid?: string;
  adBannerHeightPx?: string | number;
  conversationRestoreUrl?: string;
  conversationRestoreConversationId?: string;
  conversationRestoreCreatedAtMs?: string | number;
  lastScreenSnapshotPath?: string;
  lastScreenSnapshotCreatedAtMs?: string | number;
  lastScreenSnapshotWidth?: string | number;
  lastScreenSnapshotHeight?: string | number;
  lastScreenSnapshotColorScheme?: string;
  // iOS: the process was launched by a URL, universal link or notification tap.
  launchedFromExternalIntent?: string | boolean;
};
type NativeConversationRestoreStorageModule = {
  setAccountHint?: (hint: string) => void;
  rememberConversationRestoreUrl?: (
    url: string,
    conversationId: string,
    createdAtMs: number,
  ) => Promise<unknown> | void;
  clearConversationRestoreUrl?: () => Promise<unknown> | void;
  // iOS only. While enabled, the native side captures the window when the app
  // resigns active so the next cold start can show it instead of the splash.
  setLastScreenSnapshotEnabled?: (enabled: boolean) => void;
  clearLastScreenSnapshot?: () => Promise<unknown> | void;
  getPendingProfileLink?: () => Promise<NativePendingProfileLink | null>;
  clearPendingProfileLink?: (sequence: number) => Promise<unknown> | void;
  recordHistoryDebug?: (payload: string) => Promise<unknown> | void;
};
type NativePendingProfileLink = {
  url?: unknown;
  sequence?: unknown;
};
type NativeQrImageModule = {
  savePng?: (dataUrl: string, fileName: string) => Promise<unknown>;
  saveImage?: (dataUrl: string, fileName: string) => Promise<unknown>;
  detectFaces?: (dataUrl: string) => Promise<unknown>;
};
type NativePushRegistrationInfo = {
  token?: unknown;
  installationId?: unknown;
  platform?: unknown;
  environment?: unknown;
  permission?: unknown;
  appVersion?: unknown;
  apiNamespace?: unknown;
};
type NativePushNotificationModule = {
  registerForPushNotifications?: () => Promise<NativePushRegistrationInfo>;
  getRegistrationInfo?: () => Promise<NativePushRegistrationInfo>;
  getPendingPushTap?: () => Promise<NativePendingPushTap | null>;
  clearPendingPushTap?: (sequence: number) => Promise<unknown>;
};
// Share-sheet integration (ios/mingle/NativeShareTargetModule.swift,
// android/.../NativeShareTargetModule.kt): conversations suggested in the
// system share sheet, and the content another app shared to this one.
type NativeShareTargetModule = {
  donateConversation?: (conversationId: string, displayName: string, avatarUrl: string | null) => Promise<unknown>;
  removeConversation?: (conversationId: string) => Promise<unknown>;
  removeAllConversations?: () => Promise<unknown>;
  consumePendingShare?: () => Promise<unknown>;
};
const NATIVE_SHARE_TARGET_MODULE = (NativeModules as {
  NativeShareTargetModule?: NativeShareTargetModule;
}).NativeShareTargetModule;
// The page acknowledges a share twice: "received" (it is listening) and
// "done" (a room took it, or the user cancelled). Until "received" it is
// injected again, because an injection can land on a page that is not
// listening yet. Until "done" it is injected again after every page load,
// because a reload (e.g. the cold-start redirect) drops what the page held.
const SHARE_INBOX_REDISPATCH_INTERVAL_MS = 800;
const SHARE_INBOX_REDISPATCH_MAX_ATTEMPTS = 25;
const SHARE_INBOX_LIFETIME_MS = 10 * 60 * 1000;
type NativePendingPushTap = {
  type?: unknown;
  url?: unknown;
  conversationId?: unknown;
  sequence?: unknown;
};
type NativeLocationModule = {
  checkLocationPermission?: () => Promise<{ permission?: unknown; platform?: unknown }>;
  requestLocationPermission?: () => Promise<{ permission?: unknown; platform?: unknown }>;
  getCurrentLocation?: () => Promise<{
    latitude?: unknown;
    longitude?: unknown;
    accuracy?: unknown;
    provider?: unknown;
    receivedAtMs?: unknown;
  }>;
};
type NativePictureInPictureModule = {
  start?: (options: Record<string, unknown>) => Promise<unknown>;
  update?: (options: Record<string, unknown>) => void;
  setPlaybackState?: (options: Record<string, unknown>) => void;
  stop?: (options: Record<string, unknown>) => Promise<unknown>;
};
type NativeAdModule = {
  default?: (() => {
    initialize?: () => Promise<unknown>;
  }) | {
    initialize?: () => Promise<unknown>;
  };
  BannerAd?: React.ComponentType<{
    unitId: string;
    size: string;
    width?: number;
    requestOptions?: { requestNonPersonalizedAdsOnly?: boolean };
    onAdLoaded?: (dimensions: { width: number; height: number }) => void;
    onAdFailedToLoad?: (error: Error) => void;
    onSizeChange?: (dimensions: { width: number; height: number }) => void;
  }>;
  BannerAdSize?: {
    BANNER?: string;
    ADAPTIVE_BANNER?: string;
    LARGE_ANCHORED_ADAPTIVE_BANNER?: string;
  };
};
type NativeBannerPosition = 'top' | 'bottom';
type VersionPolicyAction = 'force_update' | 'recommend_update' | 'none';
type VersionPolicyAdMobConfig = {
  bannerUnitId?: string;
};
type VersionGateState =
  | { status: 'checking' }
  | { status: 'ready' }
  | {
      status: 'force_update';
      updateUrl: string;
      title: string;
      message: string;
      updateButtonLabel: string;
      clientVersion: string;
      latestVersion: string;
    };
type VersionPolicyResponse = {
  action: VersionPolicyAction;
  platform?: string;
  policyPlatform?: string;
  locale?: string;
  updateUrl?: string;
  title?: string;
  message?: string;
  latestVersion?: string;
  clientVersion?: string;
  updateButtonLabel?: string;
  laterButtonLabel?: string;
  adMob?: VersionPolicyAdMobConfig;
};
type IOSSettingsManager = {
  settings?: {
    AppleLocale?: string;
    AppleLanguages?: string[];
  };
};
type AndroidI18nManager = {
  localeIdentifier?: string;
};

function readRuntimeEnvValue(keys: string[]): string {
  const env = (globalThis as { process?: { env?: RuntimeEnvMap } }).process?.env;
  if (!env) return '';

  for (const key of keys) {
    const value = env[key];
    if (typeof value === 'string' && value.trim().length > 0) {
      return value.trim();
    }
  }

  return '';
}

function readNativeRuntimeConfig(): NativeRuntimeConfig {
  const runtimeConfigModule = (NativeModules as {
    NativeRuntimeConfigModule?: {
      runtimeConfig?: NativeRuntimeConfig;
      getConstants?: () => { runtimeConfig?: NativeRuntimeConfig };
    };
    NativeSTTModule?: {
      runtimeConfig?: NativeRuntimeConfig;
      getConstants?: () => { runtimeConfig?: NativeRuntimeConfig };
    };
  }).NativeRuntimeConfigModule;
  const sttModule = NativeModules.NativeSTTModule as
    | {
        runtimeConfig?: NativeRuntimeConfig;
        getConstants?: () => { runtimeConfig?: NativeRuntimeConfig };
      }
    | undefined;
  const runtimeConfig = runtimeConfigModule?.runtimeConfig
    ?? runtimeConfigModule?.getConstants?.().runtimeConfig
    ?? sttModule?.runtimeConfig
    ?? sttModule?.getConstants?.().runtimeConfig;
  if (!runtimeConfig || typeof runtimeConfig !== 'object') {
    return {};
  }
  return runtimeConfig;
}

function normalizeConfiguredUrl(
  raw: string,
  allowedProtocols: string[],
  options?: { trimTrailingSlash?: boolean },
): string {
  if (!raw) return '';

  try {
    const parsed = new URL(raw);
    if (!allowedProtocols.includes(parsed.protocol)) return '';
    if (options?.trimTrailingSlash) {
      return raw.replace(/\/+$/, '');
    }
    return raw;
  } catch {
    return '';
  }
}

function isLoopbackHost(host: string): boolean {
  const normalized = host.trim().toLowerCase();
  return normalized === '127.0.0.1' || normalized === 'localhost' || normalized === '::1';
}

function isLoopbackUrl(raw: string): boolean {
  if (!raw) return false;
  try {
    return isLoopbackHost(new URL(raw).hostname);
  } catch {
    return /(127\.0\.0\.1|localhost|::1)/i.test(raw);
  }
}

// Devbox web host, with an optional per-session tunnel slot suffix
// (e.g. mingle-app-devbox-2.minglelabs.app).
const DEVBOX_WEB_HOST_PATTERN = /^mingle-app-devbox(-\d+)?\.(photo-for-passport\.com|minglelabs\.app)$/i;
const DEVBOX_WEB_HOST_IN_TEXT_PATTERN = /mingle-app-devbox(-\d+)?\.(photo-for-passport\.com|minglelabs\.app)/i;

function isDebugWebViewRemountAllowedUrl(raw: string): boolean {
  if (!raw) return false;

  try {
    const { hostname } = new URL(raw);
    return DEVBOX_WEB_HOST_PATTERN.test(hostname);
  } catch {
    return DEVBOX_WEB_HOST_IN_TEXT_PATTERN.test(raw);
  }
}

function isDevelopmentTunnelUrl(raw: string): boolean {
  if (!raw) return false;

  try {
    const { hostname } = new URL(raw);
    const normalized = hostname.toLowerCase();
    return normalized.endsWith('.ngrok-free.dev')
      || normalized.endsWith('.ngrok-free.app')
      || normalized.endsWith('.trycloudflare.com')
      || DEVBOX_WEB_HOST_PATTERN.test(normalized);
  } catch {
    return /(\.ngrok-free\.(dev|app)|\.trycloudflare\.com)/i.test(raw)
      || DEVBOX_WEB_HOST_IN_TEXT_PATTERN.test(raw);
  }
}

function shouldApplyNgrokBrowserWarningBypass(raw: string): boolean {
  if (!raw) return false;

  try {
    const { hostname } = new URL(raw);
    const normalized = hostname.toLowerCase();
    return normalized.endsWith('.ngrok-free.dev')
      || normalized.endsWith('.ngrok-free.app');
  } catch {
    return /\.ngrok-free\.(dev|app)/i.test(raw);
  }
}

function appendNgrokBrowserWarningBypass(raw: string): string {
  if (!shouldApplyNgrokBrowserWarningBypass(raw)) return raw;

  try {
    const url = new URL(raw);
    if (!url.searchParams.has('ngrok-skip-browser-warning')) {
      url.searchParams.set('ngrok-skip-browser-warning', '1');
    }
    return url.toString();
  } catch {
    return raw;
  }
}

function appendNativeWebViewSession(raw: string, sessionId: string): string {
  try {
    const url = new URL(raw);
    url.searchParams.set('__nativeWebViewSession', sessionId);
    return appendNgrokBrowserWarningBypass(url.toString());
  } catch {
    const separator = raw.includes('?') ? '&' : '?';
    return appendNgrokBrowserWarningBypass(
      `${raw}${separator}__nativeWebViewSession=${encodeURIComponent(sessionId)}`,
    );
  }
}

function shouldPreserveDebugRemountUrl(raw: string): boolean {
  if (!raw) return false;

  try {
    const url = new URL(raw);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

function shouldEnableDebugWebViewRemount(rawUrl: string): boolean {
  return __DEV__ || isLoopbackUrl(rawUrl) || isDebugWebViewRemountAllowedUrl(rawUrl);
}

function shouldBypassWebViewCache(rawUrl: string): boolean {
  return __DEV__ || isLoopbackUrl(rawUrl) || isDevelopmentTunnelUrl(rawUrl);
}

function formatWebViewLoadError(description: string, currentWebUrl: string): string {
  const normalizedDescription = description.trim() || 'webview_load_failed';
  if (!currentWebUrl || !isLoopbackUrl(currentWebUrl)) {
    return normalizedDescription;
  }
  return `${normalizedDescription} (현재 앱 URL이 ${currentWebUrl} 입니다. 실기기에서는 127.0.0.1/localhost에 접속할 수 없습니다. scripts/devbox profile --profile device 후 --device-app-env prod 또는 dev로 설치해 주세요.)`;
}

function openNativeExternalUrl(rawUrl: string): void {
  void Linking.openURL(rawUrl).catch(() => {
    const fallbackUrl = extractAndroidIntentBrowserFallbackUrl(rawUrl);
    if (!fallbackUrl || fallbackUrl === rawUrl) return;

    void Linking.openURL(fallbackUrl).catch(() => {
      // Ignore external app/browser failures so the HashChat WebView remains intact.
    });
  });
}

const RN_RUNTIME_OS = Platform.OS;
const NATIVE_RUNTIME_CONFIG = readNativeRuntimeConfig();
const NATIVE_CONVERSATION_RESTORE_STORAGE = (NativeModules.NativeRuntimeConfigModule || {}) as NativeConversationRestoreStorageModule;
// A cold start that carries its own destination must not reopen (or flash a
// capture of) the previous screen first.
const LAUNCHED_FROM_EXTERNAL_INTENT = NATIVE_RUNTIME_CONFIG.launchedFromExternalIntent === true
  || NATIVE_RUNTIME_CONFIG.launchedFromExternalIntent === '1';
const LAST_SCREEN_SNAPSHOT_FADE_MS = 180;
// Fallbacks for a web build that never sends native_web_restore_ready.
const LAST_SCREEN_SNAPSHOT_AFTER_LOAD_MAX_MS = 3000;
const LAST_SCREEN_SNAPSHOT_MAX_MS = 10000;
// The startup splash stays up past onLoadEnd until the web says its first
// screen is drawn (native_web_ui_ready): onLoadEnd only means the HTML is in,
// and hiding there showed the web's own loading screens (or a blank page)
// right after the splash. These cap the wait for a web build that never
// sends it, or a page that never settles.
const STARTUP_SPLASH_AFTER_LOAD_MAX_MS = 6000;
const STARTUP_SPLASH_MAX_MS = 15000;
const RUNTIME_WEB_APP_BASE_URL = readPreferredRuntimeValue(
  NATIVE_RUNTIME_CONFIG.webAppBaseUrl,
  readRuntimeEnvValue(['NEXT_PUBLIC_SITE_URL', 'RN_WEB_APP_BASE_URL']),
);
const RUNTIME_DEFAULT_WS_URL = readPreferredRuntimeValue(
  NATIVE_RUNTIME_CONFIG.defaultWsUrl,
  readRuntimeEnvValue(['NEXT_PUBLIC_WS_URL', 'RN_DEFAULT_WS_URL']),
);
const RUNTIME_API_NAMESPACE = readPreferredRuntimeValue(
  NATIVE_RUNTIME_CONFIG.apiNamespace,
  readRuntimeEnvValue(['NEXT_PUBLIC_API_NAMESPACE', 'RN_API_NAMESPACE']),
);
const RUNTIME_QA_BRIDGE_ENABLED = readPreferredRuntimeBoolean(
  NATIVE_RUNTIME_CONFIG.qaBridgeEnabled,
  readRuntimeEnvValue(['NEXT_PUBLIC_RN_QA_BRIDGE_ENABLED', 'RN_QA_BRIDGE_ENABLED']),
);
const WEB_APP_BASE_URL = normalizeConfiguredUrl(
  RUNTIME_WEB_APP_BASE_URL,
  ['http:', 'https:'],
  { trimTrailingSlash: true },
) || 'https://mingle-2-0-0-production.up.railway.app';
const DEFAULT_WS_URL = normalizeConfiguredUrl(
  RUNTIME_DEFAULT_WS_URL,
  ['ws:', 'wss:'],
) || 'wss://mingle-2-0-0-production.up.railway.app/stt';
const PROFILE_LINK_DUPLICATE_WINDOW_MS = 1_500;
const PROFILE_LINK_REDISPATCH_DELAYS_MS = [300, 1_000, 2_500, 5_000];
const CONVERSATION_SHARE_LINK_DUPLICATE_WINDOW_MS = 1_500;
const CONVERSATION_SHARE_REDISPATCH_DELAYS_MS = [300, 1_000, 2_500, 5_000];

function getProfileLinkUserIdHint(userId: string): string {
  const normalizedUserId = userId.trim();
  if (!normalizedUserId) return '';
  return normalizedUserId.length <= 6 ? normalizedUserId : `…${normalizedUserId.slice(-6)}`;
}

function recordProfileLinkTrace(event: string, details: Record<string, unknown> = {}): void {
  try {
    console.info('[MingleProfileLink]', JSON.stringify({
      event,
      at: Date.now(),
      ...details,
    }));
  } catch {
    // Diagnostic logging must never affect navigation.
  }
}

function parseOptionalSonioxManualFinalizeSilenceMs(value: unknown): number | undefined {
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(parsed)) {
    return undefined;
  }
  return Math.floor(parsed);
}

const STARTUP_SPLASH_BACKGROUND = '#FCC12F';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const STARTUP_SPLASH_LOGO = require('./ios/mingle/Images.xcassets/LaunchLogo.imageset/launch-logo.png');
const {
  expectedApiNamespace: EXPECTED_API_NAMESPACE,
  configuredApiNamespace: CONFIGURED_API_NAMESPACE,
  validatedApiNamespace: VALIDATED_API_NAMESPACE,
} = validateRnApiNamespace({
  runtimeOs: RN_RUNTIME_OS,
  configuredApiNamespace: RUNTIME_API_NAMESPACE,
});

const missingRuntimeConfig: string[] = [];
if (!WEB_APP_BASE_URL) {
  missingRuntimeConfig.push('NEXT_PUBLIC_SITE_URL');
}
if (!DEFAULT_WS_URL) {
  missingRuntimeConfig.push('NEXT_PUBLIC_WS_URL');
}
if (EXPECTED_API_NAMESPACE && !CONFIGURED_API_NAMESPACE) {
  missingRuntimeConfig.push(`NEXT_PUBLIC_API_NAMESPACE (expected: ${EXPECTED_API_NAMESPACE})`);
} else if (EXPECTED_API_NAMESPACE && !VALIDATED_API_NAMESPACE) {
  missingRuntimeConfig.push(`NEXT_PUBLIC_API_NAMESPACE must match current platform namespace: ${EXPECTED_API_NAMESPACE}`);
}
const REQUIRED_CONFIG_ERROR = missingRuntimeConfig.length > 0
  ? `Missing or invalid runtime config: ${missingRuntimeConfig.join(', ')}`
  : null;

const NATIVE_STT_EVENT = 'mingle:native-stt';
const NATIVE_QA_AUDIO_INJECTION_EVENT = 'mingle:native-qa-audio-injection';
const NATIVE_QA_AUDIO_INJECTION_LOG_KEY = '__MINGLE_QA_AUDIO_INJECTION_EVENTS__';
const NATIVE_QA_AUDIO_INJECTION_LOG_LIMIT = 100;
const NATIVE_STT_MESSAGE_QUEUE_KEY = '__MINGLE_NATIVE_STT_MESSAGE_QUEUE';
const NATIVE_STT_MESSAGE_QUEUE_LIMIT = 200;
const NATIVE_TTS_EVENT = 'mingle:native-tts';
const NATIVE_PIP_EVENT = 'mingle:native-pip';
const NATIVE_PIP_STATE_KEY = '__MINGLE_LAST_NATIVE_PIP_EVENT';
const NATIVE_UI_EVENT = 'mingle:native-ui';
const NATIVE_AUTH_EVENT = 'mingle:native-auth';
const NATIVE_QR_SCANNER_EVENT = 'mingle:native-qr-scanner';
const NATIVE_QR_SAVE_EVENT = 'mingle:native-qr-save';
const NATIVE_IMAGE_SAVE_EVENT = 'mingle:native-image-save';
// Chat photos are at most 2048px JPEG/PNG/WebP; the data URL stays well under this.
const NATIVE_IMAGE_SAVE_MAX_CHARS = 30_000_000;
const NATIVE_FACE_CHECK_EVENT = 'mingle:native-face-check';
/** The page sends a small copy (about 720 px), so a few MB of base64 is plenty. */
const NATIVE_FACE_CHECK_MAX_CHARS = 8_000_000;
const NATIVE_LOCATION_EVENT = 'mingle:native-location';
const NATIVE_LOCATION_QUEUE_LIMIT = 8;
const NATIVE_QR_SCANNER_QUEUE_LIMIT = 8;
const NATIVE_PUSH_TOKEN_EVENT = 'mingle:native-push-token';
const NATIVE_PUSH_REGISTRATION_QUEUE_LIMIT = 4;
const WEB_CANVAS_BASE_WIDTH_PX = 400;
const NATIVE_AD_BANNER_MIN_HEIGHT_PX = 48;
const NATIVE_AD_BANNER_MAX_HEIGHT_PX = 120;
const NATIVE_AD_BANNER_DEFAULT_HEIGHT_PX = 50;
const NATIVE_CONVERSATION_LIST_HEADER_HEIGHT_PX = 56;
const NATIVE_CONVERSATION_HEADER_HEIGHT_PX = 56;
const NATIVE_CONVERSATION_BOTTOM_BAR_VISUAL_TOP_OFFSET_PX = 64;
const IOS_NATIVE_CONVERSATION_BOTTOM_BANNER_NUDGE_PX = 4;
const NATIVE_APP_UPDATE_EVENT = 'mingle:native-app-update';
const NATIVE_HISTORY_BACK_ANIMATE_FLAG = '__MINGLE_NATIVE_HISTORY_CLOSE_ANIMATE__';
const NATIVE_TAB_ROOT_QUERY_KEY = 'nativeTabRoot';
/** Web → native: Android back reached a tab root with nothing left to close. */
const NATIVE_BACK_AT_TAB_ROOT_MESSAGE = 'native_back_at_tab_root';
const CONVERSATION_HISTORY_ROUTE_STATE_KEY = '__MINGLE_CONVERSATION_HISTORY_ROUTE__';
// Marks that a restored iOS room has received a synthetic list history entry.
const IOS_CONVERSATION_ROOM_HISTORY_SEEDED_FLAG = '__MINGLE_IOS_ROOM_HISTORY_SEEDED__';
const IOS_SAFE_BROWSER_USER_AGENT = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

type SafeAreaPalette = {
  topColor: string;
  topOverlayColor: string;
  bottomColor: string;
  webViewColor: string;
  statusBarStyle: 'dark-content' | 'light-content';
  topEdgeMode: 'fill' | 'overlay' | 'transparent';
  bottomEdgeMode: 'fill' | 'transparent';
};

const DEFAULT_SAFE_AREA_PALETTE: SafeAreaPalette = {
  topColor: '#ffffff',
  topOverlayColor: 'transparent',
  bottomColor: '#ffffff',
  webViewColor: '#ffffff',
  statusBarStyle: 'dark-content',
  topEdgeMode: 'overlay',
  bottomEdgeMode: 'fill',
};

const AUTH_LOGIN_SAFE_AREA_PALETTE: SafeAreaPalette = {
  topColor: '#fbbc32',
  topOverlayColor: 'transparent',
  bottomColor: '#1c1c1e',
  webViewColor: '#1c1c1e',
  statusBarStyle: 'light-content',
  topEdgeMode: 'transparent',
  bottomEdgeMode: 'transparent',
};

const CONVERSATIONS_SAFE_AREA_PALETTE: SafeAreaPalette = {
  ...DEFAULT_SAFE_AREA_PALETTE,
  bottomEdgeMode: 'transparent',
};

// The post feed and the full-screen post viewer are full-bleed: the card (and
// the feed's translucent tab bar) runs to the bottom edge, so the white
// bottom fill would show as a strip under it.
const POST_FEED_SAFE_AREA_PALETTE: SafeAreaPalette = {
  ...DEFAULT_SAFE_AREA_PALETTE,
  bottomEdgeMode: 'transparent',
};

const PROFILE_SHARE_SAFE_AREA_PALETTE: SafeAreaPalette = {
  topColor: '#1295e8',
  topOverlayColor: 'transparent',
  bottomColor: '#7338f2',
  webViewColor: '#3569ed',
  statusBarStyle: 'light-content',
  topEdgeMode: 'transparent',
  bottomEdgeMode: 'transparent',
};

type VersionPolicyLocale =
  | 'ko'
  | 'en'
  | 'ja'
  | 'zh-CN'
  | 'zh-TW'
  | 'fr'
  | 'de'
  | 'es'
  | 'pt'
  | 'it'
  | 'ru'
  | 'ar'
  | 'hi'
  | 'th'
  | 'vi';

const VERSION_POLICY_SUPPORTED_LOCALES = new Set<VersionPolicyLocale>([
  'ko',
  'en',
  'ja',
  'zh-CN',
  'zh-TW',
  'fr',
  'de',
  'es',
  'pt',
  'it',
  'ru',
  'ar',
  'hi',
  'th',
  'vi',
]);

const IOS_VERSION_POLICY_TIMEOUT_MS = 8000;

type NativeSttStartPayload = {
  conversationId?: string;
  sessionId?: string;
  wsUrl?: string;
  sttModel?: string;
  aecEnabled?: boolean;
  // 'device_audio' transcribes what other apps play instead of the microphone.
  captureSource?: string;
  // iOS: record from the earphones' microphone instead of the phone's.
  earphoneMicrophone?: boolean;
  apiNamespace?: string;
  behaviorProfile?: string;
  sonioxManualFinalizeSilenceMs?: number;
  sttSegmentationMode?: string;
  sonioxEndpointMaxDelayMs?: number;
  sonioxEndpointTuningStep?: number;
};

type NativeSttStopPayload = {
  conversationId?: string;
  sessionId?: string;
  pendingText?: string;
  pendingLanguage?: string;
  force?: boolean;
};

type NativeSttStatusRequestPayload = {
  conversationId?: string;
};

type NativeSttCommand =
  | {
      type: 'native_stt_start';
      payload?: NativeSttStartPayload;
    }
  | {
      type: 'native_stt_stop';
      payload?: NativeSttStopPayload;
    }
  | {
      type: 'native_stt_status_request';
      payload?: NativeSttStatusRequestPayload;
    };

type NativeTtsCommand =
  | {
      type: 'native_tts_play';
      payload: {
        utteranceId: string;
        playbackId?: string;
        audioBase64: string;
        contentType?: string;
        // Earphone mode (contract A.5): iOS stops this clip when earphones go away.
        stopOnEarphoneDisconnect?: boolean;
      };
    }
  | {
      // A clip that is still arriving: start, then pieces, then end.
      type: 'native_tts_stream_start';
      payload: {
        utteranceId: string;
        playbackId?: string;
        sampleRate?: number;
        stopOnEarphoneDisconnect?: boolean;
      };
    }
  | {
      type: 'native_tts_stream_chunk';
      payload: { playbackId?: string; audioBase64?: string };
    }
  | {
      type: 'native_tts_stream_end';
      payload: { playbackId?: string };
    }
  | {
      type: 'native_tts_stop';
      payload?: {
        reason?: string;
      };
    };

type NativeSttAgentTextCommand = {
  type: 'native_stt_agent_text';
  payload?: { text?: unknown; endOfSegment?: unknown };
};

type NativeSttAecCommand = {
  type: 'native_stt_set_aec';
  payload: { enabled: boolean };
};

type NativeSttEarphoneMicrophoneCommand = {
  type: 'native_stt_set_earphone_microphone';
  payload: { enabled: boolean };
};

// Earphone mode (contract A.4): re-read the audio route now and reply with a
// `mingle:native-audio-route` event.
type NativeAudioRouteRequestCommand = {
  type: 'native_audio_route_request';
  payload?: Record<string, unknown>;
};

// Coin store purchases (see src/nativeIap.ts).
type NativeIapCommand =
  | { type: 'iap_get_products'; payload?: { productIds?: unknown; requestId?: unknown } }
  | { type: 'iap_purchase'; payload?: { productId?: unknown } }
  | { type: 'iap_finish'; payload?: { transactionId?: unknown } }
  | { type: 'iap_restore'; payload?: Record<string, never> };

type NativeOpenAppSettingsCommand = {
  type: 'native_open_app_settings';
  payload?: {
    reason?: string;
  };
};

type NativeLocationCommand = {
  type: 'native_location_check' | 'native_location_request';
  payload?: {
    requestId?: string;
  };
};

// The first-run "HashChat is spoken" screen asks for the microphone alone.
// Answered on the STT channel as { type: 'permission', requestId }.
type NativeMicPermissionCommand = { type: 'native_mic_permission_request'; payload?: { requestId?: string } };
type NativeAccountHintCommand = { type: 'native_account_hint_save'; payload?: { hint?: string } };

// Contact sync (see src/nativeContacts.ts).
type NativeContactsCommand =
  | { type: 'native_contacts_check' | 'native_contacts_request'; payload?: { requestId?: string } }
  | { type: 'native_sms_compose'; payload?: { recipients?: unknown; body?: unknown } };

type NativeAuthStartCommand = {
  type: 'native_auth_start';
  payload: {
    provider: NativeAuthProvider;
    callbackUrl?: string;
    startUrl: string;
  };
};

type NativeAuthAckCommand = {
  type: 'native_auth_ack';
  payload?: {
    provider?: NativeAuthProvider;
    outcome?: 'success' | 'error';
    bridgeToken?: string;
  };
};

type NativeAuthResetCommand = {
  type: 'native_auth_reset';
};

type NativeShareTargetCommand = {
  type: 'native_share_target_donate' | 'native_share_target_remove' | 'native_share_inbox_ack';
  payload?: unknown;
};

type NativeBackAtTabRootCommand = {
  type: 'native_back_at_tab_root';
};

type NativeNavigationStateCommand = {
  type: 'native_navigation_state';
  payload?: {
    canGoBack?: boolean;
    canGoForward?: boolean;
    canHandleNativeBack?: boolean;
    canHandleAndroidBack?: boolean;
    url?: string;
    // Full-screen overlays (e.g. the profile screen) that render on top of a
    // conversation room without changing the URL need to temporarily disable
    // iOS's screen-edge swipe-back gesture themselves — otherwise a tap near
    // the left edge (where another member's chat-bubble avatar sits) can be
    // captured by WKWebView's own edge-pan recognizer instead, popping the
    // room's back-forward list and silently dismissing the overlay.
    suppressEdgeSwipe?: boolean;
  };
};

type NativeQrScannerOpenCommand = {
  type: 'native_qr_scanner_open';
  payload?: NativeQrScannerRequest;
};

type NativeQrSaveCommand = {
  type: 'native_qr_save';
  payload?: {
    dataUrl?: string;
    fileName?: string;
  };
};

type NativeImageSaveCommand = {
  type: 'native_image_save';
  payload?: {
    requestId?: string;
    /** Asks only whether this build can save photos; answered with "ready". */
    probe?: boolean;
    dataUrl?: string;
    fileName?: string;
  };
};

// The write screen's own gallery (src/photoGallery, web: src/lib/native-photo-gallery.ts).
type NativePhotoGalleryOpenCommand = {
  type: 'native_photo_gallery_open';
  payload?: {
    requestId?: string;
    max?: number;
    labels?: Partial<PhotoGalleryLabels>;
    /** One photo for a profile picture (2026-12-29). */
    profile?: boolean;
  };
};

type NativeFaceCheckCommand = {
  type: 'native_face_check';
  payload?: {
    requestId?: string;
    dataUrl?: string;
  };
};

type NativePushRegisterCommand = {
  type: 'native_push_register';
};

type NativeHistoryDebugCommand = {
  type: 'native_history_debug';
  payload?: Record<string, unknown>;
};

/** The page decided this is a good moment to ask for a store rating (src/lib/store-review.ts). */
type NativeStoreReviewCommand = {
  type: 'native_store_review_request';
};

type NativeOpenUpdateStoreCommand = {
  type: 'native_open_update_store';
  payload?: {
    updateUrl?: string;
  };
};

type NativeUiOverlayStateCommand = {
  type: 'native_ui_overlay_state';
  payload?: {
    menuOpen?: boolean;
  };
};

type NativeSetAdBannerPositionCommand = {
  type: 'native_set_ad_banner_position';
  payload?: {
    position?: string;
  };
};

type NativeSetBannerZoneCommand = {
  type: 'native_set_banner_zone';
  payload?: {
    zone?: BannerZone;
  };
};

type NativeSetBottomBarClearanceCommand = {
  type: 'native_set_bottom_bar_clearance';
  payload?: {
    clearancePx?: number;
  };
};

type NativeRemountWebViewCommand = {
  type: 'native_remount_webview';
  payload?: {
    url?: string;
  };
};

// The web finished re-applying its saved screen state (scroll positions) after
// a cold start, so the last-screen capture covering it can fade out.
type NativeWebRestoreReadyCommand = {
  type: 'native_web_restore_ready';
};

// The web's first screen is drawn: no loading shell or spinner is left on it.
// The startup splash stays up until this arrives (or a fallback runs out).
type NativeWebUiReadyCommand = {
  type: 'native_web_ui_ready';
};

// Signed out or switched accounts: forget the last screen and its capture.
type NativeWebRestoreResetCommand = {
  type: 'native_web_restore_reset';
};

type NativeQaSetSttStatusCommand = {
  type: 'native_qa_set_stt_status';
  payload?: {
    status?: string;
  };
};

type NativeQaAudioInjectionCommand =
  | {
      type: 'native_qa_inject_audio';
      payload?: NativeSttQaAudioInjectionOptions;
    }
  | {
      type: 'native_qa_clear_audio_injection';
      payload?: Record<string, unknown>;
    };

type NativePictureInPictureCommand = {
  type: 'native_pip_start' | 'native_pip_update' | 'native_pip_playback_state' | 'native_pip_stop';
  payload?: Record<string, unknown>;
};

type WebViewCommand =
  | NativeSttCommand
  | NativeShareTargetCommand
  | NativeTtsCommand
  | NativeSttAecCommand
  | NativeSttEarphoneMicrophoneCommand
  | NativeSttAgentTextCommand
  | NativeAudioRouteRequestCommand
  | NativeOpenAppSettingsCommand
  | NativeLocationCommand
  | NativeMicPermissionCommand
  | NativeAccountHintCommand
  | NativeContactsCommand
  | NativeAuthStartCommand
  | NativeAuthAckCommand
  | NativeAuthResetCommand
  | NativeQrScannerOpenCommand
  | NativeQrSaveCommand
  | NativeImageSaveCommand
  | NativeFaceCheckCommand
  | NativePhotoGalleryOpenCommand
  | NativePushRegisterCommand
  | NativeNavigationStateCommand
  | NativeBackAtTabRootCommand
  | NativeHistoryDebugCommand
  | NativeOpenUpdateStoreCommand
  | NativeStoreReviewCommand
  | NativeUiOverlayStateCommand
  | NativeSetAdBannerPositionCommand
  | NativeSetBannerZoneCommand
  | NativeSetBottomBarClearanceCommand
  | NativeRemountWebViewCommand
  | NativeWebRestoreReadyCommand
  | NativeWebUiReadyCommand
  | NativeWebRestoreResetCommand
  | NativeQaSetSttStatusCommand
  | NativeQaAudioInjectionCommand
  | NativePictureInPictureCommand
  | NativeIapCommand;

type NativeSttEvent =
  | {
      type: 'status';
      status: string;
      conversationId?: string;
      sessionId?: string;
      replay?: boolean;
      running?: boolean;
      serverReady?: boolean;
      stopping?: boolean;
      eventSequence?: number;
    }
  | { type: 'message'; raw: string; conversationId?: string; sessionId?: string; queueId?: string }
  | { type: 'error'; message: string; code?: string; platform?: string; conversationId?: string; sessionId?: string }
  | { type: 'permission'; permission: string; platform?: string; requestId?: string }
  | NativeShellCapabilities
  | { type: 'close'; reason: string; conversationId?: string; sessionId?: string };

type NativeSttSnapshot = {
  status: string;
  conversationId?: string;
  sessionId?: string;
  running?: boolean;
  serverReady?: boolean;
  stopping?: boolean;
  eventSequence?: number;
};

function isTerminalNativeSttStatus(status: string): boolean {
  const normalized = status.trim().toLowerCase();
  return normalized === 'idle' || normalized === 'stopped' || normalized === 'closed';
}

function isLiveNativeSttStatus(status: string): boolean {
  const normalized = status.trim().toLowerCase();
  return normalized === 'starting'
    || normalized === 'connecting'
    || normalized === 'running'
    || normalized === 'ready'
    || normalized === 'silenced'
    || normalized === 'recovering';
}

function resolveNativeSttStatusFromSnapshot(snapshot: NativeSttSnapshot): string {
  const rawStatus = typeof snapshot.status === 'string'
    ? snapshot.status.trim().toLowerCase()
    : '';
  if (snapshot.stopping === true || rawStatus === 'stopping') {
    return 'stopping';
  }
  if (isTerminalNativeSttStatus(rawStatus)) {
    return rawStatus;
  }
  if (rawStatus === 'error' || rawStatus === 'failed') {
    return rawStatus;
  }
  if (snapshot.running === false) {
    return 'idle';
  }
  if (snapshot.serverReady === true || rawStatus === 'ready') {
    return 'ready';
  }
  return 'connecting';
}

function hasOlderNativeSttStatusSequence(
  nextSequence?: number,
  currentSequence?: number,
): boolean {
  if (typeof nextSequence !== 'number' || !Number.isFinite(nextSequence)) return false;
  if (typeof currentSequence !== 'number' || !Number.isFinite(currentSequence)) return false;
  return nextSequence < currentSequence;
}

function rememberRetiredNativeSttSession(sessionIds: Set<string>, sessionId?: string): void {
  const normalized = sessionId?.trim() || '';
  if (!normalized) return;
  if (sessionIds.size >= 32 && !sessionIds.has(normalized)) {
    const oldest = sessionIds.values().next().value;
    if (typeof oldest === 'string') sessionIds.delete(oldest);
  }
  sessionIds.add(normalized);
}

function isStaleNativeSttSessionEvent(input: {
  eventConversationId?: string;
  eventSessionId?: string;
  activeConversationId?: string | null;
  activeSessionId?: string | null;
  requestedConversationId?: string | null;
  requestedSessionId?: string | null;
  retiredSessionIds: ReadonlySet<string>;
}): boolean {
  const eventConversationId = input.eventConversationId?.trim() || '';
  const eventSessionId = input.eventSessionId?.trim() || '';
  const activeConversationId = input.activeConversationId?.trim() || '';
  const activeSessionId = input.activeSessionId?.trim() || '';
  const requestedConversationId = input.requestedConversationId?.trim() || '';
  const requestedSessionId = input.requestedSessionId?.trim() || '';

  if (eventSessionId) {
    if (input.retiredSessionIds.has(eventSessionId)) return true;
    if (requestedSessionId && eventSessionId !== requestedSessionId) return true;
    if (activeSessionId && eventSessionId !== activeSessionId && eventSessionId !== requestedSessionId) {
      return true;
    }
    return false;
  }

  // Older native shells do not attach a generation ID. Conversation scoping
  // still prevents a delayed event from the previous room from taking over a
  // newly requested room where both identities are known.
  if (!eventConversationId) return false;
  if (requestedConversationId) return eventConversationId !== requestedConversationId;
  return Boolean(activeConversationId && eventConversationId !== activeConversationId);
}

type NativeLocationPermission = 'granted' | 'denied' | 'blocked' | 'not_determined' | 'unavailable' | 'unknown';
type NativeLocationEvent =
  | { type: 'permission'; permission: NativeLocationPermission; requestId?: string; platform?: string }
  | {
      type: 'location';
      latitude: number;
      longitude: number;
      accuracy?: number | null;
      provider?: string;
      receivedAtMs?: number;
      requestId?: string;
    }
  | { type: 'error'; code: string; requestId?: string };

function normalizeNativeLocationPermission(value: unknown): NativeLocationPermission {
  return value === 'granted'
    || value === 'denied'
    || value === 'blocked'
    || value === 'not_determined'
    || value === 'unavailable'
    || value === 'unknown'
    ? value
    : 'unknown';
}

type NativeUiEvent = {
  type: 'scroll_to_top';
  source: string;
} | {
  type: 'banner_layout';
  position: NativeBannerPosition;
  topInsetPx: number;
  bottomInsetPx: number;
} | {
  // Sent as the app leaves / regains the foreground, so the page can save its
  // screen state even if WKWebView's own visibilitychange arrives too late.
  type: 'app_lifecycle';
  state: 'background' | 'active';
};

type NativeAuthEvent =
  | {
      type: 'status';
      provider: NativeAuthProvider;
      status: 'opening';
    }
  | {
      type: 'success';
      provider: NativeAuthProvider;
      callbackUrl: string;
      bridgeToken: string;
    }
  | {
      type: 'error';
      provider: NativeAuthProvider;
      message: string;
    };

type NativeQrScannerEvent =
  | { type: 'result'; value: string }
  | { type: 'cancel' }
  | { type: 'error'; message: string };
type NativeQrSaveEvent =
  | { type: 'success' }
  | { type: 'error'; message: string };
type NativeImageSaveEvent =
  | { type: 'ready' | 'success'; requestId: string }
  | { type: 'error'; requestId: string; message: string };
type NativeFaceCheckEvent =
  | { type: 'result'; requestId: string; faces: number; largestFaceWidth: number }
  | { type: 'error'; requestId: string; message: string };
type RecommendUpdatePrompt = {
  title: string;
  message: string;
  updateUrl: string;
  updateLabel: string;
  laterLabel: string;
};

function buildVersionPolicyUrl(baseUrl: string, apiNamespace: string): string {
  const normalizedNamespace = apiNamespace.trim().replace(/^\/+/, '').replace(/\/+$/, '');
  if (!normalizedNamespace) {
    return `${baseUrl}/api/client/version-policy`;
  }
  return `${baseUrl}/api/${normalizedNamespace}/client/version-policy`;
}

function resolveVersionPolicyClientPlatform(runtimeOs: string): 'ios' | 'android' {
  if (runtimeOs === 'android') return 'android';
  return 'ios';
}

function resolveNativeSttErrorCode(message: string): string | undefined {
  const normalized = message.trim().toLowerCase();
  if (normalized === 'mic_permission_denied' || normalized === 'mic_permission_denied_after_prompt') {
    return 'mic_permission';
  }
  if (normalized === 'device_audio_permission_denied') {
    return 'device_audio_permission';
  }
  return undefined;
}

// The user answered a system prompt with "no": the start is over, not broken.
// It goes back to idle, and is never retried against the fallback server
// (a retry would only show the same prompt again).
function isNativeSttUserDeclinedCode(code: string | undefined): boolean {
  return code === 'mic_permission' || code === 'device_audio_permission';
}

type RuntimeClientInfo = {
  clientVersion: string;
  clientBuild: string;
};

function resolveRuntimeClientInfo(): RuntimeClientInfo {
  const envClientVersion = readRuntimeEnvValue(['RN_CLIENT_VERSION']);
  const envClientBuild = readRuntimeEnvValue(['RN_CLIENT_BUILD']);

  return {
    clientVersion: normalizeClientVersion(
      readPreferredRuntimeValue(NATIVE_RUNTIME_CONFIG.clientVersion, envClientVersion),
    ),
    clientBuild: readPreferredRuntimeValue(
      NATIVE_RUNTIME_CONFIG.clientBuild,
      envClientBuild,
    ),
  };
}

const RUNTIME_CLIENT_INFO = resolveRuntimeClientInfo();
const RUNTIME_INSTALL_SOURCE = resolveRuntimeInstallSource(
  NATIVE_RUNTIME_CONFIG.installSource,
  __DEV__,
);

function resolveIosTopTapOverlayHeight(rawStatusBarHeight: unknown): number {
  const numeric = typeof rawStatusBarHeight === 'number'
    ? rawStatusBarHeight
    : Number(rawStatusBarHeight);
  if (!Number.isFinite(numeric) || numeric <= 0) return 24;
  // iOS 상단 탭은 상태바/노치 영역 기준으로만 처리합니다.
  return Math.max(20, Math.min(64, Math.ceil(numeric)));
}

function resolveDeviceLocaleTag(): string {
  if (Platform.OS === 'ios') {
    const runtimeLocaleTag = NATIVE_RUNTIME_CONFIG.deviceLocaleTag;
    if (typeof runtimeLocaleTag === 'string' && runtimeLocaleTag.trim()) {
      return runtimeLocaleTag.trim();
    }

    const runtimePreferredLanguages = NATIVE_RUNTIME_CONFIG.devicePreferredLanguages;
    if (Array.isArray(runtimePreferredLanguages)) {
      for (const language of runtimePreferredLanguages) {
        if (typeof language === 'string' && language.trim()) {
          return language.trim();
        }
      }
    }

    const settingsManager = (NativeModules as {
      SettingsManager?: IOSSettingsManager;
    }).SettingsManager;
    const appleLanguages = settingsManager?.settings?.AppleLanguages;
    if (Array.isArray(appleLanguages)) {
      for (const language of appleLanguages) {
        if (typeof language === 'string' && language.trim()) {
          return language.trim();
        }
      }
    }

    // AppleLocale can reflect regional format settings rather than UI language.
    // Prefer AppleLanguages first so locale follows the device language priority.
    const appleLocale = settingsManager?.settings?.AppleLocale;
    if (typeof appleLocale === 'string' && appleLocale.trim()) {
      return appleLocale.trim();
    }
  }

  if (Platform.OS === 'android') {
    const localeIdentifier = (NativeModules.I18nManager as AndroidI18nManager | undefined)?.localeIdentifier;
    if (typeof localeIdentifier === 'string' && localeIdentifier.trim()) {
      return localeIdentifier.trim();
    }
  }

  try {
    return Intl.DateTimeFormat().resolvedOptions().locale || 'en';
  } catch {
    return 'en';
  }
}

function isAuthLikePathname(pathname: string): boolean {
  const segments = pathname
    .split('/')
    .map(segment => segment.trim())
    .filter(Boolean);
  if (segments.length === 0) return false;

  const first = segments[0].toLowerCase();
  if (segments[0] === 'auth') {
    return true;
  }
  if (segments.length >= 2 && WEB_SUPPORTED_LOCALE_SEGMENTS.has(first) && segments[1] === 'auth') {
    return true;
  }
  return false;
}

export function shouldHideNativeBannersForPathname(pathname: string): boolean {
  return isAuthLikePathname(pathname);
}

function isAllowedNativeAuthStartPath(pathname: string): boolean {
  const normalized = pathname.trim();
  if (!normalized.startsWith('/')) return false;
  if (normalized.startsWith('/api/native-auth/start')) return true;

  const segments = normalized
    .split('/')
    .map(segment => segment.trim())
    .filter(Boolean);
  if (segments.length !== 3) return false;

  const locale = segments[0]?.toLowerCase() || '';
  if (!WEB_SUPPORTED_LOCALE_SEGMENTS.has(locale)) return false;
  return segments[1] === 'auth' && segments[2] === 'native';
}

function isConversationsLikePathname(pathname: string): boolean {
  const normalized = pathname.trim();
  if (!normalized.startsWith('/')) return false;

  const segments = normalized
    .split('/')
    .map(segment => segment.trim())
    .filter(Boolean);

  if (segments.length < 2) return false;

  const locale = segments[0]?.toLowerCase() || '';
  if (!WEB_SUPPORTED_LOCALE_SEGMENTS.has(locale)) return false;

  return segments[1] === 'conversations' || segments[1] === 'mypage';
}

function isProfileSharePathname(pathname: string): boolean {
  const normalized = pathname.trim();
  if (!normalized.startsWith('/')) return false;

  const segments = normalized
    .split('/')
    .map(segment => segment.trim())
    .filter(Boolean);

  if (segments.length !== 3) return false;

  const locale = segments[0]?.toLowerCase() || '';
  if (!WEB_SUPPORTED_LOCALE_SEGMENTS.has(locale)) return false;

  return segments[1] === 'mypage' && segments[2] === 'share';
}

// The public conversation-spectate page (/s/[shareToken]) has no locale
// prefix baked in — its route sits straight off the origin — so it's
// normally 2 segments (['s', token]), though a locale-prefixed 3-segment
// form is tolerated too in case that changes.
function isConversationSpectatePathname(pathname: string): boolean {
  const normalized = pathname.trim();
  if (!normalized.startsWith('/')) return false;

  const segments = normalized
    .split('/')
    .map(segment => segment.trim())
    .filter(Boolean);

  if (segments.length === 2) {
    return segments[0] === 's';
  }
  if (segments.length === 3) {
    const locale = segments[0]?.toLowerCase() || '';
    if (!WEB_SUPPORTED_LOCALE_SEGMENTS.has(locale)) return false;
    return segments[1] === 's';
  }
  return false;
}

function isPostFeedPathname(pathname: string): boolean {
  const segments = pathname
    .split('/')
    .map(segment => segment.trim())
    .filter(Boolean);
  if (segments.length < 2) return false;

  const locale = segments[0]?.toLowerCase() || '';
  if (!WEB_SUPPORTED_LOCALE_SEGMENTS.has(locale)) return false;

  return segments[1] === 'feed' || (segments[1] === 'posts' && segments[2] === 'viewer');
}

function resolveSafeAreaPaletteForUrl(rawUrl: string): SafeAreaPalette {
  const candidate = rawUrl.trim();
  if (!candidate) return DEFAULT_SAFE_AREA_PALETTE;

  try {
    const parsed = new URL(candidate);
    if (isAuthLikePathname(parsed.pathname)) {
      return AUTH_LOGIN_SAFE_AREA_PALETTE;
    }
    if (isProfileSharePathname(parsed.pathname)) {
      return PROFILE_SHARE_SAFE_AREA_PALETTE;
    }
    // conversation-spectate-screen.tsx reuses the exact same gradient shell
    // as the /mypage/share card, so it reuses this palette too — without
    // this branch the pathname falls through to DEFAULT_SAFE_AREA_PALETTE,
    // whose white bottomColor fill shows as a white sliver under the
    // gradient content at the bottom safe area.
    if (isConversationSpectatePathname(parsed.pathname)) {
      return PROFILE_SHARE_SAFE_AREA_PALETTE;
    }
    if (isConversationsLikePathname(parsed.pathname)) {
      return CONVERSATIONS_SAFE_AREA_PALETTE;
    }
    if (isPostFeedPathname(parsed.pathname)) {
      return POST_FEED_SAFE_AREA_PALETTE;
    }
  } catch {
    return DEFAULT_SAFE_AREA_PALETTE;
  }

  return DEFAULT_SAFE_AREA_PALETTE;
}

function resolveTrustedOrigin(rawUrl: string): string {
  const candidate = rawUrl.trim();
  if (!candidate) return '';
  try {
    const parsed = new URL(candidate);
    if (!parsed.host) return '';
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    return parsed.origin;
  } catch {
    return '';
  }
}

function resolveNativeBannerPosition(rawValue: string): NativeBannerPosition {
  const normalized = rawValue.trim().toLowerCase();
  if (normalized === 'top') return 'top';
  if (normalized === 'bottom') return 'bottom';
  return 'bottom';
}

function normalizeNativeBannerPosition(rawValue: string): NativeBannerPosition | null {
  const normalized = rawValue.trim().toLowerCase();
  if (normalized === 'top') return 'top';
  if (normalized === 'bottom') return 'bottom';
  return null;
}

function normalizeServerBannerUnitId(rawValue: unknown): string | null {
  if (typeof rawValue !== 'string') return null;
  const normalized = rawValue.trim();
  return normalized.length > 0 ? normalized : null;
}

function resolveNativeBannerHeightPx(rawValue: string | number | undefined): number {
  const numeric = typeof rawValue === 'number' ? rawValue : Number(rawValue ?? '');
  if (!Number.isFinite(numeric)) return NATIVE_AD_BANNER_DEFAULT_HEIGHT_PX;
  return Math.max(
    NATIVE_AD_BANNER_MIN_HEIGHT_PX,
    Math.min(NATIVE_AD_BANNER_MAX_HEIGHT_PX, Math.round(numeric)),
  );
}

function resolveNativeCanvasScale(windowWidthPx: number): number {
  if (!Number.isFinite(windowWidthPx) || windowWidthPx <= 0) return 1;
  return Math.min(1, windowWidthPx / WEB_CANVAS_BASE_WIDTH_PX);
}

export function NativeAdBanner(props: {
  position: NativeBannerPosition;
  unitId: string;
  heightPx: number;
  frameWidthPx: number;
  topOffsetPx: number;
  bottomOffsetPx: number;
  adModule: NativeAdModule | null;
  ready: boolean;
  reloadToken: number;
  hidden?: boolean;
}): React.JSX.Element | null {
  const {
    position,
    unitId,
    heightPx,
    frameWidthPx,
    topOffsetPx,
    bottomOffsetPx,
    adModule,
    ready,
    reloadToken,
    hidden = false,
  } = props;
  const prefersFixedHeightBanner = true;
  const [renderHeightPx, setRenderHeightPx] = useState(heightPx);
  const [adLoadState, setAdLoadState] = useState<'loading' | 'loaded' | 'failed'>('loading');
  const [lastErrorMessage, setLastErrorMessage] = useState('');
  const BannerAd = adModule?.BannerAd ?? null;
  const BannerAdSize = adModule?.BannerAdSize ?? null;
  const bannerSize = prefersFixedHeightBanner
    ? (BannerAdSize?.BANNER ?? null)
    : (BannerAdSize?.LARGE_ANCHORED_ADAPTIVE_BANNER || BannerAdSize?.ADAPTIVE_BANNER || null);
  const bannerSlotWidthPx = prefersFixedHeightBanner
    ? Math.min(frameWidthPx, 320)
    : frameWidthPx;
  const isDebugBannerUnit = unitId.startsWith('ca-app-pub-3940256099942544/');
  const shouldShowFallbackPlaceholder = adLoadState !== 'loaded'
    && (adLoadState !== 'failed' || isDebugBannerUnit);

  /* eslint-disable react-hooks/set-state-in-effect */
  // Reset banner state when a new slot/unit configuration is mounted.
  useEffect(() => {
    setRenderHeightPx(heightPx);
    setAdLoadState('loading');
    setLastErrorMessage('');
  }, [heightPx, position, reloadToken, unitId]);
  /* eslint-enable react-hooks/set-state-in-effect */

  const applyBannerDimensions = useCallback((dimensions?: { width?: number; height?: number }) => {
    if (prefersFixedHeightBanner) return;
    const nextHeight = Number(dimensions?.height ?? '');
    if (!Number.isFinite(nextHeight) || nextHeight <= 0) return;
    setRenderHeightPx(Math.max(heightPx, Math.round(nextHeight)));
  }, [heightPx, prefersFixedHeightBanner]);

  const handleAdLoaded = useCallback((dimensions: { width: number; height: number }) => {
    if (__DEV__) {
      console.log(`[NativeAdBanner] loaded ${dimensions.width}x${dimensions.height}`);
    }
    setAdLoadState('loaded');
    setLastErrorMessage('');
    applyBannerDimensions(dimensions);
  }, [applyBannerDimensions]);

  const handleAdFailedToLoad = useCallback((error: Error) => {
    setAdLoadState('failed');
    setLastErrorMessage(error.message);
    console.warn('[NativeAdBanner] failed_to_load', {
      unitId,
      platform: Platform.OS,
      message: error.message,
    });
  }, [unitId]);

  const containerStyle = position === 'top'
    ? [styles.nativeBannerContainer, { top: topOffsetPx, height: renderHeightPx }]
    : [styles.nativeBannerContainer, { bottom: bottomOffsetPx, height: renderHeightPx }];

  if (hidden || !unitId || !ready || !BannerAd || !bannerSize) return null;

  return (
    <View pointerEvents="box-none" style={containerStyle}>
      <View style={[styles.nativeBannerSlot, { width: bannerSlotWidthPx, height: renderHeightPx }]}>
        <BannerAd
          key={`${unitId}:${reloadToken}`}
          unitId={unitId}
          size={bannerSize}
          width={bannerSlotWidthPx}
          requestOptions={{ requestNonPersonalizedAdsOnly: true }}
          onAdLoaded={handleAdLoaded}
          onSizeChange={applyBannerDimensions}
          onAdFailedToLoad={handleAdFailedToLoad}
        />
        {shouldShowFallbackPlaceholder ? (
          <View
            testID="native-banner-fallback"
            style={[
              styles.nativeBannerFallbackSurface,
              isDebugBannerUnit ? styles.nativeBannerDebugPlaceholder : null,
            ]}
          >
            <View style={styles.nativeBannerFallbackBadge}>
              <Text style={styles.nativeBannerFallbackBadgeText}>AD</Text>
            </View>
            {isDebugBannerUnit ? (
              <>
                <Text style={styles.nativeBannerDebugTitle}>
                  {adLoadState === 'failed' ? 'AdMob failed' : 'AdMob loading'}
                </Text>
                <Text style={styles.nativeBannerDebugBody} numberOfLines={2}>
                  {adLoadState === 'failed'
                    ? (lastErrorMessage || 'Unknown banner load error')
                    : `slot=${position} width=${bannerSlotWidthPx} unit=test-ios-banner`}
                </Text>
              </>
            ) : null}
          </View>
        ) : null}
      </View>
    </View>
  );
}

function AppInner(): React.JSX.Element {
  const webViewRef = useRef<WebView>(null);
  const voiceHostRef = useRef<VoiceRoomHostHandle>(null);
  // The group voice call runs natively (LiveKit audio) with no screen of its
  // own: the web chat page draws the panel and drives it over the bridge. It
  // reuses the shell's base URL + validated API namespace for its REST calls.
  const voiceConfig = useMemo(
    () =>
      resolveVoiceConfig({
        webAppBaseUrl: WEB_APP_BASE_URL,
        validatedApiNamespace: VALIDATED_API_NAMESPACE,
        deviceLocaleTag: NATIVE_RUNTIME_CONFIG.deviceLocaleTag,
      }),
    [],
  );
  const emitVoiceEventToWeb = useCallback((detail: VoiceBridgeEventDetail) => {
    webViewRef.current?.injectJavaScript(buildVoiceEventScript(detail));
  }, []);
  const isPageReadyRef = useRef(false);
  // Becomes true once the startup load has either shown a page or surfaced an
  // error, after which the startup splash never comes back.
  const initialLoadSettledRef = useRef(false);
  // Tracks the in-flight load attempt: whether it already hit an error. A
  // finished load is only committed as a success once no
  // error can follow it anymore, because Android emits onLoadEnd BEFORE
  // onError for a failed load — see src/webViewLoadAttempt.ts. Created below,
  // once the overlay state setters it clears on success exist.
  const loadAttemptTrackerRef = useRef<WebViewLoadAttemptTracker | null>(null);
  const latestNativePipEventRef = useRef<NativePipEvent | null>(null);
  const { width: windowWidthPx } = useWindowDimensions();
  const nativeAppUpdateRef = useRef<NativeAppUpdateSnapshot>(
    createCheckingNativeAppUpdateSnapshot(RUNTIME_CLIENT_INFO.clientVersion, RUNTIME_INSTALL_SOURCE),
  );
  const safeAreaInsets = useSafeAreaInsets();
  const nativeAvailable = useMemo(() => isNativeSttAvailable(), []);
  // Static build/config problem (e.g. missing env vars) — never cleared by a
  // WebView retry, since retrying can't fix a misconfigured build. Kept as a
  // raw technical message; this only ever fires on a broken dev/CI build.
  const [configError] = useState<string | null>(REQUIRED_CONFIG_ERROR);
  // Actual WebView load failure (network/server/etc). Rendered as a single
  // friendly overlay; `isOfflineLoadError` only swaps which copy is shown.
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isOfflineLoadError, setIsOfflineLoadError] = useState(false);
  // True from the moment "다시 시도" is pressed until that attempt either
  // succeeds or hits a fresh error.
  // Keeps the overlay up (showing a neutral loading state instead of the error
  // copy) so the newly-remounted, still-blank WebView is never exposed
  // underneath.
  const [isRetryingLoad, setIsRetryingLoad] = useState(false);
  if (!loadAttemptTrackerRef.current) {
    loadAttemptTrackerRef.current = createWebViewLoadAttemptTracker({
      onSuccess: () => {
        setLoadError(null);
        setIsOfflineLoadError(false);
        setIsRetryingLoad(false);
      },
    });
  }
  const loadAttemptTracker = loadAttemptTrackerRef.current;
  useEffect(() => () => loadAttemptTracker.dispose(), [loadAttemptTracker]);
  const [versionGate, setVersionGate] = useState<VersionGateState>(() => (
    (Platform.OS === 'ios' || Platform.OS === 'android') && WEB_APP_BASE_URL && !REQUIRED_CONFIG_ERROR
      ? { status: 'checking' }
      : { status: 'ready' }
  ));
  const recommendPromptShownRef = useRef(false);
  const pendingRecommendPromptRef = useRef<RecommendUpdatePrompt | null>(null);
  const nativeStatusRef = useRef('idle');
  const nativeSttConversationIdRef = useRef<string | null>(null);
  // The requested room is the WebView's intent; the active values are only
  // assigned from a native acknowledgement/event. Keeping them separate
  // prevents a new room from inheriting an old singleton session identity.
  const nativeSttRequestedConversationIdRef = useRef<string | null>(null);
  const nativeSttSessionIdRef = useRef<string | null>(null);
  const nativeSttRequestedSessionIdRef = useRef<string | null>(null);
  const nativeSttSnapshotRef = useRef<NativeSttSnapshot>({ status: 'idle' });
  const retiredNativeSttSessionIdsRef = useRef<Set<string>>(new Set());
  const nativeSttCommandQueueRef = useRef<Promise<void>>(Promise.resolve());
  const nativeSttStatusSyncSequenceRef = useRef(0);
  const nativeSttMessageSequenceRef = useRef(0);
  const pendingNativeSttMessagesRef = useRef<Extract<NativeSttEvent, { type: 'message' }>[]>([]);
  const pendingNativeQrScannerEventsRef = useRef<NativeQrScannerEvent[]>([]);
  const pendingNativeLocationEventsRef = useRef<NativeLocationEvent[]>([]);
  const pendingNativePushRegistrationsRef = useRef<NativePushRegistrationInfo[]>([]);
  const pendingProfileLinkUserIdRef = useRef<string | null>(null);
  const lastHandledProfileLinkRef = useRef('');
  const lastHandledProfileLinkAtRef = useRef(0);
  const pendingProfileLinkRetryTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const pendingProfileRouteRetryTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const pendingProfileLinkFlushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const profileLinkNavigationSequenceRef = useRef(0);
  const pendingPushTapPathRef = useRef<string | null>(null);
  const pendingPushTapRetryTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const pendingPushTapRouteRetryTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const pushTapNavigationSequenceRef = useRef(0);
  const lastHandledConversationShareLinkRef = useRef('');
  const lastHandledConversationShareLinkAtRef = useRef(0);
  const pendingConversationShareTokenRef = useRef<string | null>(null);
  const pendingConversationShareRouteRetryTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const pendingConversationShareFlushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const conversationShareNavigationSequenceRef = useRef(0);
  const pendingShareInboxRef = useRef<NativeShareInboxPayload | null>(null);
  const pendingShareInboxReceivedAtRef = useRef(0);
  const shareInboxRedispatchTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  // Pending-slot reads are triggered from several places at once (mount,
  // retries, AppState, the iOS `opened` event). Run them one at a time so a
  // read never races the clear of the previous one and routes the tap twice.
  const pushTapConsumptionRunnerRef = useRef(createSerialTaskRunner());
  const currentTtsPlaybackRef = useRef<{ utteranceId: string; playbackId: string } | null>(null);
  // Earphone mode (contract A.1/A.2): whether this shell can report earphones,
  // and the relay that forwards NativeAudioRouteModule readings to the page.
  const nativeAudioRouteAvailable = useMemo(() => isNativeAudioRouteAvailable(), []);
  const nativeDeviceAudioCaptureAvailable = useMemo(() => isNativeDeviceAudioCaptureAvailable(), []);
  const nativeEarphoneMicrophoneChoiceAvailable = useMemo(() => isNativeEarphoneMicrophoneChoiceAvailable(), []);
  const nativeAudioRouteRelayRef = useRef<NativeAudioRouteRelay | null>(null);
  const nativeAuthInFlightRef = useRef<NativeAuthProvider | null>(null);
  const pendingAuthEventRef = useRef<NativeAuthEvent | null>(null);
  const lastWebViewUrlRef = useRef('');
  const authDispatchRetryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const authDispatchRetryCountRef = useRef(0);
  const [iosTopTapOverlayHeight, setIosTopTapOverlayHeight] = useState(() => {
    if (Platform.OS !== 'ios') return 36;
    const manager = (NativeModules as {
      StatusBarManager?: { HEIGHT?: number };
    }).StatusBarManager;
    return resolveIosTopTapOverlayHeight(manager?.HEIGHT);
  });

  const deviceLocaleTag = useMemo(() => resolveDeviceLocaleTag(), []);
  const webLocale = useMemo(() => resolveWebLocaleSegment(deviceLocaleTag), [deviceLocaleTag]);
  const versionPolicyLocale = useMemo(() => resolveVersionPolicyLocale(deviceLocaleTag), [deviceLocaleTag]);
  const versionPolicyFallback = useMemo(
    () => getVersionPolicyFallbackCopy(versionPolicyLocale),
    [versionPolicyLocale],
  );
  const defaultNativeBannerPosition = useMemo(
    () => resolveNativeBannerPosition(
      readRuntimeEnvValue(['RN_AD_BANNER_POSITION', 'NEXT_PUBLIC_RN_AD_BANNER_POSITION'])
      || (NATIVE_RUNTIME_CONFIG.adBannerPosition || ''),
    ),
    [],
  );
  const [nativeBannerPositionOverride, setNativeBannerPositionOverride] = useState<NativeBannerPosition | null>(null);
  const nativeBannerPosition = nativeBannerPositionOverride ?? defaultNativeBannerPosition;
  const nativeBannerHeightPx = useMemo(
    () => resolveNativeBannerHeightPx(
      readRuntimeEnvValue(['RN_AD_BANNER_HEIGHT_PX', 'NEXT_PUBLIC_RN_AD_BANNER_HEIGHT_PX'])
      || NATIVE_RUNTIME_CONFIG.adBannerHeightPx,
    ),
    [],
  );
  const defaultNativeBannerUnitId = useMemo(() => {
    const platformEnvKeys = Platform.OS === 'ios'
      ? ['RN_ADMOB_BANNER_UNIT_ID_IOS', 'NEXT_PUBLIC_RN_ADMOB_BANNER_UNIT_ID_IOS']
      : ['RN_ADMOB_BANNER_UNIT_ID_ANDROID', 'NEXT_PUBLIC_RN_ADMOB_BANNER_UNIT_ID_ANDROID'];
    const runtimeFallback = Platform.OS === 'ios'
      ? NATIVE_RUNTIME_CONFIG.adBannerUnitIdIos || ''
      : NATIVE_RUNTIME_CONFIG.adBannerUnitIdAndroid || '';
    return (readRuntimeEnvValue(platformEnvKeys) || runtimeFallback).trim();
  }, []);
  const [serverBannerUnitIdOverride, setServerBannerUnitIdOverride] = useState<string | null>(null);
  const nativeBannerUnitId = serverBannerUnitIdOverride ?? defaultNativeBannerUnitId;
  const nativeCanvasScale = useMemo(
    () => resolveNativeCanvasScale(windowWidthPx),
    [windowWidthPx],
  );
  const nativeBannerFrameWidthPx = useMemo(() => {
    if (!Number.isFinite(windowWidthPx) || windowWidthPx <= 0) {
      return WEB_CANVAS_BASE_WIDTH_PX;
    }
    return Math.max(1, Math.min(WEB_CANVAS_BASE_WIDTH_PX, Math.round(windowWidthPx)));
  }, [windowWidthPx]);
  const nativeInitialBannerInsetPx = useMemo(
    () => resolveNativeBannerContentHeightPx({
      bannerHeightPx: nativeBannerHeightPx,
      canvasScale: nativeCanvasScale,
    }),
    [nativeBannerHeightPx, nativeCanvasScale],
  );
  const [nativeBannerReloadToken, setNativeBannerReloadToken] = useState(0);
  const [webViewMountToken, setWebViewMountToken] = useState(0);
  // Every remount (retry, debug remount) is a brand-new load
  // attempt, and it is the only thing that clears a previous failure: until
  // then the error overlay covers the WebView anyway. A layout effect runs
  // after the old WebView's trailing onLoadEnd and before the new native
  // WebView can deliver any event.
  useLayoutEffect(() => {
    if (webViewMountToken > 0) loadAttemptTracker.beginAttempt();
  }, [loadAttemptTracker, webViewMountToken]);
  // Never leave the "reconnecting" spinner up forever when a retried load
  // reports neither success nor failure: fall back to the error overlay so
  // the retry button is reachable again. Restarts on every remount.
  useEffect(() => {
    if (!isRetryingLoad) return;
    const stallTimer = setTimeout(() => {
      setIsRetryingLoad(false);
      setLoadError((current) => current ?? 'webview_load_stalled');
    }, WEBVIEW_RETRY_STALL_TIMEOUT_MS);
    return () => clearTimeout(stallTimer);
  }, [isRetryingLoad, webViewMountToken]);
  const [debugRemountWebUrl, setDebugRemountWebUrl] = useState('');
  const baseWebUrl = useMemo(() => {
    if (!WEB_APP_BASE_URL || REQUIRED_CONFIG_ERROR) return '';
    const apiNamespaceQuery = VALIDATED_API_NAMESPACE
      ? `&apiNamespace=${encodeURIComponent(VALIDATED_API_NAMESPACE)}`
      : '';
    const debugParams = (__DEV__ || RUNTIME_QA_BRIDGE_ENABLED) ? '&sttDebug=1&ttsDebug=1' : '';
    const qaParams = RUNTIME_QA_BRIDGE_ENABLED ? '&qa=1&nativeQa=1' : '';
    const nativeSttQuery = nativeAvailable ? '1' : '0';
    // Plain launch lands on the feed when this build's namespace supports the
    // posting feed (v2.2.0+); otherwise on the conversation list. A live
    // conversation/STT restore target or a pending push tap override this base
    // route (see webUrl memo and the push-tap handlers). The same query params
    // are kept regardless of route. Loading the locale root first would create
    // a redirect history entry, so target the concrete route directly.
    const initialRoute = resolveInitialWebRoute(VALIDATED_API_NAMESPACE);
    const rawWebUrl = `${WEB_APP_BASE_URL}/${webLocale}/${initialRoute}?nativeStt=${nativeSttQuery}&nativeUi=1&nativeAuth=1${apiNamespaceQuery}${debugParams}${qaParams}`;
    return appendNativeRuntimeWebViewParams(rawWebUrl, {
      nativeListTopInsetPx: nativeInitialBannerInsetPx,
      nativeConversationBannerPosition: defaultNativeBannerPosition,
      nativeConversationBannerInsetPx: nativeInitialBannerInsetPx,
      clientVersion: RUNTIME_CLIENT_INFO.clientVersion,
      clientBuild: RUNTIME_CLIENT_INFO.clientBuild,
    });
  }, [defaultNativeBannerPosition, nativeAvailable, nativeInitialBannerInsetPx, webLocale]);
  const initialWebRestorePayloadRef = useRef<NativeWebRestorePayload | null>(
    LAUNCHED_FROM_EXTERNAL_INTENT ? null : readNativeWebRestorePayload(NATIVE_RUNTIME_CONFIG),
  );
  const lastWebRestoreUrlRef = useRef(initialWebRestorePayloadRef.current?.url || '');
  const currentWebRestorableRef = useRef(Boolean(initialWebRestorePayloadRef.current));
  const persistWebRestoreUrl = useCallback((payload: NativeWebRestorePayload, force: boolean) => {
    // Every web command re-reports the current URL; only write when the
    // screen changed, or when leaving the foreground to refresh the TTL.
    if (!force && lastWebRestoreUrlRef.current === payload.url) return;
    lastWebRestoreUrlRef.current = payload.url;
    try {
      void NATIVE_CONVERSATION_RESTORE_STORAGE.rememberConversationRestoreUrl?.(
        payload.url,
        payload.restoreKey,
        payload.createdAtMs,
      );
    } catch {
      // Ignore native persistence failures; the current RN process still keeps the restore hint.
    }
  }, []);
  const clearWebRestoreUrl = useCallback(() => {
    // Also clear the initial-restore latch so that subsequent fallback/remount
    // does not reload the old restored source URL.  This is a ref-only
    // write: no state change, no re-render, no WebView reload.
    initialRestoreUrlRef.current = '';
    if (!lastWebRestoreUrlRef.current) return;
    lastWebRestoreUrlRef.current = '';
    try {
      void NATIVE_CONVERSATION_RESTORE_STORAGE.clearConversationRestoreUrl?.();
    } catch {
      // Ignore native persistence failures.
    }
  }, []);
  const syncWebRestoreFromUrl = useCallback((nextUrl?: string, force = false) => {
    const normalizedUrl = typeof nextUrl === 'string' ? nextUrl.trim() : '';
    if (!normalizedUrl || normalizedUrl.startsWith('about:') || normalizedUrl.startsWith('data:')) return null;
    const payload = resolveWebRestorePayloadFromUrl(normalizedUrl);
    currentWebRestorableRef.current = Boolean(payload);
    if (!payload) {
      clearWebRestoreUrl();
      return null;
    }
    if (payload.restoreKey !== initialWebRestorePayloadRef.current?.restoreKey) {
      // The user left the restored screen; a later remount must not jump back.
      initialRestoreUrlRef.current = '';
    }
    persistWebRestoreUrl(payload, force);
    return payload;
  }, [clearWebRestoreUrl, persistWebRestoreUrl]);
  const rememberCurrentWebUrl = useCallback((nextUrl?: string) => {
    const normalizedUrl = typeof nextUrl === 'string' ? nextUrl.trim() : '';
    if (!normalizedUrl || normalizedUrl.startsWith('about:') || normalizedUrl.startsWith('data:')) return;
    lastWebViewUrlRef.current = normalizedUrl;
    syncWebRestoreFromUrl(normalizedUrl);
  }, [syncWebRestoreFromUrl]);
  const clearPendingProfileRouteRetries = useCallback(() => {
    pendingProfileRouteRetryTimersRef.current.forEach((timer) => clearTimeout(timer));
    pendingProfileRouteRetryTimersRef.current = [];
  }, []);
  const dispatchProfileLinkToWebView = useCallback((userId: string, allowWhenPageNotReady = false) => {
    const normalizedUserId = userId.trim();
    const webView = webViewRef.current;
    if (
      !normalizedUserId
      || !webView
      || (!isPageReadyRef.current && !allowWhenPageNotReady)
    ) {
      return false;
    }

    profileLinkNavigationSequenceRef.current += 1;
    const linkNonce = String(Date.now()) + '-' + String(profileLinkNavigationSequenceRef.current);
    const eventScript = buildNativeProfileLinkEventScript({
      userId: normalizedUserId,
      linkNonce,
      navigationSequence: profileLinkNavigationSequenceRef.current,
    });

    recordProfileLinkTrace('native_profile_overlay_event_dispatched', {
      userIdHint: getProfileLinkUserIdHint(normalizedUserId),
      navigationSequence: profileLinkNavigationSequenceRef.current,
      linkNonce,
      pageReady: isPageReadyRef.current,
      forced: allowWhenPageNotReady && !isPageReadyRef.current,
    });
    webView.injectJavaScript(eventScript);
    return true;
  }, []);
  const schedulePendingProfileRouteFlush = useCallback((allowWhenPageNotReady = false) => {
    clearPendingProfileRouteRetries();
    [0, 150, 500, 1_200, 3_000].forEach((delayMs) => {
      const timer = setTimeout(() => {
        const pendingUserId = pendingProfileLinkUserIdRef.current;
        if (!pendingUserId) return;

        // A warm-started WKWebView can leave the ref false without emitting a
        // matching loadEnd event. Retry against the existing WebView as well as
        // waiting for the normal loadEnd flush path.
        if (dispatchProfileLinkToWebView(pendingUserId, allowWhenPageNotReady)) {
          pendingProfileLinkUserIdRef.current = null;
          clearPendingProfileRouteRetries();
        }
      }, delayMs);
      pendingProfileRouteRetryTimersRef.current.push(timer);
    });
  }, [clearPendingProfileRouteRetries, dispatchProfileLinkToWebView]);
  const dispatchPushTapToWebView = useCallback((path: string, allowWhenPageNotReady = false) => {
    const webView = webViewRef.current;
    if (!path || !webView || (!isPageReadyRef.current && !allowWhenPageNotReady)) {
      return false;
    }
    pushTapNavigationSequenceRef.current += 1;
    const eventScript = buildNativePushTapEventScript({
      path,
      sequence: pushTapNavigationSequenceRef.current,
    });
    if (eventScript === 'true;') return false;
    webView.injectJavaScript(eventScript);
    return true;
  }, []);
  const schedulePendingPushTapFlush = useCallback((allowWhenPageNotReady = false) => {
    pendingPushTapRouteRetryTimersRef.current.forEach((timer) => clearTimeout(timer));
    pendingPushTapRouteRetryTimersRef.current = [];
    [0, 150, 500, 1_200, 3_000].forEach((delayMs) => {
      const timer = setTimeout(() => {
        const pendingPath = pendingPushTapPathRef.current;
        if (!pendingPath) return;
        if (dispatchPushTapToWebView(pendingPath, allowWhenPageNotReady)) {
          pendingPushTapPathRef.current = null;
          pendingPushTapRouteRetryTimersRef.current.forEach((t) => clearTimeout(t));
          pendingPushTapRouteRetryTimersRef.current = [];
        }
      }, delayMs);
      pendingPushTapRouteRetryTimersRef.current.push(timer);
    });
  }, [dispatchPushTapToWebView]);
  const navigateWebViewToPushTap = useCallback((path: string) => {
    const normalizedPath = path.trim();
    if (!normalizedPath) return;
    if (dispatchPushTapToWebView(normalizedPath)) {
      pendingPushTapPathRef.current = null;
      return;
    }
    pendingPushTapPathRef.current = normalizedPath;
    schedulePendingPushTapFlush();
  }, [dispatchPushTapToWebView, schedulePendingPushTapFlush]);
  const consumePendingPushTap = useCallback(() => pushTapConsumptionRunnerRef.current(async () => {
    const nativePushModule = (NativeModules as {
      NativePushNotificationModule?: NativePushNotificationModule;
    }).NativePushNotificationModule;
    const getPendingPushTap = nativePushModule?.getPendingPushTap;
    if (!getPendingPushTap) return;
    try {
      const pending = await getPendingPushTap();
      if (!pending || typeof pending !== 'object') return;
      const payload: PushTapPayload = {
        type: pending.type,
        url: pending.url,
        conversationId: pending.conversationId,
      };
      const resolvedPath = resolvePushTapPath(payload, webLocale);
      const sequence = typeof pending.sequence === 'number' && Number.isFinite(pending.sequence)
        ? pending.sequence
        : 0;
      if (!resolvedPath) {
        // Unsafe or empty target: still clear so a bad payload cannot pin the
        // pending slot forever.
        await nativePushModule?.clearPendingPushTap?.(sequence);
        return;
      }
      navigateWebViewToPushTap(resolvedPath);
      await nativePushModule?.clearPendingPushTap?.(sequence);
    } catch {
      // The pending tap remains for the next foreground/poll attempt.
    }
  }), [navigateWebViewToPushTap, webLocale]);
  const stopShareInboxRedispatch = useCallback(() => {
    if (shareInboxRedispatchTimerRef.current !== null) {
      clearInterval(shareInboxRedispatchTimerRef.current);
      shareInboxRedispatchTimerRef.current = null;
    }
  }, []);
  // Content shared from another app (system share sheet). The page shows it in
  // the conversation's composer and answers with `native_share_inbox_ack`.
  const deliverShareInboxToWeb = useCallback((payload: NativeShareInboxPayload) => {
    if (pendingShareInboxRef.current?.id !== payload.id) {
      pendingShareInboxReceivedAtRef.current = Date.now();
    }
    pendingShareInboxRef.current = payload;
    stopShareInboxRedispatch();
    let attempts = 0;
    const dispatch = () => {
      const pending = pendingShareInboxRef.current;
      if (
        !pending
        || attempts >= SHARE_INBOX_REDISPATCH_MAX_ATTEMPTS
        || Date.now() - pendingShareInboxReceivedAtRef.current > SHARE_INBOX_LIFETIME_MS
      ) {
        pendingShareInboxRef.current = null;
        stopShareInboxRedispatch();
        return;
      }
      const webView = webViewRef.current;
      if (!webView || !isPageReadyRef.current) return;
      attempts += 1;
      webView.injectJavaScript(buildNativeShareInboxEventScript(pending));
    };
    dispatch();
    shareInboxRedispatchTimerRef.current = setInterval(dispatch, SHARE_INBOX_REDISPATCH_INTERVAL_MS);
  }, [stopShareInboxRedispatch]);
  const consumeNativeShareInbox = useCallback(() => {
    const consumePendingShare = NATIVE_SHARE_TARGET_MODULE?.consumePendingShare;
    if (!consumePendingShare) return;
    void consumePendingShare().then((rawPayload) => {
      const payload = normalizeNativeShareInboxPayload(rawPayload);
      if (payload) deliverShareInboxToWeb(payload);
    }).catch(() => {
      // Nothing was shared, or the App Group container is unavailable.
    });
  }, [deliverShareInboxToWeb]);
  // A new document finished loading while a share is still not "done".
  const redeliverPendingShareInboxToWeb = useCallback(() => {
    const pending = pendingShareInboxRef.current;
    if (pending) deliverShareInboxToWeb(pending);
  }, [deliverShareInboxToWeb]);
  useEffect(() => stopShareInboxRedispatch, [stopShareInboxRedispatch]);
  const schedulePendingPushTapConsumption = useCallback(() => {
    pendingPushTapRetryTimersRef.current.forEach((timer) => clearTimeout(timer));
    pendingPushTapRetryTimersRef.current = [];
    void consumePendingPushTap();
    [150, 500, 1_200].forEach((delayMs) => {
      const timer = setTimeout(() => {
        void consumePendingPushTap();
      }, delayMs);
      pendingPushTapRetryTimersRef.current.push(timer);
    });
  }, [consumePendingPushTap]);
  const navigateWebViewToProfile = useCallback((userId: string) => {
    const normalizedUserId = userId.trim();
    if (!normalizedUserId) return;

    if (dispatchProfileLinkToWebView(normalizedUserId)) {
      pendingProfileLinkUserIdRef.current = null;
      clearPendingProfileRouteRetries();
      return;
    }

    pendingProfileLinkUserIdRef.current = normalizedUserId;
    recordProfileLinkTrace('native_profile_route_pending', {
      userIdHint: getProfileLinkUserIdHint(normalizedUserId),
      pageReady: isPageReadyRef.current,
      hasWebView: Boolean(webViewRef.current),
    });
    schedulePendingProfileRouteFlush();
  }, [clearPendingProfileRouteRetries, dispatchProfileLinkToWebView, schedulePendingProfileRouteFlush]);
  const handleIncomingProfileLink = useCallback((rawUrl: string) => {
    const parsed = parseNativeProfileLink(rawUrl, WEB_APP_BASE_URL);
    if (!parsed) {
      recordProfileLinkTrace('native_profile_link_rejected');
      return false;
    }

    recordProfileLinkTrace('native_profile_link_received', {
      source: parsed.source,
      userIdHint: getProfileLinkUserIdHint(parsed.userId),
    });
    navigateWebViewToProfile(parsed.userId);
    return true;
  }, [navigateWebViewToProfile]);
  const handleIncomingProfileLinkOnce = useCallback((rawUrl: string) => {
    const normalizedUrl = rawUrl.trim();
    if (!normalizedUrl) return false;
    const now = Date.now();
    if (
      lastHandledProfileLinkRef.current === normalizedUrl
      && now - lastHandledProfileLinkAtRef.current < PROFILE_LINK_DUPLICATE_WINDOW_MS
      && !pendingProfileLinkUserIdRef.current
    ) {
      recordProfileLinkTrace('native_profile_link_duplicate_ignored');
      return true;
    }

    const handled = handleIncomingProfileLink(normalizedUrl);
    if (handled) {
      lastHandledProfileLinkRef.current = normalizedUrl;
      lastHandledProfileLinkAtRef.current = now;
    }
    return handled;
  }, [handleIncomingProfileLink]);
  const clearPendingConversationShareRouteRetries = useCallback(() => {
    pendingConversationShareRouteRetryTimersRef.current.forEach((timer) => clearTimeout(timer));
    pendingConversationShareRouteRetryTimersRef.current = [];
  }, []);
  // Mirrors dispatchProfileLinkToWebView: injects a CustomEvent into the
  // currently-loaded page for NativeConversationShareOverlay to pick up,
  // instead of navigating the WebView to the public /s/[shareToken] page —
  // a viewer opening this natively is already using the app and shouldn't
  // land on the browser-oriented install page.
  const dispatchConversationShareToWebView = useCallback((shareToken: string, allowWhenPageNotReady = false) => {
    const normalizedShareToken = shareToken.trim();
    const webView = webViewRef.current;
    if (
      !normalizedShareToken
      || !webView
      || (!isPageReadyRef.current && !allowWhenPageNotReady)
    ) {
      return false;
    }

    conversationShareNavigationSequenceRef.current += 1;
    const linkNonce = String(Date.now()) + '-' + String(conversationShareNavigationSequenceRef.current);
    const eventScript = buildNativeConversationShareEventScript({
      shareToken: normalizedShareToken,
      linkNonce,
      navigationSequence: conversationShareNavigationSequenceRef.current,
    });
    webView.injectJavaScript(eventScript);
    return true;
  }, []);
  const schedulePendingConversationShareRouteFlush = useCallback((allowWhenPageNotReady = false) => {
    clearPendingConversationShareRouteRetries();
    [0, 150, 500, 1_200, 3_000].forEach((delayMs) => {
      const timer = setTimeout(() => {
        const pendingShareToken = pendingConversationShareTokenRef.current;
        if (!pendingShareToken) return;

        if (dispatchConversationShareToWebView(pendingShareToken, allowWhenPageNotReady)) {
          pendingConversationShareTokenRef.current = null;
          clearPendingConversationShareRouteRetries();
        }
      }, delayMs);
      pendingConversationShareRouteRetryTimersRef.current.push(timer);
    });
  }, [clearPendingConversationShareRouteRetries, dispatchConversationShareToWebView]);
  const navigateWebViewToConversationShare = useCallback((shareToken: string) => {
    const normalizedShareToken = shareToken.trim();
    if (!normalizedShareToken) return;

    if (dispatchConversationShareToWebView(normalizedShareToken)) {
      pendingConversationShareTokenRef.current = null;
      clearPendingConversationShareRouteRetries();
      return;
    }

    pendingConversationShareTokenRef.current = normalizedShareToken;
    schedulePendingConversationShareRouteFlush();
  }, [clearPendingConversationShareRouteRetries, dispatchConversationShareToWebView, schedulePendingConversationShareRouteFlush]);
  // Same idea as flushPendingProfileLinkToWebImmediate: a "successful"
  // injectJavaScript call only proves the script reached the WebView, not
  // that NativeConversationShareOverlay's listener has mounted yet, so
  // re-fire the dispatch a few more times before giving up.
  const flushPendingConversationShareToWebImmediate = useCallback(() => {
    const pendingShareToken = pendingConversationShareTokenRef.current;
    if (!pendingShareToken || !isPageReadyRef.current) return;
    if (!dispatchConversationShareToWebView(pendingShareToken)) return;
    clearPendingConversationShareRouteRetries();
    CONVERSATION_SHARE_REDISPATCH_DELAYS_MS.forEach((delayMs, index) => {
      const timer = setTimeout(() => {
        if (pendingConversationShareTokenRef.current !== pendingShareToken) return;
        dispatchConversationShareToWebView(pendingShareToken, true);
        if (index === CONVERSATION_SHARE_REDISPATCH_DELAYS_MS.length - 1) {
          pendingConversationShareTokenRef.current = null;
        }
      }, delayMs);
      pendingConversationShareRouteRetryTimersRef.current.push(timer);
    });
  }, [clearPendingConversationShareRouteRetries, dispatchConversationShareToWebView]);
  const cancelPendingConversationShareFlush = useCallback(() => {
    if (pendingConversationShareFlushTimerRef.current !== null) {
      clearTimeout(pendingConversationShareFlushTimerRef.current);
      pendingConversationShareFlushTimerRef.current = null;
    }
  }, []);
  // Same debounce as flushPendingProfileLinkToWeb: waits for a quiet period
  // with no further onLoadStart before flushing, so a cold-boot redirect
  // chain doesn't fire the dispatch against a page that's about to be torn
  // down by the next navigation.
  const flushPendingConversationShareToWeb = useCallback(() => {
    cancelPendingConversationShareFlush();
    pendingConversationShareFlushTimerRef.current = setTimeout(() => {
      pendingConversationShareFlushTimerRef.current = null;
      flushPendingConversationShareToWebImmediate();
    }, 500);
  }, [cancelPendingConversationShareFlush, flushPendingConversationShareToWebImmediate]);
  const handleIncomingConversationShareLink = useCallback((rawUrl: string) => {
    const parsed = parseNativeConversationShareLink(rawUrl, WEB_APP_BASE_URL);
    if (!parsed) return false;

    // Opens directly, no confirm step — same as profile links. The overlay
    // itself (NativeConversationShareOverlay) is the read-only preview; the
    // user only actually joins the room via its own explicit "join" button.
    navigateWebViewToConversationShare(parsed.shareToken);
    return true;
  }, [navigateWebViewToConversationShare]);
  const handleIncomingConversationShareLinkOnce = useCallback((rawUrl: string) => {
    const normalizedUrl = rawUrl.trim();
    if (!normalizedUrl) return false;
    const now = Date.now();
    if (
      lastHandledConversationShareLinkRef.current === normalizedUrl
      && now - lastHandledConversationShareLinkAtRef.current < CONVERSATION_SHARE_LINK_DUPLICATE_WINDOW_MS
    ) {
      return true;
    }

    const handled = handleIncomingConversationShareLink(normalizedUrl);
    if (handled) {
      lastHandledConversationShareLinkRef.current = normalizedUrl;
      lastHandledConversationShareLinkAtRef.current = now;
    }
    return handled;
  }, [handleIncomingConversationShareLink]);
  // Invite tickets (src/inviteLink.ts). The page keeps the code itself until
  // the person is signed in, so the shell only has to deliver it once the page
  // can listen; an invite that arrives earlier waits for the next load end.
  const pendingInviteRef = useRef<NativeInvite | null>(null);
  // The Play install referrer (where the install came from), handed over the same way.
  const pendingInstallReferrerRef = useRef<string | null>(null);
  const flushPendingInviteToWeb = useCallback(() => {
    if (!isPageReadyRef.current || !webViewRef.current) return;
    const referrer = pendingInstallReferrerRef.current;
    if (referrer) {
      pendingInstallReferrerRef.current = null;
      webViewRef.current.injectJavaScript(buildNativeInstallSourceEventScript(referrer));
    }
    const invite = pendingInviteRef.current;
    if (!invite) return;
    pendingInviteRef.current = null;
    webViewRef.current.injectJavaScript(buildNativeInviteEventScript(invite));
  }, []);
  const deliverInviteToWeb = useCallback((invite: NativeInvite) => {
    pendingInviteRef.current = invite;
    flushPendingInviteToWeb();
  }, [flushPendingInviteToWeb]);
  const handleIncomingInviteLink = useCallback((rawUrl: string) => {
    const invite = parseNativeInviteLink(rawUrl, WEB_APP_BASE_URL);
    if (!invite) return false;
    deliverInviteToWeb(invite);
    return true;
  }, [deliverInviteToWeb]);
  // Android, once after a fresh install: the Play Store hands back the
  // referrer the invite landing page put on its install link.
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const runtimeConfigModule = (NativeModules as {
      NativeRuntimeConfigModule?: { consumeInstallReferrer?: () => Promise<string | null> };
    }).NativeRuntimeConfigModule;
    if (!runtimeConfigModule?.consumeInstallReferrer) return;
    let cancelled = false;
    void runtimeConfigModule.consumeInstallReferrer().then((referrer) => {
      if (cancelled) return;
      if (typeof referrer === 'string' && referrer.trim()) {
        pendingInstallReferrerRef.current = referrer.trim();
        flushPendingInviteToWeb();
      }
      const invite = parseInstallReferrerInvite(referrer);
      if (invite) deliverInviteToWeb(invite);
    }).catch(() => {
      // No Play Store on this device, or the referrer is gone: nothing to carry over.
    });
    return () => {
      cancelled = true;
    };
  }, [deliverInviteToWeb, flushPendingInviteToWeb]);
  const consumePendingProfileLink = useCallback(async () => {
    const getPendingProfileLink = NATIVE_CONVERSATION_RESTORE_STORAGE.getPendingProfileLink;
    if (!getPendingProfileLink) return;

    try {
      const pending = await getPendingProfileLink();
      if (!pending || typeof pending !== 'object' || typeof pending.url !== 'string') return;

      recordProfileLinkTrace('native_pending_profile_link_found', {
        sequence: typeof pending.sequence === 'number' ? pending.sequence : 0,
      });
      const handled = handleIncomingProfileLinkOnce(pending.url);
      if (!handled) return;

      const sequence = typeof pending.sequence === 'number' && Number.isFinite(pending.sequence)
        ? pending.sequence
        : 0;
      await NATIVE_CONVERSATION_RESTORE_STORAGE.clearPendingProfileLink?.(sequence);
      recordProfileLinkTrace('native_pending_profile_link_consumed', { sequence });
    } catch {
      // The regular React Native Linking event remains the primary path.
      recordProfileLinkTrace('native_pending_profile_link_error');
    }
  }, [handleIncomingProfileLinkOnce]);
  const schedulePendingProfileLinkConsumption = useCallback(() => {
    pendingProfileLinkRetryTimersRef.current.forEach((timer) => clearTimeout(timer));
    pendingProfileLinkRetryTimersRef.current = [];

    void consumePendingProfileLink();
    [150, 500, 1_200].forEach((delayMs) => {
      const timer = setTimeout(() => {
        void consumePendingProfileLink();
      }, delayMs);
      pendingProfileLinkRetryTimersRef.current.push(timer);
    });
  }, [consumePendingProfileLink]);
  const handleShouldStartLoadWithRequest = useCallback((request: WebViewNavigation) => {
    const rawUrl = typeof request.url === 'string' ? request.url.trim() : '';
    if (rawUrl && handleIncomingProfileLinkOnce(rawUrl)) {
      recordProfileLinkTrace('webview_profile_link_intercepted');
      return false;
    }
    if (rawUrl && handleIncomingConversationShareLinkOnce(rawUrl)) {
      return false;
    }
    if (rawUrl && handleIncomingInviteLink(rawUrl)) {
      return false;
    }
    if (rawUrl && shouldOpenNativeExternalUrl(rawUrl)) {
      openNativeExternalUrl(rawUrl);
      return false;
    }
    return true;
  }, [handleIncomingConversationShareLinkOnce, handleIncomingInviteLink, handleIncomingProfileLinkOnce]);
  // A "successful" injectJavaScript call only proves the script was handed
  // to the WebView, not that the page's own JS has hydrated enough to have
  // NativeProfileLinkOverlay's event listener (or even its window-global
  // fallback) attached yet — cold boot in particular can still be mid
  // hydration right at the moment onLoadEnd/isPageReadyRef flips. Instead of
  // trusting the first "success" and clearing the pending link, re-fire the
  // same (idempotent — NativeProfileLinkOverlay replaces, not re-pushes,
  // once its history entry exists) injection a few more times over several
  // seconds before finally giving up, so a late-hydrating page still gets it.
  const flushPendingProfileLinkToWebImmediate = useCallback(() => {
    const pendingUserId = pendingProfileLinkUserIdRef.current;
    if (!pendingUserId || !isPageReadyRef.current) return;
    recordProfileLinkTrace('native_pending_profile_route_flushed', {
      userIdHint: getProfileLinkUserIdHint(pendingUserId),
    });
    if (!dispatchProfileLinkToWebView(pendingUserId)) return;
    clearPendingProfileRouteRetries();
    PROFILE_LINK_REDISPATCH_DELAYS_MS.forEach((delayMs, index) => {
      const timer = setTimeout(() => {
        if (pendingProfileLinkUserIdRef.current !== pendingUserId) return;
        dispatchProfileLinkToWebView(pendingUserId, true);
        if (index === PROFILE_LINK_REDISPATCH_DELAYS_MS.length - 1) {
          pendingProfileLinkUserIdRef.current = null;
        }
      }, delayMs);
      pendingProfileRouteRetryTimersRef.current.push(timer);
    });
  }, [clearPendingProfileRouteRetries, dispatchProfileLinkToWebView]);
  const cancelPendingProfileLinkFlush = useCallback(() => {
    if (pendingProfileLinkFlushTimerRef.current !== null) {
      clearTimeout(pendingProfileLinkFlushTimerRef.current);
      pendingProfileLinkFlushTimerRef.current = null;
    }
  }, []);
  // A cold boot's very first onLoadEnd can fire for an intermediate page
  // (e.g. a locale/auth redirect before landing on /conversations) — at
  // that moment isPageReadyRef.current is already true, so an immediate
  // flush "succeeds" (injectJavaScript runs) against a page that's about to
  // be torn down by the next navigation, silently losing the pending link
  // with no retry (dispatch already reported success). Debounce instead:
  // wait for a short quiet period with no further onLoadStart before
  // actually flushing, so a same-session redirect chain cancels and
  // reschedules until the WebView truly settles.
  const flushPendingProfileLinkToWeb = useCallback(() => {
    cancelPendingProfileLinkFlush();
    pendingProfileLinkFlushTimerRef.current = setTimeout(() => {
      pendingProfileLinkFlushTimerRef.current = null;
      flushPendingProfileLinkToWebImmediate();
    }, 500);
  }, [cancelPendingProfileLinkFlush, flushPendingProfileLinkToWebImmediate]);
  useEffect(() => {
    setDebugRemountWebUrl('');
  }, [baseWebUrl]);
  useEffect(() => {
    if (
      NATIVE_RUNTIME_CONFIG.conversationRestoreUrl
      && !initialWebRestorePayloadRef.current
    ) {
      try {
        void NATIVE_CONVERSATION_RESTORE_STORAGE.clearConversationRestoreUrl?.();
      } catch {
        // Ignore native persistence failures.
      }
    }
  }, []);
  useEffect(() => {
    let mounted = true;
    const handleUrl = (rawUrl: string | null | undefined) => {
      if (!mounted || typeof rawUrl !== 'string') return;
      recordProfileLinkTrace('react_native_linking_event');
      if (isNativeShareInboxLink(rawUrl)) {
        consumeNativeShareInbox();
        return;
      }
      if (handleIncomingProfileLinkOnce(rawUrl)) return;
      if (handleIncomingConversationShareLinkOnce(rawUrl)) return;
      handleIncomingInviteLink(rawUrl);
    };

    void Linking.getInitialURL().then(handleUrl).catch(() => {
      // Ignore malformed or unavailable initial URLs.
    });
    schedulePendingProfileLinkConsumption();
    schedulePendingPushTapConsumption();
    consumeNativeShareInbox();
    const subscription = Linking.addEventListener('url', ({ url }) => {
      handleUrl(url);
      schedulePendingProfileLinkConsumption();
    });

    return () => {
      mounted = false;
      subscription.remove();
      pendingProfileLinkRetryTimersRef.current.forEach((timer) => clearTimeout(timer));
      pendingProfileLinkRetryTimersRef.current = [];
      clearPendingProfileRouteRetries();
      pendingPushTapRetryTimersRef.current.forEach((timer) => clearTimeout(timer));
      pendingPushTapRetryTimersRef.current = [];
      pendingPushTapRouteRetryTimersRef.current.forEach((timer) => clearTimeout(timer));
      pendingPushTapRouteRetryTimersRef.current = [];
      clearPendingConversationShareRouteRetries();
    };
  }, [clearPendingConversationShareRouteRetries, clearPendingProfileRouteRetries, consumeNativeShareInbox, handleIncomingConversationShareLinkOnce, handleIncomingInviteLink, handleIncomingProfileLinkOnce, schedulePendingProfileLinkConsumption, schedulePendingPushTapConsumption]);
  useEffect(() => {
    let previousState = AppState.currentState;
    const subscription = AppState.addEventListener('change', (nextState) => {
      const becameActive = previousState !== 'active' && nextState === 'active';
      previousState = nextState;
      if (becameActive) {
        recordProfileLinkTrace('app_state_active_for_profile_link');
        schedulePendingProfileLinkConsumption();
        schedulePendingProfileRouteFlush(true);
        schedulePendingPushTapConsumption();
        schedulePendingPushTapFlush(true);
        // Covers a share whose "open the app" step did not happen: the entry
        // waits in the inbox until the app is next brought forward.
        consumeNativeShareInbox();
      }
    });

    return () => {
      subscription.remove();
    };
  }, [consumeNativeShareInbox, schedulePendingProfileLinkConsumption, schedulePendingProfileRouteFlush, schedulePendingPushTapConsumption, schedulePendingPushTapFlush]);
  useEffect(() => {
    // A tap on a banner shown while the app is already active never changes
    // AppState, so consume the pending slot when native reports the open.
    const subscription = addNativePushOpenedListener(() => {
      schedulePendingPushTapConsumption();
    });
    return () => {
      subscription.remove();
    };
  }, [schedulePendingPushTapConsumption]);
  const trustedNativeAuthOrigin = useMemo(
    () => resolveTrustedOrigin(WEB_APP_BASE_URL),
    [],
  );
  const shouldDisableWebViewCache = useMemo(() => shouldBypassWebViewCache(baseWebUrl), [baseWebUrl]);
  const devWebViewRequestScopeRef = useRef(`wv-${Date.now().toString(36)}`);
  // Latch the initial restore URL once at mount time.
  // This ref is cleared once the WebView leaves the restored screen.
  // It is the only restore input allowed to affect
  // webViewSource.uri for restore purposes.  Post-mount navigation
  // updates native storage/ref only and must NOT reach webViewSource to avoid
  // triggering full WebView reloads.
  const initialRestoreUrlRef = useRef(
    initialWebRestorePayloadRef.current?.url || '',
  );
  const webUrl = useMemo(() => {
    // Combine the fixed restore screen with the current baseWebUrl so that
    // locale/host changes are still reflected while the restore target stays latched.
    const initialRestoreWebUrl = buildWebRestoreWebUrl(
      baseWebUrl,
      initialRestoreUrlRef.current,
    );
    const requestedWebUrl = debugRemountWebUrl || initialRestoreWebUrl || baseWebUrl;
    if (!requestedWebUrl) return '';
    if (!shouldDisableWebViewCache) return requestedWebUrl;
    return appendNativeWebViewSession(
      requestedWebUrl,
      `${devWebViewRequestScopeRef.current}-${webViewMountToken}`,
    );
  }, [baseWebUrl, debugRemountWebUrl, shouldDisableWebViewCache, webViewMountToken]);

  useEffect(() => {
    if (!webUrl) return;
    lastWebViewUrlRef.current = webUrl;
  }, [webUrl]);
  const nativeQaBridgeBootstrapScript = useMemo(
    () => buildNativeQaBridgeBootstrapScript(RUNTIME_QA_BRIDGE_ENABLED)
      + buildNativeAccountHintScript(NATIVE_RUNTIME_CONFIG.accountHint)
      + YOUTUBE_OPENS_OUTSIDE_SCRIPT,
    [],
  );
  const webViewSource = useMemo(() => {
    if (!webUrl) {
      return { html: '<html><body style="margin:0;background:#fff;"></body></html>' };
    }

    if (!shouldApplyNgrokBrowserWarningBypass(webUrl)) {
      return { uri: webUrl };
    }

    return {
      uri: webUrl,
      headers: { 'ngrok-skip-browser-warning': '1' },
    };
  }, [webUrl]);
  const shouldUseAggressiveWebViewCacheBypass = shouldDisableWebViewCache && Platform.OS === 'android';
  const [safeAreaPalette, setSafeAreaPalette] = useState<SafeAreaPalette>(() => resolveSafeAreaPaletteForUrl(webUrl));
  const [startupSplashVisible, setStartupSplashVisible] = useState(() => Boolean(webUrl));
  const startupSplashTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const startupSplashAfterLoadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clearStartupSplashAfterLoadTimer = useCallback(() => {
    if (!startupSplashAfterLoadTimerRef.current) return;
    clearTimeout(startupSplashAfterLoadTimerRef.current);
    startupSplashAfterLoadTimerRef.current = null;
  }, []);
  // The first screen is up (or the fallback ran out): drop the splash for good.
  const settleStartupSplash = useCallback(() => {
    clearStartupSplashAfterLoadTimer();
    if (initialLoadSettledRef.current) return;
    initialLoadSettledRef.current = true;
    setStartupSplashVisible(false);
  }, [clearStartupSplashAfterLoadTimer]);
  const startStartupSplashAfterLoadTimer = useCallback(() => {
    clearStartupSplashAfterLoadTimer();
    startupSplashAfterLoadTimerRef.current = setTimeout(() => {
      startupSplashAfterLoadTimerRef.current = null;
      settleStartupSplash();
    }, STARTUP_SPLASH_AFTER_LOAD_MAX_MS);
  }, [clearStartupSplashAfterLoadTimer, settleStartupSplash]);
  useEffect(() => clearStartupSplashAfterLoadTimer, [clearStartupSplashAfterLoadTimer]);
  // On a cold start that restores the previous screen, keep the splash over
  // the loading WebView until the page reports that its saved state is back.
  // It used to show a capture of the last screen instead; that picture looked
  // like a working app while every tap went to a page still loading, so the
  // app read as frozen. The splash makes the wait plain.
  const [lastScreenSnapshotVisible, setLastScreenSnapshotVisible] = useState(
    () => Platform.OS === 'ios' && Boolean(webUrl) && Boolean(initialRestoreUrlRef.current),
  );
  const lastScreenSnapshotOpacity = useRef(new Animated.Value(1)).current;
  // The random line under the splash logo: a new one each time the splash
  // comes up, the same one while it (and the fade that follows it) is showing.
  const isStartupSplashShowing = startupSplashVisible || lastScreenSnapshotVisible;
  // A device with no screen to restore (a first launch, or signed out) gets the
  // brand line; a feature tip means nothing to someone who has not used the app.
  const [startupSplashIsFirstLook] = useState(() => !initialRestoreUrlRef.current);
  const startupSplashMessage = useMemo(
    () => {
      if (!isStartupSplashShowing) return null;
      return startupSplashIsFirstLook ? { text: resolveBrandTagline(webLocale), source: null } : pickLoadingMessage(webLocale);
    },
    [isStartupSplashShowing, startupSplashIsFirstLook, webLocale],
  );
  const lastScreenSnapshotHidingRef = useRef(false);
  const hideLastScreenSnapshot = useCallback((animated = true) => {
    if (lastScreenSnapshotHidingRef.current) return;
    lastScreenSnapshotHidingRef.current = true;
    if (!animated) {
      setLastScreenSnapshotVisible(false);
      return;
    }
    Animated.timing(lastScreenSnapshotOpacity, {
      toValue: 0,
      duration: LAST_SCREEN_SNAPSHOT_FADE_MS,
      useNativeDriver: true,
    }).start(() => setLastScreenSnapshotVisible(false));
  }, [lastScreenSnapshotOpacity]);
  useEffect(() => {
    if (!lastScreenSnapshotVisible) return;
    const timer = setTimeout(() => hideLastScreenSnapshot(), LAST_SCREEN_SNAPSHOT_MAX_MS);
    return () => clearTimeout(timer);
  }, [hideLastScreenSnapshot, lastScreenSnapshotVisible]);
  useEffect(() => {
    // An error overlay or a different first screen must never sit under a
    // picture of the old one.
    if (lastScreenSnapshotVisible && loadError) hideLastScreenSnapshot(false);
  }, [hideLastScreenSnapshot, lastScreenSnapshotVisible, loadError]);
  useEffect(() => {
    if (!lastScreenSnapshotVisible || startupSplashVisible) return;
    // The page loaded; an older web build never sends native_web_restore_ready.
    const timer = setTimeout(() => hideLastScreenSnapshot(), LAST_SCREEN_SNAPSHOT_AFTER_LOAD_MAX_MS);
    return () => clearTimeout(timer);
  }, [hideLastScreenSnapshot, lastScreenSnapshotVisible, startupSplashVisible]);
  // The native side no longer captures the window on resign-active: no build
  // shows the capture any more. Keep telling it so, and drop a capture an
  // older build left behind.
  const lastScreenSnapshotCaptureEnabledRef = useRef<boolean | null>(null);
  const syncLastScreenSnapshotCapture = useCallback(() => {
    if (Platform.OS !== 'ios') return;
    const enabled = false;
    if (lastScreenSnapshotCaptureEnabledRef.current === enabled) return;
    lastScreenSnapshotCaptureEnabledRef.current = enabled;
    try {
      NATIVE_CONVERSATION_RESTORE_STORAGE.setLastScreenSnapshotEnabled?.(enabled);
    } catch {
      // Older native builds have no capture support.
    }
  }, []);
  useEffect(() => {
    syncLastScreenSnapshotCapture();
    if (Platform.OS !== 'ios') return;
    try {
      void NATIVE_CONVERSATION_RESTORE_STORAGE.clearLastScreenSnapshot?.();
    } catch {
      // Ignore native persistence failures.
    }
  }, [syncLastScreenSnapshotCapture]);
  const resetWebRestoreState = useCallback(() => {
    clearWebRestoreUrl();
    currentWebRestorableRef.current = false;
    syncLastScreenSnapshotCapture();
    hideLastScreenSnapshot(false);
    try {
      void NATIVE_CONVERSATION_RESTORE_STORAGE.clearLastScreenSnapshot?.();
    } catch {
      // Ignore native persistence failures.
    }
  }, [clearWebRestoreUrl, hideLastScreenSnapshot, syncLastScreenSnapshotCapture]);
  const [nativeBottomBarClearancePx, setNativeBottomBarClearancePx] = useState<number | null>(null);
  const [currentWebPathname, setCurrentWebPathname] = useState(() => parseWebPathname(webUrl));
  const nativeAdModule = useMemo<NativeAdModule | null>(() => {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      return require('react-native-google-mobile-ads') as NativeAdModule;
    } catch {
      return null;
    }
  }, []);

  const updateSafeAreaPalette = useCallback((candidateUrl?: string) => {
    const nextPalette = resolveSafeAreaPaletteForUrl(candidateUrl || webUrl);
    setSafeAreaPalette((current) => {
      if (
        current.topColor === nextPalette.topColor
        && current.topOverlayColor === nextPalette.topOverlayColor
        && current.bottomColor === nextPalette.bottomColor
        && current.webViewColor === nextPalette.webViewColor
        && current.statusBarStyle === nextPalette.statusBarStyle
        && current.topEdgeMode === nextPalette.topEdgeMode
        && current.bottomEdgeMode === nextPalette.bottomEdgeMode
      ) {
        return current;
      }
      return nextPalette;
    });
  }, [webUrl]);

  useEffect(() => {
    if (initialLoadSettledRef.current || !startupSplashVisible) {
      if (startupSplashTimeoutRef.current) {
        clearTimeout(startupSplashTimeoutRef.current);
        startupSplashTimeoutRef.current = null;
      }
      return;
    }

    startupSplashTimeoutRef.current = setTimeout(() => {
      setStartupSplashVisible(false);
      startupSplashTimeoutRef.current = null;
    }, STARTUP_SPLASH_MAX_MS);

    return () => {
      if (startupSplashTimeoutRef.current) {
        clearTimeout(startupSplashTimeoutRef.current);
        startupSplashTimeoutRef.current = null;
      }
    };
  }, [startupSplashVisible]);

  const iosTopSafeAreaHeight = Platform.OS === 'ios'
    ? (safeAreaInsets.top > 0 ? safeAreaInsets.top : iosTopTapOverlayHeight)
    : 0;
  const shouldRenderTopSafeAreaFill = Platform.OS === 'ios' && safeAreaPalette.topEdgeMode === 'fill';
  const shouldRenderTopSafeAreaOverlay = Platform.OS === 'ios' && safeAreaPalette.topEdgeMode === 'overlay';
  const shouldRenderBottomSafeAreaFill = Platform.OS === 'ios' && safeAreaPalette.bottomEdgeMode === 'fill';
  const nativeConversationListBannerTopOffsetPx = useMemo(
    () => safeAreaInsets.top + Math.round(NATIVE_CONVERSATION_LIST_HEADER_HEIGHT_PX * nativeCanvasScale),
    [nativeCanvasScale, safeAreaInsets.top],
  );
  const nativeConversationBannerTopOffsetPx = useMemo(
    () => safeAreaInsets.top + Math.round(NATIVE_CONVERSATION_HEADER_HEIGHT_PX * nativeCanvasScale),
    [nativeCanvasScale, safeAreaInsets.top],
  );
  const nativeBottomBannerClearancePx = useMemo(() => {
    if (nativeBottomBarClearancePx !== null) {
      return normalizeNativeBottomBarClearancePx(nativeBottomBarClearancePx);
    }
    const baseOffsetPx = Math.round(NATIVE_CONVERSATION_BOTTOM_BAR_VISUAL_TOP_OFFSET_PX * nativeCanvasScale);
    if (Platform.OS !== 'ios') {
      return baseOffsetPx;
    }
    return Math.max(0, baseOffsetPx - IOS_NATIVE_CONVERSATION_BOTTOM_BANNER_NUDGE_PX);
  }, [nativeBottomBarClearancePx, nativeCanvasScale]);
  const nativeBannerBottomOffsetPx = useMemo(
    () => safeAreaInsets.bottom + nativeBottomBannerClearancePx,
    [nativeBottomBannerClearancePx, safeAreaInsets.bottom],
  );
  const nativeTranscriptInsetPx = nativeInitialBannerInsetPx;
  const [activeBannerZone, setActiveBannerZone] = useState<BannerZone>('hidden');
  const activeBannerZoneRef = useRef<BannerZone>('hidden');
  const stableBannerZoneRef = useRef<StableNativeBannerZone>('list');
  const pendingNavigationBannerZoneRef = useRef<BannerZone | null>(null);
  const nativeConversationBannerBottomOffsetPx = nativeBannerBottomOffsetPx;
  const nativeBannerBottomInsetPx = useMemo(() => resolveNativeBottomBannerContentInsetPx({
    position: nativeBannerPosition,
    bannerHeightPx: nativeBannerHeightPx,
    canvasScale: nativeCanvasScale,
    bottomBannerClearancePx: nativeBottomBannerClearancePx,
  }), [nativeBannerHeightPx, nativeBannerPosition, nativeBottomBannerClearancePx, nativeCanvasScale]);
  const [nativeAdsReady, setNativeAdsReady] = useState(() => (
    !nativeBannerUnitId
  ));
  const [canWebViewGoBack, setCanWebViewGoBack] = useState(false);
  const [canWebViewGoForward, setCanWebViewGoForward] = useState(false);
  const [canWebViewHandleAndroidBack, setCanWebViewHandleAndroidBack] = useState(false);
  const [isEdgeSwipeSuppressedByWeb, setIsEdgeSwipeSuppressedByWeb] = useState(false);
  const [isNativeMenuOverlayOpen, setIsNativeMenuOverlayOpen] = useState(false);
  const [qrScannerRequest, setQrScannerRequest] = useState<NativeQrScannerRequest | null>(null);
  const [photoGalleryRequest, setPhotoGalleryRequest] = useState<PhotoGalleryRequest | null>(null);
  const canRenderNativeBanner = versionGate.status === 'ready';
  const shouldHideNativeBanners = useMemo(
    () => shouldHideNativeBannersForPathname(currentWebPathname),
    [currentWebPathname],
  );
  const shouldDisableIosScroll = useMemo(() => shouldDisableIosWebViewScrolling({
    isIosPlatform: Platform.OS === 'ios',
    pathname: currentWebPathname,
  }), [currentWebPathname]);
  const shouldHideIosKeyboardAccessory = useMemo(() => shouldHideIosKeyboardAccessoryView({
    isIosPlatform: Platform.OS === 'ios',
    pathname: currentWebPathname,
  }), [currentWebPathname]);

  useEffect(() => {
    setNativeBottomBarClearancePx(null);
  }, [webViewMountToken]);

  useEffect(() => {
    setCurrentWebPathname(parseWebPathname(webUrl));
  }, [webUrl]);

  useEffect(() => {
    if (shouldDisableIosScroll) return;
    setNativeBottomBarClearancePx(null);
  }, [shouldDisableIosScroll]);

  useEffect(() => {
    activeBannerZoneRef.current = activeBannerZone;
  }, [activeBannerZone]);

  useEffect(() => {
    updateSafeAreaPalette(webUrl);
  }, [updateSafeAreaPalette, webUrl]);

  useEffect(() => {
    if (!nativeBannerUnitId) {
      setNativeAdsReady(true);
      return;
    }
    const mobileAdsFactory = nativeAdModule?.default;
    const mobileAdsInstance = typeof mobileAdsFactory === 'function'
      ? mobileAdsFactory()
      : mobileAdsFactory;

    if (!mobileAdsInstance?.initialize) {
      setNativeAdsReady(false);
      return;
    }

    let cancelled = false;
    setNativeAdsReady(false);
    mobileAdsInstance.initialize()
      .then(() => {
        if (!cancelled) {
          setNativeAdsReady(true);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setNativeAdsReady(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [nativeAdModule, nativeBannerUnitId]);

  useEffect(() => {
    if (!nativeBannerUnitId) return;

    let previousState = AppState.currentState;
    const subscription = AppState.addEventListener('change', (nextState) => {
      const becameActive = previousState !== 'active' && nextState === 'active';
      previousState = nextState;
      if (!becameActive) return;
      setNativeBannerReloadToken((current) => current + 1);
    });

    return () => {
      subscription.remove();
    };
  }, [nativeBannerPosition, nativeBannerUnitId]);

  // Ads are re-requested on every return to the foreground anyway
  // (nativeBannerReloadToken), so drop the banner views while backgrounded to
  // lower the memory footprint iOS weighs when picking apps to terminate.
  const [isAppBackgrounded, setIsAppBackgrounded] = useState(() => AppState.currentState === 'background');
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'background') setIsAppBackgrounded(true);
      else if (nextState === 'active') setIsAppBackgrounded(false);
    });

    return () => {
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    if (Platform.OS !== 'android') return;

    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (qrScannerRequest) {
        setQrScannerRequest(null);
        return true;
      }
      if (versionGate.status === 'force_update') {
        return false;
      }
      if (!canWebViewGoBack && !canWebViewHandleAndroidBack && !isNativeMenuOverlayOpen) {
        return false;
      }
      webViewRef.current?.injectJavaScript(`
        (function () {
          try {
            if (typeof window.__MINGLE_HANDLE_NATIVE_BACK__ === 'function' && window.__MINGLE_HANDLE_NATIVE_BACK__()) {
              return true;
            }
          } catch (error) {
            // Fall through to the browser history path.
          }

          // A tab root (tab switch or notification landing) is a fresh start:
          // never step back into the history underneath it; leave the app.
          try {
            if (new URLSearchParams(window.location.search).get(${JSON.stringify(NATIVE_TAB_ROOT_QUERY_KEY)}) === '1') {
              window.ReactNativeWebView.postMessage(JSON.stringify({ type: ${JSON.stringify(NATIVE_BACK_AT_TAB_ROOT_MESSAGE)} }));
              return true;
            }
          } catch (error) {
            // Fall through to the browser history path.
          }

          if (window.history.length > 1) {
            window[${JSON.stringify(NATIVE_HISTORY_BACK_ANIMATE_FLAG)}] = true;
            window.history.back();
          }
          return true;
        })();
        true;
      `);
      return true;
    });

    return () => {
      subscription.remove();
    };
  }, [canWebViewGoBack, canWebViewHandleAndroidBack, isNativeMenuOverlayOpen, qrScannerRequest, versionGate.status]);

  const presentRecommendPrompt = useCallback((prompt: RecommendUpdatePrompt) => {
    if (prompt.updateUrl) {
      Alert.alert(
        prompt.title,
        prompt.message,
        [
          { text: prompt.laterLabel, style: 'cancel' },
          {
            text: prompt.updateLabel,
            onPress: () => {
              void Linking.openURL(prompt.updateUrl);
            },
          },
        ],
      );
      return;
    }
    Alert.alert(prompt.title, prompt.message);
  }, []);

  const flushPendingRecommendPrompt = useCallback(() => {
    if (!isPageReadyRef.current) return;
    const pendingPrompt = pendingRecommendPromptRef.current;
    if (!pendingPrompt) return;
    pendingRecommendPromptRef.current = null;
    presentRecommendPrompt(pendingPrompt);
  }, [presentRecommendPrompt]);

  const emitAppUpdateToWeb = useCallback(() => {
    if (!isPageReadyRef.current) return;
    const serialized = JSON.stringify(nativeAppUpdateRef.current);
    if (__DEV__) {
      console.log(`[NativeAppUpdate→Web] ${serialized.slice(0, 160)}`);
    }
    const script = `window.__MINGLE_NATIVE_APP_UPDATE_STATUS = ${serialized}; window.dispatchEvent(new CustomEvent(${JSON.stringify(NATIVE_APP_UPDATE_EVENT)}, { detail: ${serialized} })); true;`;
    webViewRef.current?.injectJavaScript(script);
  }, []);

  const setNativeAppUpdateSnapshot = useCallback((snapshot: NativeAppUpdateSnapshot) => {
    nativeAppUpdateRef.current = snapshot;
    emitAppUpdateToWeb();
  }, [emitAppUpdateToWeb]);

  useEffect(() => {
    if ((Platform.OS !== 'ios' && Platform.OS !== 'android') || !WEB_APP_BASE_URL || REQUIRED_CONFIG_ERROR) {
      return;
    }

    let active = true;
    let settled = false;
    const abortController = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const clientVersion = RUNTIME_CLIENT_INFO.clientVersion;
    const clientBuild = RUNTIME_CLIENT_INFO.clientBuild;
    setNativeAppUpdateSnapshot(createCheckingNativeAppUpdateSnapshot(clientVersion, RUNTIME_INSTALL_SOURCE));

    const fallbackToReady = (reason: string, details?: string) => {
      if (!active || settled) return;
      settled = true;
      if (__DEV__) {
        console.log(`[VersionPolicy] bypass (${reason})${details ? `: ${details}` : ''}`);
      }
      setNativeAppUpdateSnapshot(createUnknownNativeAppUpdateSnapshot(clientVersion, RUNTIME_INSTALL_SOURCE));
      setVersionGate({ status: 'ready' });
    };

    const timeoutId = setTimeout(() => {
      abortController?.abort();
      fallbackToReady('timeout');
    }, IOS_VERSION_POLICY_TIMEOUT_MS);

    const fetchPolicy = async (baseUrl: string): Promise<VersionPolicyResponse> => {
      const response = await fetch(buildVersionPolicyUrl(baseUrl, VALIDATED_API_NAMESPACE), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: abortController?.signal,
        body: JSON.stringify({
          platform: resolveVersionPolicyClientPlatform(Platform.OS),
          clientVersion,
          clientBuild,
          locale: versionPolicyLocale,
        }),
      });

      if (!response.ok) {
        const error = new Error(`version_policy_status_${response.status}`) as Error & { status?: number };
        error.status = response.status;
        throw error;
      }
      return response.json() as Promise<VersionPolicyResponse>;
    };

    void (async () => {
      try {
        const policy = await fetchPolicy(WEB_APP_BASE_URL);

        if (!active || settled) return;
        setServerBannerUnitIdOverride(normalizeServerBannerUnitId(policy.adMob?.bannerUnitId));
        setNativeAppUpdateSnapshot(resolveNativeAppUpdateSnapshot(policy, clientVersion, RUNTIME_INSTALL_SOURCE));

        if (policy.action === 'force_update') {
          settled = true;
          setVersionGate({
            status: 'force_update',
            updateUrl: typeof policy.updateUrl === 'string' ? policy.updateUrl : '',
            message: typeof policy.message === 'string' && policy.message.trim()
              ? policy.message.trim()
              : versionPolicyFallback.forceMessage,
            title: typeof policy.title === 'string' && policy.title.trim()
              ? policy.title.trim()
              : versionPolicyFallback.forceTitle,
            updateButtonLabel: typeof policy.updateButtonLabel === 'string' && policy.updateButtonLabel.trim()
              ? policy.updateButtonLabel.trim()
              : versionPolicyFallback.updateButtonLabel,
            clientVersion: typeof policy.clientVersion === 'string' ? policy.clientVersion : clientVersion,
            latestVersion: typeof policy.latestVersion === 'string' ? policy.latestVersion : '',
          });
          return;
        }

        settled = true;
        setVersionGate({ status: 'ready' });
        if (policy.action === 'recommend_update' && !recommendPromptShownRef.current) {
          recommendPromptShownRef.current = true;
          const updateUrl = typeof policy.updateUrl === 'string' ? policy.updateUrl : '';
          const promptTitle = typeof policy.title === 'string' && policy.title.trim()
            ? policy.title.trim()
            : versionPolicyFallback.recommendTitle;
          const promptMessage = typeof policy.message === 'string' && policy.message.trim()
            ? policy.message.trim()
            : versionPolicyFallback.recommendMessage;
          const updateLabel = typeof policy.updateButtonLabel === 'string' && policy.updateButtonLabel.trim()
            ? policy.updateButtonLabel.trim()
            : versionPolicyFallback.updateButtonLabel;
          const laterLabel = typeof policy.laterButtonLabel === 'string' && policy.laterButtonLabel.trim()
            ? policy.laterButtonLabel.trim()
            : versionPolicyFallback.laterButtonLabel;

          const prompt = {
            title: promptTitle,
            message: promptMessage,
            updateUrl,
            updateLabel,
            laterLabel,
          };

          if (isPageReadyRef.current) {
            presentRecommendPrompt(prompt);
          } else {
            pendingRecommendPromptRef.current = prompt;
          }
        }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);
        fallbackToReady('error', message);
      } finally {
        clearTimeout(timeoutId);
      }
    })();

    return () => {
      active = false;
      clearTimeout(timeoutId);
      abortController?.abort();
      pendingRecommendPromptRef.current = null;
    };
  }, [presentRecommendPrompt, setNativeAppUpdateSnapshot, versionPolicyFallback, versionPolicyLocale]);

  const handleForceUpdatePress = useCallback(() => {
    if (versionGate.status !== 'force_update') return;
    const updateUrl = versionGate.updateUrl.trim();
    if (!updateUrl) return;
    void Linking.openURL(updateUrl);
  }, [versionGate]);

  const emitQrScannerToWeb = useCallback((payload: NativeQrScannerEvent) => {
    if (!isPageReadyRef.current || !webViewRef.current) {
      pendingNativeQrScannerEventsRef.current.push(payload);
      if (pendingNativeQrScannerEventsRef.current.length > NATIVE_QR_SCANNER_QUEUE_LIMIT) {
        pendingNativeQrScannerEventsRef.current.splice(
          0,
          pendingNativeQrScannerEventsRef.current.length - NATIVE_QR_SCANNER_QUEUE_LIMIT,
        );
      }
      return;
    }

    const serialized = JSON.stringify(payload);
    const script = `window.dispatchEvent(new CustomEvent(${JSON.stringify(NATIVE_QR_SCANNER_EVENT)}, { detail: ${serialized} })); true;`;
    webViewRef.current.injectJavaScript(script);
  }, []);

  const flushPendingQrScannerEventsToWeb = useCallback(() => {
    if (!isPageReadyRef.current) return;
    const pendingEvents = pendingNativeQrScannerEventsRef.current.splice(0);
    pendingEvents.forEach((event) => emitQrScannerToWeb(event));
  }, [emitQrScannerToWeb]);

  const handleNativeQrRead = useCallback((value: string) => {
    setQrScannerRequest(null);
    emitQrScannerToWeb({ type: 'result', value });
  }, [emitQrScannerToWeb]);

  const handleNativeQrClose = useCallback(() => {
    setQrScannerRequest(null);
    emitQrScannerToWeb({ type: 'cancel' });
  }, [emitQrScannerToWeb]);

  // Created on first use: the store library is not touched until the coin store asks for it.
  const nativeIapBridgeRef = useRef<NativeIapBridge | null>(null);
  const getNativeIapBridge = useCallback((): NativeIapBridge => {
    if (!nativeIapBridgeRef.current) {
      nativeIapBridgeRef.current = createNativeIapBridge({
        emit: (payload) => {
          const serialized = JSON.stringify(payload);
          webViewRef.current?.injectJavaScript(
            `window.dispatchEvent(new CustomEvent(${JSON.stringify(NATIVE_IAP_EVENT)}, { detail: ${serialized} })); true;`,
          );
        },
      });
    }
    return nativeIapBridgeRef.current;
  }, []);

  const emitLocationToWeb = useCallback((payload: NativeLocationEvent) => {
    if (!isPageReadyRef.current || !webViewRef.current) {
      pendingNativeLocationEventsRef.current.push(payload);
      if (pendingNativeLocationEventsRef.current.length > NATIVE_LOCATION_QUEUE_LIMIT) {
        pendingNativeLocationEventsRef.current.splice(
          0,
          pendingNativeLocationEventsRef.current.length - NATIVE_LOCATION_QUEUE_LIMIT,
        );
      }
      return;
    }

    const serialized = JSON.stringify(payload);
    const script = `window.dispatchEvent(new CustomEvent(${JSON.stringify(NATIVE_LOCATION_EVENT)}, { detail: ${serialized} })); true;`;
    webViewRef.current.injectJavaScript(script);
  }, []);

  const flushPendingNativeLocationEventsToWeb = useCallback(() => {
    if (!isPageReadyRef.current) return;
    const pendingEvents = pendingNativeLocationEventsRef.current.splice(0);
    pendingEvents.forEach((event) => emitLocationToWeb(event));
  }, [emitLocationToWeb]);

  const getNativeLocationModule = useCallback(() => (
    (NativeModules as { NativeRuntimeConfigModule?: NativeLocationModule }).NativeRuntimeConfigModule
  ), []);

  const handleNativeLocationCheck = useCallback(async (requestId?: string) => {
    const nativeLocationModule = getNativeLocationModule();
    if (!nativeLocationModule?.checkLocationPermission) {
      emitLocationToWeb({ type: 'permission', permission: 'unavailable', ...(requestId ? { requestId } : {}) });
      return;
    }

    try {
      const result = await nativeLocationModule.checkLocationPermission();
      emitLocationToWeb({
        type: 'permission',
        permission: normalizeNativeLocationPermission(result?.permission),
        platform: typeof result?.platform === 'string' ? result.platform : Platform.OS,
        ...(requestId ? { requestId } : {}),
      });
      console.info('[NativeLocation] permission', {
        requestId: requestId ?? '',
        permission: normalizeNativeLocationPermission(result?.permission),
        platform: typeof result?.platform === 'string' ? result.platform : Platform.OS,
      });
    } catch (error: unknown) {
      console.warn('[NativeLocation] permission_failed', {
        requestId: requestId ?? '',
        error: error instanceof Error ? error.message : String(error),
      });
      emitLocationToWeb({ type: 'permission', permission: 'unavailable', ...(requestId ? { requestId } : {}) });
    }
  }, [emitLocationToWeb, getNativeLocationModule]);

  const handleNativeLocationRequest = useCallback(async (requestId?: string) => {
    const nativeLocationModule = getNativeLocationModule();
    if (!nativeLocationModule?.requestLocationPermission || !nativeLocationModule.getCurrentLocation) {
      emitLocationToWeb({ type: 'error', code: 'location_unavailable', ...(requestId ? { requestId } : {}) });
      return;
    }

    try {
      const permissionResult = await nativeLocationModule.requestLocationPermission();
      const permission = normalizeNativeLocationPermission(permissionResult?.permission);
      emitLocationToWeb({
        type: 'permission',
        permission,
        platform: typeof permissionResult?.platform === 'string' ? permissionResult.platform : Platform.OS,
        ...(requestId ? { requestId } : {}),
      });
      if (permission !== 'granted') return;

      const location = await nativeLocationModule.getCurrentLocation();
      const latitude = typeof location?.latitude === 'number' ? location.latitude : NaN;
      const longitude = typeof location?.longitude === 'number' ? location.longitude : NaN;
      if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
        emitLocationToWeb({ type: 'error', code: 'location_invalid', ...(requestId ? { requestId } : {}) });
        return;
      }
      const accuracy = typeof location?.accuracy === 'number' && Number.isFinite(location.accuracy)
        ? location.accuracy
        : null;
      const provider = typeof location?.provider === 'string' && location.provider.trim().length > 0
        ? location.provider.trim()
        : 'native_unknown';
      const receivedAtMs = typeof location?.receivedAtMs === 'number' && Number.isFinite(location.receivedAtMs)
        ? location.receivedAtMs
        : Date.now();
      console.info('[NativeLocation] location_received', {
        requestId: requestId ?? '',
        provider,
        accuracy,
        receivedAtMs,
      });
      emitLocationToWeb({
        type: 'location',
        latitude,
        longitude,
        accuracy,
        provider,
        receivedAtMs,
        ...(requestId ? { requestId } : {}),
      });
    } catch (error: unknown) {
      console.warn('[NativeLocation] request_failed', {
        requestId: requestId ?? '',
        error: error instanceof Error ? error.message : String(error),
      });
      emitLocationToWeb({ type: 'error', code: 'location_failed', ...(requestId ? { requestId } : {}) });
    }
  }, [emitLocationToWeb, getNativeLocationModule]);

  const emitContactsToWeb = useCallback((payload: NativeContactsEvent) => {
    if (!isPageReadyRef.current || !webViewRef.current) return;

    const serialized = JSON.stringify(payload);
    const script = `window.dispatchEvent(new CustomEvent(${JSON.stringify(NATIVE_CONTACTS_EVENT)}, { detail: ${serialized} })); true;`;
    webViewRef.current.injectJavaScript(script);
  }, []);
  const nativeContactsBridgeRef = useRef<NativeContactsBridge | null>(null);
  const getNativeContactsBridge = useCallback(() => {
    nativeContactsBridgeRef.current ??= createNativeContactsBridge({ emit: emitContactsToWeb });
    return nativeContactsBridgeRef.current;
  }, [emitContactsToWeb]);

  const emitQrSaveToWeb = useCallback((payload: NativeQrSaveEvent) => {
    if (!isPageReadyRef.current || !webViewRef.current) return;

    const serialized = JSON.stringify(payload);
    const script = `window.dispatchEvent(new CustomEvent(${JSON.stringify(NATIVE_QR_SAVE_EVENT)}, { detail: ${serialized} })); true;`;
    webViewRef.current.injectJavaScript(script);
  }, []);

  const handleNativeQrSave = useCallback(async (payload?: NativeQrSaveCommand['payload']) => {
    const dataUrl = typeof payload?.dataUrl === 'string' ? payload.dataUrl.trim() : '';
    const fileName = typeof payload?.fileName === 'string' ? payload.fileName.trim() : '';
    const nativeQrImageModule = (NativeModules as {
      NativeQrImageModule?: NativeQrImageModule;
    }).NativeQrImageModule;

    if (!/^data:image\/png;base64,/i.test(dataUrl) || dataUrl.length > 5_000_000) {
      emitQrSaveToWeb({ type: 'error', message: 'native_qr_invalid_image' });
      return;
    }
    if (!nativeQrImageModule || typeof nativeQrImageModule.savePng !== 'function') {
      emitQrSaveToWeb({ type: 'error', message: 'native_qr_save_unavailable' });
      return;
    }

    try {
      if (Platform.OS === 'android' && Number(Platform.Version) < 29) {
        const permission = await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.WRITE_EXTERNAL_STORAGE,
        );
        if (permission !== PermissionsAndroid.RESULTS.GRANTED) {
          throw new Error('native_qr_photo_permission_denied');
        }
      }

      await nativeQrImageModule.savePng(dataUrl, fileName || 'mingle-profile.png');
      emitQrSaveToWeb({ type: 'success' });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      if (__DEV__) {
        console.warn(`[NativeQrImage] save failed: ${message}`);
      }
      emitQrSaveToWeb({ type: 'error', message: message || 'native_qr_save_failed' });
    }
  }, [emitQrSaveToWeb]);

  const emitImageSaveToWeb = useCallback((payload: NativeImageSaveEvent) => {
    if (!isPageReadyRef.current || !webViewRef.current) return;

    const serialized = JSON.stringify(payload);
    const script = `window.dispatchEvent(new CustomEvent(${JSON.stringify(NATIVE_IMAGE_SAVE_EVENT)}, { detail: ${serialized} })); true;`;
    webViewRef.current.injectJavaScript(script);
  }, []);

  // A chat photo saved to the photo library (Photos / gallery), as sent: JPEG, PNG or WebP.
  const handleNativeImageSave = useCallback(async (payload?: NativeImageSaveCommand['payload']) => {
    const requestId = typeof payload?.requestId === 'string' ? payload.requestId.trim().slice(0, 64) : '';
    const dataUrl = typeof payload?.dataUrl === 'string' ? payload.dataUrl.trim() : '';
    const fileName = typeof payload?.fileName === 'string' ? payload.fileName.trim() : '';
    if (!requestId) return;
    if (payload?.probe === true) {
      emitImageSaveToWeb({ type: 'ready', requestId });
      return;
    }

    const nativeImageModule = (NativeModules as {
      NativeQrImageModule?: NativeQrImageModule;
    }).NativeQrImageModule;
    if (!/^data:image\/(jpeg|png|webp);base64,/i.test(dataUrl) || dataUrl.length > NATIVE_IMAGE_SAVE_MAX_CHARS) {
      emitImageSaveToWeb({ type: 'error', requestId, message: 'native_image_invalid' });
      return;
    }
    if (!nativeImageModule || typeof nativeImageModule.saveImage !== 'function') {
      emitImageSaveToWeb({ type: 'error', requestId, message: 'native_image_save_unavailable' });
      return;
    }

    try {
      if (Platform.OS === 'android' && Number(Platform.Version) < 29) {
        const permission = await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.WRITE_EXTERNAL_STORAGE,
        );
        if (permission !== PermissionsAndroid.RESULTS.GRANTED) {
          throw new Error('native_image_photo_permission_denied');
        }
      }

      await nativeImageModule.saveImage(dataUrl, fileName || 'hashchat-photo.jpg');
      emitImageSaveToWeb({ type: 'success', requestId });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      if (__DEV__) {
        console.warn(`[NativeImageSave] save failed: ${message}`);
      }
      emitImageSaveToWeb({ type: 'error', requestId, message: message || 'native_image_save_failed' });
    }
  }, [emitImageSaveToWeb]);

  const emitFaceCheckToWeb = useCallback((payload: NativeFaceCheckEvent) => {
    if (!isPageReadyRef.current || !webViewRef.current) return;
    const script = `window.dispatchEvent(new CustomEvent(${JSON.stringify(NATIVE_FACE_CHECK_EVENT)}, { detail: ${JSON.stringify(payload)} })); true;`;
    webViewRef.current.injectJavaScript(script);
  }, []);

  // The write screen's own gallery: opens over the page, answers with the photos picked.
  const handleNativePhotoGalleryOpen = useCallback((payload?: NativePhotoGalleryOpenCommand['payload']) => {
    const requestId = typeof payload?.requestId === 'string' ? payload.requestId.trim().slice(0, 64) : '';
    if (!requestId) return;
    const max = typeof payload?.max === 'number' && Number.isFinite(payload.max) ? Math.min(10, Math.max(1, Math.round(payload.max))) : 10;
    const text = (value: unknown, fallback: string) => (typeof value === 'string' && value.trim() ? value.trim().slice(0, 120) : fallback);
    const labels = payload?.labels ?? {};
    setPhotoGalleryRequest({
      requestId,
      max,
      profile: payload?.profile === true,
      labels: {
        title: text(labels.title, 'Photos'),
        next: text(labels.next, 'Next'),
        close: text(labels.close, 'Close'),
        limited: text(labels.limited, 'Allow more photos'),
        denied: text(labels.denied, 'Allow access to your photos to pick them here.'),
        openSettings: text(labels.openSettings, 'Open Settings'),
        skip: payload?.profile === true ? '' : text(labels.skip, 'Text only'),
        recent: text(labels.recent, 'Recents'),
        albums: text(labels.albums, 'Albums'),
        camera: text(labels.camera, 'Camera'),
        cameraDenied: text(labels.cameraDenied, 'Allow camera access to take a photo.'),
      },
    });
  }, []);

  const handlePhotoGalleryAnswer = useCallback((answer: PhotoGalleryAnswer) => {
    setPhotoGalleryRequest(null);
    if (!webViewRef.current) return;
    const script = `window.dispatchEvent(new CustomEvent('mingle:native-photos', { detail: ${JSON.stringify(answer)} })); true;`;
    webViewRef.current.injectJavaScript(script);
  }, []);

  // The first-message gate: looks for a face in a profile photo on the phone; the photo never leaves it.
  const handleNativeFaceCheck = useCallback(async (payload?: NativeFaceCheckCommand['payload']) => {
    const requestId = typeof payload?.requestId === 'string' ? payload.requestId.trim().slice(0, 64) : '';
    const dataUrl = typeof payload?.dataUrl === 'string' ? payload.dataUrl.trim() : '';
    if (!requestId) return;
    const nativeImageModule = (NativeModules as { NativeQrImageModule?: NativeQrImageModule }).NativeQrImageModule;
    if (!/^data:image\/(jpeg|png|webp);base64,/i.test(dataUrl) || dataUrl.length > NATIVE_FACE_CHECK_MAX_CHARS) {
      emitFaceCheckToWeb({ type: 'error', requestId, message: 'native_face_invalid' });
      return;
    }
    if (!nativeImageModule || typeof nativeImageModule.detectFaces !== 'function') {
      emitFaceCheckToWeb({ type: 'error', requestId, message: 'native_face_check_unavailable' });
      return;
    }
    try {
      const raw = await nativeImageModule.detectFaces(dataUrl) as { faces?: unknown; largestFaceWidth?: unknown } | null;
      const faces = typeof raw?.faces === 'number' && Number.isFinite(raw.faces) ? Math.max(0, Math.round(raw.faces)) : 0;
      const largestFaceWidth = typeof raw?.largestFaceWidth === 'number' && Number.isFinite(raw.largestFaceWidth)
        ? Math.min(1, Math.max(0, raw.largestFaceWidth))
        : 0;
      emitFaceCheckToWeb({ type: 'result', requestId, faces, largestFaceWidth });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      emitFaceCheckToWeb({ type: 'error', requestId, message: message || 'native_face_check_failed' });
    }
  }, [emitFaceCheckToWeb]);

  const emitPushRegistrationToWeb = useCallback((payload: NativePushRegistrationInfo) => {
    const normalizedPayload: NativePushRegistrationInfo = {
      ...payload,
      platform: typeof payload.platform === 'string' && payload.platform.trim()
        ? payload.platform.trim()
        : Platform.OS,
      appVersion: typeof payload.appVersion === 'string' && payload.appVersion.trim()
        ? payload.appVersion.trim()
        : RUNTIME_CLIENT_INFO.clientVersion,
      apiNamespace: typeof payload.apiNamespace === 'string' && payload.apiNamespace.trim()
        ? payload.apiNamespace.trim()
        : VALIDATED_API_NAMESPACE,
    };
    if (!isPageReadyRef.current || !webViewRef.current) {
      pendingNativePushRegistrationsRef.current = [normalizedPayload].slice(
        -NATIVE_PUSH_REGISTRATION_QUEUE_LIMIT,
      );
      return;
    }

    const serialized = JSON.stringify(normalizedPayload);
    const script = `window.__MINGLE_LAST_NATIVE_PUSH_TOKEN = ${serialized}; window.dispatchEvent(new CustomEvent(${JSON.stringify(NATIVE_PUSH_TOKEN_EVENT)}, { detail: ${serialized} })); true;`;
    webViewRef.current.injectJavaScript(script);
  }, []);

  const flushPendingNativePushRegistrationsToWeb = useCallback(() => {
    if (!isPageReadyRef.current) return;
    const pendingRegistrations = pendingNativePushRegistrationsRef.current.splice(0);
    pendingRegistrations.forEach((registration) => emitPushRegistrationToWeb(registration));
  }, [emitPushRegistrationToWeb]);

  const requestNativePushRegistration = useCallback(async () => {
    const nativePushModule = (NativeModules as {
      NativePushNotificationModule?: NativePushNotificationModule;
    }).NativePushNotificationModule;
    if (!nativePushModule?.registerForPushNotifications) {
      emitPushRegistrationToWeb({
        platform: Platform.OS,
        permission: 'unavailable',
      });
      return;
    }

    try {
      if (Platform.OS === 'android' && Number(Platform.Version) >= 33) {
        const permissions = PermissionsAndroid.PERMISSIONS as typeof PermissionsAndroid.PERMISSIONS & {
          POST_NOTIFICATIONS?: string;
        };
        const permissionName = permissions.POST_NOTIFICATIONS || 'android.permission.POST_NOTIFICATIONS';
        const permissionResult = await PermissionsAndroid.request(permissionName);
        if (permissionResult !== PermissionsAndroid.RESULTS.GRANTED) {
          emitPushRegistrationToWeb({
            platform: 'android',
            environment: 'production',
            permission: permissionResult === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN
              ? 'never_ask_again'
              : 'denied',
          });
          return;
        }
      }

      const registration = await nativePushModule.registerForPushNotifications();
      emitPushRegistrationToWeb(registration);
    } catch (error: unknown) {
      if (__DEV__) {
        const message = error instanceof Error ? error.message : String(error);
        console.warn(`[NativePushNotification] registration failed: ${message}`);
      }
      emitPushRegistrationToWeb({
        platform: Platform.OS,
        permission: 'registration_failed',
      });
    }
  }, [emitPushRegistrationToWeb]);

  const emitToWeb = useCallback((payload: NativeSttEvent) => {
    const queueId = payload.type === 'message' && !payload.queueId
      ? `native-stt-${Date.now()}-${++nativeSttMessageSequenceRef.current}`
      : undefined;
    const isReplayStatus = payload.type === 'status' && payload.replay === true;
    const scopedConversationId = 'conversationId' in payload
      ? payload.conversationId || nativeSttConversationIdRef.current || undefined
      : nativeSttConversationIdRef.current || undefined;
    const scopedSessionId = 'sessionId' in payload
      ? (isReplayStatus
        ? payload.sessionId
        : payload.sessionId || nativeSttSessionIdRef.current || undefined)
      : nativeSttSessionIdRef.current || undefined;
    const nextPayload: NativeSttEvent = payload.type === 'message'
      ? {
          ...payload,
          ...(payload.queueId || queueId ? { queueId: payload.queueId || queueId } : {}),
          ...(scopedConversationId ? { conversationId: scopedConversationId } : {}),
          ...(scopedSessionId ? { sessionId: scopedSessionId } : {}),
        }
      : payload.type === 'status' || payload.type === 'error' || payload.type === 'close'
        ? {
            ...payload,
            ...(scopedConversationId ? { conversationId: scopedConversationId } : {}),
            ...(scopedSessionId ? { sessionId: scopedSessionId } : {}),
          }
        : payload;

    // Keep the native snapshot in the RN process even while the WebView is
    // loading. Status events are intentionally not put behind the message
    // queue, so the next room can receive a correctly scoped replay instead
    // of inheriting a status from the previous room.
    if (nextPayload.type === 'status' && !nextPayload.replay) {
      const currentSnapshot = nativeSttSnapshotRef.current;
      if (!hasOlderNativeSttStatusSequence(nextPayload.eventSequence, currentSnapshot.eventSequence)) {
        nativeSttSnapshotRef.current = {
          status: nextPayload.status,
          ...(nextPayload.conversationId ? { conversationId: nextPayload.conversationId } : {}),
          ...(nextPayload.sessionId ? { sessionId: nextPayload.sessionId } : {}),
          ...(typeof nextPayload.running === 'boolean' ? { running: nextPayload.running } : {}),
          ...(typeof nextPayload.serverReady === 'boolean' ? { serverReady: nextPayload.serverReady } : {}),
          ...(typeof nextPayload.stopping === 'boolean' ? { stopping: nextPayload.stopping } : {}),
          ...(typeof nextPayload.eventSequence === 'number'
            ? { eventSequence: nextPayload.eventSequence }
            : typeof currentSnapshot.eventSequence === 'number'
              ? { eventSequence: currentSnapshot.eventSequence }
              : {}),
        };
      }
    }

    if (!isPageReadyRef.current) {
      if (nextPayload.type === 'message') {
        pendingNativeSttMessagesRef.current.push(nextPayload);
        if (pendingNativeSttMessagesRef.current.length > NATIVE_STT_MESSAGE_QUEUE_LIMIT) {
          pendingNativeSttMessagesRef.current.splice(
            0,
            pendingNativeSttMessagesRef.current.length - NATIVE_STT_MESSAGE_QUEUE_LIMIT,
          );
        }
      }
      return;
    }

    const serialized = JSON.stringify(nextPayload);
    if (__DEV__) {
      const preview = nextPayload.type === 'message'
        ? `message(${nextPayload.raw.slice(0, 80)})`
        : `${nextPayload.type}(${JSON.stringify(nextPayload).slice(0, 80)})`;
      console.log(`[NativeSTT→Web] ${preview}`);
    }
    const cacheStatusScript = nextPayload.type === 'status'
      ? `window.__MINGLE_LAST_NATIVE_STT_STATUS = ${JSON.stringify(nextPayload.status)}; window.__MINGLE_LAST_NATIVE_STT_CONVERSATION_ID = ${JSON.stringify(nextPayload.conversationId || null)}; window.__MINGLE_LAST_NATIVE_STT_SESSION_ID = ${JSON.stringify(nextPayload.sessionId || null)}; window.__MINGLE_LAST_NATIVE_STT_RUNNING = ${JSON.stringify(typeof nextPayload.running === 'boolean' ? nextPayload.running : null)}; window.__MINGLE_LAST_NATIVE_STT_SERVER_READY = ${JSON.stringify(typeof nextPayload.serverReady === 'boolean' ? nextPayload.serverReady : null)}; window.__MINGLE_LAST_NATIVE_STT_STOPPING = ${JSON.stringify(typeof nextPayload.stopping === 'boolean' ? nextPayload.stopping : null)}; window.__MINGLE_LAST_NATIVE_STT_EVENT_SEQUENCE = ${JSON.stringify(typeof nextPayload.eventSequence === 'number' ? nextPayload.eventSequence : null)}; `
      : '';
    const cachePermissionScript = nextPayload.type === 'permission'
      ? `window.__MINGLE_LAST_NATIVE_MIC_PERMISSION = ${JSON.stringify(nextPayload.permission)}; `
      : '';
    const cacheCapabilitiesScript = nextPayload.type === 'capabilities'
      ? `window[${JSON.stringify(NATIVE_SHELL_CAPABILITIES_STATE_KEY)}] = ${serialized}; `
      : '';
    const cacheMessageScript = nextPayload.type === 'message'
      ? `(function () {
          var queue = Array.isArray(window[${JSON.stringify(NATIVE_STT_MESSAGE_QUEUE_KEY)}])
            ? window[${JSON.stringify(NATIVE_STT_MESSAGE_QUEUE_KEY)}]
            : [];
          queue.push(${serialized});
          if (queue.length > ${NATIVE_STT_MESSAGE_QUEUE_LIMIT}) {
            queue.splice(0, queue.length - ${NATIVE_STT_MESSAGE_QUEUE_LIMIT});
          }
          window[${JSON.stringify(NATIVE_STT_MESSAGE_QUEUE_KEY)}] = queue;
        })(); `
      : '';
    const script = `${cacheStatusScript}${cachePermissionScript}${cacheCapabilitiesScript}${cacheMessageScript}window.dispatchEvent(new CustomEvent(${JSON.stringify(NATIVE_STT_EVENT)}, { detail: ${serialized} })); true;`;
    webViewRef.current?.injectJavaScript(script);
  }, []);

  const emitNativePipToWeb = useCallback((payload: NativePipEvent) => {
    latestNativePipEventRef.current = payload;
    if (!isPageReadyRef.current || !webViewRef.current) return;

    const serialized = JSON.stringify(payload);
    if (__DEV__) {
      console.log(`[NativePiP→Web] ${serialized.slice(0, 160)}`);
    }
    const script = `window[${JSON.stringify(NATIVE_PIP_STATE_KEY)}] = ${serialized}; window.dispatchEvent(new CustomEvent(${JSON.stringify(NATIVE_PIP_EVENT)}, { detail: ${serialized} })); true;`;
    webViewRef.current.injectJavaScript(script);
  }, []);

  const replayNativePipToWeb = useCallback(() => {
    const latestEvent = latestNativePipEventRef.current;
    if (latestEvent) emitNativePipToWeb(latestEvent);
  }, [emitNativePipToWeb]);

  const flushPendingNativeSttMessagesToWeb = useCallback(() => {
    if (!isPageReadyRef.current) return;
    const pendingMessages = pendingNativeSttMessagesRef.current.splice(0);
    for (const message of pendingMessages) {
      emitToWeb(message);
    }
  }, [emitToWeb]);

  const syncNativeSttStatusAfterStart = useCallback(async (
    requestedConversationId: string,
    requestedSessionId: string,
    syncSequence: number,
  ) => {
    // Android can reach the native WebSocket `ready` state even when the
    // NativeEventEmitter event is lost during a WebView transition. Querying
    // the native singleton after start gives the WebView an authoritative
    // recovery path without putting native events behind another queue.
    if (Platform.OS !== 'android' || !nativeAvailable) return;

    const maxAttempts = 32;
    const retryDelayMs = 250;
    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      if (syncSequence !== nativeSttStatusSyncSequenceRef.current) return;

      let snapshot;
      try {
        snapshot = await getNativeSttStatus();
      } catch (error: unknown) {
        if (__DEV__) {
          const message = error instanceof Error ? error.message : String(error);
          console.log(`[NativeSTT] status sync failed: ${message}`);
        }
        return;
      }

      if (syncSequence !== nativeSttStatusSyncSequenceRef.current) return;

      if (hasOlderNativeSttStatusSequence(
        snapshot.eventSequence,
        nativeSttSnapshotRef.current.eventSequence,
      )) {
        await new Promise<void>(resolve => setTimeout(resolve, retryDelayMs));
        continue;
      }

      const activeConversationId = typeof snapshot.conversationId === 'string'
        ? snapshot.conversationId.trim()
        : '';
      const activeSessionId = typeof snapshot.sessionId === 'string'
        ? snapshot.sessionId.trim()
        : '';

      // Never let a query for a newly opened room adopt a still-running
      // session from the previous room. Wait for the native recovery path or
      // the next poll instead.
      if (requestedConversationId
        && activeConversationId
        && requestedConversationId !== activeConversationId) {
        await new Promise<void>(resolve => setTimeout(resolve, retryDelayMs));
        continue;
      }
      if (requestedSessionId
        && activeSessionId
        && requestedSessionId !== activeSessionId) {
        await new Promise<void>(resolve => setTimeout(resolve, retryDelayMs));
        continue;
      }

      const status = resolveNativeSttStatusFromSnapshot(snapshot);
      const scopedConversationId = activeConversationId
        || (isLiveNativeSttStatus(status) ? requestedConversationId : '')
        || undefined;
      const scopedSessionId = activeSessionId
        || (isLiveNativeSttStatus(status) ? requestedSessionId : '')
        || undefined;

      if (scopedConversationId) {
        nativeSttConversationIdRef.current = scopedConversationId;
      }
      if (scopedSessionId) {
        nativeSttSessionIdRef.current = scopedSessionId;
      }
      const currentSnapshot = nativeSttSnapshotRef.current;
      nativeSttSnapshotRef.current = {
        status,
        ...(scopedConversationId ? { conversationId: scopedConversationId } : {}),
        ...(scopedSessionId ? { sessionId: scopedSessionId } : {}),
        ...(typeof snapshot.running === 'boolean' ? { running: snapshot.running } : {}),
        ...(typeof snapshot.serverReady === 'boolean' ? { serverReady: snapshot.serverReady } : {}),
        ...(typeof snapshot.stopping === 'boolean' ? { stopping: snapshot.stopping } : {}),
        ...(typeof snapshot.eventSequence === 'number'
          ? { eventSequence: snapshot.eventSequence }
          : typeof currentSnapshot.eventSequence === 'number'
            ? { eventSequence: currentSnapshot.eventSequence }
            : {}),
      };
      nativeStatusRef.current = status;
      emitToWeb({
        type: 'status',
        status,
        ...(scopedConversationId ? { conversationId: scopedConversationId } : {}),
        ...(scopedSessionId ? { sessionId: scopedSessionId } : {}),
        ...(typeof snapshot.running === 'boolean' ? { running: snapshot.running } : {}),
        ...(typeof snapshot.serverReady === 'boolean' ? { serverReady: snapshot.serverReady } : {}),
        ...(typeof snapshot.stopping === 'boolean' ? { stopping: snapshot.stopping } : {}),
        ...(typeof snapshot.eventSequence === 'number' ? { eventSequence: snapshot.eventSequence } : {}),
      });

      if (status === 'ready' || status === 'stopping' || isTerminalNativeSttStatus(status)) return;
      await new Promise<void>(resolve => setTimeout(resolve, retryDelayMs));
    }
  }, [emitToWeb, nativeAvailable]);

  const handleNativeStatusRequest = useCallback(async (payload?: NativeSttStatusRequestPayload) => {
    const requestedConversationId = typeof payload?.conversationId === 'string'
      ? payload.conversationId.trim()
      : '';
    if (!requestedConversationId) return;

    let snapshot: NativeSttSnapshot = nativeSttSnapshotRef.current;
    if (Platform.OS === 'android' && nativeAvailable) {
      try {
        const nativeSnapshot = await getNativeSttStatus();
        if (!hasOlderNativeSttStatusSequence(
          nativeSnapshot.eventSequence,
          nativeSttSnapshotRef.current.eventSequence,
        )) {
          snapshot = {
            status: nativeSnapshot.status,
            ...(nativeSnapshot.conversationId ? { conversationId: nativeSnapshot.conversationId } : {}),
            ...(nativeSnapshot.sessionId ? { sessionId: nativeSnapshot.sessionId } : {}),
            ...(typeof nativeSnapshot.running === 'boolean' ? { running: nativeSnapshot.running } : {}),
            ...(typeof nativeSnapshot.serverReady === 'boolean' ? { serverReady: nativeSnapshot.serverReady } : {}),
            ...(typeof nativeSnapshot.stopping === 'boolean' ? { stopping: nativeSnapshot.stopping } : {}),
            ...(typeof nativeSnapshot.eventSequence === 'number' ? { eventSequence: nativeSnapshot.eventSequence } : {}),
          };
        }
      } catch (error: unknown) {
        if (__DEV__) {
          const message = error instanceof Error ? error.message : String(error);
          console.log(`[NativeSTT] status request failed: ${message}`);
        }
      }
    }

    const activeConversationId = typeof snapshot.conversationId === 'string'
      ? snapshot.conversationId.trim()
      : '';
    const activeSessionId = typeof snapshot.sessionId === 'string'
      ? snapshot.sessionId.trim()
      : '';
    const activeStatus = resolveNativeSttStatusFromSnapshot(snapshot);
    nativeSttSnapshotRef.current = snapshot;
    const sameRoomHasLiveSession = activeConversationId === requestedConversationId
      && isLiveNativeSttStatus(activeStatus);
    const sameRoomIsStopping = activeConversationId === requestedConversationId
      && activeStatus === 'stopping';

    if (sameRoomHasLiveSession || sameRoomIsStopping) {
      nativeSttConversationIdRef.current = activeConversationId;
      nativeSttSessionIdRef.current = activeSessionId || null;
      nativeSttRequestedConversationIdRef.current = activeConversationId;
      nativeSttRequestedSessionIdRef.current = activeSessionId || null;
      nativeStatusRef.current = activeStatus;
      nativeSttSnapshotRef.current = snapshot;
      emitToWeb({
        type: 'status',
        status: activeStatus,
        conversationId: requestedConversationId,
        ...(activeSessionId ? { sessionId: activeSessionId } : {}),
        ...(typeof snapshot.running === 'boolean' ? { running: snapshot.running } : {}),
        ...(typeof snapshot.serverReady === 'boolean' ? { serverReady: snapshot.serverReady } : {}),
        ...(typeof snapshot.stopping === 'boolean' ? { stopping: snapshot.stopping } : {}),
        ...(typeof snapshot.eventSequence === 'number' ? { eventSequence: snapshot.eventSequence } : {}),
        replay: true,
      });
      return;
    }

    // A terminal status for this room should clear stale RN identity, while a
    // live session owned by another room must remain untouched. This keeps a
    // visible room from inheriting another room's singleton state.
    if (!isLiveNativeSttStatus(activeStatus)
      && (!activeConversationId || activeConversationId === requestedConversationId)) {
      nativeSttConversationIdRef.current = null;
      nativeSttSessionIdRef.current = null;
      nativeSttRequestedConversationIdRef.current = null;
      nativeSttRequestedSessionIdRef.current = null;
      nativeStatusRef.current = activeStatus;
      nativeSttSnapshotRef.current = snapshot;
    }
    emitToWeb({
      type: 'status',
      status: 'idle',
      conversationId: requestedConversationId,
      running: false,
      serverReady: false,
      stopping: false,
      ...(typeof snapshot.eventSequence === 'number' ? { eventSequence: snapshot.eventSequence } : {}),
      replay: true,
    });
  }, [emitToWeb, nativeAvailable]);

  const emitCurrentMicPermissionToWeb = useCallback(async () => {
    if (Platform.OS !== 'ios' || !nativeAvailable) return;
    try {
      const payload = await getNativeSttMicrophonePermissionStatus();
      emitToWeb({
        type: 'permission',
        permission: payload.permission,
        platform: payload.platform || Platform.OS,
      });
    } catch (error: unknown) {
      if (__DEV__) {
        const message = error instanceof Error ? error.message : String(error);
        console.log(`[NativeSTT] getMicrophonePermissionStatus failed: ${message}`);
      }
    }
  }, [emitToWeb, nativeAvailable]);

  const handleNativeMicPermissionRequest = useCallback(async (requestId?: string) => {
    let payload: { permission: string; platform?: string };
    try {
      payload = await requestNativeSttMicrophonePermission();
    } catch {
      payload = { permission: 'unavailable', platform: Platform.OS };
    }
    emitToWeb({
      type: 'permission',
      permission: payload.permission,
      platform: payload.platform || Platform.OS,
      ...(requestId ? { requestId } : {}),
    });
  }, [emitToWeb]);

  useEffect(() => {
    if (Platform.OS !== 'ios' || !nativeAvailable) return;

    let previousState = AppState.currentState;
    const subscription = AppState.addEventListener('change', (nextState) => {
      const becameActive = previousState !== 'active' && nextState === 'active';
      previousState = nextState;
      if (!becameActive) return;
      void emitCurrentMicPermissionToWeb();
    });

    return () => {
      subscription.remove();
    };
  }, [emitCurrentMicPermissionToWeb, nativeAvailable]);

  const emitTtsToWeb = useCallback((payload: Record<string, unknown>) => {
    // A translation read aloud quiets the other voices in a voice talk.
    if (payload.type === 'tts_started') {
      voiceHostRef.current?.setReadingAloud(true);
    } else if (payload.type === 'tts_ended' || payload.type === 'tts_stopped' || payload.type === 'tts_error') {
      voiceHostRef.current?.setReadingAloud(false);
    }
    if (!isPageReadyRef.current) return;
    const serialized = JSON.stringify(payload);
    if (__DEV__) {
      console.log(`[NativeTTS→Web] ${JSON.stringify(payload).slice(0, 120)}`);
    }
    const script = `window.dispatchEvent(new CustomEvent(${JSON.stringify(NATIVE_TTS_EVENT)}, { detail: ${serialized} })); true;`;
    webViewRef.current?.injectJavaScript(script);
  }, []);

  const emitUiToWeb = useCallback((payload: NativeUiEvent) => {
    if (!isPageReadyRef.current) return;
    const serialized = JSON.stringify(payload);
    if (__DEV__) {
      console.log(`[NativeUI→Web] ${JSON.stringify(payload).slice(0, 120)}`);
    }
    const cacheBannerLayoutScript = payload.type === 'banner_layout'
      ? `window.__MINGLE_LAST_NATIVE_BANNER_LAYOUT = ${serialized}; `
      : '';
    const script = `${cacheBannerLayoutScript}window.dispatchEvent(new CustomEvent(${JSON.stringify(NATIVE_UI_EVENT)}, { detail: ${serialized} })); true;`;
    webViewRef.current?.injectJavaScript(script);
  }, []);

  useEffect(() => {
    let previousState = AppState.currentState;
    const subscription = AppState.addEventListener('change', (nextState) => {
      const leavingActive = previousState === 'active' && nextState !== 'active';
      const becameActive = previousState !== 'active' && nextState === 'active';
      previousState = nextState;
      if (becameActive) {
        emitUiToWeb({ type: 'app_lifecycle', state: 'active' });
        return;
      }
      if (!leavingActive) return;
      // Refresh the stored screen and its TTL: this may be the last chance
      // before iOS kills the backgrounded process.
      syncWebRestoreFromUrl(lastWebViewUrlRef.current, true);
      emitUiToWeb({ type: 'app_lifecycle', state: 'background' });
    });

    return () => {
      subscription.remove();
    };
  }, [emitUiToWeb, syncWebRestoreFromUrl]);

  const emitBannerLayoutToWeb = useCallback(() => {
    if (!nativeBannerUnitId) return;
    const shouldReserveListTopInset = !shouldHideNativeBanners
      && activeBannerZone === 'list'
      && canRenderNativeBanner
      && nativeAdsReady;
    const shouldReserveConversationInset = !shouldHideNativeBanners
      && activeBannerZone === 'conversation'
      && canRenderNativeBanner
      && nativeAdsReady
      && !isNativeMenuOverlayOpen;
    const effectiveBannerPosition: NativeBannerPosition = activeBannerZone === 'conversation'
      ? nativeBannerPosition
      : 'top';
    const shouldReserveTopInset = shouldReserveListTopInset
      || (shouldReserveConversationInset && nativeBannerPosition === 'top');
    const effectiveTopInsetPx = shouldReserveTopInset
      ? nativeTranscriptInsetPx
      : 0;
    const effectiveBottomInsetPx = shouldReserveConversationInset && nativeBannerPosition === 'bottom'
      ? resolveNativeBottomBannerWebInsetPx({
          isIosPlatform: Platform.OS === 'ios',
          bannerContentInsetPx: nativeBannerBottomInsetPx,
          safeAreaInsetBottomPx: safeAreaInsets.bottom,
        })
      : 0;
    emitUiToWeb({
      type: 'banner_layout',
      position: effectiveBannerPosition,
      topInsetPx: effectiveTopInsetPx,
      bottomInsetPx: effectiveBottomInsetPx,
    });
  }, [
    activeBannerZone,
    canRenderNativeBanner,
    emitUiToWeb,
    isNativeMenuOverlayOpen,
    nativeAdsReady,
    nativeBannerBottomInsetPx,
    nativeBannerPosition,
    nativeBannerUnitId,
    nativeTranscriptInsetPx,
    safeAreaInsets.bottom,
    shouldHideNativeBanners,
  ]);

  const prepareBannerZoneTransition = useCallback((nextUrl?: string) => {
    const currentState = {
      activeZone: activeBannerZoneRef.current,
      stableZone: stableBannerZoneRef.current,
      pendingNavigationZone: pendingNavigationBannerZoneRef.current,
    };
    const nextState = resolveNativeBannerNavigationState(
      currentState,
      typeof nextUrl === 'string' ? nextUrl : '',
    );
    if (nextState === currentState) return;

    activeBannerZoneRef.current = nextState.activeZone;
    stableBannerZoneRef.current = nextState.stableZone;
    pendingNavigationBannerZoneRef.current = nextState.pendingNavigationZone;
    setActiveBannerZone(nextState.activeZone);
  }, []);

  const dispatchAuthToWeb = useCallback((payload: NativeAuthEvent) => {
    const serialized = JSON.stringify(payload);
    if (__DEV__) {
      console.log(`[NativeAuth→Web] ${JSON.stringify(payload).slice(0, 160)}`);
    }
    const script = `window.__MINGLE_LAST_NATIVE_AUTH_EVENT = ${serialized}; window.dispatchEvent(new CustomEvent(${JSON.stringify(NATIVE_AUTH_EVENT)}, { detail: ${serialized} })); true;`;
    webViewRef.current?.injectJavaScript(script);
  }, []);

  const clearAuthDispatchRetryTimer = useCallback(() => {
    if (authDispatchRetryTimerRef.current) {
      clearTimeout(authDispatchRetryTimerRef.current);
      authDispatchRetryTimerRef.current = null;
    }
  }, []);

  const scheduleAuthDispatchRetry = useCallback((payload: NativeAuthEvent) => {
    if (payload.type === 'status') return;
    clearAuthDispatchRetryTimer();

    authDispatchRetryTimerRef.current = setTimeout(() => {
      const pending = pendingAuthEventRef.current;
      if (!pending || pending.type === 'status') return;
      if (pending.provider !== payload.provider) return;
      if (pending.type !== payload.type) return;
      if (pending.type === 'success' && payload.type === 'success' && pending.bridgeToken !== payload.bridgeToken) {
        return;
      }
      if (authDispatchRetryCountRef.current >= 20) return;

      if (!isPageReadyRef.current || !webViewRef.current) {
        scheduleAuthDispatchRetry(payload);
        return;
      }

      authDispatchRetryCountRef.current += 1;
      dispatchAuthToWeb(pending);
      scheduleAuthDispatchRetry(payload);
    }, 500);
  }, [clearAuthDispatchRetryTimer, dispatchAuthToWeb]);

  const emitAuthToWeb = useCallback((payload: NativeAuthEvent) => {
    if (payload.type !== 'status') {
      pendingAuthEventRef.current = payload;
      authDispatchRetryCountRef.current = 0;
    }

    if (!isPageReadyRef.current) {
      if (__DEV__) {
        console.log(`[NativeAuth→Web] queued (page not ready) ${JSON.stringify(payload).slice(0, 160)}`);
      }
      if (payload.type !== 'status') {
        scheduleAuthDispatchRetry(payload);
      }
      return;
    }
    dispatchAuthToWeb(payload);
    if (payload.type !== 'status') {
      scheduleAuthDispatchRetry(payload);
    }
  }, [dispatchAuthToWeb, scheduleAuthDispatchRetry]);

  const flushPendingAuthToWeb = useCallback(() => {
    if (!isPageReadyRef.current) return;
    const pending = pendingAuthEventRef.current;
    if (!pending) return;
    dispatchAuthToWeb(pending);
    if (pending.type !== 'status') {
      scheduleAuthDispatchRetry(pending);
    }
  }, [dispatchAuthToWeb, scheduleAuthDispatchRetry]);

  useEffect(() => {
    return () => {
      clearAuthDispatchRetryTimer();
    };
  }, [clearAuthDispatchRetryTimer]);

  const resolveCurrentTtsIdentity = useCallback((event?: { utteranceId?: string; playbackId?: string }) => {
    const active = currentTtsPlaybackRef.current;
    const eventPlaybackId = typeof event?.playbackId === 'string' ? event.playbackId : '';
    const eventUtteranceId = typeof event?.utteranceId === 'string' ? event.utteranceId : '';
    const playbackId = eventPlaybackId || active?.playbackId || '';
    const utteranceId = eventUtteranceId || active?.utteranceId || '';

    if (active) {
      if (playbackId && playbackId === active.playbackId) {
        currentTtsPlaybackRef.current = null;
      } else if (!playbackId && utteranceId && utteranceId === active.utteranceId) {
        currentTtsPlaybackRef.current = null;
      } else if (!playbackId && !utteranceId) {
        currentTtsPlaybackRef.current = null;
      }
    }

    return { utteranceId, playbackId };
  }, []);

  const handleNativeStart = useCallback(async (payload?: NativeSttStartPayload) => {
    if (!nativeAvailable) {
      emitToWeb({ type: 'error', message: 'native_stt_unavailable' });
      return;
    }

    const payloadWsUrl = typeof payload?.wsUrl === 'string' ? payload.wsUrl.trim() : '';
    if (!payloadWsUrl && !DEFAULT_WS_URL) {
      emitToWeb({ type: 'error', message: 'missing_ws_url_env(NEXT_PUBLIC_WS_URL)' });
      return;
    }

    const wsUrl = payloadWsUrl
      ? payloadWsUrl
      : DEFAULT_WS_URL;
    const sttModel = typeof payload?.sttModel === 'string' && payload.sttModel.trim()
      ? payload.sttModel.trim()
      : 'soniox';
    const aecEnabled = payload?.aecEnabled === true;
    const captureSource = normalizeNativeSttCaptureSource(payload?.captureSource);
    const earphoneMicrophone = payload?.earphoneMicrophone === true;
    const apiNamespace = typeof payload?.apiNamespace === 'string' ? payload.apiNamespace.trim() : '';
    const behaviorProfile = typeof payload?.behaviorProfile === 'string' ? payload.behaviorProfile.trim() : '';
    const sonioxManualFinalizeSilenceMs = parseOptionalSonioxManualFinalizeSilenceMs(
      payload?.sonioxManualFinalizeSilenceMs,
    );
    const conversationId = typeof payload?.conversationId === 'string'
      ? payload.conversationId.trim()
      : '';
    const sessionId = typeof payload?.sessionId === 'string'
      ? payload.sessionId.trim()
      : '';
    const normalizedSttSegmentationMode = typeof payload?.sttSegmentationMode === 'string'
      ? payload.sttSegmentationMode.trim().toLowerCase()
      : '';
    const sttSegmentationMode = normalizedSttSegmentationMode === 'fin'
      || normalizedSttSegmentationMode === 'end'
      ? normalizedSttSegmentationMode as 'fin' | 'end'
      : undefined;
    const sonioxEndpointMaxDelayMs = parseOptionalSonioxManualFinalizeSilenceMs(
      payload?.sonioxEndpointMaxDelayMs,
    );
    const sonioxEndpointTuningStep = parseOptionalSonioxManualFinalizeSilenceMs(
      payload?.sonioxEndpointTuningStep,
    );
    nativeSttRequestedConversationIdRef.current = conversationId || null;
    nativeSttRequestedSessionIdRef.current = sessionId || null;
    const statusSyncSequence = ++nativeSttStatusSyncSequenceRef.current;
    const statusBeforeStart = nativeStatusRef.current;
    const activeNativeConversationIdBeforeStart = nativeSttConversationIdRef.current;
    const activeNativeSessionIdBeforeStart = nativeSttSessionIdRef.current;

    const startPayload = {
      conversationId,
      ...(sessionId ? { sessionId } : {}),
      sttModel,
      aecEnabled,
      ...(captureSource === 'device_audio' ? { captureSource } : {}),
      ...(earphoneMicrophone ? { earphoneMicrophone } : {}),
      ...(apiNamespace ? { apiNamespace } : {}),
      ...(behaviorProfile ? { behaviorProfile } : {}),
      ...(typeof sonioxManualFinalizeSilenceMs === 'number'
        ? { sonioxManualFinalizeSilenceMs }
        : {}),
      ...(sttSegmentationMode ? { sttSegmentationMode } : {}),
      ...(typeof sonioxEndpointMaxDelayMs === 'number'
        ? { sonioxEndpointMaxDelayMs }
        : {}),
      ...(typeof sonioxEndpointTuningStep === 'number'
        ? { sonioxEndpointTuningStep }
        : {}),
    };

    try {
      nativeStatusRef.current = 'starting';
      // The native module is the source of truth for the active conversation.
      // Do not overwrite its cached owner before start resolves: doing so can
      // make an `already_running` session from another room look like this
      // room's existing session.
      await startNativeStt({
        wsUrl,
        ...startPayload,
      });
      // A resolved start means native accepted this request. Native events
      // usually populate the active identity first; this fallback covers a
      // short WebView/event-listener gap without claiming an old room before
      // the native start has actually succeeded.
      if (!nativeSttConversationIdRef.current) {
        nativeSttConversationIdRef.current = conversationId || null;
      }
      if (!nativeSttSessionIdRef.current && sessionId) {
        nativeSttSessionIdRef.current = sessionId;
      }
      if (sessionId) {
        retiredNativeSttSessionIdsRef.current.delete(sessionId);
      }
      nativeStatusRef.current = resolveNativeSttStatusAfterStart(nativeStatusRef.current);
      void syncNativeSttStatusAfterStart(conversationId, sessionId, statusSyncSequence);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      const code = typeof (error as { code?: unknown })?.code === 'string'
        ? (error as { code: string }).code.trim()
        : resolveNativeSttErrorCode(message);
      const activeSessionMatchesRequest = !sessionId
        || nativeSttSessionIdRef.current === sessionId;
      const isExistingNativeSessionForSameConversation = code === 'already_running'
        && Boolean(conversationId)
        && nativeSttConversationIdRef.current === conversationId
        && activeSessionMatchesRequest;
      if (isExistingNativeSessionForSameConversation) {
        nativeStatusRef.current = ['starting', 'running', 'ready', 'silenced', 'recovering', 'connecting']
          .includes(statusBeforeStart)
          ? statusBeforeStart
          : 'running';
        emitToWeb({
          type: 'status',
          status: nativeStatusRef.current,
          conversationId,
          ...(nativeSttSessionIdRef.current || sessionId
            ? { sessionId: nativeSttSessionIdRef.current || sessionId }
            : {}),
        });
        void syncNativeSttStatusAfterStart(
          conversationId,
          nativeSttSessionIdRef.current || sessionId,
          statusSyncSequence,
        );
        return;
      }
      if (code === 'already_running') {
        // A previous room can outlive its WebView listener. Recover the
        // process-wide native singleton instead of leaving the new room in a
        // false connecting state. An empty conversation ID intentionally asks
        // the native module to stop whichever session actually owns capture.
        try {
          const stoppedConversationId = nativeSttConversationIdRef.current
            || activeNativeConversationIdBeforeStart
            || undefined;
          const stoppedSessionId = nativeSttSessionIdRef.current
            || activeNativeSessionIdBeforeStart
            || undefined;
          await stopNativeStt({
            // Recovery is process-wide. A stale room/session ID would be
            // rejected by Android's stale-stop guard and leave the recorder
            // alive behind the new WebView.
            force: true,
            pendingText: '',
            pendingLanguage: 'unknown',
          });
          nativeStatusRef.current = 'stopped';
          emitToWeb({
            type: 'status',
            status: 'stopped',
            ...(stoppedConversationId ? { conversationId: stoppedConversationId } : {}),
            ...(stoppedSessionId ? { sessionId: stoppedSessionId } : {}),
            running: false,
            serverReady: false,
            stopping: false,
          });
          nativeSttConversationIdRef.current = null;
          rememberRetiredNativeSttSession(retiredNativeSttSessionIdsRef.current, stoppedSessionId);
          nativeSttSessionIdRef.current = null;
          nativeStatusRef.current = 'starting';
          await startNativeStt({
            wsUrl,
            ...startPayload,
          });
          if (!nativeSttConversationIdRef.current) {
            nativeSttConversationIdRef.current = conversationId || null;
          }
          if (!nativeSttSessionIdRef.current && sessionId) {
            nativeSttSessionIdRef.current = sessionId;
          }
          if (sessionId) {
            retiredNativeSttSessionIdsRef.current.delete(sessionId);
          }
          nativeStatusRef.current = resolveNativeSttStatusAfterStart(nativeStatusRef.current);
          void syncNativeSttStatusAfterStart(conversationId, sessionId, statusSyncSequence);
          return;
        } catch (recoveryError: unknown) {
          if (__DEV__) {
            const recoveryMessage = recoveryError instanceof Error
              ? recoveryError.message
              : String(recoveryError);
            console.warn(`[NativeSTT] stale-session recovery failed: ${recoveryMessage}`);
          }
        }
      }
      const failedConversationId = nativeSttConversationIdRef.current || conversationId || undefined;
      const failedSessionId = nativeSttSessionIdRef.current || sessionId || undefined;
      nativeStatusRef.current = isNativeSttUserDeclinedCode(code) ? 'idle' : 'failed';
      emitToWeb({
        type: 'status',
        status: nativeStatusRef.current,
        ...(failedConversationId ? { conversationId: failedConversationId } : {}),
        ...(failedSessionId ? { sessionId: failedSessionId } : {}),
      });
      if (code === 'mic_permission') {
        emitToWeb({
          type: 'permission',
          permission: 'denied',
          platform: Platform.OS,
        });
      }
      emitToWeb({
        type: 'error',
        message,
        ...(code ? { code } : {}),
        platform: Platform.OS,
        ...(failedConversationId ? { conversationId: failedConversationId } : {}),
        ...(failedSessionId ? { sessionId: failedSessionId } : {}),
      });
      nativeSttConversationIdRef.current = null;
      rememberRetiredNativeSttSession(retiredNativeSttSessionIdsRef.current, failedSessionId);
      nativeSttSessionIdRef.current = null;
      nativeSttRequestedConversationIdRef.current = null;
      nativeSttRequestedSessionIdRef.current = null;
    }
  }, [emitToWeb, nativeAvailable, syncNativeSttStatusAfterStart]);

  const handleNativeStop = useCallback(async (payload?: NativeSttStopPayload) => {
    const requestedConversationId = typeof payload?.conversationId === 'string'
      ? payload.conversationId.trim()
      : '';
    const requestedSessionId = typeof payload?.sessionId === 'string'
      ? payload.sessionId.trim()
      : '';
    const force = payload?.force === true;
    const activeConversationId = nativeSttConversationIdRef.current || '';
    const activeSessionId = nativeSttSessionIdRef.current || '';
    if (!force && requestedConversationId && activeConversationId && requestedConversationId !== activeConversationId) {
      if (__DEV__) {
        console.log(`[Web→NativeSTT] ignored stale stop conversation=${requestedConversationId} active=${activeConversationId}`);
      }
      return;
    }
    if (!force && requestedSessionId && activeSessionId && requestedSessionId !== activeSessionId) {
      if (__DEV__) {
        console.log(`[Web→NativeSTT] ignored stale stop session=${requestedSessionId} active=${activeSessionId}`);
      }
      return;
    }
    nativeSttStatusSyncSequenceRef.current += 1;
    const stoppedConversationId = requestedConversationId || activeConversationId || undefined;
    const stoppedSessionId = requestedSessionId || activeSessionId || undefined;
    // If RN has lost the active identity during a WebView reload, omitting the
    // room/session fields lets the native singleton stop itself instead of
    // being rejected as a stale request. Explicit force stops always use this
    // process-wide form as well.
    const nativeStopConversationId = force
      ? undefined
      : activeConversationId || (activeSessionId ? requestedConversationId : undefined);
    const nativeStopSessionId = force ? undefined : activeSessionId || undefined;
    try {
      nativeStatusRef.current = 'stopping';
      emitToWeb({
        type: 'status', status: 'stopping', stopping: true,
        ...(stoppedConversationId ? { conversationId: stoppedConversationId } : {}),
        ...(stoppedSessionId ? { sessionId: stoppedSessionId } : {}),
      });
      await stopNativeStt({
        ...(nativeStopConversationId ? { conversationId: nativeStopConversationId } : {}),
        ...(nativeStopSessionId ? { sessionId: nativeStopSessionId } : {}),
        ...(force ? { force: true } : {}),
        pendingText: typeof payload?.pendingText === 'string' ? payload.pendingText : '',
        pendingLanguage: typeof payload?.pendingLanguage === 'string' ? payload.pendingLanguage : 'unknown',
      });
      // iOS resolves when graceful stop is accepted, not when the socket has
      // drained. The terminal status/close listener owns identity retirement.
      // Android may already have emitted that terminal event before resolving.
      nativeStatusRef.current = resolveNativeSttStatusAfterStopAccepted(nativeStatusRef.current);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      emitToWeb({
        type: 'error',
        message,
        ...(stoppedConversationId ? { conversationId: stoppedConversationId } : {}),
        ...(stoppedSessionId ? { sessionId: stoppedSessionId } : {}),
      });
    }
  }, [emitToWeb]);

  const enqueueNativeSttCommand = useCallback((task: () => Promise<void>) => {
    const queuedTask = nativeSttCommandQueueRef.current.then(task, task);
    nativeSttCommandQueueRef.current = queuedTask.then(
      () => undefined,
      () => undefined,
    );
  }, []);

  const handleNativeAuthStart = useCallback(async (payload?: {
    provider?: NativeAuthProvider;
    callbackUrl?: string;
    startUrl?: string;
  }) => {
    const provider = payload?.provider === 'google' || payload?.provider === 'apple'
      ? payload.provider
      : null;
    if (!provider) {
      return;
    }

    if (nativeAuthInFlightRef.current) {
      emitAuthToWeb({
        type: 'error',
        provider,
        message: 'native_auth_already_in_flight',
      });
      return;
    }

    const startUrl = typeof payload?.startUrl === 'string' ? payload.startUrl.trim() : '';
    if (!startUrl) {
      emitAuthToWeb({
        type: 'error',
        provider,
        message: 'native_auth_missing_start_url',
      });
      return;
    }
    if (!trustedNativeAuthOrigin) {
      emitAuthToWeb({
        type: 'error',
        provider,
        message: 'native_auth_untrusted_origin_unavailable',
      });
      return;
    }
    let parsedStartUrl: URL;
    try {
      parsedStartUrl = new URL(startUrl);
    } catch {
      emitAuthToWeb({
        type: 'error',
        provider,
        message: 'native_auth_invalid_start_url',
      });
      return;
    }
    if (parsedStartUrl.protocol !== 'http:' && parsedStartUrl.protocol !== 'https:') {
      emitAuthToWeb({
        type: 'error',
        provider,
        message: 'native_auth_invalid_start_url_protocol',
      });
      return;
    }
    if (parsedStartUrl.origin !== trustedNativeAuthOrigin) {
      emitAuthToWeb({
        type: 'error',
        provider,
        message: 'native_auth_invalid_start_url_origin',
      });
      return;
    }
    if (!isAllowedNativeAuthStartPath(parsedStartUrl.pathname)) {
      emitAuthToWeb({
        type: 'error',
        provider,
        message: 'native_auth_invalid_start_url_path',
      });
      return;
    }
    const expectedPathPrefix = parsedStartUrl.pathname.startsWith('/api/native-auth/start')
      ? '/api/native-auth/start'
      : parsedStartUrl.pathname;

    pendingAuthEventRef.current = null;
    authDispatchRetryCountRef.current = 0;
    clearAuthDispatchRetryTimer();
    nativeAuthInFlightRef.current = provider;
    emitAuthToWeb({
      type: 'status',
      provider,
      status: 'opening',
    });
    try {
      const result = await startNativeBrowserAuthSession({
        provider,
        startUrl,
        expectedOrigin: trustedNativeAuthOrigin,
        expectedPathPrefix,
      });
      emitAuthToWeb({
        type: 'success',
        provider: result.provider,
        callbackUrl: result.callbackUrl,
        bridgeToken: result.bridgeToken,
      });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      emitAuthToWeb({
        type: 'error',
        provider,
        message: message || 'native_auth_failed',
      });
    } finally {
      nativeAuthInFlightRef.current = null;
    }
  }, [clearAuthDispatchRetryTimer, emitAuthToWeb, trustedNativeAuthOrigin]);

  const handleDebugWebViewRemount = useCallback((requestedUrl?: string) => {
    const normalizedRequestedUrl = typeof requestedUrl === 'string' ? requestedUrl.trim() : '';
    const preservedUrl = shouldPreserveDebugRemountUrl(normalizedRequestedUrl)
      ? normalizedRequestedUrl
      : '';
    isPageReadyRef.current = false;
    setLoadError(null);
    setIsOfflineLoadError(false);
    setIsNativeMenuOverlayOpen(false);
    setDebugRemountWebUrl(preservedUrl || lastWebViewUrlRef.current || webUrl || baseWebUrl);
    setWebViewMountToken((current) => current + 1);
  }, [baseWebUrl, webUrl]);

  const handleRetryLoad = useCallback(() => {
    isPageReadyRef.current = false;
    // Deliberately do NOT clear loadError/isOfflineLoadError here. A brand
    // new WebView is about to mount with nothing painted yet, so hiding the
    // overlay now would expose a blank white gap until it finishes loading.
    // isRetryingLoad swaps the overlay to a neutral loading state instead;
    // the load-attempt tracker clears everything once this attempt actually
    // succeeds (see src/webViewLoadAttempt.ts), and a fresh error just
    // replaces the copy.
    setIsRetryingLoad(true);
    // Remount at the page the user was on (e.g. the open conversation room),
    // not the initial conversation-list URL — otherwise retrying after a
    // killed render process drops the user out of their room.
    const retryUrl = resolveWebViewRetryUrl([lastWebViewUrlRef.current, webUrl, baseWebUrl]);
    if (retryUrl) setDebugRemountWebUrl(retryUrl);
    setWebViewMountToken((current) => current + 1);
  }, [baseWebUrl, webUrl]);

  // QA-only channel: native fixture playback milestones (armed, started,
  // speech_ended, finished, ...) are appended to a bounded window log so QA
  // drivers can read wall-clock timestamps for latency measurements.
  const emitQaAudioInjectionToWeb = useCallback((event: NativeSttQaAudioInjectionEvent) => {
    if (!RUNTIME_QA_BRIDGE_ENABLED) return;
    const serialized = JSON.stringify(event);
    webViewRef.current?.injectJavaScript(`(function () {
      var key = ${JSON.stringify(NATIVE_QA_AUDIO_INJECTION_LOG_KEY)};
      var log = Array.isArray(window[key]) ? window[key] : [];
      log.push(${serialized});
      if (log.length > ${NATIVE_QA_AUDIO_INJECTION_LOG_LIMIT}) {
        log.splice(0, log.length - ${NATIVE_QA_AUDIO_INJECTION_LOG_LIMIT});
      }
      window[key] = log;
      window.dispatchEvent(new CustomEvent(${JSON.stringify(NATIVE_QA_AUDIO_INJECTION_EVENT)}, { detail: ${serialized} }));
    })(); true;`);
  }, []);

  useEffect(() => {
    if (!RUNTIME_QA_BRIDGE_ENABLED) return undefined;
    const subscription = addNativeSttListener('qaAudioInjection', emitQaAudioInjectionToWeb);
    return () => subscription.remove();
  }, [emitQaAudioInjectionToWeb]);

  const handleWebMessage = useCallback((event: WebViewMessageEvent) => {
    const sourceUrl = typeof (event.nativeEvent as { url?: unknown }).url === 'string'
      ? ((event.nativeEvent as { url: string }).url)
      : '';
    rememberCurrentWebUrl(sourceUrl);
    syncLastScreenSnapshotCapture();

    let parsed: WebViewCommand | null = null;
    try {
      parsed = JSON.parse(event.nativeEvent.data) as WebViewCommand;
    } catch {
      return;
    }
    if (!parsed || typeof parsed !== 'object') return;

    // Receiving a valid command is stronger evidence that the current
    // document is interactive than Android WebView's load callbacks. Some
    // renderer/navigation paths leave onLoadStart unmatched long enough for
    // native STT status and transcript events to be discarded even though
    // the room can already send Start. Restore the outbound bridge as soon as
    // the current document proves that it is ready.
    if (!isPageReadyRef.current) {
      isPageReadyRef.current = true;
      flushPendingNativeSttMessagesToWeb();
    }

    if (parsed.type === 'native_qr_scanner_open') {
      setQrScannerRequest(parsed.payload ?? {});
      return;
    }

    if (parsed.type === 'native_qr_save') {
      void handleNativeQrSave(parsed.payload);
      return;
    }

    if (parsed.type === 'native_image_save') {
      void handleNativeImageSave(parsed.payload);
      return;
    }

    if (parsed.type === 'native_face_check') {
      void handleNativeFaceCheck(parsed.payload);
      return;
    }

    if (parsed.type === 'native_photo_gallery_open') {
      handleNativePhotoGalleryOpen(parsed.payload);
      return;
    }

    if (
      parsed.type === 'native_pip_start'
      || parsed.type === 'native_pip_update'
      || parsed.type === 'native_pip_playback_state'
      || parsed.type === 'native_pip_stop'
    ) {
      if (Platform.OS !== 'ios') return;

      const pictureInPictureModule = (NativeModules as {
        NativePictureInPictureModule?: NativePictureInPictureModule;
      }).NativePictureInPictureModule;
      if (!pictureInPictureModule) return;

      if (parsed.type === 'native_pip_start') {
        if (typeof pictureInPictureModule.start !== 'function') return;
        void pictureInPictureModule.start(parsed.payload ?? {}).catch((error: unknown) => {
          const message = error instanceof Error ? error.message : String(error);
          if (__DEV__) {
            console.warn(`[NativePiP] start failed: ${message}`);
          }
          const pipAlert = getPipAlertCopy(NATIVE_RUNTIME_CONFIG.deviceLocaleTag ?? '');
          Alert.alert(pipAlert.title, __DEV__ ? message : pipAlert.body);
        });
      } else if (parsed.type === 'native_pip_update') {
        pictureInPictureModule.update?.(parsed.payload ?? {});
      } else if (parsed.type === 'native_pip_playback_state') {
        pictureInPictureModule.setPlaybackState?.(parsed.payload ?? {});
      } else {
        if (typeof pictureInPictureModule.stop !== 'function') return;
        void pictureInPictureModule.stop(parsed.payload ?? {}).catch((error: unknown) => {
          if (__DEV__) {
            const message = error instanceof Error ? error.message : String(error);
            console.warn(`[NativePiP] stop failed: ${message}`);
          }
        });
      }
      return;
    }

    if (parsed.type === 'native_location_check') {
      void handleNativeLocationCheck(parsed.payload?.requestId);
      return;
    }

    if (parsed.type === 'native_location_request') {
      void handleNativeLocationRequest(parsed.payload?.requestId);
      return;
    }

    if (parsed.type === 'native_account_hint_save') {
      const hint = typeof parsed.payload?.hint === 'string' ? parsed.payload.hint : '';
      if (hint) NATIVE_CONVERSATION_RESTORE_STORAGE.setAccountHint?.(hint);
      return;
    }

    if (parsed.type === 'native_mic_permission_request') {
      void handleNativeMicPermissionRequest(parsed.payload?.requestId);
      return;
    }

    if (parsed.type === 'native_contacts_check') {
      void getNativeContactsBridge().check(parsed.payload?.requestId);
      return;
    }

    if (parsed.type === 'native_contacts_request') {
      void getNativeContactsBridge().request(parsed.payload?.requestId);
      return;
    }

    if (parsed.type === 'native_sms_compose') {
      void getNativeContactsBridge().composeSms(parsed.payload?.recipients, parsed.payload?.body);
      return;
    }

    if (parsed.type === 'native_push_register') {
      void requestNativePushRegistration();
      return;
    }

    {
      const voiceCommand = parseVoiceBridgeCommand(parsed);
      if (voiceCommand) {
        if (voiceCommand.type === 'native_voice_open') {
          voiceHostRef.current?.open({
            conversationId: voiceCommand.payload.conversationId,
            title: voiceCommand.payload.title,
            interpret: voiceCommand.payload.interpret,
          });
        } else if (voiceCommand.type === 'native_voice_close') {
          voiceHostRef.current?.close();
        } else if (voiceCommand.type === 'native_voice_set') {
          voiceHostRef.current?.set(voiceCommand.payload);
        } else if (voiceCommand.type === 'native_voice_status_stop') {
          voiceHostRef.current?.stopStatus();
        } else {
          voiceHostRef.current?.requestStatus(voiceCommand.payload.conversationId);
        }
        return;
      }
    }

    if (parsed.type === NATIVE_BACK_AT_TAB_ROOT_MESSAGE) {
      if (Platform.OS === 'android') BackHandler.exitApp();
      return;
    }

    if (parsed.type === 'native_navigation_state') {
      const url = typeof parsed.payload?.url === 'string' ? parsed.payload.url : '';
      rememberCurrentWebUrl(url);
      syncLastScreenSnapshotCapture();
      if (typeof parsed.payload?.canGoBack === 'boolean') {
        setCanWebViewGoBack(parsed.payload.canGoBack);
      }
      if (typeof parsed.payload?.canGoForward === 'boolean') {
        setCanWebViewGoForward(parsed.payload.canGoForward);
      }
      if (typeof parsed.payload?.canHandleNativeBack === 'boolean') {
        setCanWebViewHandleAndroidBack(parsed.payload.canHandleNativeBack);
      }
      if (typeof parsed.payload?.suppressEdgeSwipe === 'boolean') {
        setIsEdgeSwipeSuppressedByWeb(parsed.payload.suppressEdgeSwipe);
      } else if (typeof parsed.payload?.canHandleAndroidBack === 'boolean') {
        setCanWebViewHandleAndroidBack(parsed.payload.canHandleAndroidBack);
      }
      prepareBannerZoneTransition(url);
      updateSafeAreaPalette(url);
      return;
    }

    if (parsed.type === 'native_history_debug') {
      if (!RUNTIME_QA_BRIDGE_ENABLED) return;
      try {
        const serializedPayload = JSON.stringify(parsed.payload ?? {}).slice(0, 4000);
        NATIVE_CONVERSATION_RESTORE_STORAGE.recordHistoryDebug?.(serializedPayload);
        console.warn('[MingleHistoryDebug]', serializedPayload);
      } catch {
        NATIVE_CONVERSATION_RESTORE_STORAGE.recordHistoryDebug?.('{"error":"unable_to_serialize"}');
        console.warn('[MingleHistoryDebug] unable to serialize diagnostic payload');
      }
      return;
    }

    if (parsed.type === 'native_store_review_request') {
      // The OS decides whether the sheet shows (iOS: at most 3 times a year).
      try {
        if (InAppReview.isAvailable()) void InAppReview.RequestInAppReview().catch(() => undefined);
      } catch {
        // no review module in this build
      }
      return;
    }

    if (parsed.type === 'native_open_update_store') {
      const requestedUrl = typeof parsed.payload?.updateUrl === 'string'
        ? parsed.payload.updateUrl.trim()
        : '';
      const updateUrl = requestedUrl || nativeAppUpdateRef.current.updateUrl.trim();
      if (!updateUrl) return;
      void Linking.openURL(updateUrl);
      return;
    }

    if (parsed.type === 'native_web_restore_ready') {
      hideLastScreenSnapshot();
      return;
    }

    if (parsed.type === 'native_web_ui_ready') {
      settleStartupSplash();
      return;
    }

    if (parsed.type === 'native_web_restore_reset') {
      resetWebRestoreState();
      return;
    }

    if (parsed.type === 'native_remount_webview') {
      if (!shouldEnableDebugWebViewRemount(WEB_APP_BASE_URL)) return;
      handleDebugWebViewRemount(parsed.payload?.url || sourceUrl);
      return;
    }

    if (parsed.type === 'native_qa_inject_audio') {
      if (!RUNTIME_QA_BRIDGE_ENABLED) return;
      const payload = parsed.payload ?? {};
      void qaInjectNativeSttAudio({
        ...(typeof payload.fixtureId === 'string' ? { fixtureId: payload.fixtureId } : {}),
        ...(typeof payload.url === 'string' ? { url: payload.url } : {}),
        ...(typeof payload.base64 === 'string' ? { base64: payload.base64 } : {}),
        ...(typeof payload.leadingSilenceMs === 'number' ? { leadingSilenceMs: payload.leadingSilenceMs } : {}),
        ...(typeof payload.trailingSilenceMs === 'number' ? { trailingSilenceMs: payload.trailingSilenceMs } : {}),
      }).catch((error: unknown) => {
        emitQaAudioInjectionToWeb({
          phase: 'error',
          fixtureId: typeof payload.fixtureId === 'string' ? payload.fixtureId : '',
          message: error instanceof Error ? error.message : String(error),
          atMs: Date.now(),
        });
      });
      return;
    }

    if (parsed.type === 'native_qa_clear_audio_injection') {
      if (!RUNTIME_QA_BRIDGE_ENABLED) return;
      void qaClearNativeSttAudioInjection().catch(() => undefined);
      return;
    }

    if (parsed.type === 'native_qa_set_stt_status') {
      if (!RUNTIME_QA_BRIDGE_ENABLED) return;
      const requestedStatus = typeof parsed.payload?.status === 'string'
        ? parsed.payload.status.trim()
        : '';
      if (!requestedStatus) return;
      nativeStatusRef.current = requestedStatus;
      if (isPageReadyRef.current) {
        emitToWeb({ type: 'status', status: nativeStatusRef.current });
      }
      return;
    }

    if (parsed.type === 'native_ui_overlay_state') {
      setIsNativeMenuOverlayOpen(Boolean(parsed.payload?.menuOpen));
      return;
    }

    if (parsed.type === 'native_set_ad_banner_position') {
      const rawPosition = typeof parsed.payload?.position === 'string'
        ? parsed.payload.position.trim()
        : '';
      if (!rawPosition) {
        setNativeBannerPositionOverride(null);
        return;
      }
      const nextPosition = normalizeNativeBannerPosition(rawPosition);
      setNativeBannerPositionOverride(nextPosition);
      return;
    }

    if (parsed.type === 'native_set_bottom_bar_clearance') {
      setNativeBottomBarClearancePx(normalizeNativeBottomBarClearancePx(parsed.payload?.clearancePx));
      return;
    }

    if (parsed.type === 'native_set_banner_zone') {
      const zone = parsed.payload?.zone;
      if (zone === 'list' || zone === 'conversation' || zone === 'hidden') {
        const nextState = applyWebNativeBannerZoneRequest({
          activeZone: activeBannerZoneRef.current,
          stableZone: stableBannerZoneRef.current,
          pendingNavigationZone: pendingNavigationBannerZoneRef.current,
        }, zone);
        activeBannerZoneRef.current = nextState.activeZone;
        stableBannerZoneRef.current = nextState.stableZone;
        pendingNavigationBannerZoneRef.current = nextState.pendingNavigationZone;
        setActiveBannerZone(nextState.activeZone);
      }
      return;
    }

    if (parsed.type === 'native_auth_ack') {
      const provider = parsed.payload?.provider === 'google' || parsed.payload?.provider === 'apple'
        ? parsed.payload.provider
        : null;
      if (!provider) return;

      const pending = pendingAuthEventRef.current;
      if (!pending || pending.type === 'status' || pending.provider !== provider) return;

      const outcome = parsed.payload?.outcome;
      if (pending.type === 'success') {
        if (outcome !== 'success') return;
        const ackBridgeToken = typeof parsed.payload?.bridgeToken === 'string'
          ? parsed.payload.bridgeToken.trim()
          : '';
        if (ackBridgeToken && ackBridgeToken !== pending.bridgeToken) return;
      } else if (outcome !== 'error') {
        return;
      }

      pendingAuthEventRef.current = null;
      authDispatchRetryCountRef.current = 0;
      clearAuthDispatchRetryTimer();
      if (__DEV__) {
        console.log(`[Web→NativeAuth] ack provider=${provider} outcome=${outcome ?? 'unknown'}`);
      }
      return;
    }

    if (parsed.type === 'native_share_inbox_ack') {
      const ackId = typeof (parsed.payload as { id?: unknown } | undefined)?.id === 'string'
        ? (parsed.payload as { id: string }).id
        : '';
      if (pendingShareInboxRef.current && pendingShareInboxRef.current.id === ackId) {
        stopShareInboxRedispatch();
        if ((parsed.payload as { stage?: unknown } | undefined)?.stage === 'done') {
          pendingShareInboxRef.current = null;
        }
      }
      return;
    }

    if (parsed.type === 'native_share_target_donate') {
      const donation = normalizeNativeShareTargetDonation(parsed.payload);
      if (donation) {
        void NATIVE_SHARE_TARGET_MODULE?.donateConversation?.(
          donation.conversationId,
          donation.displayName,
          donation.avatarUrl,
        )?.catch(() => {
          // A suggestion is a convenience; the room works without it.
        });
      }
      return;
    }

    if (parsed.type === 'native_share_target_remove') {
      const conversationId = normalizeNativeShareTargetConversationId(parsed.payload);
      if (conversationId) {
        void NATIVE_SHARE_TARGET_MODULE?.removeConversation?.(conversationId)?.catch(() => {});
      }
      return;
    }

    if (parsed.type === 'native_auth_reset') {
      // Signed out: the next account must not get this account's
      // conversations suggested in the share sheet.
      void NATIVE_SHARE_TARGET_MODULE?.removeAllConversations?.()?.catch(() => {});
      // 웹이 로그아웃/세션 만료 시 전송하는 리셋 명령.
      // 이전 세션의 auth 결과(pendingAuthEventRef)와 retry 타이머를 클리어해서
      // 이전 로그인의 에러/성공 이벤트가 재전송되지 않도록 함.
      if (nativeAuthInFlightRef.current === null) {
        pendingAuthEventRef.current = null;
        authDispatchRetryCountRef.current = 0;
        clearAuthDispatchRetryTimer();
        if (__DEV__) {
          console.log('[Web→NativeAuth] reset: cleared pending auth state');
        }
      }
      return;
    }

    if (parsed.type === 'native_stt_start') {
      if (__DEV__) {
        console.log(`[Web→NativeSTT] ${parsed.type}`, JSON.stringify(parsed.payload ?? {}).slice(0, 120));
      }
      enqueueNativeSttCommand(() => handleNativeStart(parsed.payload));
      return;
    }

    if (parsed.type === 'native_stt_status_request') {
      if (__DEV__) {
        console.log(`[Web→NativeSTT] ${parsed.type}`, JSON.stringify(parsed.payload ?? {}).slice(0, 120));
      }
      enqueueNativeSttCommand(() => handleNativeStatusRequest(parsed.payload));
      return;
    }

    if (parsed.type === 'native_stt_stop') {
      if (__DEV__) {
        console.log(`[Web→NativeSTT] ${parsed.type}`, JSON.stringify(parsed.payload ?? {}).slice(0, 120));
      }
      enqueueNativeSttCommand(() => handleNativeStop(parsed.payload));
      return;
    }

    if (parsed.type === 'native_tts_play') {
      const request = resolveNativeTtsPlayRequest(parsed.payload);
      const { utteranceId, playbackId } = request;
      currentTtsPlaybackRef.current = { utteranceId, playbackId };
      if (__DEV__) {
        console.log(`[Web→NativeTTS] play utteranceId=${utteranceId} playbackId=${playbackId} base64Len=${request.audioBase64.length} stopOnEarphoneDisconnect=${request.stopOnEarphoneDisconnect}`);
      }
      void playNativeTts(request).then((result) => {
        // NativeTTSModule.play resolves once the player really started
        // (earphone mode contract A.3).
        const startedEvent = resolveNativeTtsStartedEvent(result, request, currentTtsPlaybackRef.current);
        if (startedEvent) {
          emitTtsToWeb(startedEvent);
        } else if (__DEV__) {
          console.log(`[NativeTTS] no tts_started playbackId=${playbackId} ok=${result.ok} reason=${result.reason ?? ''}`);
        }
      }, (error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        if (__DEV__) {
          console.log(`[NativeTTS] play error playbackId=${playbackId}: ${message}`);
        }
        if (currentTtsPlaybackRef.current?.playbackId === playbackId) {
          currentTtsPlaybackRef.current = null;
        }
        emitTtsToWeb({ type: 'tts_error', utteranceId, playbackId, message });
      });
      return;
    }

    if (parsed.type === 'native_tts_stream_start') {
      const request = resolveNativeTtsStreamStartRequest(parsed.payload);
      const { utteranceId, playbackId } = request;
      currentTtsPlaybackRef.current = { utteranceId, playbackId };
      if (__DEV__) {
        console.log(`[Web→NativeTTS] stream start utteranceId=${utteranceId} playbackId=${playbackId} sampleRate=${request.sampleRate}`);
      }
      void startNativeTtsStream(request).then((result) => {
        const startedEvent = resolveNativeTtsStartedEvent(result, request, currentTtsPlaybackRef.current);
        if (startedEvent) emitTtsToWeb(startedEvent);
      }, (error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        if (currentTtsPlaybackRef.current?.playbackId === playbackId) {
          currentTtsPlaybackRef.current = null;
        }
        emitTtsToWeb({ type: 'tts_error', utteranceId, playbackId, message });
      });
      return;
    }

    if (parsed.type === 'native_tts_stream_chunk') {
      const playbackId = typeof parsed.payload?.playbackId === 'string' ? parsed.payload.playbackId : '';
      const audioBase64 = typeof parsed.payload?.audioBase64 === 'string' ? parsed.payload.audioBase64 : '';
      // Pieces of a clip that was stopped or replaced meanwhile are dropped.
      if (playbackId && audioBase64 && currentTtsPlaybackRef.current?.playbackId === playbackId) {
        appendNativeTtsStream(playbackId, audioBase64);
      }
      return;
    }

    if (parsed.type === 'native_tts_stream_end') {
      const playbackId = typeof parsed.payload?.playbackId === 'string' ? parsed.payload.playbackId : '';
      if (playbackId && currentTtsPlaybackRef.current?.playbackId === playbackId) {
        endNativeTtsStream(playbackId);
      }
      return;
    }

    if (parsed.type === 'native_audio_route_request') {
      if (__DEV__) {
        console.log('[Web→NativeAudioRoute] request');
      }
      const rawRequestId = parsed.payload?.requestId;
      const requestId = typeof rawRequestId === 'string' && rawRequestId.trim()
        ? rawRequestId.trim().slice(0, 128) : undefined;
      void nativeAudioRouteRelayRef.current?.handleRequest(requestId);
      return;
    }

    if (parsed.type === 'native_stt_agent_text') {
      const text = typeof parsed.payload?.text === 'string' ? parsed.payload.text : '';
      sendNativeSttAgentText(text, parsed.payload?.endOfSegment === true);
      return;
    }

    if (parsed.type === 'native_stt_set_aec') {
      const enabled = parsed.payload?.enabled === true;
      if (__DEV__) {
        console.log(`[Web→NativeSTT] setAec enabled=${enabled}`);
      }
      void setNativeSttAec(enabled);
      return;
    }

    if (parsed.type === 'native_stt_set_earphone_microphone') {
      void setNativeSttEarphoneMicrophone(parsed.payload?.enabled === true);
      return;
    }

    if (parsed.type === 'iap_get_products') {
      const requestId = typeof parsed.payload?.requestId === 'string' ? parsed.payload.requestId : undefined;
      void getNativeIapBridge().getProducts(sanitizeIapProductIds(parsed.payload?.productIds), requestId);
      return;
    }

    if (parsed.type === 'iap_purchase') {
      const [productId] = sanitizeIapProductIds([parsed.payload?.productId]);
      if (productId) void getNativeIapBridge().purchase(productId);
      return;
    }

    if (parsed.type === 'iap_finish') {
      const transactionId = typeof parsed.payload?.transactionId === 'string' ? parsed.payload.transactionId : '';
      if (transactionId) void getNativeIapBridge().finish(transactionId);
      return;
    }

    if (parsed.type === 'iap_restore') {
      void getNativeIapBridge().restore();
      return;
    }

    if (parsed.type === 'native_open_app_settings') {
      if (__DEV__) {
        console.log(`[Web→Native] open app settings reason=${parsed.payload?.reason ?? 'unspecified'}`);
      }
      void Linking.openSettings();
      return;
    }

    if (parsed.type === 'native_tts_stop') {
      const reason = typeof parsed.payload?.reason === 'string' && parsed.payload.reason.trim()
        ? parsed.payload.reason.trim()
        : 'unspecified';
      if (__DEV__) {
        console.log(`[Web→NativeTTS] stop reason=${reason}`);
      }
      currentTtsPlaybackRef.current = null;
      voiceHostRef.current?.setReadingAloud(false);
      void stopNativeTts();
      return;
    }

    if (parsed.type === 'native_auth_start') {
      if (__DEV__) {
        console.log(`[Web→NativeAuth] ${parsed.type}`, JSON.stringify(parsed.payload ?? {}).slice(0, 120));
      }
      void handleNativeAuthStart(parsed.payload);
    }
  }, [
    clearAuthDispatchRetryTimer,
    emitQaAudioInjectionToWeb,
    handleNativeMicPermissionRequest,
    emitTtsToWeb,
    handleDebugWebViewRemount,
    hideLastScreenSnapshot,
    resetWebRestoreState,
    settleStartupSplash,
    handleNativeAuthStart,
    getNativeContactsBridge,
    handleNativeLocationCheck,
    handleNativeLocationRequest,
    handleNativeQrSave,
    handleNativeImageSave,
    handleNativeFaceCheck,
    handleNativePhotoGalleryOpen,
    handleNativeStart,
    handleNativeStop,
    handleNativeStatusRequest,
    enqueueNativeSttCommand,
    flushPendingNativeSttMessagesToWeb,
    rememberCurrentWebUrl,
    stopShareInboxRedispatch,
    syncLastScreenSnapshotCapture,
    updateSafeAreaPalette,
  ]);

  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    let isMounted = true;
    const manager = (NativeModules as {
      StatusBarManager?: {
        HEIGHT?: number;
        getHeight?: (callback: (metrics: { height: number }) => void) => void;
      };
    }).StatusBarManager;

    if (!manager || typeof manager.getHeight !== 'function') return;

    manager.getHeight((metrics) => {
      if (!isMounted) return;
      setIosTopTapOverlayHeight(resolveIosTopTapOverlayHeight(metrics?.height));
    });
    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    const statusSub = addNativeSttListener('status', event => {
      if (__DEV__) console.log(`[NativeSTT] status: ${event.status}`);
      if (hasOlderNativeSttStatusSequence(
        event.eventSequence,
        nativeSttSnapshotRef.current.eventSequence,
      )) {
        if (__DEV__) {
          console.log(
            `[NativeSTT] ignored older status sequence=${event.eventSequence} `
              + `current=${nativeSttSnapshotRef.current.eventSequence}`,
          );
        }
        return;
      }
      const eventConversationId = event.conversationId?.trim() || '';
      const eventSessionId = event.sessionId?.trim() || '';
      const isStale = isStaleNativeSttSessionEvent({
        eventConversationId,
        eventSessionId,
        activeConversationId: nativeSttConversationIdRef.current,
        activeSessionId: nativeSttSessionIdRef.current,
        requestedConversationId: nativeSttRequestedConversationIdRef.current,
        requestedSessionId: nativeSttRequestedSessionIdRef.current,
        retiredSessionIds: retiredNativeSttSessionIdsRef.current,
      });
      if (isStale) {
        if (__DEV__) {
          console.log(
            `[NativeSTT] ignored stale status=${event.status} conversation=${eventConversationId || 'unknown'} `
              + `session=${eventSessionId || 'unknown'}`,
          );
        }
        return;
      }
      if (nativeStatusRef.current === 'stopping' && isLiveNativeSttStatus(event.status)) return;
      if (event.conversationId) {
        nativeSttConversationIdRef.current = event.conversationId;
      }
      if (event.sessionId) {
        nativeSttSessionIdRef.current = event.sessionId;
      }
      nativeStatusRef.current = event.status;
      emitToWeb({
        type: 'status',
        status: event.status,
        ...(event.conversationId ? { conversationId: event.conversationId } : {}),
        ...(event.sessionId ? { sessionId: event.sessionId } : {}),
        ...(typeof event.running === 'boolean' ? { running: event.running } : {}),
        ...(typeof event.serverReady === 'boolean' ? { serverReady: event.serverReady } : {}),
        ...(typeof event.stopping === 'boolean' ? { stopping: event.stopping } : {}),
        ...(typeof event.eventSequence === 'number' ? { eventSequence: event.eventSequence } : {}),
      });
      if (isTerminalNativeSttStatus(event.status)) {
        nativeSttConversationIdRef.current = null;
        rememberRetiredNativeSttSession(retiredNativeSttSessionIdsRef.current, eventSessionId);
        nativeSttSessionIdRef.current = null;
        if (!eventSessionId
          || !nativeSttRequestedSessionIdRef.current
          || eventSessionId === nativeSttRequestedSessionIdRef.current) {
          nativeSttRequestedConversationIdRef.current = null;
          nativeSttRequestedSessionIdRef.current = null;
        }
      }
    });

    const messageSub = addNativeSttListener('message', event => {
      const eventConversationId = event.conversationId?.trim() || '';
      const eventSessionId = event.sessionId?.trim() || '';
      if (isStaleNativeSttSessionEvent({
        eventConversationId,
        eventSessionId,
        activeConversationId: nativeSttConversationIdRef.current,
        activeSessionId: nativeSttSessionIdRef.current,
        requestedConversationId: nativeSttRequestedConversationIdRef.current,
        requestedSessionId: nativeSttRequestedSessionIdRef.current,
        retiredSessionIds: retiredNativeSttSessionIdsRef.current,
      })) {
        return;
      }
      if (event.conversationId) {
        nativeSttConversationIdRef.current = event.conversationId;
      }
      if (event.sessionId) {
        nativeSttSessionIdRef.current = event.sessionId;
      }
      if (nativeStatusRef.current !== 'stopping' && isNativeSttServerReadyMessage(event.raw)) {
        nativeStatusRef.current = 'ready';
      }
      if (nativeStatusRef.current) {
        emitToWeb({
          type: 'status',
          status: nativeStatusRef.current,
          ...(event.conversationId ? { conversationId: event.conversationId } : {}),
          ...(event.sessionId ? { sessionId: event.sessionId } : {}),
        });
      }
      emitToWeb({
        type: 'message',
        raw: event.raw,
        ...(event.conversationId ? { conversationId: event.conversationId } : {}),
        ...(event.sessionId ? { sessionId: event.sessionId } : {}),
      });
    });

    const errorSub = addNativeSttListener('error', event => {
      if (__DEV__) console.log(`[NativeSTT] error: ${event.message}`);
      const eventConversationId = event.conversationId?.trim() || '';
      const eventSessionId = event.sessionId?.trim() || '';
      if (isStaleNativeSttSessionEvent({
        eventConversationId,
        eventSessionId,
        activeConversationId: nativeSttConversationIdRef.current,
        activeSessionId: nativeSttSessionIdRef.current,
        requestedConversationId: nativeSttRequestedConversationIdRef.current,
        requestedSessionId: nativeSttRequestedSessionIdRef.current,
        retiredSessionIds: retiredNativeSttSessionIdsRef.current,
      })) {
        return;
      }
      if (event.conversationId) {
        nativeSttConversationIdRef.current = event.conversationId;
      }
      if (event.sessionId) {
        nativeSttSessionIdRef.current = event.sessionId;
      }
      const code = typeof event.code === 'string' && event.code.trim()
        ? event.code.trim()
        : resolveNativeSttErrorCode(event.message);
      nativeStatusRef.current = code === 'mic_permission' ? 'idle' : 'error';
      emitToWeb({
        type: 'status',
        status: nativeStatusRef.current,
        ...(event.conversationId ? { conversationId: event.conversationId } : {}),
        ...(event.sessionId ? { sessionId: event.sessionId } : {}),
      });
      if (code === 'mic_permission') {
        emitToWeb({
          type: 'permission',
          permission: 'denied',
          platform: Platform.OS,
        });
      }
      emitToWeb({
        type: 'error',
        message: event.message,
        ...(code ? { code } : {}),
        platform: Platform.OS,
        ...(event.conversationId ? { conversationId: event.conversationId } : {}),
        ...(event.sessionId ? { sessionId: event.sessionId } : {}),
      });
    });

    const closeSub = addNativeSttListener('close', event => {
      if (__DEV__) console.log(`[NativeSTT] close: ${event.reason}`);
      const eventConversationId = event.conversationId?.trim() || '';
      const eventSessionId = event.sessionId?.trim() || '';
      if (isStaleNativeSttSessionEvent({
        eventConversationId,
        eventSessionId,
        activeConversationId: nativeSttConversationIdRef.current,
        activeSessionId: nativeSttSessionIdRef.current,
        requestedConversationId: nativeSttRequestedConversationIdRef.current,
        requestedSessionId: nativeSttRequestedSessionIdRef.current,
        retiredSessionIds: retiredNativeSttSessionIdsRef.current,
      })) {
        return;
      }
      if (event.conversationId) {
        nativeSttConversationIdRef.current = event.conversationId;
      }
      if (event.sessionId) {
        nativeSttSessionIdRef.current = event.sessionId;
      }
      nativeStatusRef.current = 'closed';
      emitToWeb({
        type: 'status',
        status: 'closed',
        ...(event.conversationId ? { conversationId: event.conversationId } : {}),
        ...(event.sessionId ? { sessionId: event.sessionId } : {}),
      });
      emitToWeb({
        type: 'close',
        reason: event.reason,
        ...(event.conversationId ? { conversationId: event.conversationId } : {}),
        ...(event.sessionId ? { sessionId: event.sessionId } : {}),
      });
      nativeSttConversationIdRef.current = null;
      rememberRetiredNativeSttSession(retiredNativeSttSessionIdsRef.current, eventSessionId);
      nativeSttSessionIdRef.current = null;
    });

    return () => {
      statusSub.remove();
      messageSub.remove();
      errorSub.remove();
      closeSub.remove();
    };
  }, [emitToWeb]);

  useEffect(() => {
    if (Platform.OS !== 'ios') return;

    const pipSub = addNativePipListener((event) => {
      if (__DEV__) {
        console.log(`[NativePiP] ${event.type}`);
      }
      emitNativePipToWeb(event);
    });

    return () => {
      pipSub.remove();
    };
  }, [emitNativePipToWeb]);

  useEffect(() => {
    const finishedSub = addNativeTtsListener('ttsPlaybackFinished', (event) => {
      const { utteranceId, playbackId } = resolveCurrentTtsIdentity(event);
      if (__DEV__) {
        console.log(`[NativeTTS] finished utteranceId=${utteranceId} playbackId=${playbackId} success=${event.success}`);
      }
      emitTtsToWeb({ type: 'tts_ended', utteranceId: utteranceId || '', playbackId: playbackId || '' });
    });

    const stoppedSub = addNativeTtsListener('ttsPlaybackStopped', (event) => {
      const identity = resolveCurrentTtsIdentity(event);
      if (__DEV__ && event.reason) {
        console.log(`[NativeTTS] stopped playbackId=${identity.playbackId} reason=${event.reason}`);
      }
      // `reason: 'earphones_disconnected'` comes from the iOS earphone guard (contract A.5).
      emitTtsToWeb(buildNativeTtsStoppedEvent(identity, event.reason));
    });

    const errorSub = addNativeTtsListener('ttsError', (event) => {
      const { utteranceId, playbackId } = resolveCurrentTtsIdentity(event);
      if (__DEV__) {
        console.log(`[NativeTTS] error playbackId=${playbackId}: ${event.message}`);
      }
      emitTtsToWeb({ type: 'tts_error', utteranceId: utteranceId || '', playbackId: playbackId || '', message: event.message });
    });

    return () => {
      finishedSub.remove();
      stoppedSub.remove();
      errorSub.remove();
    };
  }, [emitTtsToWeb, resolveCurrentTtsIdentity]);

  // Earphone mode (contract A.2): relay NativeAudioRouteModule readings to the
  // page. Subscribe first, then read the initial route (native events are only
  // sent while JS listens, so the initial state must be read explicitly).
  useEffect(() => {
    const platform = resolveNativeAudioRoutePlatform(Platform.OS);
    if (!nativeAudioRouteAvailable || !platform) return;

    const relay = createNativeAudioRouteRelay({
      platform,
      readRoute: getNativeAudioRoute,
      deliver: (detail) => {
        const webView = webViewRef.current;
        if (!isPageReadyRef.current || !webView) return false;
        if (__DEV__) {
          console.log(`[NativeAudioRoute→Web] ${JSON.stringify(detail).slice(0, 160)}`);
        }
        webView.injectJavaScript(buildNativeAudioRouteScript(detail));
        return true;
      },
    });
    nativeAudioRouteRelayRef.current = relay;
    const subscription = addNativeAudioRouteListener((snapshot) => {
      relay.handleSnapshot(snapshot);
    });
    void relay.syncInitial();

    return () => {
      subscription.remove();
      relay.dispose();
      if (nativeAudioRouteRelayRef.current === relay) {
        nativeAudioRouteRelayRef.current = null;
      }
    };
  }, [nativeAudioRouteAvailable]);

  useEffect(() => {
    emitBannerLayoutToWeb();
  }, [emitBannerLayoutToWeb]);

  const handleLoadStart = useCallback((event?: { nativeEvent?: { url?: string } }) => {
    isPageReadyRef.current = false;
    // Not a new attempt: on Android onLoadStart only arrives once a navigation
    // commits, which for an HTTP error page is AFTER onHttpError. It only
    // confirms that the previous onLoadEnd was not followed by an error.
    loadAttemptTracker.loadStarted();
    // A fresh navigation starting means whatever page the last onLoadEnd
    // just settled on is about to be replaced — cancel any flush that was
    // waiting out its quiet period against that soon-to-be-gone page so it
    // reschedules against the page this navigation actually lands on.
    cancelPendingProfileLinkFlush();
    cancelPendingConversationShareFlush();
    if (!initialLoadSettledRef.current) {
      // A new document is coming; wait for its own load end.
      clearStartupSplashAfterLoadTimer();
      setStartupSplashVisible(true);
    }
    const nextUrl = event?.nativeEvent?.url || webUrl;
    rememberCurrentWebUrl(nextUrl);
    setCurrentWebPathname(parseWebPathname(nextUrl));
    updateSafeAreaPalette(nextUrl);
  }, [cancelPendingConversationShareFlush, cancelPendingProfileLinkFlush, clearStartupSplashAfterLoadTimer, loadAttemptTracker, rememberCurrentWebUrl, updateSafeAreaPalette, webUrl]);

  const replayNativeSttStatusToWeb = useCallback((nextUrl: string) => {
    const roomPayload = resolveConversationRestorePayloadFromUrl(nextUrl);
    if (!roomPayload) {
      // A list page must not receive a live status scoped to whichever room
      // happened to own the process-wide native singleton previously.
      return;
    }

    const roomConversationId = roomPayload.conversationId;
    const snapshot = nativeSttSnapshotRef.current;
    // The snapshot is the latest native acknowledgement. The refs may still
    // describe the WebView's previous room after a reload, so using them first
    // can replay a stale idle/live state into the newly mounted room.
    const activeConversationId = snapshot.conversationId || nativeSttConversationIdRef.current || '';
    const activeSessionId = snapshot.sessionId || nativeSttSessionIdRef.current || '';
    const activeStatus = resolveNativeSttStatusFromSnapshot(snapshot);
    const sameRoomHasLiveSession = activeConversationId === roomConversationId
      && (isLiveNativeSttStatus(activeStatus) || activeStatus === 'stopping');

    if (sameRoomHasLiveSession) {
      emitToWeb({
        type: 'status',
        status: activeStatus,
        conversationId: roomConversationId,
        ...(activeSessionId ? { sessionId: activeSessionId } : {}),
        ...(typeof snapshot.running === 'boolean' ? { running: snapshot.running } : {}),
        ...(typeof snapshot.serverReady === 'boolean' ? { serverReady: snapshot.serverReady } : {}),
        ...(typeof snapshot.stopping === 'boolean' ? { stopping: snapshot.stopping } : {}),
        ...(typeof snapshot.eventSequence === 'number' ? { eventSequence: snapshot.eventSequence } : {}),
        replay: true,
      });
      return;
    }

    // Reset only this WebView room's cached UI state. The RN/native snapshot
    // is deliberately left untouched because another room may still own the
    // native singleton and must be recovered explicitly on the next start.
    emitToWeb({
      type: 'status',
      status: 'idle',
      conversationId: roomConversationId,
      running: false,
      serverReady: false,
      stopping: false,
      ...(typeof snapshot.eventSequence === 'number' ? { eventSequence: snapshot.eventSequence } : {}),
      replay: true,
    });
  }, [emitToWeb]);

  const handleLoadEnd = useCallback((event?: { nativeEvent?: { url?: string } }) => {
    // react-native-webview still delivers onLoadEnd for a failed load: on iOS
    // right after onError/onHttpError; on Android once more right after
    // onError, and after an HTTP error page has committed. Once this attempt
    // has failed, treating it as a loaded page would mark the error page
    // ready, flush queued native events into it, and hide the startup splash.
    if (loadAttemptTracker.hasFailed()) return;
    isPageReadyRef.current = true;
    if (!initialLoadSettledRef.current) {
      // Keep the splash until the web reports its first screen is drawn.
      startStartupSplashAfterLoadTimer();
    }
    // onLoadEnd is NOT proof of success: on Android it fires BEFORE onError
    // for a failed load. The tracker only commits success (clearing the
    // overlay) once a short settle window passes, or the next load event
    // arrives, with no error for this attempt.
    loadAttemptTracker.loadFinished();
    redeliverPendingShareInboxToWeb();
    const nextUrl = event?.nativeEvent?.url || webUrl;
    rememberCurrentWebUrl(nextUrl);
    setCurrentWebPathname(parseWebPathname(nextUrl));
    updateSafeAreaPalette(nextUrl);
    replayNativeSttStatusToWeb(nextUrl);
    replayNativePipToWeb();
    flushPendingNativeSttMessagesToWeb();
    flushPendingQrScannerEventsToWeb();
    flushPendingNativeLocationEventsToWeb();
    flushPendingNativePushRegistrationsToWeb();
    flushPendingProfileLinkToWeb();
    if (pendingPushTapPathRef.current) {
      schedulePendingPushTapFlush(true);
    }
    flushPendingConversationShareToWeb();
    flushPendingInviteToWeb();
    emitToWeb(buildNativeShellCapabilities({
      audioRoute: nativeAudioRouteAvailable,
      deviceAudioCapture: nativeDeviceAudioCaptureAvailable,
      nativeTts: isNativeTtsAvailable(),
      ttsStream: isNativeTtsStreamAvailable(),
      contacts: isNativeContactsAvailable(),
      faceCheck: typeof (NativeModules as { NativeQrImageModule?: NativeQrImageModule }).NativeQrImageModule?.detectFaces === 'function',
      // iOS only: on Android the broad photo permission it needs is barred by Google Play's
      // policy for an app like this one, so Android keeps the system photo picker.
      photoGallery: Platform.OS === 'ios',
      earphoneMicrophoneChoice: nativeEarphoneMicrophoneChoiceAvailable,
      micPermissionRequest: isNativeMicPermissionRequestAvailable(),
      deviceId: NATIVE_RUNTIME_CONFIG.deviceId,
      deviceKind: NATIVE_RUNTIME_CONFIG.deviceKind,
    }));
    // Earphone mode (contract A.2a): the latest route follows the capabilities
    // message on every load end.
    nativeAudioRouteRelayRef.current?.replayLatest();
    void emitCurrentMicPermissionToWeb();
    emitBannerLayoutToWeb();
    emitAppUpdateToWeb();
    flushPendingAuthToWeb();
    flushPendingRecommendPrompt();

    // A restored iOS room can cold-start with no prior WebView history entry,
    // which makes WKWebView ignore the native edge-swipe back gesture. Seed a
    // list entry before the room entry so the gesture has a valid destination.
    if (Platform.OS === 'ios' && classifyConversationWebUrl(nextUrl) === 'room') {
      webViewRef.current?.injectJavaScript(`
        (function () {
          try {
            if (window[${JSON.stringify(IOS_CONVERSATION_ROOM_HISTORY_SEEDED_FLAG)}]) return true;
            if (window.history.length > 1) return true;
            var currentHref = window.location.href;
            var listUrl = currentHref;
            try {
              var parsed = new URL(currentHref);
              parsed.searchParams.delete('conversation');
              listUrl = parsed.toString();
            } catch (urlError) {
              listUrl = currentHref.replace(/[?&]conversation=[^&]*/g, '').replace(/[?&]$/, '');
            }
            var conversationId = '';
            try {
              conversationId = new URL(currentHref).searchParams.get('conversation') || '';
            } catch (urlError) {
              conversationId = '';
            }
            var buildConversationRouteState = function (routeConversationId, sourceState) {
              var nextState = sourceState && typeof sourceState === 'object' && !Array.isArray(sourceState)
                ? Object.assign({}, sourceState)
                : {};
              delete nextState.conversationId;
              nextState[${JSON.stringify(CONVERSATION_HISTORY_ROUTE_STATE_KEY)}] = routeConversationId || null;
              if (routeConversationId) {
                nextState.conversationId = routeConversationId;
              }
              return nextState;
            };
            window.history.replaceState(
              buildConversationRouteState(null, window.history.state),
              '',
              listUrl,
            );
            window.history.pushState(
              buildConversationRouteState(conversationId, window.history.state),
              '',
              currentHref,
            );
            window[${JSON.stringify(IOS_CONVERSATION_ROOM_HISTORY_SEEDED_FLAG)}] = true;
          } catch (e) {
            // Ignore errors in history seed injection.
          }
          return true;
        })();
        true;
      `);
    }

  }, [emitAppUpdateToWeb, emitBannerLayoutToWeb, emitCurrentMicPermissionToWeb, emitToWeb, flushPendingAuthToWeb, flushPendingConversationShareToWeb, flushPendingInviteToWeb, flushPendingNativeLocationEventsToWeb, flushPendingNativePushRegistrationsToWeb, flushPendingNativeSttMessagesToWeb, flushPendingProfileLinkToWeb, flushPendingQrScannerEventsToWeb, flushPendingRecommendPrompt, loadAttemptTracker, nativeAudioRouteAvailable, nativeDeviceAudioCaptureAvailable, nativeEarphoneMicrophoneChoiceAvailable, redeliverPendingShareInboxToWeb, rememberCurrentWebUrl, replayNativePipToWeb, replayNativeSttStatusToWeb, startStartupSplashAfterLoadTimer, updateSafeAreaPalette, webUrl, schedulePendingPushTapFlush]);

  const handleLoadError = useCallback((event: WebViewLoadErrorEvent) => {
    // Record the failure before anything else: react-native-webview calls
    // onLoadEnd right after this handler,
    // and that call must not be mistaken for a successful load. On Android
    // the premature onLoadEnd that preceded this error also marked the page
    // ready; nothing usable is loaded, so take that back.
    loadAttemptTracker.loadFailed();
    isPageReadyRef.current = false;
    const isOffline = isOfflineWebViewLoadError(event.nativeEvent);
    if (!initialLoadSettledRef.current) {
      initialLoadSettledRef.current = true;
      setStartupSplashVisible(false);
    }
    const description = event.nativeEvent.description || 'webview_load_failed';
    setIsRetryingLoad(false);
    setIsOfflineLoadError(isOffline);
    setLoadError(formatWebViewLoadError(description, webUrl));
  }, [loadAttemptTracker, webUrl]);

  const handleHttpError = useCallback((event: WebViewHttpStatusEvent) => {
    const statusCode = event.nativeEvent.statusCode;
    // Both native sides only report the main document here (Android
    // request.isForMainFrame(), iOS navigationResponse.forMainFrame), never a
    // sub-resource, so any 4xx/5xx is a failed page load — including a later
    // navigation on Android, whose onLoadStart only arrives after this.
    if (!isWebViewPageLoadFailureHttpStatus(statusCode)) return;
    // The bad response still "finishes loading" afterwards (onLoadEnd), so
    // record the failure first so that onLoadEnd is not mistaken for a
    // successful load.
    loadAttemptTracker.loadFailed();
    isPageReadyRef.current = false;

    if (!initialLoadSettledRef.current) {
      initialLoadSettledRef.current = true;
      setStartupSplashVisible(false);
    }
    // The host (or something intercepting the request — a captive portal, a
    // stale DNS entry right after reconnecting, Railway's own outage page,
    // etc.) responded, just not with our page. WebView treats any completed
    // response as a successful load, so without this that raw response would
    // render inside the app untouched. Cover it with the same friendly
    // overlay as a true connection failure.
    setIsRetryingLoad(false);
    setIsOfflineLoadError(false);
    setLoadError(`http_${statusCode}`);
  }, [loadAttemptTracker]);

  // The WebView's underlying render process can be killed by the OS (mostly
  // under memory pressure) without going through onError/onHttpError at all
  // — left unhandled, the screen just freezes on whatever was last on
  // screen. Cover it with the same overlay as any other load failure; the
  // retry button already remounts the WebView from scratch.
  const handleRenderProcessGone = useCallback(() => {
    isPageReadyRef.current = false;
    if (!initialLoadSettledRef.current) {
      initialLoadSettledRef.current = true;
      setStartupSplashVisible(false);
    }
    loadAttemptTracker.loadFailed();
    setIsRetryingLoad(false);
    setIsOfflineLoadError(false);
    setLoadError('webview_render_process_gone');
  }, [loadAttemptTracker]);

  const handleContentProcessDidTerminate = useCallback(() => {
    isPageReadyRef.current = false;
    if (!initialLoadSettledRef.current) {
      initialLoadSettledRef.current = true;
      setStartupSplashVisible(false);
    }
    loadAttemptTracker.loadFailed();
    setIsRetryingLoad(false);
    setIsOfflineLoadError(false);
    setLoadError('webview_content_process_terminated');
  }, [loadAttemptTracker]);

  const handleNavigationStateChange = useCallback((navigationState: { url: string; canGoBack?: boolean }) => {
    rememberCurrentWebUrl(navigationState.url);
    syncLastScreenSnapshotCapture();
    setCurrentWebPathname(parseWebPathname(navigationState.url));
    prepareBannerZoneTransition(navigationState.url);
    updateSafeAreaPalette(navigationState.url);
  }, [prepareBannerZoneTransition, rememberCurrentWebUrl, syncLastScreenSnapshotCapture, updateSafeAreaPalette]);

  useEffect(() => {
    if (versionGate.status === 'force_update' && !initialLoadSettledRef.current) {
      initialLoadSettledRef.current = true;
      setStartupSplashVisible(false);
    }
  }, [versionGate.status]);

  useEffect(() => {
    if (!shouldUseAggressiveWebViewCacheBypass || !webViewRef.current) {
      return;
    }

    webViewRef.current.clearCache(true);
  }, [shouldUseAggressiveWebViewCacheBypass, webViewMountToken]);

  return (
    <View style={[styles.root, { backgroundColor: safeAreaPalette.webViewColor }]}>
      {shouldRenderTopSafeAreaFill ? (
        <View
          pointerEvents="none"
          style={[
            styles.safeAreaTopFill,
            {
              height: iosTopSafeAreaHeight,
              backgroundColor: safeAreaPalette.topColor,
            },
          ]}
        />
      ) : null}
      <StatusBar barStyle={safeAreaPalette.statusBarStyle} />
      {/* iOS top-tap fallback is handled in web UI to avoid native overlay
          intercepting touches on WebView content. */}
      <View style={[styles.webViewContainer, { backgroundColor: safeAreaPalette.webViewColor }]}>
        {versionGate.status !== 'force_update' ? (
          <WebView
            key={`webview:${webViewMountToken}`}
            ref={webViewRef}
            source={webViewSource}
            originWhitelist={['*']}
            userAgent={Platform.OS === 'ios' ? IOS_SAFE_BROWSER_USER_AGENT : undefined}
            javaScriptEnabled
            domStorageEnabled
            cacheEnabled={!shouldUseAggressiveWebViewCacheBypass}
            cacheMode={Platform.OS === 'android' && shouldUseAggressiveWebViewCacheBypass ? 'LOAD_NO_CACHE' : 'LOAD_DEFAULT'}
            allowsInlineMediaPlayback
            mediaPlaybackRequiresUserAction={false}
            // The selfie check opens the front camera from the page; the app's own
            // camera permission is still asked by the system the first time.
            mediaCapturePermissionGrantType="grantIfSameHostElsePrompt"
            keyboardDisplayRequiresUserAction={false}
            setSupportMultipleWindows={false}
            scrollEnabled={Platform.OS !== 'ios' || !shouldDisableIosScroll}
            bounces={Platform.OS !== 'ios' || !shouldDisableIosScroll}
            hideKeyboardAccessoryView={shouldHideIosKeyboardAccessory}
            webviewDebuggingEnabled={shouldEnableNativeWebViewDebugging({
              isDebugBuild: __DEV__,
              isQaBridgeEnabled: RUNTIME_QA_BRIDGE_ENABLED,
            })}
            automaticallyAdjustContentInsets={false}
            contentInsetAdjustmentBehavior="never"
            injectedJavaScriptBeforeContentLoaded={nativeQaBridgeBootstrapScript}
            allowsBackForwardNavigationGestures={!isEdgeSwipeSuppressedByWeb && shouldEnableIosWebViewBackForwardNavigation({
              isIosPlatform: Platform.OS === 'ios',
              canGoBack: canWebViewGoBack,
              canGoForward: canWebViewGoForward,
              // Use the live WebView URL tracked via onNavigationStateChange/onMessage,
              // not the static source webUrl; after in-page SPA navigation the
              // source URL no longer reflects the current room/list state.
              currentUrl: lastWebViewUrlRef.current || webUrl,
            })}
            injectedJavaScript={WEBVIEW_NAVIGATION_BRIDGE_SCRIPT}
            onMessage={handleWebMessage}
            onShouldStartLoadWithRequest={handleShouldStartLoadWithRequest}
            onLoadStart={handleLoadStart}
            onLoadEnd={handleLoadEnd}
            onError={handleLoadError}
            onHttpError={handleHttpError}
            onRenderProcessGone={handleRenderProcessGone}
            onContentProcessDidTerminate={handleContentProcessDidTerminate}
            onNavigationStateChange={handleNavigationStateChange}
            style={[styles.webView, { backgroundColor: safeAreaPalette.webViewColor }]}
          />
        ) : (
          <View style={[styles.webView, { backgroundColor: safeAreaPalette.webViewColor }]} />
        )}
        {versionGate.status !== 'force_update' ? (
          <VoiceRoomHost
            ref={voiceHostRef}
            config={voiceConfig}
            localUserId=""
            emitToWeb={emitVoiceEventToWeb}
          />
        ) : null}
        {versionGate.status === 'force_update' ? (
          <View style={styles.versionOverlay}>
            <Text style={styles.versionTitle}>{versionGate.title}</Text>
            <Text style={styles.versionDescription}>{versionGate.message}</Text>
            {versionGate.latestVersion ? (
              <Text style={styles.versionMeta}>
                {versionGate.clientVersion || versionPolicyFallback.unknownVersionLabel} → {versionGate.latestVersion}
              </Text>
            ) : null}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={versionPolicyFallback.updateNowA11y}
              onPress={handleForceUpdatePress}
              style={({ pressed }) => [
                styles.updateButton,
                pressed ? styles.updateButtonPressed : null,
              ]}
            >
              <Text style={styles.updateButtonText}>{versionGate.updateButtonLabel}</Text>
            </Pressable>
          </View>
        ) : null}
        {versionGate.status !== 'force_update' && configError ? (
          <View style={styles.errorOverlay}>
            <Text style={styles.errorTitle}>{versionPolicyFallback.webViewLoadFailedTitle}</Text>
            <Text style={styles.errorDescription}>{configError}</Text>
          </View>
        ) : null}
        {versionGate.status !== 'force_update' && !configError && (loadError || isRetryingLoad) ? (
          <View style={styles.loadErrorOverlay}>
            {isRetryingLoad ? (
              <>
                <ActivityIndicator size="large" color="#f59e0b" style={styles.retryingIndicator} />
                <Text style={styles.loadErrorMessage}>{versionPolicyFallback.retryingMessage}</Text>
              </>
            ) : (
              <>
                <Text style={styles.loadErrorTitle}>
                  {isOfflineLoadError ? versionPolicyFallback.offlineTitle : versionPolicyFallback.genericErrorTitle}
                </Text>
                <Text style={styles.loadErrorMessage}>
                  {isOfflineLoadError
                    ? versionPolicyFallback.offlineMessage
                    : versionPolicyFallback.genericErrorMessage}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={versionPolicyFallback.retryButtonLabel}
                  onPress={handleRetryLoad}
                  style={({ pressed }) => [
                    styles.retryButton,
                    pressed ? styles.retryButtonPressed : null,
                  ]}
                >
                  <Text style={styles.retryButtonText}>{versionPolicyFallback.retryButtonLabel}</Text>
                </Pressable>
              </>
            )}
          </View>
        ) : null}
      </View>
      {shouldRenderTopSafeAreaOverlay ? (
        <View
          pointerEvents="none"
          style={[
            styles.safeAreaTopOverlay,
            {
              height: iosTopSafeAreaHeight,
              backgroundColor: safeAreaPalette.topOverlayColor,
            },
          ]}
        />
      ) : null}
      {shouldRenderBottomSafeAreaFill ? (
        <View
          pointerEvents="none"
          style={[
            styles.safeAreaBottomFill,
            {
              height: safeAreaInsets.bottom,
              backgroundColor: safeAreaPalette.bottomColor,
            },
          ]}
        />
      ) : null}
      {startupSplashVisible ? (
        <View style={styles.startupSplashOverlay}>
          <Image
            alt=""
            source={STARTUP_SPLASH_LOGO}
            resizeMode="contain"
            fadeDuration={0}
            style={styles.startupSplashLogo}
          />
          {startupSplashMessage ? (
            <View style={styles.startupSplashMessageBox}>
              <Text style={styles.startupSplashMessage}>{startupSplashMessage.text}</Text>
              {startupSplashMessage.source ? (
                <Text style={styles.startupSplashSource}>— {startupSplashMessage.source}</Text>
              ) : null}
            </View>
          ) : null}
        </View>
      ) : null}
      {lastScreenSnapshotVisible && !startupSplashVisible ? (
        <Animated.View style={[styles.startupSplashOverlay, { opacity: lastScreenSnapshotOpacity }]}>
          <Image
            alt=""
            source={STARTUP_SPLASH_LOGO}
            resizeMode="contain"
            fadeDuration={0}
            style={styles.startupSplashLogo}
          />
          {startupSplashMessage ? (
            <View style={styles.startupSplashMessageBox}>
              <Text style={styles.startupSplashMessage}>{startupSplashMessage.text}</Text>
              {startupSplashMessage.source ? (
                <Text style={styles.startupSplashSource}>— {startupSplashMessage.source}</Text>
              ) : null}
            </View>
          ) : null}
        </Animated.View>
      ) : null}
      {canRenderNativeBanner && !isAppBackgrounded ? (
        <>
          <NativeAdBanner
            adModule={nativeAdModule}
            position="top"
            unitId={nativeBannerUnitId}
            heightPx={nativeBannerHeightPx}
            frameWidthPx={nativeBannerFrameWidthPx}
            topOffsetPx={nativeConversationListBannerTopOffsetPx}
            bottomOffsetPx={nativeConversationBannerBottomOffsetPx}
            ready={nativeAdsReady}
            reloadToken={nativeBannerReloadToken}
            hidden={shouldHideNativeBanners || activeBannerZone !== 'list'}
          />
          <NativeAdBanner
            adModule={nativeAdModule}
            position={nativeBannerPosition}
            unitId={nativeBannerUnitId}
            heightPx={nativeBannerHeightPx}
            frameWidthPx={nativeBannerFrameWidthPx}
            topOffsetPx={nativeConversationBannerTopOffsetPx}
            bottomOffsetPx={nativeConversationBannerBottomOffsetPx}
            ready={nativeAdsReady}
            reloadToken={nativeBannerReloadToken}
            hidden={shouldHideNativeBanners || activeBannerZone !== 'conversation' || isNativeMenuOverlayOpen}
          />
        </>
      ) : null}
      {qrScannerRequest ? (
        <NativeQrScanner
          requestConfig={qrScannerRequest}
          onClose={handleNativeQrClose}
          onRead={handleNativeQrRead}
        />
      ) : null}
      <PhotoGalleryModal request={photoGalleryRequest} onAnswer={handlePhotoGalleryAnswer} />
    </View>
  );
}

function App(): React.JSX.Element {
  return (
    <SafeAreaProvider>
      <AppInner />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#ffffff',
  },
  safeAreaTopFill: {
    width: '100%',
  },
  safeAreaTopOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 10,
  },
  safeAreaBottomFill: {
    width: '100%',
  },
  webViewContainer: {
    flex: 1,
  },
  iosTopTapOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 20,
    backgroundColor: 'transparent',
  },
  webView: {
    flex: 1,
    backgroundColor: '#ffffff',
  },
  startupSplashOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: STARTUP_SPLASH_BACKGROUND,
    zIndex: 30,
  },
  startupSplashLogo: {
    width: 180,
    height: 180,
  },
  startupSplashMessageBox: {
    position: 'absolute',
    left: 32,
    right: 32,
    top: '50%',
    marginTop: 112,
    alignItems: 'center',
  },
  startupSplashMessage: {
    textAlign: 'center',
    fontSize: 15,
    lineHeight: 21,
    fontWeight: '600',
    color: '#2D2A1E',
  },
  startupSplashSource: {
    marginTop: 6,
    textAlign: 'center',
    fontSize: 12,
    color: 'rgba(45, 42, 30, 0.7)',
  },
  errorOverlay: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 16,
    backgroundColor: 'rgba(17, 24, 39, 0.9)',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 4,
  },
  errorTitle: {
    color: '#f9fafb',
    fontSize: 13,
    fontWeight: '700',
  },
  errorDescription: {
    color: '#d1d5db',
    fontSize: 12,
    lineHeight: 16,
  },
  loadErrorOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    backgroundColor: '#ffffff',
  },
  loadErrorTitle: {
    color: '#111827',
    fontSize: 18,
    fontWeight: '700',
    textAlign: 'center',
  },
  retryingIndicator: {
    marginBottom: 12,
  },
  loadErrorMessage: {
    color: '#6b7280',
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    marginTop: 6,
    marginBottom: 20,
  },
  retryButton: {
    backgroundColor: '#f59e0b',
    borderRadius: 10,
    paddingHorizontal: 20,
    paddingVertical: 10,
  },
  retryButtonPressed: {
    opacity: 0.85,
  },
  retryButtonText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '700',
  },
  versionOverlay: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 16,
    backgroundColor: 'rgba(17, 24, 39, 0.94)',
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 8,
  },
  versionTitle: {
    color: '#f9fafb',
    fontSize: 16,
    fontWeight: '700',
  },
  versionDescription: {
    color: '#d1d5db',
    fontSize: 13,
    lineHeight: 18,
  },
  versionMeta: {
    color: '#9ca3af',
    fontSize: 12,
    lineHeight: 16,
  },
  updateButton: {
    alignSelf: 'flex-start',
    backgroundColor: '#2563eb',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  updateButtonPressed: {
    opacity: 0.85,
  },
  updateButtonText: {
    color: '#f9fafb',
    fontSize: 13,
    fontWeight: '700',
  },
  nativeBannerContainer: {
    position: 'absolute',
    left: 0,
    right: 0,
    zIndex: 25,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nativeBannerSlot: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  nativeBannerDebugPlaceholder: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(17, 24, 39, 0.08)',
    borderColor: 'rgba(245, 158, 11, 0.7)',
    borderWidth: 1,
    borderStyle: 'dashed',
    paddingHorizontal: 12,
  },
  nativeBannerFallbackSurface: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#ffffff',
    borderColor: '#e5e7eb',
    borderWidth: 1,
  },
  nativeBannerFallbackBadge: {
    minWidth: 36,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: '#f3f4f6',
    borderColor: '#d1d5db',
    borderWidth: 1,
  },
  nativeBannerFallbackBadgeText: {
    color: '#6b7280',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1,
    textAlign: 'center',
  },
  nativeBannerDebugTitle: {
    color: '#111827',
    fontSize: 12,
    fontWeight: '700',
  },
  nativeBannerDebugBody: {
    marginTop: 2,
    color: '#374151',
    fontSize: 11,
    textAlign: 'center',
  },
});

export default App;
