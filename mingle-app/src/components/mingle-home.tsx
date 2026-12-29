"use client";

import { LoadingMessage } from "@/components/loading-message";
import { resolveLastUsedSignInCopy } from "@/i18n/last-sign-in-method-copy";
import { resolveBrandTagline } from "@/i18n/loading-messages";
import {
  markPendingSignInMethod,
  readLastSignInMethod,
  saveLastSignInMethod,
  type SignInMethod,
} from "@/lib/last-sign-in-method";
import { resolveEmailSignInFailedCopy } from "@/i18n/email-sign-in-failed-copy";
import { resolveSignInFailedCopy } from "@/i18n/sign-in-failed-copy";
import { ArrowLeft, Check, Loader2, Mail, Smartphone, X } from "lucide-react";
import {
  forwardRef,
  useCallback,
  useEffect,
  useLayoutEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import type { SpeechLengthLevel } from "@/lib/speech-length";
import { countRestartTap, restartOnboarding } from "@/lib/onboarding-restart";
import PhoneVerifySheet from "@/components/contacts/phone-verify-sheet";
import { resolvePhoneFriendsCopy } from "@/i18n/phone-friends-copy";
import { resolvePhoneSignInCopy } from "@/i18n/phone-sign-in-copy";
import { isKoreanUser } from "@/lib/korean-signup";
import { buildClientApiPath } from "@/lib/api-contract";
import { MessageReactionsProvider } from "./LivePhoneDemo/MessageReactions";
import { MessageRecallProvider } from "./LivePhoneDemo/MessageRecall";
import { MessageRetranslateProvider } from "./LivePhoneDemo/MessageRetranslate";
import { MessageReadReceiptsProvider } from "./LivePhoneDemo/MessageReadReceipts";
import { signIn, signOut, useSession } from "next-auth/react";
import { waitForNativeDeviceIdentity } from "@/lib/native-device-identity";
import {
  clearNativeAuthAttempt,
  readNativeAuthAttempt,
  saveNativeAuthAttempt,
  NATIVE_AUTH_ATTEMPT_TTL_MS,
  type NativeAuthAttempt,
} from "@/lib/native-auth-attempt";
import {
  SIGN_IN_RETURN_GRACE_MS,
  openInPhoneBrowser,
  signsInWithBrowserApp,
  watchReturnFromBrowser,
} from "@/lib/native-browser-sign-in";
import { isHaveAccountSkipPending } from "@/lib/onboarding-draft";
import { resolveLegalDocumentPathSegment, type AppLocale } from "@/i18n";
import type { AppDictionary } from "@/i18n/types";
import LivePhoneDemo, {
  resolveKeyboardViewportInsetPx,
  resolveStableKeyboardViewportInsetPx,
  type LatestUtterancePayload,
  type LivePhoneDemoRef,
} from "@/components/LivePhoneDemo/LivePhoneDemo";
import {
  AUTH_GATE_BACKGROUND_STYLE,
  AUTH_GATE_PANEL_CLASSNAME,
  AUTH_GATE_PANEL_STYLE,
  resolveAuthGatePanelMinHeight,
  createProviderResetAuthPanelState,
  createProviderSelectionAuthPanelState,
  resolveAuthGateVisualState,
  slideRowTransform,
  type AuthProvider,
  type AuthPanelStep,
} from "@/components/mingle-home.auth-contract";
import { getLocaleDirection } from "@/i18n/text-direction";
import { buildPathWithCurrentSearchParams } from "@/lib/build-path-with-search-params";
import {
  postNativeAndroidBackCapability,
  registerNativeBackHandler,
} from "@/lib/native-back-handler";
import { getSilenceSliderUpgradeCopy } from "@/i18n/silence-slider-upgrade-copy";
import {
  readPendingBirthDate,
  readPendingGender,
  readPendingPrimaryLanguages,
} from "@/components/LivePhoneDemo/live-phone-demo.preferences";
import { deriveDefaultSttLanguagesForLocale } from "@/lib/stt-languages";
import {
  captureMingleClientEvent,
  resetMinglePostHogIdentity,
} from "@/lib/posthog-client";
import type { ConversationChannelOtherMember, ConversationChannelSummary } from "@/lib/app-conversations";

type MingleHomeProps = {
  dictionary: AppDictionary;
  appleOAuthEnabled: boolean;
  googleOAuthEnabled: boolean;
  locale: AppLocale;
  headerMode?: "default" | "conversation";
  onBack?: () => void;
  onConversationDeleted?: () => void;
  onConversationTitleChange?: (title: string) => void | Promise<void>;
  onConversationRemoveRequested?: () => boolean | void | Promise<boolean | void>;
  conversationTitle?: string;
  conversationId?: string;
  preferredDisplayLanguage?: string | null;
  preferredDisplayLanguages?: string[];
  sessionKeyOverride?: string;
  storageNamespace?: string;
  initialOtherMembers?: ConversationChannelOtherMember[];
  initialSelectedLanguages?: string[];
  initialOwnSelectedLanguages?: string[];
  selectedLanguagesAttribution?: Record<string, string[]>;
  initialSpeechLanguages?: string[];
  initialTranslationLanguagesLinked?: boolean;
  initialDefaultDisplayLanguage?: string | null;
  autoStartOnMount?: boolean;
  onAutoStartHandled?: () => void;
  /** First run on this device: the room offers the speech length choice after its first translation. */
  speechLengthIntro?: boolean;
  onFirstSpeakCompleted?: () => void;
  isVisible?: boolean;
  /** Render only the existing authentication surface without mounting a room. */
  authOnly?: boolean;
  /**
   * The speak trial before sign-in: a room without the sign-in gate, the menu
   * or saved settings, starting on `speechLength`, with `headerAccessory`
   * (the countdown) in the header.
   */
  trial?: { speechLength: SpeechLengthLevel; headerAccessory: ReactNode; topInsetPx?: number; highlightStart?: boolean };
  /** Auth-only: a line under the logo, e.g. why sign-in is needed. */
  authNotice?: string | null;
  /**
   * Auth gate only: where a completed sign-in lands. Defaults to the
   * conversation list; the feed passes the post (or compose) the viewer was on.
   */
  authCallbackUrl?: string;
  enableNativeBannerBridge?: boolean;
  onStartRecordingRequested?: () => Promise<{
    switchedFromLiveConversation: boolean;
  } | void> | {
    switchedFromLiveConversation: boolean;
  } | void;
  onSttSessionRunningChange?: (isRunning: boolean) => void;
  onSttListeningChange?: (isListening: boolean) => void;
  onLatestUtteranceChange?: (payload: LatestUtterancePayload, isNewUtterance: boolean) => void;
  onLatestUtterancePreviewChange?: (payload: LatestUtterancePayload | null) => void;
  onConversationStatsChange?: (payload: {
    usageSec: number;
    messageCount: number;
  }) => void;
  onSelectedLanguagesChange?: (selectedLanguages: string[]) => void | Promise<void>;
  onSpeechLanguagesChange?: (speechLanguages: string[]) => void | Promise<void>;
  onTranslationLanguagesLinkedChange?: (translationLanguagesLinked: boolean) => void | Promise<void>;
  onDefaultDisplayLanguageChange?: (defaultDisplayLanguage: string | null) => void;
  onOpenProfile?: (userId: string) => void;
  isBlockedCounterpart?: boolean;
  /** An open room (public, listed under Explore). */
  initialIsPublicRoom?: boolean;
  /** A voice room (shows its stage), from the room's summary. */
  initialIsVoiceRoom?: boolean;
  /** The hidden room of a 1:1 voice talk (shows the call screen), from the room's summary. */
  initialIsDuoCall?: boolean;
  /** Royce's room: its voice talk is always on, so opening the room joins it. */
  alwaysInVoiceTalk?: boolean;
  onOpenOtherRoom?: (conversationId: string, joined?: ConversationChannelSummary) => void;
  initialUnreadMessageCount?: number;
  isMultiMember?: boolean;
};

export type MingleHomeRef = {
  startRecording: () => Promise<void>;
  stopRecording: (options?: {
    deferRunningStateChange?: boolean;
    discardPendingFinalization?: boolean;
    forceNativeStop?: boolean;
  }) => Promise<void>;
  prepareForDeletion: () => void;
  isSttSessionRunning: () => boolean;
  requestCloseTopmostOverlay: () => boolean;
  resetNavigationOverlays: () => Promise<void>;
};

// Conversation rooms require an authenticated account so the existing Apple,
// Google, and email sign-in surface is available before translation starts.
const REQUIRE_AUTH_FOR_TRANSLATOR = true;

const NATIVE_AUTH_EVENT = "mingle:native-auth";
const NATIVE_AUTH_POLL_MS = 1_200;
/** The buttons are free again: a result that still comes is picked up quietly. */
const NATIVE_AUTH_QUIET_POLL_MS = 5_000;
type NativeAuthProvider = "apple" | "google";
type NativeAuthStartCommand = {
  type: "native_auth_start";
  payload: {
    provider: NativeAuthProvider;
    callbackUrl: string;
    startUrl: string;
  };
};
type NativeAuthBridgeEvent =
  | {
      type: "status";
      provider: NativeAuthProvider;
      status: "opening";
    }
  | {
      type: "success";
      provider: NativeAuthProvider;
      callbackUrl: string;
      bridgeToken: string;
    }
  | {
      type: "error";
      provider: NativeAuthProvider;
      message: string;
    };
type NativeAuthAckCommand = {
  type: "native_auth_ack";
  payload: {
    provider: NativeAuthProvider;
    outcome: "success" | "error";
    bridgeToken?: string;
  };
};
type NativeAuthResetCommand = {
  type: "native_auth_reset";
};
type NativeAuthPendingResponse =
  | {
      status: "pending";
    }
  | {
      status: "success";
      provider: NativeAuthProvider;
      callbackUrl: string;
      bridgeToken: string;
    }
  | {
      status: "error";
      provider?: NativeAuthProvider;
      callbackUrl: string;
      message: string;
    };

type LegalSheetKind = "privacy" | "terms";
type EmailAuthSheetMode = "login" | "signup" | "forgot";
type EmailAuthErrorCode =
  | "required"
  | "invalid_email"
  | "password_mismatch"
  | "sign_in_failed";
const LEGAL_SHEET_EXIT_MS = 240;
const EMAIL_SHEET_EXIT_MS = 240;

type MingleWindowWithNativeAuthCache = Window & {
  __MINGLE_LAST_NATIVE_AUTH_EVENT?: NativeAuthBridgeEvent;
};

function isNativeAuthBridgeEnabled(): boolean {
  if (typeof window === "undefined") return false;
  if (typeof window.ReactNativeWebView?.postMessage !== "function")
    return false;
  return true;
}

function getWindowWithNativeAuthCache(): MingleWindowWithNativeAuthCache | null {
  if (typeof window === "undefined") return null;
  return window as MingleWindowWithNativeAuthCache;
}

function postNativeAuthAck(detail: NativeAuthBridgeEvent): void {
  if (typeof window === "undefined") return;
  if (!isNativeAuthBridgeEnabled()) return;
  if (detail.type === "status") return;

  const command: NativeAuthAckCommand = {
    type: "native_auth_ack",
    payload: {
      provider: detail.provider,
      outcome: detail.type,
      bridgeToken: detail.type === "success" ? detail.bridgeToken : undefined,
    },
  };

  try {
    window.ReactNativeWebView?.postMessage(JSON.stringify(command));
  } catch {
    // no-op
  }
}

// Helper for the polling path where only provider/outcome is available for the RN ACK.
// Without this ACK after a polling success, RN keeps pendingAuthEventRef alive and
// scheduleAuthDispatchRetry can replay a stale auth event on the next login attempt.
function postNativeAuthAckForPolling(
  provider: NativeAuthProvider,
  outcome: "success" | "error",
  bridgeToken?: string,
): void {
  if (typeof window === "undefined") return;
  if (!isNativeAuthBridgeEnabled()) return;

  const command: NativeAuthAckCommand = {
    type: "native_auth_ack",
    payload: { provider, outcome, bridgeToken },
  };

  try {
    window.ReactNativeWebView?.postMessage(JSON.stringify(command));
  } catch {
    // no-op
  }
}

function createNativeAuthRequestId(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return `rq_${crypto.randomUUID().replaceAll("-", "")}`;
  }
  const fallback = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 14)}`;
  return `rq_${fallback}`;
}

function isValidEmailAddress(rawValue: string): boolean {
  const normalized = rawValue.trim();
  if (!normalized) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized);
}

function AppleMark() {
  return (
    <svg viewBox="0 0 24 24" className="h-8 w-8" aria-hidden>
      <path
        fill="#FFFFFF"
        d="M16.52 12.6c.02 2.1 1.85 2.8 1.87 2.81-.02.05-.29 1-.96 1.98-.58.86-1.2 1.72-2.15 1.74-.92.02-1.22-.55-2.28-.55-1.07 0-1.4.53-2.26.57-.92.03-1.62-.93-2.2-1.78-1.2-1.73-2.1-4.9-.88-7.02.6-1.05 1.66-1.72 2.81-1.74.88-.02 1.71.6 2.28.6.57 0 1.62-.74 2.73-.63.47.02 1.8.19 2.65 1.43-.07.04-1.58.92-1.57 2.59Zm-2.16-5.04c.48-.58.8-1.39.71-2.2-.69.03-1.53.46-2.03 1.04-.44.5-.82 1.32-.72 2.1.77.06 1.56-.39 2.04-.94Z"
      />
    </svg>
  );
}

function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" className="h-6 w-6" aria-hidden>
      <path
        fill="#EA4335"
        d="M12.25 10.2v4.18h5.83c-.26 1.34-1.67 3.94-5.83 3.94-3.5 0-6.35-2.9-6.35-6.47 0-3.58 2.85-6.48 6.35-6.48 2 0 3.34.85 4.1 1.58l2.79-2.7C17.36 2.58 15 1.5 12.25 1.5 6.72 1.5 2.25 6 2.25 11.55c0 5.54 4.47 10.05 10 10.05 5.77 0 9.6-4.04 9.6-9.73 0-.65-.08-1.13-.16-1.67h-9.44Z"
      />
      <path
        fill="#34A853"
        d="M3.4 6.88 6.66 9.3c.88-1.74 2.7-2.95 5.6-2.95 2 0 3.34.85 4.1 1.58l2.79-2.7C17.36 2.58 15 1.5 12.25 1.5c-3.85 0-7.2 2.2-8.85 5.38Z"
      />
      <path
        fill="#FBBC05"
        d="M2.25 11.55c0 1.73.44 3.36 1.22 4.78l3.54-2.74c-.2-.58-.31-1.2-.31-1.84 0-.66.11-1.29.31-1.88L3.47 7.1a9.93 9.93 0 0 0-1.22 4.45Z"
      />
      <path
        fill="#4285F4"
        d="M12.25 21.6c2.7 0 4.97-.9 6.63-2.44l-3.23-2.65c-.9.63-2.06 1.06-3.4 1.06-2.9 0-4.72-1.96-5.51-4.58L3.4 15.33C5.05 18.98 8.4 21.6 12.25 21.6Z"
      />
    </svg>
  );
}

function AgreementCheckMark({ checked, disabled }: { checked: boolean; disabled: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-[5px] border transition-colors ${
        checked
          ? "border-[#F3C35A] bg-[#F3C35A] text-[#2D2A1E]"
          : "border-white/35 bg-transparent text-transparent"
      } ${disabled ? "opacity-60" : ""}`}
    >
      {checked ? <Check size={14} strokeWidth={3} /> : null}
    </span>
  );
}

const MingleHome = forwardRef<MingleHomeRef, MingleHomeProps>(function MingleHome(props, ref) {
  const { data: session, status } = useSession();
  const { autoStartOnMount, onAutoStartHandled } = props;
  const livePhoneDemoRef = useRef<LivePhoneDemoRef | null>(null);
  const autoStartTriggeredRef = useRef(false);
  const onAutoStartHandledRef = useRef(onAutoStartHandled);
  onAutoStartHandledRef.current = onAutoStartHandled;
  const silenceSliderUpgradeCopy = useMemo(
    () => getSilenceSliderUpgradeCopy(props.locale),
    [props.locale],
  );
  const [isLiveDemoMounted, setIsLiveDemoMounted] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  // A failed Apple / Google sign-in is shown on the sign-in screen itself, not in
  // window.alert: the failure often arrives while the app's browser sheet is still
  // closing, and an alert presented then disappears with the sheet.
  const [socialSignInFailed, setSocialSignInFailed] = useState(false);
  // Read after mount so the first paint matches the server render.
  const [lastSignInMethod, setLastSignInMethod] = useState<SignInMethod | null>(null);
  const [authPanelMinHeight, setAuthPanelMinHeight] = useState<string | number>(AUTH_GATE_PANEL_STYLE.minHeight);
  // Before paint, so the buttons never show one layout and then switch to another.
  useLayoutEffect(() => {
    setLastSignInMethod(readLastSignInMethod());
    const bridge = (window as { ReactNativeWebView?: { postMessage?: unknown } }).ReactNativeWebView;
    setAuthPanelMinHeight(resolveAuthGatePanelMinHeight({
      isNativeApp: typeof bridge?.postMessage === "function",
      screenHeight: window.screen?.height ?? 0,
    }));
  }, []);
  const [signingInProvider, setSigningInProvider] =
    useState<NativeAuthProvider | null>(null);
  // Five taps on the icon: this install forgets its first run and starts over
  // from the first question (see @/lib/onboarding-restart).
  const brandIconTapsRef = useRef<number[]>([]);
  const handleBrandIconTap = useCallback(() => {
    const next = countRestartTap(brandIconTapsRef.current, Date.now());
    brandIconTapsRef.current = next.taps;
    if (next.restart) restartOnboarding(props.locale);
  }, [props.locale]);
  const [authPanelStep, setAuthPanelStep] = useState<AuthPanelStep>("provider");
  // Sign-in by phone number: offered once the server says it can send codes.
  // null = the server has not answered yet.
  const [phoneSignInAvailable, setPhoneSignInAvailable] = useState<boolean | null>(null);
  // false: the server texts Korean (+82) numbers only (no international SMS provider yet).
  const [phoneSignInWorldwide, setPhoneSignInWorldwide] = useState(false);
  // Korean sign-in (2026-11-21): the phone number leads; Apple, Google and email open under "other ways".
  const [otherSignInOpen, setOtherSignInOpen] = useState(false);
  const [isPhoneSheetOpen, setIsPhoneSheetOpen] = useState(false);
  const phoneSignInCopy = useMemo(() => resolvePhoneSignInCopy(props.locale), [props.locale]);
  // Someone who signed in another way before sees every option at once.
  const isKoreanSignIn = isKoreanUser(props.locale);
  // A Korean sees the phone button from the first paint, before the server has
  // answered (2026-11-22: the other buttons showed for a moment, then folded away).
  // Not Korean and no international SMS (2026-11-23): no phone button at all.
  const phoneButtonShown = (phoneSignInAvailable === true && (isKoreanSignIn || phoneSignInWorldwide))
    || (phoneSignInAvailable === null && isKoreanSignIn);
  const phoneFirstSignIn = phoneButtonShown
    && isKoreanSignIn
    && (lastSignInMethod === null || lastSignInMethod === "phone");
  const phoneSheetCopy = useMemo(() => ({
    ...resolvePhoneFriendsCopy(props.locale),
    sheetTitle: phoneSignInCopy.sheetTitle,
    sheetBody: phoneSignInCopy.sheetBody,
  }), [phoneSignInCopy, props.locale]);
  const [selectedProvider, setSelectedProvider] =
    useState<AuthProvider | null>(null);
  const [agreedPrivacy, setAgreedPrivacy] = useState(false);
  const [agreedTerms, setAgreedTerms] = useState(false);
  const [legalSheetKind, setLegalSheetKind] = useState<LegalSheetKind | null>(
    null,
  );
  const [isLegalSheetClosing, setIsLegalSheetClosing] = useState(false);
  const [isEmailSheetOpen, setIsEmailSheetOpen] = useState(false);
  const [isEmailSheetClosing, setIsEmailSheetClosing] = useState(false);
  const [emailSheetMode, setEmailSheetMode] = useState<EmailAuthSheetMode>("login");
  const [emailAuthErrorCode, setEmailAuthErrorCode] =
    useState<EmailAuthErrorCode | null>(null);
  const [isEmailSubmitting, setIsEmailSubmitting] = useState(false);
  const [loginEmail, setLoginEmail] = useState("");

  useEffect(() => {
    setIsLiveDemoMounted(true);
  }, []);

  useEffect(() => {
    if (!autoStartOnMount) {
      autoStartTriggeredRef.current = false;
      return;
    }
    if (!isLiveDemoMounted) {
      return;
    }
    if (autoStartTriggeredRef.current) return;
    autoStartTriggeredRef.current = true;

    let cancelled = false;
    let timerId: number | null = null;

    const clearTimer = () => {
      if (timerId === null) return;
      window.clearTimeout(timerId);
      timerId = null;
    };

    const pollUntilRunning = (remainingAttempts: number) => {
      if (cancelled) return;
      const room = livePhoneDemoRef.current;
      if (!room) {
        if (remainingAttempts <= 0) {
          autoStartTriggeredRef.current = false;
          return;
        }
        timerId = window.setTimeout(() => {
          pollUntilRunning(remainingAttempts - 1);
        }, 120);
        return;
      }
      if (room.isSttSessionRunning()) {
        onAutoStartHandledRef.current?.();
        return;
      }
      if (remainingAttempts <= 0) {
        autoStartTriggeredRef.current = false;
        return;
      }
      timerId = window.setTimeout(() => {
        pollUntilRunning(remainingAttempts - 1);
      }, 120);
    };

    const tryAutoStart = (remainingAttempts: number) => {
      if (cancelled) return;
      const room = livePhoneDemoRef.current;
      if (!room) {
        if (remainingAttempts <= 0) {
          autoStartTriggeredRef.current = false;
          return;
        }
        timerId = window.setTimeout(() => {
          tryAutoStart(remainingAttempts - 1);
        }, 120);
        return;
      }
      if (room.isSttSessionRunning()) {
        onAutoStartHandledRef.current?.();
        return;
      }

      void (async () => {
        try {
          await room.startRecording();
          pollUntilRunning(24);
        } catch {
          autoStartTriggeredRef.current = false;
        }
      })();
    };

    // Wait for the conversation overlay slide-in animation (280ms) to settle
    // before requesting mic permission. iOS defers permission dialogs during
    // view transitions, so requesting too early causes the prompt to be
    // delayed or suppressed until a later user interaction.
    timerId = window.setTimeout(() => {
      tryAutoStart(20);
    }, 450);

    return () => {
      cancelled = true;
      clearTimer();
    };
  }, [autoStartOnMount, isLiveDemoMounted]);
  const [loginPassword, setLoginPassword] = useState("");
  const [signupEmail, setSignupEmail] = useState("");
  const [signupName, setSignupName] = useState("");
  const [signupPassword, setSignupPassword] = useState("");
  const [signupPasswordConfirm, setSignupPasswordConfirm] = useState("");
  const signupPasswordConfirmRef = useRef<HTMLInputElement | null>(null);
  const [emailSheetKeyboardInsetPx, setEmailSheetKeyboardInsetPx] = useState(0);
  const [forgotPasswordEmail, setForgotPasswordEmail] = useState("");
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);
  const pendingNativeProviderRef = useRef<NativeAuthProvider | null>(null);
  const lastHandledBridgeTokenRef = useRef("");
  const pendingNativeRequestIdRef = useRef<string | null>(null);
  /** The attempt goes on, but its buttons are free again (the person came back without a result). */
  const nativeAuthReleasedRef = useRef(false);
  const stopNativeAuthWatchRef = useRef<(() => void) | null>(null);
  /** The page of the last tap, until the app has opened it. */
  const nativeAuthStartUrlRef = useRef<string | null>(null);
  const stopNativeAuthPollerRef = useRef<(() => void) | null>(null);
  const legalSheetCloseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  const emailSheetCloseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  const nativeAuthPollInFlightRef = useRef(false);
  const nativeAuthTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  const callbackUrl = props.authCallbackUrl
    ?? buildPathWithCurrentSearchParams(`/${props.locale}/conversations`);
  const signedOutCallbackUrl = buildPathWithCurrentSearchParams(`/${props.locale}`);
  const localeSegment = useMemo(
    () => resolveLegalDocumentPathSegment(props.locale),
    [props.locale],
  );
  const privacyPolicyUrl = useMemo(
    () => `/legal/${localeSegment}/privacy-policy.html`,
    [localeSegment],
  );
  const termsOfUseUrl = useMemo(
    () => `/legal/${localeSegment}/terms-of-use.html`,
    [localeSegment],
  );
  const hasAgreedAllRequiredTerms = agreedPrivacy && agreedTerms;
  const emailSheetSlideIndex = emailSheetMode === "signup"
    ? 1
    : emailSheetMode === "forgot"
      ? 2
      : 0;
  // The sign-in panels slide sideways, so they need to know which way the page runs.
  const textDirection = getLocaleDirection(props.locale);
  const emailSignInFailedCopy = resolveEmailSignInFailedCopy(props.locale);
  const emailAuthErrorMessage = emailAuthErrorCode === "required"
    ? props.dictionary.profile.emailRequiredFieldsMessage
    : emailAuthErrorCode === "invalid_email"
      ? props.dictionary.profile.emailInvalidFormatMessage
      : emailAuthErrorCode === "password_mismatch"
        ? props.dictionary.profile.emailPasswordMismatchMessage
        : emailAuthErrorCode === "sign_in_failed"
          ? emailSignInFailedCopy.message
          : "";
  const legalSheetUrl = legalSheetKind === "privacy"
    ? privacyPolicyUrl
    : legalSheetKind === "terms"
      ? termsOfUseUrl
      : "";
  const legalSheetTitle = legalSheetKind === "privacy"
    ? props.dictionary.profile.privacyPolicyTitle
    : legalSheetKind === "terms"
      ? props.dictionary.profile.termsOfUseTitle
      : "";
  const clearLegalSheetCloseTimer = useCallback(() => {
    if (legalSheetCloseTimerRef.current) {
      clearTimeout(legalSheetCloseTimerRef.current);
      legalSheetCloseTimerRef.current = null;
    }
  }, []);

  const clearEmailSheetCloseTimer = useCallback(() => {
    if (emailSheetCloseTimerRef.current) {
      clearTimeout(emailSheetCloseTimerRef.current);
      emailSheetCloseTimerRef.current = null;
    }
  }, []);

  const resetSignupSetup = useCallback(() => {
    setEmailAuthErrorCode(null);
  }, []);

  const clearNativeAuthTimeout = useCallback(() => {
    if (nativeAuthTimeoutRef.current) {
      clearTimeout(nativeAuthTimeoutRef.current);
      nativeAuthTimeoutRef.current = null;
    }
  }, []);

  const clearNativeAuthPoller = useCallback(() => {
    stopNativeAuthPollerRef.current?.();
    stopNativeAuthPollerRef.current = null;
    nativeAuthPollInFlightRef.current = false;
  }, []);

  const stopNativeAuthWatch = useCallback(() => {
    stopNativeAuthWatchRef.current?.();
    stopNativeAuthWatchRef.current = null;
  }, []);

  /** The attempt is over, one way or another: nothing waits for a result any more. */
  const retireNativeAuth = useCallback(() => {
    clearNativeAuthPoller();
    clearNativeAuthTimeout();
    stopNativeAuthWatch();
    clearNativeAuthAttempt();
    pendingNativeRequestIdRef.current = null;
    pendingNativeProviderRef.current = null;
    nativeAuthReleasedRef.current = false;
    nativeAuthStartUrlRef.current = null;
  }, [clearNativeAuthPoller, clearNativeAuthTimeout, stopNativeAuthWatch]);

  const unlockSignIn = useCallback((failed = false) => {
    setIsSigningIn(false);
    setSigningInProvider(null);
    if (failed) setSocialSignInFailed(true);
  }, []);

  /** The browser finished: signs this page in with the result. */
  const finishNativeSignIn = useCallback(
    (provider: NativeAuthProvider, result: { bridgeToken?: string; callbackUrl?: string }) => {
      const bridgeToken = (result.bridgeToken || "").trim();
      if (!bridgeToken) {
        unlockSignIn(true);
        return;
      }
      // The app's event and the poll can both bring it.
      if (bridgeToken === lastHandledBridgeTokenRef.current) return;
      lastHandledBridgeTokenRef.current = bridgeToken;
      setSocialSignInFailed(false);
      setIsSigningIn(true);
      setSigningInProvider(provider);
      void signIn("native-bridge", {
        token: bridgeToken,
        callbackUrl: (result.callbackUrl || "").trim() || callbackUrl,
      }).catch(() => unlockSignIn(true));
    },
    [callbackUrl, unlockSignIn],
  );

  const pollNativeAuthResult = useCallback(
    async (requestId: string, provider: NativeAuthProvider) => {
      if (pendingNativeRequestIdRef.current !== requestId) return;

      const response = await fetch(
        `/api/native-auth/pending?requestId=${encodeURIComponent(requestId)}`,
        {
          cache: "no-store",
        },
      );
      if (!response.ok) return;

      const payload = (await response.json()) as NativeAuthPendingResponse;
      if (pendingNativeRequestIdRef.current !== requestId) return;
      if (payload.status === "pending") return;

      retireNativeAuth();
      // The result came by polling: ACK RN so pendingAuthEventRef is cleared.
      if (payload.status === "error") {
        postNativeAuthAckForPolling(provider, "error");
        const cancelled = (payload.message || "").trim().toLowerCase() === "native_auth_cancelled";
        unlockSignIn(!cancelled);
        return;
      }
      postNativeAuthAckForPolling(provider, "success", (payload.bridgeToken || "").trim());
      finishNativeSignIn(provider, payload);
    },
    [finishNativeSignIn, retireNativeAuth, unlockSignIn],
  );

  const startNativeAuthPoller = useCallback(
    (requestId: string, provider: NativeAuthProvider, intervalMs = NATIVE_AUTH_POLL_MS) => {
      clearNativeAuthPoller();

      const run = () => {
        if (pendingNativeRequestIdRef.current !== requestId) return;
        if (nativeAuthPollInFlightRef.current) return;
        nativeAuthPollInFlightRef.current = true;
        void pollNativeAuthResult(requestId, provider)
          .catch(() => {
            // no-op
          })
          .finally(() => {
            nativeAuthPollInFlightRef.current = false;
          });
      };

      // Back from the browser: ask at once, not at the next turn of the timer.
      const runWhenVisible = () => {
        if (document.visibilityState === "visible") run();
      };
      const timer = setInterval(run, intervalMs);
      document.addEventListener("visibilitychange", runWhenVisible);
      stopNativeAuthPollerRef.current = () => {
        clearInterval(timer);
        document.removeEventListener("visibilitychange", runWhenVisible);
      };
      run();
    },
    [clearNativeAuthPoller, pollNativeAuthResult],
  );

  /**
   * Frees the buttons without giving the attempt up: the browser may still
   * finish it, so its result is asked for until the attempt expires.
   */
  const releaseNativeAuth = useCallback(() => {
    const requestId = pendingNativeRequestIdRef.current;
    const provider = pendingNativeProviderRef.current;
    if (!requestId || !provider || nativeAuthReleasedRef.current) return;
    nativeAuthReleasedRef.current = true;
    stopNativeAuthWatch();
    unlockSignIn();
    startNativeAuthPoller(requestId, provider, NATIVE_AUTH_QUIET_POLL_MS);
  }, [startNativeAuthPoller, stopNativeAuthWatch, unlockSignIn]);

  /** Waits for the browser's result, with the buttons locked until `releaseNativeAuth`. */
  const waitForNativeAuth = useCallback(
    (attempt: NativeAuthAttempt) => {
      saveNativeAuthAttempt(attempt);
      pendingNativeRequestIdRef.current = attempt.requestId;
      pendingNativeProviderRef.current = attempt.provider;
      nativeAuthReleasedRef.current = false;
      setIsSigningIn(true);
      setSigningInProvider(attempt.provider);
      startNativeAuthPoller(attempt.requestId, attempt.provider);
      clearNativeAuthTimeout();
      nativeAuthTimeoutRef.current = setTimeout(() => {
        const wasReleased = nativeAuthReleasedRef.current;
        retireNativeAuth();
        // Another way of signing in may be under way by now.
        if (!wasReleased) unlockSignIn();
      }, Math.max(0, attempt.startedAt + NATIVE_AUTH_ATTEMPT_TTL_MS - Date.now()));
    },
    [clearNativeAuthTimeout, retireNativeAuth, startNativeAuthPoller, unlockSignIn],
  );

  // The page or the app was closed while the browser was in front: the sign-in
  // may have finished there, so ask for it before anything else.
  useEffect(() => {
    if (!isNativeAuthBridgeEnabled() || status !== "unauthenticated") return;
    if (pendingNativeProviderRef.current) return;
    const attempt = readNativeAuthAttempt();
    if (!attempt) return;
    waitForNativeAuth(attempt);
    const releaseTimer = setTimeout(releaseNativeAuth, SIGN_IN_RETURN_GRACE_MS);
    stopNativeAuthWatchRef.current = () => clearTimeout(releaseTimer);
  }, [releaseNativeAuth, status, waitForNativeAuth]);

  useEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.lang = props.locale;
    }
  }, [props.locale]);

  useEffect(() => {
    if (status !== "loading") {
      // Shared reset for both completed auth (authenticated) and logout (unauthenticated).
      // Do not clear pendingNativeProviderRef/requestId while a native auth flow is active.
      // Clearing them too early can cause the ASWebAuthSession callback to be ignored,
      // which prevents signIn from running and leaves the UI stuck on the login screen.
      const hasActiveFlow = pendingNativeProviderRef.current !== null;
      // An unauthenticated session refresh is expected while the external
      // browser is signing in. Keep the request, spinner and poller alive.
      if (hasActiveFlow && status !== "authenticated") return;

      // Retire the request when the session is established or no flow is active.
      retireNativeAuth();
      unlockSignIn();
      setAuthPanelStep("provider");
      setSelectedProvider(null);
      setAgreedPrivacy(false);
      setAgreedTerms(false);
      setLegalSheetKind(null);
      setIsLegalSheetClosing(false);
      clearEmailSheetCloseTimer();
      setIsEmailSheetOpen(false);
      setIsEmailSheetClosing(false);
      setEmailSheetMode("login");
      setEmailAuthErrorCode(null);
      setIsEmailSubmitting(false);
      setLoginEmail("");
      setLoginPassword("");
      setSignupEmail("");
      setSignupName("");
      setSignupPassword("");
      setSignupPasswordConfirm("");
      resetSignupSetup();
      setForgotPasswordEmail("");

      // Tell the RN layer to reset auth state.
      // On logout/session expiry this clears pendingAuthEventRef and retry timers so
      // auth events from a previous session are not replayed. Skip this while a flow is active.
      if (!hasActiveFlow && isNativeAuthBridgeEnabled()) {
        try {
          const resetCommand: NativeAuthResetCommand = { type: "native_auth_reset" };
          window.ReactNativeWebView?.postMessage(JSON.stringify(resetCommand));
        } catch {
          // no-op
        }
      }
    }
  }, [clearEmailSheetCloseTimer, resetSignupSetup, retireNativeAuth, status, unlockSignIn]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!isNativeAuthBridgeEnabled()) return;

    const processNativeAuthDetail = (
      detail: NativeAuthBridgeEvent | null | undefined,
    ) => {
      if (!detail || typeof detail !== "object") return;
      const cachedWindow = getWindowWithNativeAuthCache();
      if (cachedWindow) {
        delete cachedWindow.__MINGLE_LAST_NATIVE_AUTH_EVENT;
      }

      if (detail.type === "status") {
        return;
      }

      const pendingProvider = pendingNativeProviderRef.current;
      if (!pendingProvider) {
        // Ignore late/stale native auth events when no auth flow is in progress.
        // Still ack so the RN layer can stop retrying this payload.
        postNativeAuthAck(detail);
        return;
      }
      if (detail.provider !== pendingProvider) {
        return;
      }
      postNativeAuthAck(detail);

      if (detail.type === "success") {
        retireNativeAuth();
        finishNativeSignIn(pendingProvider, detail);
        return;
      }

      const message = (detail.message || "").trim().toLowerCase();
      const cancelled = message === "native_auth_cancelled";
      if (signsInWithBrowserApp()) {
        if (message === "native_auth_already_in_flight") {
          // The app still waits for an earlier tap and opens nothing for this one.
          // It may send this twice; the page opens once.
          const startUrl = nativeAuthStartUrlRef.current;
          nativeAuthStartUrlRef.current = null;
          if (startUrl) openInPhoneBrowser(startUrl);
          return;
        }
        if (cancelled || message === "native_auth_timeout") {
          // The app stopped waiting, but the browser may still finish the sign-in.
          releaseNativeAuth();
          return;
        }
      }

      const pendingRequestId = pendingNativeRequestIdRef.current;
      if (cancelled && pendingRequestId) {
        // The sheet was closed. The sign-in may still have finished with the link
        // blocked, so ask the server once before calling it off; a finished
        // sign-in goes on from that answer.
        clearNativeAuthPoller();
        void pollNativeAuthResult(pendingRequestId, pendingProvider)
          .catch(() => {
            // no-op: reset below
          })
          .finally(() => {
            if (pendingNativeRequestIdRef.current !== pendingRequestId) return;
            retireNativeAuth();
            unlockSignIn();
          });
        return;
      }

      retireNativeAuth();
      unlockSignIn(!cancelled);
    };

    const handleNativeAuthEvent = (event: Event) => {
      processNativeAuthDetail(
        (event as CustomEvent<NativeAuthBridgeEvent>).detail,
      );
    };

    window.addEventListener(
      NATIVE_AUTH_EVENT,
      handleNativeAuthEvent as EventListener,
    );
    const pendingDetail =
      getWindowWithNativeAuthCache()?.__MINGLE_LAST_NATIVE_AUTH_EVENT;
    if (pendingDetail) {
      processNativeAuthDetail(pendingDetail);
    }
    return () => {
      window.removeEventListener(
        NATIVE_AUTH_EVENT,
        handleNativeAuthEvent as EventListener,
      );
    };
  }, [
    clearNativeAuthPoller,
    finishNativeSignIn,
    pollNativeAuthResult,
    releaseNativeAuth,
    retireNativeAuth,
    unlockSignIn,
  ]);

  const handleSocialSignIn = useCallback(
    (provider: "apple" | "google") => {
      // Guard synchronously: a second tap must not replace the request that
      // the native browser is already completing.
      const pendingProvider = pendingNativeProviderRef.current;
      if (pendingProvider && !nativeAuthReleasedRef.current) return;
      setSocialSignInFailed(false);
      markPendingSignInMethod(provider);
      setIsSigningIn(true);
      setSigningInProvider(provider);
      const nativeBridgeEnabled =
        typeof window !== "undefined" && isNativeAuthBridgeEnabled();
      if (nativeBridgeEnabled) {
        try {
          // Tapped again after coming back: the same request, so that whichever
          // browser tab finishes counts, and the app knows the link it gets.
          const requestId = (pendingProvider === provider && pendingNativeRequestIdRef.current)
            || createNativeAuthRequestId();
          const completeUrl = new URL(
            "/api/native-auth/complete",
            window.location.origin,
          );
          completeUrl.searchParams.set("provider", provider);
          completeUrl.searchParams.set("callbackUrl", callbackUrl);
          completeUrl.searchParams.set("requestId", requestId);
          completeUrl.searchParams.set("ngrok-skip-browser-warning", "1");
          const startUrl = new URL(
            `/${props.locale}/auth/native`,
            window.location.origin,
          );
          startUrl.searchParams.set("provider", provider);
          startUrl.searchParams.set("callbackUrl", completeUrl.toString());
          startUrl.searchParams.set("requestId", requestId);
          startUrl.searchParams.set("ngrok-skip-browser-warning", "1");
          const command: NativeAuthStartCommand = {
            type: "native_auth_start",
            payload: {
              provider,
              callbackUrl,
              startUrl: startUrl.toString(),
            },
          };
          waitForNativeAuth({ requestId, provider, startedAt: Date.now() });
          nativeAuthStartUrlRef.current = command.payload.startUrl;
          if (signsInWithBrowserApp()) {
            stopNativeAuthWatch();
            stopNativeAuthWatchRef.current = watchReturnFromBrowser(releaseNativeAuth);
          }
          window.ReactNativeWebView?.postMessage(JSON.stringify(command));
          return;
        } catch {
          retireNativeAuth();
          unlockSignIn(true);
          return;
        }
      }

      void signIn(provider, { callbackUrl }).catch(() => {
        setIsSigningIn(false);
        setSigningInProvider(null);
      });
    },
    [
      callbackUrl,
      props.locale,
      releaseNativeAuth,
      retireNativeAuth,
      stopNativeAuthWatch,
      unlockSignIn,
      waitForNativeAuth,
    ],
  );

  const handleProviderSelect = useCallback(
    (provider: AuthProvider) => {
      if (isSigningIn) return;
      const nextState = createProviderSelectionAuthPanelState(provider);
      clearEmailSheetCloseTimer();
      setIsEmailSheetOpen(nextState.isEmailSheetOpen);
      setIsEmailSheetClosing(nextState.isEmailSheetClosing);
      setEmailSheetMode(nextState.emailSheetMode);
      setEmailAuthErrorCode(nextState.emailAuthErrorCode);
      setIsEmailSubmitting(nextState.isEmailSubmitting);
      setSelectedProvider(nextState.selectedProvider);
      setAgreedPrivacy(nextState.agreedPrivacy);
      setAgreedTerms(nextState.agreedTerms);
      setAuthPanelStep(nextState.authPanelStep);
    },
    [clearEmailSheetCloseTimer, isSigningIn],
  );

  const handleBackToProviderSelect = useCallback(() => {
    if (isSigningIn) return;
    const nextState = createProviderResetAuthPanelState();
    clearEmailSheetCloseTimer();
    setIsEmailSheetOpen(nextState.isEmailSheetOpen);
    setIsEmailSheetClosing(nextState.isEmailSheetClosing);
    setEmailSheetMode(nextState.emailSheetMode);
    setEmailAuthErrorCode(nextState.emailAuthErrorCode);
    setIsEmailSubmitting(nextState.isEmailSubmitting);
    setAuthPanelStep(nextState.authPanelStep);
    setSelectedProvider(nextState.selectedProvider);
    setAgreedPrivacy(nextState.agreedPrivacy);
    setAgreedTerms(nextState.agreedTerms);
  }, [clearEmailSheetCloseTimer, isSigningIn]);

  const handleAgreeAllRequiredTerms = useCallback(() => {
    const next = !hasAgreedAllRequiredTerms;
    setAgreedPrivacy(next);
    setAgreedTerms(next);
  }, [hasAgreedAllRequiredTerms]);

  const handleOpenLegalSheet = useCallback((kind: LegalSheetKind) => {
    clearLegalSheetCloseTimer();
    setIsLegalSheetClosing(false);
    setLegalSheetKind(kind);
  }, [clearLegalSheetCloseTimer]);

  const handleCloseLegalSheet = useCallback(() => {
    if (!legalSheetKind || isLegalSheetClosing) return;
    setIsLegalSheetClosing(true);
    clearLegalSheetCloseTimer();
    legalSheetCloseTimerRef.current = setTimeout(() => {
      setLegalSheetKind(null);
      setIsLegalSheetClosing(false);
      legalSheetCloseTimerRef.current = null;
    }, LEGAL_SHEET_EXIT_MS);
  }, [clearLegalSheetCloseTimer, isLegalSheetClosing, legalSheetKind]);

  const handleSwitchEmailSheetMode = useCallback(
    (nextMode: EmailAuthSheetMode) => {
      if (isEmailSubmitting) return;
      setEmailAuthErrorCode(null);
      resetSignupSetup();
      setEmailSheetMode(nextMode);
    },
    [isEmailSubmitting, resetSignupSetup],
  );

  const handleOpenEmailSheet = useCallback(() => {
    clearEmailSheetCloseTimer();
    setIsEmailSheetClosing(false);
    setIsEmailSheetOpen(true);
    // Nobody signed in on this device yet: most who come here have no account,
    // and they used to fail at the sign-in form first (2026-12-24).
    const isNewcomer = readLastSignInMethod() === null && !isHaveAccountSkipPending();
    setEmailSheetMode(isNewcomer ? "signup" : "login");
    setEmailAuthErrorCode(null);
    setIsEmailSubmitting(false);
    resetSignupSetup();
  }, [clearEmailSheetCloseTimer, resetSignupSetup]);

  /** To the sign-up form with what was typed for signing in. */
  const handleSignUpInstead = useCallback(() => {
    if (isEmailSubmitting) return;
    const email = loginEmail.trim();
    if (email) {
      setSignupEmail(email);
      setSignupPassword(loginPassword);
      setSignupPasswordConfirm("");
    }
    handleSwitchEmailSheetMode("signup");
  }, [handleSwitchEmailSheetMode, isEmailSubmitting, loginEmail, loginPassword]);

  const handleSignInInstead = useCallback(() => {
    if (isEmailSubmitting) return;
    const email = signupEmail.trim();
    if (email) setLoginEmail(email);
    handleSwitchEmailSheetMode("login");
  }, [handleSwitchEmailSheetMode, isEmailSubmitting, signupEmail]);

  const handleCloseEmailSheet = useCallback(() => {
    if (isEmailSubmitting) return;
    if (!isEmailSheetOpen || isEmailSheetClosing) return;
    setIsEmailSheetClosing(true);
    clearEmailSheetCloseTimer();
    emailSheetCloseTimerRef.current = setTimeout(() => {
      setIsEmailSheetOpen(false);
      setIsEmailSheetClosing(false);
      setEmailSheetMode("login");
      setEmailAuthErrorCode(null);
      setIsEmailSubmitting(false);
      resetSignupSetup();
      emailSheetCloseTimerRef.current = null;
    }, EMAIL_SHEET_EXIT_MS);
  }, [
    clearEmailSheetCloseTimer,
    isEmailSheetClosing,
    isEmailSheetOpen,
    isEmailSubmitting,
    resetSignupSetup,
  ]);

  const handleEmailSignInSubmit = useCallback(async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isEmailSubmitting) return;

    const email = loginEmail.trim().toLowerCase();
    const password = loginPassword.trim();
    if (!email || !password) {
      setEmailAuthErrorCode("required");
      return;
    }
    if (!isValidEmailAddress(email)) {
      setEmailAuthErrorCode("invalid_email");
      return;
    }

    setEmailAuthErrorCode(null);
    setIsEmailSubmitting(true);

    try {
      const result = await signIn("email-password", {
        email,
        password,
        callbackUrl,
        redirect: false,
      });
      if (!result?.ok || result.error) {
        setIsEmailSubmitting(false);
        if (result?.error === "CredentialsSignin") setEmailAuthErrorCode("sign_in_failed");
        else window.alert(props.dictionary.profile.emailAuthFailedMessage);
        return;
      }

      retireNativeAuth();
      saveLastSignInMethod("email");
      const nextUrl = typeof result.url === "string" && result.url
        ? result.url
        : callbackUrl;
      window.location.assign(nextUrl);
    } catch {
      setIsEmailSubmitting(false);
      window.alert(props.dictionary.profile.emailAuthFailedMessage);
    }
  }, [
    callbackUrl,
    isEmailSubmitting,
    loginEmail,
    loginPassword,
    props.dictionary.profile.emailAuthFailedMessage,
    retireNativeAuth,
  ]);

  const handleEmailSignUpSubmit = useCallback(async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isEmailSubmitting) return;

    const email = signupEmail.trim().toLowerCase();
    const name = signupName.trim();
    const password = signupPassword.trim();
    const passwordConfirm = signupPasswordConfirm.trim();
    if (!email || !name || !password || !passwordConfirm) {
      setEmailAuthErrorCode("required");
      return;
    }
    if (!isValidEmailAddress(email)) {
      setEmailAuthErrorCode("invalid_email");
      return;
    }
    if (password !== passwordConfirm) {
      setEmailAuthErrorCode("password_mismatch");
      return;
    }

    setEmailAuthErrorCode(null);
    setIsEmailSubmitting(true);

    const pendingPrimaryLanguages = readPendingPrimaryLanguages();
    const primaryLanguages = pendingPrimaryLanguages.length > 0
      ? pendingPrimaryLanguages
      : deriveDefaultSttLanguagesForLocale(props.locale).slice(0, 1);
    // Asked later (before the first follow, comment, post or message to a
    // stranger), so a sign-up right after the short onboarding has none yet.
    const pendingBirthDate = readPendingBirthDate();
    const pendingGender = readPendingGender();

    try {
      const signupResponse = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          name,
          password,
          primaryLanguages,
          birthDate: pendingBirthDate ?? null,
          ...(pendingGender ? { gender: pendingGender } : {}),
        }),
      });
      if (!signupResponse.ok && signupResponse.status !== 409) {
        setIsEmailSubmitting(false);
        window.alert(props.dictionary.profile.emailAuthNotReadyMessage);
        return;
      }
      if (signupResponse.status === 201) {
        captureMingleClientEvent("mingle_signup_completed", { method: "email" });
      }

      const signInResponse = await signIn("email-password", {
        email,
        password,
        callbackUrl,
        redirect: false,
      });
      if (!signInResponse?.ok || signInResponse.error) {
        setIsEmailSubmitting(false);
        setLoginEmail(email);
        setLoginPassword("");
        handleSwitchEmailSheetMode("login");
        window.alert(props.dictionary.profile.emailAuthFailedMessage);
        return;
      }

      retireNativeAuth();
      saveLastSignInMethod("email");
      const nextUrl = typeof signInResponse.url === "string" && signInResponse.url
        ? signInResponse.url
        : callbackUrl;
      window.location.assign(nextUrl);
    } catch {
      setIsEmailSubmitting(false);
      window.alert(props.dictionary.profile.emailAuthFailedMessage);
    }
  }, [
    callbackUrl,
    handleSwitchEmailSheetMode,
    isEmailSubmitting,
    props.dictionary.profile.emailAuthFailedMessage,
    props.dictionary.profile.emailAuthNotReadyMessage,
    props.locale,
    retireNativeAuth,
    signupEmail,
    signupName,
    signupPassword,
    signupPasswordConfirm,
  ]);

  const handleEmailForgotPasswordSubmit = useCallback(async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isEmailSubmitting) return;

    const email = forgotPasswordEmail.trim().toLowerCase();
    if (!email) {
      setEmailAuthErrorCode("required");
      return;
    }
    if (!isValidEmailAddress(email)) {
      setEmailAuthErrorCode("invalid_email");
      return;
    }

    setEmailAuthErrorCode(null);
    setIsEmailSubmitting(true);

    try {
      const response = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          locale: props.locale,
        }),
      });
      setIsEmailSubmitting(false);
      if (!response.ok) {
        window.alert(props.dictionary.profile.emailAuthNotReadyMessage);
        return;
      }

      setLoginEmail(email);
      setForgotPasswordEmail("");
      window.alert(props.dictionary.profile.emailResetRequestedMessage);
      handleSwitchEmailSheetMode("login");
    } catch {
      setIsEmailSubmitting(false);
      window.alert(props.dictionary.profile.emailAuthNotReadyMessage);
    }
  }, [
    forgotPasswordEmail,
    handleSwitchEmailSheetMode,
    isEmailSubmitting,
    props.dictionary.profile.emailAuthNotReadyMessage,
    props.dictionary.profile.emailResetRequestedMessage,
    props.locale,
  ]);

  const handleAgreeAndStart = useCallback(() => {
    if (!selectedProvider) return;
    if (!hasAgreedAllRequiredTerms) return;
    if (selectedProvider === "email") {
      handleOpenEmailSheet();
      return;
    }
    if (selectedProvider === "phone") {
      setIsPhoneSheetOpen(true);
      return;
    }
    handleSocialSignIn(selectedProvider);
  }, [
    handleOpenEmailSheet,
    handleSocialSignIn,
    hasAgreedAllRequiredTerms,
    selectedProvider,
  ]);

  useEffect(() => {
    const canHandleAndroidBack = Boolean(
      legalSheetKind
      || isEmailSheetOpen
      || authPanelStep === "terms"
    );
    if (!props.authOnly && !canHandleAndroidBack) return;
    postNativeAndroidBackCapability(canHandleAndroidBack);
    return () => {
      postNativeAndroidBackCapability(false);
    };
  }, [authPanelStep, isEmailSheetOpen, legalSheetKind, props.authOnly]);

  useEffect(() => registerNativeBackHandler(() => {
    if (legalSheetKind) {
      handleCloseLegalSheet();
      return true;
    }
    if (isEmailSheetOpen) {
      handleCloseEmailSheet();
      return true;
    }
    if (authPanelStep === "terms") {
      handleBackToProviderSelect();
      return true;
    }
    if (isSigningIn || isEmailSubmitting) return true;
    return false;
  }, 30), [
    authPanelStep,
    handleBackToProviderSelect,
    handleCloseEmailSheet,
    handleCloseLegalSheet,
    isEmailSheetOpen,
    isEmailSubmitting,
    isSigningIn,
    legalSheetKind,
  ]);

  useEffect(() => {
    if (!isEmailSheetOpen || typeof window === "undefined") {
      setEmailSheetKeyboardInsetPx(0);
      return;
    }

    const viewport = window.visualViewport;
    if (!viewport) return;

    const syncKeyboardInset = () => {
      const nextInsetPx = resolveKeyboardViewportInsetPx(viewport);
      setEmailSheetKeyboardInsetPx((currentInsetPx) => (
        resolveStableKeyboardViewportInsetPx(currentInsetPx, nextInsetPx)
      ));
    };

    syncKeyboardInset();
    viewport.addEventListener("resize", syncKeyboardInset);
    viewport.addEventListener("scroll", syncKeyboardInset);

    return () => {
      viewport.removeEventListener("resize", syncKeyboardInset);
      viewport.removeEventListener("scroll", syncKeyboardInset);
    };
  }, [isEmailSheetOpen]);

  useEffect(() => {
    return () => {
      clearNativeAuthPoller();
      clearNativeAuthTimeout();
      stopNativeAuthWatch();
      clearLegalSheetCloseTimer();
      clearEmailSheetCloseTimer();
      pendingNativeRequestIdRef.current = null;
      pendingNativeProviderRef.current = null;
    };
  }, [
    clearEmailSheetCloseTimer,
    clearLegalSheetCloseTimer,
    clearNativeAuthPoller,
    clearNativeAuthTimeout,
    stopNativeAuthWatch,
  ]);

  useImperativeHandle(ref, () => ({
    startRecording: async () => {
      await livePhoneDemoRef.current?.startRecording();
    },
    stopRecording: async (options) => {
      await livePhoneDemoRef.current?.stopRecording(options);
    },
    prepareForDeletion: () => {
      livePhoneDemoRef.current?.prepareForDeletion();
    },
    isSttSessionRunning: () => livePhoneDemoRef.current?.isSttSessionRunning() ?? false,
    requestCloseTopmostOverlay: () => livePhoneDemoRef.current?.requestCloseTopmostOverlay() ?? false,
    resetNavigationOverlays: async () => {
      await livePhoneDemoRef.current?.resetNavigationOverlays();
    },
  }), []);

  const handleSignOut = useCallback(() => {
    if (isDeletingAccount) return;
    resetMinglePostHogIdentity();
    void signOut({ callbackUrl: signedOutCallbackUrl });
  }, [isDeletingAccount, signedOutCallbackUrl]);

  const handleDeleteAccount = useCallback(async () => {
    if (isDeletingAccount) return;
    setIsDeletingAccount(true);
    try {
      const response = await fetch("/api/account/delete", {
        method: "DELETE",
      });
      if (!response.ok) {
        throw new Error("account_delete_failed");
      }
      resetMinglePostHogIdentity();
      await signOut({ callbackUrl: signedOutCallbackUrl });
    } catch {
      window.alert(props.dictionary.profile.deleteAccountFailed);
    } finally {
      setIsDeletingAccount(false);
    }
  }, [
    isDeletingAccount,
    props.dictionary.profile.deleteAccountFailed,
    signedOutCallbackUrl,
  ]);

  useEffect(() => {
    if (status !== "unauthenticated") return;
    let cancelled = false;
    void fetch(buildClientApiPath("/phone/sign-in"), { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((body: { available?: unknown; worldwide?: unknown } | null) => {
        if (cancelled) return;
        setPhoneSignInAvailable(body?.available === true);
        setPhoneSignInWorldwide(body?.worldwide === true);
      })
      .catch(() => {
        if (!cancelled) setPhoneSignInAvailable(false);
      });
    return () => { cancelled = true; };
  }, [status]);

  // Checks the SMS code by signing in with it; a new number makes an account.
  const confirmPhoneSignIn = useCallback(async (phone: string, code: string): Promise<string | null> => {
    try {
      // The device value lets the server sign in the account this phone already has (one account per person).
      const device = await waitForNativeDeviceIdentity().catch(() => null);
      const deviceFields = device
        ? { deviceId: device.deviceId, deviceKind: device.deviceKind, devicePlatform: device.deviceKind === "keychain" ? "ios" : "android" }
        : {};
      const result = await signIn("phone-code", { phone, code, callbackUrl, redirect: false, ...deviceFields });
      if (!result?.ok || result.error) return "wrong_code";
      retireNativeAuth();
      saveLastSignInMethod("phone");
      window.location.assign(typeof result.url === "string" && result.url ? result.url : callbackUrl);
      return null;
    } catch {
      return "generic";
    }
  }, [callbackUrl, retireNativeAuth]);

  // Keep loading and unauthenticated states within one stable layout.
  // The panel always stays mounted and only its inner content changes to avoid pop-in.
  const authGateVisualState = resolveAuthGateVisualState({
    requireAuthGate: REQUIRE_AUTH_FOR_TRANSLATOR && !props.trial,
    status,
    isSigningIn,
    isEmailSubmitting,
    selectedProvider,
    agreedPrivacy,
    agreedTerms,
  });
  const shouldShowAuthGate = authGateVisualState.shouldShowAuthGate;
  if (shouldShowAuthGate) {
    const { isLoading, disabled, emailSheetDisabled, hasAgreedAllRequiredTerms } =
      authGateVisualState;
    const lastUsedBadge = (
      <span className="pointer-events-none absolute -top-2.5 end-3 rounded-full bg-[#FF7A00] px-2 py-0.5 text-[0.68rem] font-bold leading-4 text-white shadow-sm">
        {resolveLastUsedSignInCopy(props.locale)}
      </span>
    );

    return (
      // 1) Use a full-background gradient so the outer edges never flash white.
      <main
        className="relative flex h-full min-h-0 w-full flex-col overflow-hidden"
        style={{ background: AUTH_GATE_BACKGROUND_STYLE }}
      >
        <style>{`@keyframes fade-in {
            from { opacity: 0; }
            to   { opacity: 1; }
          }
          @keyframes legal-overlay-in {
            from { opacity: 0; }
            to   { opacity: 1; }
          }
          @keyframes legal-overlay-out {
            from { opacity: 1; }
            to   { opacity: 0; }
          }
          @keyframes legal-sheet-in {
            from { transform: translateY(100%); }
            to   { transform: translateY(0); }
          }
          @keyframes legal-sheet-out {
            from { transform: translateY(0); }
            to   { transform: translateY(100%); }
          }
          @keyframes email-overlay-in {
            from { opacity: 0; }
            to   { opacity: 1; }
          }
          @keyframes email-overlay-out {
            from { opacity: 1; }
            to   { opacity: 0; }
          }
          @keyframes email-sheet-in {
            from { transform: translateY(100%); }
            to   { transform: translateY(0); }
          }
          @keyframes email-sheet-out {
            from { transform: translateY(0); }
            to   { transform: translateY(100%); }
          }`}</style>

        {/* Screen-reader loading status announcement */}
        <div aria-live="polite" aria-atomic="true" className="sr-only">
          {isLoading || signingInProvider !== null
            ? props.dictionary.profile.loginLoading
            : ""}
        </div>

        {/* Top HashChat text logo area */}
        <div className="flex flex-1 flex-col items-center justify-center gap-3 px-8 text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/mingle-icon.png"
            alt=""
            width={96}
            height={96}
            data-qa="login-brand-icon"
            onClick={handleBrandIconTap}
            className="h-24 w-24 rounded-[1.6rem] shadow-[0_14px_30px_rgba(120,53,15,0.28)]"
          />
          <span className="text-[2.8rem] font-extrabold leading-[1.08] text-[#2D2A1E]">
            HashChat
          </span>
          {/* What the app is for, before anything asks for a sign-in. */}
          <p data-qa="login-brand-tagline" className="max-w-[19rem] break-keep text-[1.05rem] font-bold leading-snug text-[#2D2A1E]">
            {resolveBrandTagline(props.locale)}
          </p>
          {/* A failed sign-in shows in red on a white pill so it stands out on the orange background. */}
          {socialSignInFailed || (props.authNotice && props.authNotice === resolveSignInFailedCopy(props.locale)) ? (
            <p
              role="alert"
              className="rounded-2xl bg-white px-4 py-2.5 text-base font-bold leading-snug text-[#E5262D] shadow-sm"
            >
              {resolveSignInFailedCopy(props.locale)}
            </p>
          ) : props.authNotice && signingInProvider === null && !isSigningIn ? (
            // Gone once a sign-in is under way (owner, 2026-11-25): the loading line below takes its place.
            <p className="text-[0.92rem] font-semibold leading-snug text-[#2D2A1E]/75">{props.authNotice}</p>
          ) : null}
          {/* Social sign-in in progress: the buttons below only dim, so say so here. */}
          {signingInProvider !== null ? (
            <div className="flex flex-col items-center justify-center gap-2 text-[#2D2A1E]/80">
              <Loader2 size={18} className="shrink-0 animate-spin" aria-hidden />
              <LoadingMessage
                login
                locale={props.locale}
                className="min-h-10 max-w-[18rem] text-center text-sm font-semibold leading-5"
              />
            </div>
          ) : null}
        </div>

        {/* Bottom panel stays mounted; only its inner content swaps conditionally */}
        <section
          aria-busy={isLoading || disabled}
          className={AUTH_GATE_PANEL_CLASSNAME}
          style={{ ...AUTH_GATE_PANEL_STYLE, minHeight: authPanelMinHeight }}
        >
          {isLoading ? (
            /* Loading state: spinner and a random loading line */
            <div className="flex flex-col items-center justify-center gap-2 py-3 text-sm text-white/60">
              <Loader2 size={18} className="animate-spin" aria-hidden />
              <LoadingMessage
                login
                locale={props.locale}
                className="min-h-10 max-w-[18rem] text-center text-sm leading-5"
              />
            </div>
          ) : (
            /* Sliding area for buttons and legal-agreement content */
            <div
              className="overflow-hidden"
              style={{ animation: "fade-in 0.25s ease both" }}
            >
              <div
                className="flex w-[200%] transition-transform duration-300 ease-out"
                style={{ transform: slideRowTransform(authPanelStep === "terms" ? 1 : 0, 2, textDirection) }}
              >
                <div className="w-1/2 shrink-0" style={{ display: "flex", flexDirection: "column", justifyContent: "center" }}>
                  {/* The "last used" badge sits on a button's top edge; room for it on the first one. */}
                  <div className={`space-y-3 ${lastSignInMethod ? "pt-2.5" : ""}`}>
                    {phoneButtonShown ? (
                      <button
                        type="button"
                        data-qa="auth-phone-button"
                        aria-label={phoneSignInCopy.button}
                        onClick={() => handleProviderSelect("phone")}
                        disabled={disabled}
                        className={`relative inline-flex w-full items-center justify-center rounded-2xl bg-[#FBBC32] font-bold text-slate-950 transition duration-200 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 ${phoneFirstSignIn ? "py-[1.1rem] text-[1.05rem]" : "py-[0.92rem] text-[0.95rem]"}`}
                      >
                        <span className="absolute start-5">
                          <Smartphone className="h-5 w-5" aria-hidden />
                        </span>
                        {phoneSignInCopy.button}
                        {lastSignInMethod === "phone" ? lastUsedBadge : null}
                      </button>
                    ) : null}
                    {phoneFirstSignIn && !otherSignInOpen ? (
                      <button
                        type="button"
                        data-qa="auth-other-ways"
                        onClick={() => setOtherSignInOpen(true)}
                        disabled={disabled}
                        className="inline-flex w-full items-center justify-center py-2 text-[0.92rem] font-semibold text-white/75 underline underline-offset-4 transition active:text-white disabled:opacity-50"
                      >
                        {phoneSignInCopy.otherWays}
                      </button>
                    ) : (<>
                    <button
                      type="button"
                      aria-label={
                        signingInProvider === "apple"
                          ? props.dictionary.profile.loginLoading
                          : props.dictionary.profile.loginApple
                      }
                      onClick={() => handleProviderSelect("apple")}
                      disabled={!props.appleOAuthEnabled || disabled}
                      className="relative inline-flex w-full items-center justify-center rounded-2xl bg-black py-[0.92rem] text-[0.95rem] font-semibold text-white transition duration-200 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <span className="absolute start-5">
                        <AppleMark />
                      </span>
                      {props.dictionary.profile.loginApple}
                      {lastSignInMethod === "apple" ? lastUsedBadge : null}
                    </button>

                    <button
                      type="button"
                      aria-label={
                        signingInProvider === "google"
                          ? props.dictionary.profile.loginLoading
                          : props.dictionary.profile.loginGoogle
                      }
                      onClick={() => handleProviderSelect("google")}
                      disabled={!props.googleOAuthEnabled || disabled}
                      className="relative inline-flex w-full items-center justify-center rounded-2xl bg-white py-[0.92rem] text-[0.95rem] font-semibold text-slate-800 transition duration-200 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <span className="absolute start-5">
                        <GoogleMark />
                      </span>
                      {props.dictionary.profile.loginGoogle}
                      {lastSignInMethod === "google" ? lastUsedBadge : null}
                    </button>

                    <button
                      type="button"
                      aria-label={props.dictionary.profile.loginEmail}
                      onClick={() => handleProviderSelect("email")}
                      disabled={disabled}
                      className="relative inline-flex w-full items-center justify-center rounded-2xl border border-white/15 bg-white/10 py-[0.92rem] text-[0.95rem] font-semibold text-white transition duration-200 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <span className="absolute start-5">
                        <Mail className="h-5 w-5" aria-hidden />
                      </span>
                      {props.dictionary.profile.loginEmail}
                      {lastSignInMethod === "email" ? lastUsedBadge : null}
                    </button>
                    </>)}

                    {!props.appleOAuthEnabled ? (
                      <p className="mt-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs leading-relaxed text-amber-300">
                        {props.dictionary.profile.appleNotConfigured}
                      </p>
                    ) : null}
                    {!props.googleOAuthEnabled ? (
                      <p className="mt-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs leading-relaxed text-amber-300">
                        {props.dictionary.profile.googleNotConfigured}
                      </p>
                    ) : null}
                  </div>
                </div>

                <div className="w-1/2 shrink-0 ps-4">
                  <div className="text-white">
                    <h2 className="text-[1.22rem] font-semibold leading-tight">
                      {props.dictionary.profile.serviceTermsTitle}
                    </h2>
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={hasAgreedAllRequiredTerms}
                      onClick={handleAgreeAllRequiredTerms}
                      disabled={disabled}
                      className="mt-4 flex h-10 w-full items-center gap-2.5 rounded-xl bg-white/8 px-3.5 text-start text-[0.9rem] font-semibold leading-none text-white transition disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      <AgreementCheckMark checked={hasAgreedAllRequiredTerms} disabled={disabled} />
                      <span className="inline-flex h-full items-center leading-none">
                        {props.dictionary.profile.agreeToAll}
                      </span>
                    </button>

                    <div className="mt-1.5 space-y-0.5">
                      <div className="flex items-center gap-2.5 px-1 py-1.5 text-[0.94rem] text-white/90">
                        <label className={`inline-flex shrink-0 ${disabled ? "cursor-not-allowed" : "cursor-pointer"}`}>
                          <input
                            type="checkbox"
                            checked={agreedPrivacy}
                            onChange={(event) => setAgreedPrivacy(event.target.checked)}
                            disabled={disabled}
                            aria-label={props.dictionary.profile.privacyPolicyRequired}
                            className="sr-only"
                          />
                          <AgreementCheckMark checked={agreedPrivacy} disabled={disabled} />
                        </label>
                        <button
                          type="button"
                          onClick={() => handleOpenLegalSheet("privacy")}
                          className="flex-1 text-start underline underline-offset-4"
                        >
                          {props.dictionary.profile.privacyPolicyRequired}
                        </button>
                      </div>
                      <div className="flex items-center gap-2.5 px-1 py-1.5 text-[0.94rem] text-white/90">
                        <label className={`inline-flex shrink-0 ${disabled ? "cursor-not-allowed" : "cursor-pointer"}`}>
                          <input
                            type="checkbox"
                            checked={agreedTerms}
                            onChange={(event) => setAgreedTerms(event.target.checked)}
                            disabled={disabled}
                            aria-label={props.dictionary.profile.termsOfUseRequired}
                            className="sr-only"
                          />
                          <AgreementCheckMark checked={agreedTerms} disabled={disabled} />
                        </label>
                        <button
                          type="button"
                          onClick={() => handleOpenLegalSheet("terms")}
                          className="flex-1 text-start underline underline-offset-4"
                        >
                          {props.dictionary.profile.termsOfUseRequired}
                        </button>
                      </div>
                    </div>

                    <button
                      type="button"
                      data-qa="auth-agree"
                      onClick={handleAgreeAndStart}
                      disabled={!selectedProvider || !hasAgreedAllRequiredTerms || disabled}
                      className="mt-2 inline-flex h-12 w-full items-center justify-center rounded-xl bg-[#FBBC32] px-3 text-[0.96rem] font-bold leading-none text-slate-950 transition active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-white/15 disabled:text-white/60 disabled:text-white/45"
                    >
                      {isSigningIn ? (
                        <Loader2 size={18} className="animate-spin" aria-hidden />
                      ) : (
                        <span className="inline-flex h-full items-center leading-none">
                          {props.dictionary.profile.agreeAndContinue}
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={handleBackToProviderSelect}
                      disabled={disabled}
                      className="mt-3 inline-flex w-full items-center justify-center py-1 text-center text-[0.9rem] text-white/70 transition hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {props.dictionary.profile.signInWithAnotherMethod}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </section>
        {legalSheetKind ? (
          <div
            className="absolute inset-0 z-40 flex items-end bg-black/55"
            style={{
              animation: isLegalSheetClosing
                ? "legal-overlay-out 0.22s ease both"
                : "legal-overlay-in 0.2s ease both",
            }}
            onClick={handleCloseLegalSheet}
          >
            <section
              role="dialog"
              aria-modal="true"
              aria-label={legalSheetTitle}
              onClick={(event) => event.stopPropagation()}
              className="flex h-[75vh] max-h-[75vh] w-full flex-col overflow-hidden rounded-t-[1.1rem] bg-[#111214] pb-[env(safe-area-inset-bottom)]"
              style={{
                animation: isLegalSheetClosing
                  ? "legal-sheet-out 0.24s cubic-bezier(0.4, 0, 0.2, 1) both"
                  : "legal-sheet-in 0.28s cubic-bezier(0.22, 1, 0.36, 1) both",
              }}
            >
              <div className="relative flex items-center justify-center border-b border-white/10 px-4 py-4">
                <button
                  type="button"
                  onClick={handleCloseLegalSheet}
                  aria-label={props.dictionary.profile.closeLegalSheet}
                  className="absolute start-4 inline-flex h-11 w-11 items-center justify-center rounded-full bg-white/10 text-white/90 transition hover:bg-white/20"
                >
                  <X size={24} strokeWidth={2.35} />
                </button>
                <p className="text-[0.9rem] font-semibold text-white/90">
                  {legalSheetTitle}
                </p>
              </div>
              <iframe
                title={legalSheetTitle}
                src={legalSheetUrl}
                className="min-h-0 w-full flex-1 bg-white"
              />
            </section>
          </div>
        ) : null}
        {isPhoneSheetOpen ? (
          <PhoneVerifySheet
            copy={phoneSheetCopy}
            locale={props.locale}
            sendPath="/phone/sign-in"
            koreaOnly={!phoneSignInWorldwide}
            confirmCode={confirmPhoneSignIn}
            onClose={() => setIsPhoneSheetOpen(false)}
            onVerified={() => {}}
          />
        ) : null}
        {isEmailSheetOpen ? (
          <div
            className="absolute inset-0 z-50 flex items-end bg-black/55"
            style={{
              animation: isEmailSheetClosing
                ? "email-overlay-out 0.22s ease both"
                : "email-overlay-in 0.2s ease both",
              paddingBottom: emailSheetKeyboardInsetPx,
            }}
            onClick={handleCloseEmailSheet}
          >
            <section
              role="dialog"
              aria-modal="true"
              aria-label={props.dictionary.profile.loginEmail}
              onClick={(event) => event.stopPropagation()}
              className="max-h-[88vh] w-full overflow-hidden rounded-t-[1.15rem] bg-white text-slate-900 shadow-2xl"
              style={{
                animation: isEmailSheetClosing
                  ? "email-sheet-out 0.24s cubic-bezier(0.4, 0, 0.2, 1) both"
                  : "email-sheet-in 0.28s cubic-bezier(0.22, 1, 0.36, 1) both",
                maxHeight: emailSheetKeyboardInsetPx > 0
                  ? `calc(88vh - ${emailSheetKeyboardInsetPx}px)`
                  : undefined,
              }}
            >
              <div className="overflow-hidden">
                <div
                  className="flex w-[300%] transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
                  style={{ transform: slideRowTransform(emailSheetSlideIndex, 3, textDirection) }}
                >
                  <div className="min-h-0 max-h-[88vh] w-1/3 shrink-0 overflow-y-auto overscroll-contain px-5 pb-[calc(1.4rem+env(safe-area-inset-bottom))] pt-4">
                    <div className="relative">
                      <h2 className="text-[2rem] font-bold leading-tight">
                        {props.dictionary.profile.emailAuthLoginTitle}
                      </h2>
                      <p className="mt-2 text-[1.1rem] text-slate-500">
                        {props.dictionary.profile.emailAuthLoginSubtitle}
                      </p>
                      <button
                        type="button"
                        onClick={handleCloseEmailSheet}
                        disabled={emailSheetDisabled}
                        aria-label={props.dictionary.profile.closeEmailAuthSheet}
                        className="absolute -end-1 top-0 inline-flex h-10 w-10 items-center justify-center rounded-full text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        <X size={26} strokeWidth={2.2} />
                      </button>
                    </div>

                    <form className="mt-6" onSubmit={handleEmailSignInSubmit}>
                      <label className="text-[0.82rem] font-semibold text-slate-800">
                        {props.dictionary.profile.emailFieldLabel}
                      </label>
                      <input
                        value={loginEmail}
                        onChange={(event) => {
                          setLoginEmail(event.target.value);
                          setEmailAuthErrorCode(null);
                        }}
                        disabled={emailSheetDisabled}
                        autoComplete="email"
                        inputMode="email"
                        className="mt-2 h-12 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 text-[1rem] text-slate-900 outline-none transition focus:border-slate-400 focus:bg-white"
                        placeholder={props.dictionary.profile.emailFieldPlaceholder}
                      />

                      <div className="mt-5 flex items-center justify-between gap-3">
                        <label className="text-[0.82rem] font-semibold text-slate-800">
                          {props.dictionary.profile.passwordFieldLabel}
                        </label>
                        <button
                          type="button"
                          onClick={() => handleSwitchEmailSheetMode("forgot")}
                          disabled={emailSheetDisabled}
                          className="text-[0.82rem] font-medium text-slate-500 underline underline-offset-4 transition hover:text-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          {props.dictionary.profile.emailForgotPasswordLink}
                        </button>
                      </div>
                      <input
                        value={loginPassword}
                        onChange={(event) => {
                          setLoginPassword(event.target.value);
                          setEmailAuthErrorCode(null);
                        }}
                        disabled={emailSheetDisabled}
                        autoComplete="current-password"
                        type="password"
                        className="mt-2 h-12 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 text-[1rem] text-slate-900 outline-none transition focus:border-slate-400 focus:bg-white"
                        placeholder={props.dictionary.profile.passwordFieldPlaceholder}
                      />

                      {emailAuthErrorCode ? (
                        <p role="alert" className="mt-3 break-keep text-sm leading-relaxed text-rose-600">{emailAuthErrorMessage}</p>
                      ) : null}
                      {emailAuthErrorCode === "sign_in_failed" ? (
                        <button
                          type="button"
                          data-qa="email-sign-up-instead"
                          onClick={handleSignUpInstead}
                          disabled={emailSheetDisabled}
                          className="mt-3 inline-flex h-12 w-full items-center justify-center rounded-xl border border-slate-300 bg-white text-[1rem] font-semibold text-slate-900 transition active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          {emailSignInFailedCopy.signUp}
                        </button>
                      ) : null}

                      <button
                        type="submit"
                        disabled={emailSheetDisabled}
                        className="mt-5 inline-flex h-12 w-full items-center justify-center rounded-xl bg-[#111111] text-[1rem] font-semibold text-white transition active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-slate-400"
                      >
                        {isEmailSubmitting ? (
                          <Loader2 size={18} className="animate-spin" aria-hidden />
                        ) : (
                          props.dictionary.profile.emailSignInAction
                        )}
                      </button>

                      <div className="mt-6 flex items-center gap-3 text-[0.9rem] text-slate-500">
                        <span className="h-px flex-1 bg-slate-200" />
                        <span>{props.dictionary.profile.orLabel}</span>
                        <span className="h-px flex-1 bg-slate-200" />
                      </div>

                      <p className="mt-5 text-center text-[1rem] text-slate-500">
                        {props.dictionary.profile.emailNoAccountPrompt}{" "}
                        <button
                          type="button"
                          onClick={handleSignUpInstead}
                          disabled={emailSheetDisabled}
                          className="font-semibold text-slate-900 underline underline-offset-4 disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          {props.dictionary.profile.emailCreateAccountLink}
                        </button>
                      </p>
                    </form>
                  </div>

                  <div className="min-h-0 max-h-[88vh] w-1/3 shrink-0 overflow-y-auto overscroll-contain px-5 pb-[calc(1.4rem+env(safe-area-inset-bottom))] pt-4">
                    <div className="relative">
                      <h2 className="text-[1.85rem] font-bold leading-tight">
                        {props.dictionary.profile.emailAuthSignupTitle}
                      </h2>
                      <p className="mt-2 text-[1rem] leading-relaxed text-slate-500">
                        {props.dictionary.profile.emailAuthSignupSubtitle}
                      </p>
                      <button
                        type="button"
                        onClick={handleCloseEmailSheet}
                        disabled={emailSheetDisabled}
                        aria-label={props.dictionary.profile.closeEmailAuthSheet}
                        className="absolute -end-1 top-0 inline-flex h-10 w-10 items-center justify-center rounded-full text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        <X size={26} strokeWidth={2.2} />
                      </button>
                    </div>

                    <form className="mt-6" onSubmit={handleEmailSignUpSubmit}>
                      <label className="text-[0.82rem] font-semibold text-slate-800">
                        {props.dictionary.profile.emailFieldLabel}
                      </label>
                      <input
                        value={signupEmail}
                        onChange={(event) => {
                          setSignupEmail(event.target.value);
                          setEmailAuthErrorCode(null);
                        }}
                        disabled={emailSheetDisabled}
                        autoComplete="email"
                        inputMode="email"
                        className="mt-2 h-12 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 text-[1rem] text-slate-900 outline-none transition focus:border-slate-400 focus:bg-white"
                        placeholder={props.dictionary.profile.emailFieldPlaceholder}
                      />

                      <label className="mt-4 block text-[0.82rem] font-semibold text-slate-800">
                        {props.dictionary.profile.nameFieldLabel}
                      </label>
                      <input
                        value={signupName}
                        onChange={(event) => {
                          setSignupName(event.target.value);
                          setEmailAuthErrorCode(null);
                        }}
                        disabled={emailSheetDisabled}
                        autoComplete="name"
                        className="mt-2 h-12 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 text-[1rem] text-slate-900 outline-none transition focus:border-slate-400 focus:bg-white"
                        placeholder={props.dictionary.profile.nameFieldPlaceholder}
                      />

                      <label className="mt-4 block text-[0.82rem] font-semibold text-slate-800">
                        {props.dictionary.profile.passwordFieldLabel}
                      </label>
                      <input
                        value={signupPassword}
                        onChange={(event) => {
                          setSignupPassword(event.target.value);
                          setEmailAuthErrorCode(null);
                        }}
                        onKeyDown={(event) => {
                          if (event.key === "Enter") {
                            event.preventDefault();
                            signupPasswordConfirmRef.current?.focus();
                          }
                        }}
                        onFocus={(event) => {
                          event.target.scrollIntoView({ block: "center", behavior: "smooth" });
                        }}
                        disabled={emailSheetDisabled}
                        autoComplete="new-password"
                        type="password"
                        enterKeyHint="next"
                        className="mt-2 h-12 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 text-[1rem] text-slate-900 outline-none transition focus:border-slate-400 focus:bg-white"
                        placeholder={props.dictionary.profile.passwordFieldPlaceholder}
                      />

                      <label className="mt-4 block text-[0.82rem] font-semibold text-slate-800">
                        {props.dictionary.profile.passwordConfirmFieldLabel}
                      </label>
                      <input
                        ref={signupPasswordConfirmRef}
                        value={signupPasswordConfirm}
                        onChange={(event) => {
                          setSignupPasswordConfirm(event.target.value);
                          setEmailAuthErrorCode(null);
                        }}
                        onFocus={(event) => {
                          event.target.scrollIntoView({ block: "center", behavior: "smooth" });
                        }}
                        disabled={emailSheetDisabled}
                        autoComplete="new-password"
                        type="password"
                        enterKeyHint="done"
                        className="mt-2 h-12 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 text-[1rem] text-slate-900 outline-none transition focus:border-slate-400 focus:bg-white"
                        placeholder={props.dictionary.profile.passwordConfirmFieldPlaceholder}
                      />

                      {emailAuthErrorCode ? (
                        <p className="mt-3 text-sm text-rose-600">{emailAuthErrorMessage}</p>
                      ) : null}

                      <button
                        type="submit"
                        disabled={emailSheetDisabled}
                        className="mt-6 inline-flex h-12 w-full items-center justify-center rounded-xl bg-[#111111] text-[1rem] font-semibold text-white transition active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-slate-400"
                      >
                        {isEmailSubmitting ? (
                          <Loader2 size={20} className="animate-spin text-white" aria-hidden />
                        ) : (
                          props.dictionary.profile.emailAuthSignupTitle
                        )}
                      </button>

                      <div className="mt-6 flex items-center gap-3 text-[0.9rem] text-slate-500">
                        <span className="h-px flex-1 bg-slate-200" />
                        <span>{props.dictionary.profile.orLabel}</span>
                        <span className="h-px flex-1 bg-slate-200" />
                      </div>

                      <p className="mt-5 text-center text-[1rem] text-slate-500">
                        {props.dictionary.profile.emailAlreadyAccountPrompt}{" "}
                        <button
                          type="button"
                          onClick={handleSignInInstead}
                          disabled={emailSheetDisabled}
                          className="font-semibold text-slate-900 underline underline-offset-4 disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          {props.dictionary.profile.emailSignInAction}
                        </button>
                      </p>
                    </form>
                  </div>

                  <div className="min-h-0 max-h-[88vh] w-1/3 shrink-0 overflow-y-auto overscroll-contain px-5 pb-[calc(1.4rem+env(safe-area-inset-bottom))] pt-4">
                    <div className="relative flex items-start justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => handleSwitchEmailSheetMode("login")}
                        disabled={emailSheetDisabled}
                        aria-label={props.dictionary.profile.emailBackLabel}
                        className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        <ArrowLeft className="rtl:-scale-x-100" size={24} strokeWidth={2.2} />
                      </button>
                      <div className="min-w-0 flex-1">
                        <h2 className="text-[2rem] font-bold leading-tight">
                          {props.dictionary.profile.emailAuthForgotTitle}
                        </h2>
                        <p className="mt-2 text-[1.1rem] text-slate-500">
                          {props.dictionary.profile.emailAuthForgotSubtitle}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleCloseEmailSheet}
                        disabled={emailSheetDisabled}
                        aria-label={props.dictionary.profile.closeEmailAuthSheet}
                        className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        <X size={26} strokeWidth={2.2} />
                      </button>
                    </div>

                    <form className="mt-6" onSubmit={handleEmailForgotPasswordSubmit}>
                      <label className="text-[0.82rem] font-semibold text-slate-800">
                        {props.dictionary.profile.emailFieldLabel}
                      </label>
                      <input
                        value={forgotPasswordEmail}
                        onChange={(event) => {
                          setForgotPasswordEmail(event.target.value);
                          setEmailAuthErrorCode(null);
                        }}
                        disabled={emailSheetDisabled}
                        autoComplete="email"
                        inputMode="email"
                        className="mt-2 h-12 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 text-[1rem] text-slate-900 outline-none transition focus:border-slate-400 focus:bg-white"
                        placeholder={props.dictionary.profile.emailFieldPlaceholder}
                      />

                      {emailAuthErrorCode ? (
                        <p className="mt-3 text-sm text-rose-600">{emailAuthErrorMessage}</p>
                      ) : null}

                      <button
                        type="submit"
                        disabled={emailSheetDisabled}
                        className="mt-5 inline-flex h-12 w-full items-center justify-center rounded-xl bg-[#111111] text-[1rem] font-semibold text-white transition active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-slate-400"
                      >
                        {isEmailSubmitting ? (
                          <Loader2 size={18} className="animate-spin" aria-hidden />
                        ) : (
                          props.dictionary.profile.emailSendResetAction
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleSwitchEmailSheetMode("login")}
                        disabled={emailSheetDisabled}
                        className="mt-5 inline-flex w-full items-center justify-center text-[1rem] font-medium text-slate-600 underline underline-offset-4 transition hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {props.dictionary.profile.emailBackToLoginLink}
                      </button>
                    </form>
                  </div>
                </div>
              </div>
            </section>
          </div>
        ) : null}
      </main>
    );
  }

  if (props.authOnly) {
    return null;
  }

  return (
    <main className="h-full min-h-0 w-full overflow-hidden bg-white text-slate-900">
      {isLiveDemoMounted ? (
        <MessageReactionsProvider conversationId={props.conversationId} active={props.isVisible !== false} enabled={status === "authenticated" && !props.isBlockedCounterpart}>
        <MessageRecallProvider conversationId={props.conversationId} enabled={status === "authenticated"}>
        <MessageRetranslateProvider conversationId={props.conversationId} enabled={status === "authenticated"}>
        <MessageReadReceiptsProvider
          conversationId={props.conversationId}
          active={props.isVisible !== false}
          enabled={status === "authenticated" && props.isMultiMember === true}
          viewerUserId={typeof session?.user?.id === "string" ? session.user.id : null}
        >
        <LivePhoneDemo
          ref={livePhoneDemoRef}
          enableAutoTTS
          uiLocale={props.locale}
          dictionary={props.dictionary}
          usageLimitReachedLabel={props.dictionary.demo.usageLimitReached}
          usageLimitRetryHintLabel={props.dictionary.demo.usageLimitRetryHint}
          connectingLabel={props.dictionary.demo.connecting}
          connectionFailedLabel={props.dictionary.demo.connectionFailed}
          switchLiveRoomToastLabel={
            props.dictionary.conversations?.switchLiveRoomToastLabel
            ?? "Stopped the live room and started STT here."
          }
          muteTtsLabel={props.dictionary.demo.muteTts}
          unmuteTtsLabel={props.dictionary.demo.unmuteTts}
          textSizeLabel={props.dictionary.demo.textSizeLabel}
          silenceFinalizeLabel={props.dictionary.demo.silenceFinalizeLabel}
          sttSegmentationModeLabel={props.dictionary.demo.sttSegmentationModeLabel}
          sttSegmentationModeEndLabel={props.dictionary.demo.sttSegmentationModeEndLabel}
          sttSegmentationModeFinLabel={props.dictionary.demo.sttSegmentationModeFinLabel}
          endpointTuningLabel={props.dictionary.demo.endpointTuningLabel}
          endpointTuningShortLabel={props.dictionary.demo.endpointTuningShortLabel ?? "Short"}
          endpointTuningLongLabel={props.dictionary.demo.endpointTuningLongLabel ?? "Long"}
          translationModelLabel={props.dictionary.demo.translationModelLabel}
          ttsModelLabel={props.dictionary.demo.ttsModelLabel}
          adBannerPositionLabel={props.dictionary.demo.adBannerPositionLabel}
          adBannerPositionTopLabel={props.dictionary.demo.adBannerPositionTopLabel}
          adBannerPositionBottomLabel={props.dictionary.demo.adBannerPositionBottomLabel}
          silenceFinalizeLockedMessage={silenceSliderUpgradeCopy.message}
          silenceFinalizeLockedButtonLabel={silenceSliderUpgradeCopy.buttonLabel}
          menuLabel={props.dictionary.profile.menuLabel}
          logoutLabel={props.dictionary.profile.logout}
          deleteAccountLabel={props.dictionary.profile.deleteAccount}
          deleteAccountConfirmMessage={props.dictionary.profile.deleteAccountConfirm}
          deleteAccountConfirmLabel={props.dictionary.profile.deleteAccountConfirmAction}
          deleteAccountCancelLabel={props.dictionary.profile.deleteAccountCancel}
          onLogout={handleSignOut}
          onDeleteAccount={handleDeleteAccount}
          defaultFeedbackEmail={typeof session?.user?.email === "string" ? session.user.email : ""}
          isAuthActionPending={isDeletingAccount}
          showMenuButton={!props.trial}
          showAccountActions={status === "authenticated" && !props.trial}
          enableAccountPreferencesSync={!props.trial}
          headerAccessory={props.trial?.headerAccessory}
          trialSpeechLength={props.trial?.speechLength}
          trialTopInsetPx={props.trial?.topInsetPx}
          trialHighlightStart={props.trial?.highlightStart}
          headerMode={props.headerMode}
          backButtonLabel={props.dictionary.profile.emailBackLabel}
          onBack={props.onBack}
          onConversationDeleted={props.onConversationDeleted}
          onConversationTitleChange={props.onConversationTitleChange}
          onConversationRemoveRequested={props.onConversationRemoveRequested}
          conversationTitle={props.conversationTitle}
          conversationId={props.conversationId}
          preferredDisplayLanguage={props.preferredDisplayLanguage}
          preferredDisplayLanguages={props.preferredDisplayLanguages}
          sessionKeyOverride={props.sessionKeyOverride}
          storageNamespace={props.storageNamespace}
          initialOtherMembers={props.initialOtherMembers}
          initialSelectedLanguages={props.initialSelectedLanguages}
          initialOwnSelectedLanguages={props.initialOwnSelectedLanguages}
          selectedLanguagesAttribution={props.selectedLanguagesAttribution}
          initialSpeechLanguages={props.initialSpeechLanguages}
          initialTranslationLanguagesLinked={props.initialTranslationLanguagesLinked}
          initialDefaultDisplayLanguage={props.initialDefaultDisplayLanguage}
          isVisible={props.isVisible}
          speechLengthIntro={props.speechLengthIntro}
          onFirstSpeakCompleted={props.onFirstSpeakCompleted}
          enableNativeBannerBridge={props.enableNativeBannerBridge}
          onStartRecordingRequested={props.onStartRecordingRequested}
          onSttSessionRunningChange={props.onSttSessionRunningChange}
          onSttListeningChange={props.onSttListeningChange}
          onLatestUtteranceChange={props.onLatestUtteranceChange}
          onLatestUtterancePreviewChange={props.onLatestUtterancePreviewChange}
          onConversationStatsChange={props.onConversationStatsChange}
          onSelectedLanguagesChange={props.onSelectedLanguagesChange}
          onSpeechLanguagesChange={props.onSpeechLanguagesChange}
          onTranslationLanguagesLinkedChange={props.onTranslationLanguagesLinkedChange}
          onDefaultDisplayLanguageChange={props.onDefaultDisplayLanguageChange}
          onOpenProfile={props.onOpenProfile}
          isBlockedCounterpart={props.isBlockedCounterpart}
          initialIsPublicRoom={props.initialIsPublicRoom}
          initialIsVoiceRoom={props.initialIsVoiceRoom}
          initialIsDuoCall={props.initialIsDuoCall}
          alwaysInVoiceTalk={props.alwaysInVoiceTalk}
          onOpenOtherRoom={props.onOpenOtherRoom}
          initialUnreadMessageCount={props.initialUnreadMessageCount}
          isMultiMember={props.isMultiMember}
        />
        </MessageReadReceiptsProvider>
        </MessageRetranslateProvider>
        </MessageRecallProvider>
        </MessageReactionsProvider>
      ) : (
        <div className="flex h-full min-h-0 w-full items-center justify-center bg-white text-slate-400">
          <Loader2 size={24} className="animate-spin" aria-hidden />
        </div>
      )}
    </main>
  );
});

export default MingleHome;
