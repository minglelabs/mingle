"use client";

import { ExploreVisibilitySwitch } from "@/components/explore/explore-visibility";
import AdBannerPositionSetting from "@/components/account/ad-banner-position-setting";
import { checkPhotoForFace } from "@/lib/native-face-check";
import BottomTabBar, { buildNativeAwareTabPath } from "@/components/bottom-tab-bar";
import type { ConversationChannelSummary } from "@/lib/app-conversations";
import ProfileImageCropper, {
  type ProfileImageCropperChange,
} from "@/components/profile-image-cropper";
import ProfileImagePreview from "@/components/profile-image-preview";
import SignInMethodsSheet from "@/components/account/sign-in-methods-sheet";
import { resolveSignInMethodsCopy } from "@/i18n/sign-in-methods-copy";
import {
  clearMyPageProfileCache,
  createEmptyMyPageProfile,
  readMyPageProfileCache,
  readMyPageProfileMemoryCache,
  writeMyPageProfileCache,
  type MyPageProfileRecord,
} from "@/components/my-page-profile-cache";
import ProfileShareScreen from "@/components/profile-share-screen";
import FollowListScreen from "@/components/follow-list-screen";
import ProfileBio from "@/components/profile-bio";
import { BIO_CHANGED_EVENT } from "@/lib/profile-bio";
import PublicUserProfileScreen from "@/components/public-user-profile-screen";
import ProfileFeedbackContent from "@/components/profile-feedback-content";
import ProfileUsageContent from "@/components/profile-usage-content";
import ProfileLocation from "@/components/profile-location";
import ProfilePostGrid from "@/components/search/profile-post-grid";
import { useIsPostingFeedSupported } from "@/components/feed/use-posting-feed-guard";
import LanguagePreferencePicker from "@/components/language-preference-picker";
import LanguageLevelPicker from "@/components/language-level-picker";
import ProfileLanguageLevels from "@/components/profile-language-levels";
import { MAX_INTEREST_LANGUAGES, sanitizeInterestLanguages, type InterestLanguage } from "@/lib/interest-languages";
import { resolveInterestLanguageCopy } from "@/i18n/interest-language-copy";
import InterestLanguageSheet from "@/components/interest-language-sheet";
import LanguageFlag from "@/components/language-flag";
import SignupBirthDatePicker from "@/components/signup-birth-date-picker";
import ProfileGenderPicker from "@/components/profile-gender-picker";
import ProfileNationalityPicker from "@/components/profile-nationality-picker";
import ProfileNationalityBadge from "@/components/profile-nationality-badge";
import { resolveProfileNationalityCopy } from "@/i18n/profile-nationality-copy";
import { normalizeNationalityCountry, resolveNationalityCountry } from "@/lib/nationality";
import ProfileGenderAgeBadge from "@/components/profile-gender-age-badge";
import MemberNumberLine from "@/components/member-number-line";
import { resolveProfileGenderCopy } from "@/i18n/profile-gender-copy";
import { normalizeProfileGender, type ProfileGender } from "@/lib/profile-gender";
import { resolveLivePhoneDemoRoomManagementCopy } from "@/components/LivePhoneDemo/live-phone-demo.room-management-copy";
import { resolveLivePhoneDemoFeedbackCopy } from "@/components/LivePhoneDemo/live-phone-demo.feedback-copy";
import { EarphoneMicrophoneSettingControl } from "@/components/LivePhoneDemo/EarphoneMicrophoneSetting";
import { resolveLivePhoneDemoEarphoneModeCopy } from "@/i18n/live-phone-demo-earphone-mode-copy";
import {
  NativeAppUpdateCard,
  openNativeAppUpdateStore,
  useNativeAppUpdateCardContent,
} from "@/components/native-app-update-card";
import { isNativeUiBridgeEnabledFromSearch } from "@/components/LivePhoneDemo/live-phone-demo.native-ui.logic";
import { PRIMARY_UI_LANGUAGE_OPTIONS, type AppDictionary, type AppLocale, type PrimaryUiLocale } from "@/i18n";
import { storeAppLocale } from "@/components/app-locale-preference-sync";
import { DEFAULT_CONVERSATION_LANGUAGES_SYNC_EVENT } from "@/components/LivePhoneDemo/live-phone-demo.preferences";
import { buildClientApiPath } from "@/lib/api-contract";
import { hasSocialLinks, sanitizeSocialLinks } from "@/lib/social-links";
import { resolveSocialLinksCopy } from "@/i18n/social-links-copy";
import { ProfileSocialLinks } from "@/components/profile-social-links";
import SocialLinksEditSheet from "@/components/social-links-edit-sheet";
import { unregisterNativePushToken } from "@/lib/native-push";
import { openInviteScreen } from "@/lib/native-invite";
import { resolveInviteTicketCopy } from "@/i18n/invite-ticket-copy";
import { resetMinglePostHogIdentity } from "@/lib/posthog-client";
import SlideSurface from "@/components/slide-surface";
import AccountExitSurvey from "@/components/account/account-exit-survey";
import type { AccountExitAction, AccountExitSurveyAnswer } from "@/lib/account-exit-survey";
import {
  consumeSlideSurfaceHistoryForScope,
  pushSlideSurfaceHistory,
  readSlideSurfaceHistory,
  readSlideSurfaceHistoryForScope,
  replaceSlideSurfaceHistory,
} from "@/lib/slide-surface-history";
import {
  DIRECT_CONVERSATION_NAVIGATION_GUARD_MS,
  replaceWithConversationListThenPush,
} from "@/lib/direct-conversation-navigation";
import {
  buildProfileImageTransform,
  DEFAULT_PROFILE_IMAGE_CROP,
  normalizeProfileImageCrop,
  type ProfileImageCrop,
  type ProfileImageCropInput,
} from "@/lib/profile-image-crop";
import {
  MAX_STT_LANGUAGE_SELECTION,
  deriveDefaultConversationLanguages,
  getSttLanguageDisplayName,
  sanitizeSttLanguageSelection,
  type SttLanguageCode,
} from "@/lib/stt-languages";
import { formatHandle, HANDLE_MAX_LENGTH } from "@/lib/handles";
import { motion } from "framer-motion";
import {
  formatBirthDate,
  isOldEnoughForSignup,
  parseBirthDate,
  type BirthDateParts,
} from "@/lib/birth-date";
import { resolveSignupCopy } from "@/i18n/signup-copy";
import { resolveProfileManagementCopy } from "@/i18n/profile-management-copy";
import { resolveNotificationCopy } from "@/i18n/notification-copy";
import { checkProfileLocationPermission } from "@/components/profile-location";
import {
  normalizeProfileLocation,
  type ProfileLocationRecord,
} from "@/lib/profile-location";
import {
  type NativeLocationPermission,
} from "@/lib/native-location";
import {
  postNativeAndroidBackCapability,
  registerNativeBackHandler,
} from "@/lib/native-back-handler";
import CoinBalanceChip, { formatCoinCount } from "@/components/coins/coin-balance-chip";
import HashSeedIcon from "@/components/coins/hash-seed-icon";
import AttendanceStampSheet from "@/components/coins/attendance-stamp-sheet";
import { getCoinCopy } from "@/i18n/coin-copy";
import { isCoinBillingActive, openCoinStore, useCoinWallet } from "@/lib/coin-wallet-client";
import { resolveContactSyncCopy } from "@/i18n/contact-sync-copy";
import { resolveActivityPostsCopy } from "@/i18n/activity-posts-copy";
import { openContactSync } from "@/lib/native-contacts";
import PhoneVerifySheet from "@/components/contacts/phone-verify-sheet";
import { resolveVerificationBadgesCopy } from "@/i18n/verification-badges-copy";
import { resolvePeopleSafetyCopy } from "@/i18n/people-safety-copy";
import ProfileVisitorsSection from "@/components/profile-visitors-section";
import { resolvePhoneFriendsCopy } from "@/i18n/phone-friends-copy";
import { resolvePhoneGateCopy } from "@/i18n/phone-gate-copy";
import { isKoreanUser } from "@/lib/korean-signup";
import StaffAdminEntry from "@/components/staff-admin-entry";
import { Archive, BarChart3, Bell, Check, Heart, MessageSquareText, ScanFace, Smartphone, ChevronLeft, ChevronRight, Contact, EyeOff, Headphones, Languages, Loader2, LogOut, Menu, MessageCircle, Pencil, Plus, Siren, SquarePen, Ticket, Trash2, UserRound, UserRoundX, X } from "lucide-react";
import { resolveSelfieVerifyCopy } from "@/i18n/selfie-verify-copy";
import { resolveProfileLockedNote } from "@/i18n/profile-locked-copy";
import { resolveProfileHeightCopy } from "@/i18n/profile-height-copy";
import { DEFAULT_HEIGHT_CM, normalizeHeightCm } from "@/lib/profile-height";
import ProfileHeightWheel, { NO_HEIGHT } from "@/components/profile-height-wheel";
import dynamic from "next/dynamic";
const SelfieVerifyScreen = dynamic(() => import("@/components/selfie-verify-screen"), { ssr: false });
import { isMyPostsSection, postViewerHref, type MyPostsSection } from "@/lib/feed-routes";
import { useHistorySurface } from "@/lib/use-history-surface";
import MyPostsScreen, { startMyPostsAnew } from "@/components/compose/my-posts-screen";
import ComposeOverlay from "@/components/compose/compose-overlay";
import PublishStatusBanner from "@/components/compose/publish-status-banner";
import { clearPublishJob, onPublishSuccess } from "@/components/compose/publish-store";
import { feedCopy } from "@/i18n/feed-copy";
import { composeCopy } from "@/i18n/compose-copy";
import AccountBadge from "@/components/posts/account-badge";
import IdentityRow from "@/components/posts/identity-row";
import { resolveAccountBadge, withAccountBadgeLabel } from "@/lib/account-badge";
import { signOut, useSession } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

type MyPageProps = {
  dictionary: AppDictionary;
  initialProfile: ProfileRecord | null;
  locale: AppLocale;
};

type ProfileRecord = MyPageProfileRecord;

type ProfileDraft = {
  imageFile: File | null;
  imageCrop: ProfileImageCrop;
  handle: string;
  name: string;
  bio: string;
  nationality: SttLanguageCode | null;
  nationalityCountry: string | null;
  primaryLanguages: SttLanguageCode[];
  birthDate: BirthDateParts | null;
  gender: ProfileGender | null;
  heightCm: number | null;
};

const NO_INTEREST_LANGUAGES: readonly InterestLanguage[] = [];

const DEFAULT_PROFILE_EDIT_BIRTH_DATE: BirthDateParts = {
  year: 2000,
  month: 1,
  day: 1,
};

function parseProfileBirthDate(value: unknown): BirthDateParts | null {
  const parsed = parseBirthDate(value);
  return parsed
    ? {
        year: parsed.getUTCFullYear(),
        month: parsed.getUTCMonth() + 1,
        day: parsed.getUTCDate(),
      }
    : null;
}

type ProfileSaveResult = "saved" | "handle_taken" | "handle_invalid" | "failed";

type ProfileLocationPatchContext = {
  operation: "permission_sync" | "save" | "clear";
  requestId?: string;
};

const PROFILE_LOCATION_PATCH_TIMEOUT_MS = 10_000;

async function patchProfileLocation(
  body: Record<string, unknown>,
  context: ProfileLocationPatchContext,
): Promise<Response> {
  const controller = new AbortController();
  const startedAtMs = Date.now();
  let didTimeout = false;
  const timeoutId = window.setTimeout(() => {
    didTimeout = true;
    controller.abort();
  }, PROFILE_LOCATION_PATCH_TIMEOUT_MS);

  console.info("[ProfileLocation] profile_patch_start", {
    operation: context.operation,
    requestId: context.requestId ?? "",
  });
  try {
    const response = await fetch(buildClientApiPath("/profile"), {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    console.info("[ProfileLocation] profile_patch_response", {
      operation: context.operation,
      requestId: context.requestId ?? "",
      status: response.status,
      durationMs: Date.now() - startedAtMs,
    });
    return response;
  } catch (error: unknown) {
    console.warn("[ProfileLocation] profile_patch_failed", {
      operation: context.operation,
      requestId: context.requestId ?? "",
      durationMs: Date.now() - startedAtMs,
      reason: didTimeout
        ? "timeout"
        : error instanceof Error ? error.message : String(error),
    });
    throw error;
  } finally {
    window.clearTimeout(timeoutId);
  }
}

const MY_PAGE_SURFACE_SCOPE = "mypage";
const MY_PAGE_SETTINGS_SCOPE = "mypage-settings";
const MY_PAGE_PROFILE_EDIT_SURFACE_ID = "profile-edit";
const MY_PAGE_PROFILE_SETTINGS_SURFACE_ID = "profile-settings";
const MY_PAGE_PROFILE_SHARE_SURFACE_ID = "profile-share";
const MY_PAGE_FOLLOW_LIST_SURFACE_ID = "follow-list";
const MY_PAGE_PUBLIC_PROFILE_SURFACE_ID = "public-profile";
const MY_PAGE_MANAGEMENT_SURFACE_ID = "management";
const MY_PAGE_POSTS_SURFACE_ID = "my-posts";

type BlockedUserRecord = {
  id: string;
  createdAt: string;
  user: {
    id: string;
    handle: string | null;
    name: string | null;
    image: string | null;
    /** Badge flags; absent means false. */
    isOfficial?: boolean;
    isOperator?: boolean;
  };
};

type ReportRecord = {
  id: string;
  reason: string;
  message: string | null;
  status: string;
  createdAt: string;
  updatedAt: string;
  reportedUser: {
    id: string;
    handle: string | null;
    name: string | null;
    image: string | null;
    /** Badge flags; absent means false. */
    isOfficial?: boolean;
    isOperator?: boolean;
  };
  replies: Array<{
    id: string;
    authorType: string;
    message: string;
    createdAt: string;
  }>;
};

type SessionStatus = "loading" | "authenticated" | "unauthenticated";
type ManagementLoadState = "idle" | "loading" | "ready" | "unauthorized" | "error";
type ProfileManagementPage = "blocked" | "reports" | "language" | "primaryLanguages" | "interestLanguages" | "defaultLanguages" | "usage" | "feedback";

function isProfileManagementPage(value: string | undefined): value is ProfileManagementPage {
  return value === "blocked"
    || value === "reports"
    || value === "language"
    || value === "primaryLanguages"
    || value === "interestLanguages"
    || value === "defaultLanguages"
    || value === "usage"
    || value === "feedback";
}

type NativeBridgeWindow = Window & {
  ReactNativeWebView?: {
    postMessage?: (message: string) => void;
  };
};

function isNativeAppRuntimeSignalPresent(): boolean {
  if (typeof window === "undefined") return false;
  const nativeWindow = window as NativeBridgeWindow;
  return typeof nativeWindow.ReactNativeWebView?.postMessage === "function"
    || isNativeUiBridgeEnabledFromSearch(window.location.search || "");
}


function ProfileAvatar({
  alt,
  country,
  imageUrl,
  imageCrop,
  size = 88,
  onClick,
}: {
  alt: string;
  country: string | null;
  imageUrl?: string | null;
  imageCrop?: ProfileImageCropInput;
  size?: number;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="relative shrink-0 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/80"
      style={{ height: size, width: size }}
      aria-label={alt}
    >
      <div
        className="flex h-full w-full items-center justify-center overflow-hidden rounded-full border border-gray-200 bg-gray-100"
      >
        {imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={imageUrl}
            alt={alt}
            width={size}
            height={size}
            className="h-full w-full object-cover"
            style={{ transform: buildProfileImageTransform(size, imageCrop) }}
          />
        ) : (
          <UserRound size={Math.round(size * 0.58)} className="text-gray-400" aria-hidden="true" />
        )}
      </div>
      <ProfileNationalityBadge country={country} size={size} />
    </button>
  );
}

function UserMiniAvatar({ image, label }: { image: string | null; label: string }) {
  return (
    <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-gray-100">
      {image ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={image} alt={label} className="h-full w-full object-cover" />
      ) : (
        <UserRound size={22} className="text-gray-400" aria-hidden="true" />
      )}
    </div>
  );
}

function ProfileSettingsPanel({
  dictionary,
  locale,
  onClose,
  onChangeAppLanguage,
  initialPrimaryLanguages,
  onSavePrimaryLanguages,
  initialInterestLanguages,
  onSaveInterestLanguages,
  initialDefaultConversationLanguages,
  onSaveDefaultConversationLanguages,
  onSignOut,
  signOutCallbackUrl,
  defaultFeedbackEmail,
  open,
  sessionStatus,
  exploreHidden,
  onExploreHiddenChange,
  onPostRestored,
}: {
  dictionary: AppDictionary;
  locale: AppLocale;
  onClose: () => void;
  onChangeAppLanguage: (locale: PrimaryUiLocale) => void;
  initialPrimaryLanguages: readonly string[];
  onSavePrimaryLanguages: (languages: SttLanguageCode[]) => Promise<boolean>;
  initialInterestLanguages: readonly InterestLanguage[];
  onSaveInterestLanguages: (languages: InterestLanguage[]) => Promise<boolean>;
  initialDefaultConversationLanguages: readonly string[];
  onSaveDefaultConversationLanguages: (languages: SttLanguageCode[]) => Promise<boolean>;
  onSignOut: () => Promise<void>;
  signOutCallbackUrl: string;
  defaultFeedbackEmail?: string;
  open: boolean;
  sessionStatus: SessionStatus;
  exploreHidden: boolean;
  onExploreHiddenChange: (hidden: boolean) => void;
  onPostRestored: () => void;
}) {
  // 전화번호 인증 from the menu (owner, 2026-11-25): the number on the account,
  // read when the menu opens; the sheet offers +82 only until worldwide SMS exists.
  const [phoneState, setPhoneState] = useState<{ phoneE164: string | null; available: boolean; worldwide: boolean } | null>(null);
  const [phoneSheetOpen, setPhoneSheetOpen] = useState(false);
  useEffect(() => {
    if (!open || sessionStatus !== "authenticated") return;
    let cancelled = false;
    void Promise.all([
      fetch(buildClientApiPath("/phone"), { cache: "no-store" }).then((response) => (response.ok ? response.json() : null)).catch(() => null),
      fetch(buildClientApiPath("/phone/sign-in"), { cache: "no-store" }).then((response) => (response.ok ? response.json() : null)).catch(() => null),
    ]).then(([phone, signIn]) => {
      if (cancelled || !phone) return;
      setPhoneState({
        phoneE164: typeof phone.phoneE164 === "string" ? phone.phoneE164 : null,
        available: phone.available !== false,
        worldwide: signIn?.worldwide === true,
      });
    });
    return () => {
      cancelled = true;
    };
  }, [open, sessionStatus]);
  const coinWalletState = useCoinWallet().wallet;
  const coinBillingActive = isCoinBillingActive(coinWalletState);
  const coinWallet = coinWalletState ?? { balance: 0 };
  const coinCopy = getCoinCopy(locale);
  const postingFeedSupported = useIsPostingFeedSupported();
  const [blocks, setBlocks] = useState<BlockedUserRecord[]>([]);
  const [reports, setReports] = useState<ReportRecord[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [requiresAuthentication, setRequiresAuthentication] = useState(false);
  const [blocksLoadState, setBlocksLoadState] = useState<ManagementLoadState>("idle");
  const [reportsLoadState, setReportsLoadState] = useState<ManagementLoadState>("idle");
  const [unblockingId, setUnblockingId] = useState<string | null>(null);
  const [expandedReportId, setExpandedReportId] = useState<string | null>(null);
  const [managementPage, setManagementPage] = useState<ProfileManagementPage | null>(() => {
    if (typeof window === "undefined") return null;
    const entry = [...readSlideSurfaceHistoryForScope(MY_PAGE_SETTINGS_SCOPE)].reverse()
      .find((candidate) => candidate.id === MY_PAGE_MANAGEMENT_SURFACE_ID);
    return isProfileManagementPage(entry?.value) ? entry.value : null;
  });
  const [primaryLanguages, setPrimaryLanguages] = useState<SttLanguageCode[]>(() => (
    sanitizeSttLanguageSelection(initialPrimaryLanguages)
  ));
  const [isSavingPrimaryLanguages, setIsSavingPrimaryLanguages] = useState(false);
  const [interestLanguages, setInterestLanguages] = useState<InterestLanguage[]>(() => [...initialInterestLanguages]);
  const [isSavingInterestLanguages, setIsSavingInterestLanguages] = useState(false);
  const interestCopy = useMemo(() => resolveInterestLanguageCopy(locale), [locale]);
  const [defaultConversationLanguages, setDefaultConversationLanguages] = useState<SttLanguageCode[]>(() => (
    sanitizeSttLanguageSelection(initialDefaultConversationLanguages)
  ));
  const [isSavingDefaultConversationLanguages, setIsSavingDefaultConversationLanguages] = useState(false);
  const [isNativeAppRuntime, setIsNativeAppRuntime] = useState(false);
  const [inAppNotificationsEnabled, setInAppNotificationsEnabled] = useState<boolean | null>(null);
  const [isSavingNotificationsPreference, setIsSavingNotificationsPreference] = useState(false);
  const [isAccountActionModalOpen, setIsAccountActionModalOpen] = useState(false);
  const [isSignInMethodsOpen, setIsSignInMethodsOpen] = useState(false);
  // Sign out sits at the end of a long menu next to other actions, so it asks first.
  // Drawn in the page: window.confirm shows nothing in the app's WebView.
  const [isSignOutConfirmOpen, setIsSignOutConfirmOpen] = useState(false);
  // Signing out takes a second or two (push token, session) before the page is
  // replaced: the box that was tapped stays, with a spinner, until then.
  const [isSigningOut, setIsSigningOut] = useState(false);
  const startSignOut = useCallback(() => {
    setIsSigningOut(true);
    void onSignOut().catch(() => setIsSigningOut(false));
  }, [onSignOut]);
  const [isDeactivateModalOpen, setIsDeactivateModalOpen] = useState(false);
  const [isWithdrawConfirmModalOpen, setIsWithdrawConfirmModalOpen] = useState(false);
  // Asked before the confirm step; the answer goes along with the request.
  const [exitSurveyAction, setExitSurveyAction] = useState<AccountExitAction | null>(null);
  const exitSurveyAnswerRef = useRef<AccountExitSurveyAnswer | null>(null);
  const [isDeactivating, setIsDeactivating] = useState(false);
  const [isWithdrawing, setIsWithdrawing] = useState(false);
  const managementCopy = useMemo(() => resolveProfileManagementCopy(locale), [locale]);
  const postsMenu = useMemo(() => composeCopy(locale), [locale]);
  const contactSyncCopy = useMemo(() => resolveContactSyncCopy(locale), [locale]);
  const activityPostsCopy = useMemo(() => resolveActivityPostsCopy(locale), [locale]);
  // A list of posts lies over the menu, like the menu's other screens. As a page
  // of its own it could not be swiped back: the app leaves the swipe on every
  // My page address to the page (owner, 2026-12-29).
  const { value: myPostsValue, open: openMyPostsSurface, close: closeMyPosts } = useHistorySurface(
    MY_PAGE_SETTINGS_SCOPE,
    MY_PAGE_POSTS_SURFACE_ID,
  );
  const openMyPostsSection = isMyPostsSection(myPostsValue) ? myPostsValue : null;
  // The list opened last: drawn while it slides away, and a new one with each tap in the menu.
  const [myPosts, setMyPosts] = useState({ section: openMyPostsSection, opening: 0 });
  if (openMyPostsSection && openMyPostsSection !== myPosts.section) {
    setMyPosts({ ...myPosts, section: openMyPostsSection });
  }
  const goToMyPosts = useCallback((section: MyPostsSection) => {
    startMyPostsAnew(section);
    setMyPosts(({ opening }) => ({ section, opening: opening + 1 }));
    openMyPostsSurface(section);
  }, [openMyPostsSurface]);
  const copy = {
    title: dictionary.profile.menuSettingsTitle,
    blocked: dictionary.profile.blockedUsersLabel,
    reports: dictionary.profile.reportsLabel,
    appLanguage: dictionary.profile.appLanguageLabel,
    appLanguageTitle: dictionary.profile.appLanguageTitle,
    appLanguageDescription: dictionary.profile.appLanguageDescription,
    defaultLanguages: managementCopy.defaultLanguages,
    defaultLanguagesTitle: managementCopy.defaultLanguages,
    defaultLanguagesDescription: managementCopy.defaultLanguagesDescription,
    defaultLanguagesSaveError: managementCopy.defaultLanguagesSaveError,
    primaryLanguages: dictionary.profile.primaryLanguagesLabel,
    primaryLanguagesTitle: dictionary.profile.primaryLanguagesTitle,
    primaryLanguagesDescription: dictionary.profile.primaryLanguagesDescription,
    primaryLanguagesSaveError: dictionary.profile.primaryLanguagesSaveError,
    usage: managementCopy.usage,
    noBlocked: dictionary.profile.noBlockedUsers,
    noReports: dictionary.profile.noReports,
    unblock: dictionary.profile.unblockAction,
    unblockError: dictionary.profile.unblockError,
    pending: dictionary.profile.reportPendingLabel,
    close: dictionary.profile.settingsCloseLabel,
    loading: dictionary.profile.settingsLoadingLabel,
    loadError: dictionary.profile.settingsLoadError,
    authRequired: dictionary.profile.settingsAuthRequired,
    logout: dictionary.profile.logout,
    notifications: resolveNotificationCopy(locale).inAppToggleTitle,
    notificationsDescription: resolveNotificationCopy(locale).inAppToggleDescription,
    deactivateAccount: dictionary.profile.deactivateAccount,
    deactivateConfirmTitle: dictionary.profile.deactivateAccountConfirmTitle,
    deactivateAction: dictionary.profile.deactivateAccountAction,
    deactivateLogoutOnlyAction: dictionary.profile.deactivateAccountLogoutOnlyAction,
    deactivateFailed: dictionary.profile.deactivateAccountFailed,
    accountActionSelectTitle: dictionary.profile.accountActionSelectTitle,
    withdrawAccount: dictionary.profile.withdrawAccount,
    withdrawAccountConfirmTitle: dictionary.profile.withdrawAccountConfirmTitle,
    withdrawAccountConfirmMessage: dictionary.profile.withdrawAccountConfirmMessage,
    withdrawAccountAction: dictionary.profile.withdrawAccountAction,
    withdrawAccountFailed: dictionary.profile.withdrawAccountFailed,
    reportedUser: dictionary.profile.settingsReportedUserLabel,
    userFallback: dictionary.connect.userFallbackLabel,
    myMessage: dictionary.profile.settingsMyMessageLabel,
    teamReply: dictionary.profile.settingsTeamReplyLabel,
    reasonLabels: {
      spam: dictionary.profile.reportReasonSpam,
      harassment: dictionary.profile.reportReasonHarassment,
      inappropriate: dictionary.profile.reportReasonInappropriate,
      impersonation: dictionary.profile.reportReasonImpersonation,
      ai_generated: dictionary.profile.reportReasonAiGenerated,
      other: dictionary.profile.reportReasonOther,
    } as Record<string, string>,
  };
  const feedbackCopy = useMemo(() => resolveLivePhoneDemoFeedbackCopy(locale), [locale]);
  const roomManagementCopy = useMemo(() => resolveLivePhoneDemoRoomManagementCopy(locale), [locale]);
  const { detail: nativeAppUpdate, content: nativeAppUpdateCardContent } = useNativeAppUpdateCardContent(locale);
  const managementPageTitle = managementPage === "blocked"
    ? copy.blocked
    : managementPage === "reports"
      ? copy.reports
      : managementPage === "feedback"
        ? feedbackCopy.pageTitle
        : managementPage === "usage"
          ? copy.usage.title
          : managementPage === "primaryLanguages"
            ? copy.primaryLanguagesTitle
            : managementPage === "interestLanguages"
              ? interestCopy.interestLabel
            : managementPage === "defaultLanguages"
              ? copy.defaultLanguagesTitle
              : copy.appLanguageTitle;

  useEffect(() => {
    if (typeof window === "undefined") return;

    const syncNativeRuntime = () => {
      if (isNativeAppRuntimeSignalPresent()) setIsNativeAppRuntime(true);
    };

    syncNativeRuntime();
    const nativeRuntimeTimerId = window.setTimeout(syncNativeRuntime, 0);
    const nativeRuntimeRetryTimerId = window.setTimeout(syncNativeRuntime, 250);
    return () => {
      window.clearTimeout(nativeRuntimeTimerId);
      window.clearTimeout(nativeRuntimeRetryTimerId);
    };
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const syncManagementHistory = () => {
      if (!open) {
        setManagementPage(null);
        return;
      }
      const entry = [...readSlideSurfaceHistoryForScope(MY_PAGE_SETTINGS_SCOPE)].reverse()
        .find((candidate) => candidate.id === MY_PAGE_MANAGEMENT_SURFACE_ID);
      setManagementPage(isProfileManagementPage(entry?.value) ? entry.value : null);
    };

    window.addEventListener("popstate", syncManagementHistory);
    return () => window.removeEventListener("popstate", syncManagementHistory);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    setDefaultConversationLanguages(sanitizeSttLanguageSelection(initialDefaultConversationLanguages));
  }, [initialDefaultConversationLanguages, open]);

  useEffect(() => {
    if (!open) return;
    setPrimaryLanguages(sanitizeSttLanguageSelection(initialPrimaryLanguages));
  }, [initialPrimaryLanguages, open]);

  useEffect(() => {
    if (!open) return;
    setInterestLanguages([...initialInterestLanguages]);
  }, [initialInterestLanguages, open]);

  useEffect(() => {
    if (!open) {
      setManagementPage(null);
      return;
    }

    let cancelled = false;
    setBlocks([]);
    setReports([]);
    setRequiresAuthentication(false);

    if (sessionStatus === "loading") {
      setIsLoading(true);
      setBlocksLoadState("loading");
      setReportsLoadState("loading");
      return () => {
        cancelled = true;
      };
    }

    if (sessionStatus !== "authenticated") {
      setIsLoading(false);
      setRequiresAuthentication(true);
      setBlocksLoadState("unauthorized");
      setReportsLoadState("unauthorized");
      return () => {
        cancelled = true;
      };
    }

    setIsLoading(true);
    setBlocksLoadState("loading");
    setReportsLoadState("loading");

    const loadBlocks = async () => {
      try {
        const response = await fetch(buildClientApiPath("/account/blocks"), { cache: "no-store" });
        if (cancelled) return;
        if (response.status === 401) {
          setBlocksLoadState("unauthorized");
          return;
        }
        if (!response.ok) throw new Error("blocks_load_failed");
        const payload = await response.json() as { blocks?: BlockedUserRecord[] };
        if (cancelled) return;
        setBlocks(Array.isArray(payload.blocks) ? payload.blocks : []);
        setBlocksLoadState("ready");
      } catch {
        if (!cancelled) setBlocksLoadState("error");
      }
    };

    const loadReports = async () => {
      try {
        const response = await fetch(buildClientApiPath("/account/reports"), { cache: "no-store" });
        if (cancelled) return;
        if (response.status === 401) {
          setReportsLoadState("unauthorized");
          return;
        }
        if (!response.ok) throw new Error("reports_load_failed");
        const payload = await response.json() as { reports?: ReportRecord[] };
        if (cancelled) return;
        setReports(Array.isArray(payload.reports) ? payload.reports : []);
        setReportsLoadState("ready");
      } catch {
        if (!cancelled) setReportsLoadState("error");
      }
    };

    void Promise.all([loadBlocks(), loadReports()]).finally(() => {
      if (!cancelled) setIsLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, [open, sessionStatus]);

  const handleUnblock = useCallback(async (userId: string) => {
    if (unblockingId) return;
    setUnblockingId(userId);
    try {
      const response = await fetch(buildClientApiPath(`/account/blocks/${encodeURIComponent(userId)}`), {
        method: "DELETE",
      });
      if (!response.ok) throw new Error("unblock_failed");
      setBlocks((current) => current.filter((block) => block.user.id !== userId));
    } catch {
      window.alert(copy.unblockError);
    } finally {
      setUnblockingId(null);
    }
  }, [copy.unblockError, unblockingId]);

  useEffect(() => {
    if (!open || sessionStatus !== "authenticated") return;
    let cancelled = false;
    void fetch(buildClientApiPath("/account/preferences"), { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((payload: { inAppNotificationsEnabled?: unknown } | null) => {
        if (cancelled || !payload) return;
        setInAppNotificationsEnabled(payload.inAppNotificationsEnabled !== false);
      })
      .catch(() => {
        // Leave the toggle in its unknown state; it stays interactive.
      });
    return () => {
      cancelled = true;
    };
  }, [open, sessionStatus]);

  const handleToggleInAppNotifications = useCallback(async () => {
    if (isSavingNotificationsPreference) return;
    const current = inAppNotificationsEnabled ?? true;
    const next = !current;
    setInAppNotificationsEnabled(next);
    setIsSavingNotificationsPreference(true);
    try {
      const response = await fetch(buildClientApiPath("/account/preferences"), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ inAppNotificationsEnabled: next }),
      });
      if (!response.ok) throw new Error("preference_save_failed");
    } catch {
      // Roll the optimistic toggle back on failure.
      setInAppNotificationsEnabled(current);
    } finally {
      setIsSavingNotificationsPreference(false);
    }
  }, [inAppNotificationsEnabled, isSavingNotificationsPreference]);

  const handleSelectAppLanguage = useCallback((nextLocale: PrimaryUiLocale) => {
    if (nextLocale === locale) return;
    storeAppLocale(nextLocale);
    onChangeAppLanguage(nextLocale);
  }, [locale, onChangeAppLanguage]);

  const handleToggleDefaultConversationLanguage = useCallback(async (code: SttLanguageCode) => {
    if (isSavingDefaultConversationLanguages) return;

    const currentLanguages = sanitizeSttLanguageSelection(defaultConversationLanguages);
    const selected = currentLanguages.includes(code);
    if (selected && currentLanguages.length <= 1) return;
    if (!selected && currentLanguages.length >= MAX_STT_LANGUAGE_SELECTION) return;

    const nextLanguages = selected
      ? currentLanguages.filter((language) => language !== code)
      : [...currentLanguages, code];
    setDefaultConversationLanguages(nextLanguages);
    setIsSavingDefaultConversationLanguages(true);
    try {
      const saved = await onSaveDefaultConversationLanguages(nextLanguages);
      if (!saved) {
        setDefaultConversationLanguages(currentLanguages);
        window.alert(copy.defaultLanguagesSaveError);
      }
    } finally {
      setIsSavingDefaultConversationLanguages(false);
    }
  }, [copy.defaultLanguagesSaveError, defaultConversationLanguages, isSavingDefaultConversationLanguages, onSaveDefaultConversationLanguages]);

  const saveInterestLanguages = useCallback(async (nextLanguages: InterestLanguage[]) => {
    if (isSavingInterestLanguages) return;
    const previousLanguages = interestLanguages;
    setInterestLanguages(nextLanguages);
    setIsSavingInterestLanguages(true);
    try {
      if (!await onSaveInterestLanguages(nextLanguages)) {
        setInterestLanguages(previousLanguages);
        window.alert(interestCopy.saveError);
      }
    } finally {
      setIsSavingInterestLanguages(false);
    }
  }, [interestCopy.saveError, interestLanguages, isSavingInterestLanguages, onSaveInterestLanguages]);

  const handleToggleInterestLanguage = useCallback((code: SttLanguageCode) => {
    const selected = interestLanguages.some((entry) => entry.code === code);
    if (!selected && (interestLanguages.length >= MAX_INTEREST_LANGUAGES || primaryLanguages.includes(code))) return;
    void saveInterestLanguages(selected
      ? interestLanguages.filter((entry) => entry.code !== code)
      : [...interestLanguages, { code, level: 1 }]);
  }, [interestLanguages, primaryLanguages, saveInterestLanguages]);

  const handleTogglePrimaryLanguage = useCallback(async (code: SttLanguageCode) => {
    if (isSavingPrimaryLanguages) return;

    const currentLanguages = sanitizeSttLanguageSelection(primaryLanguages);
    const selected = currentLanguages.includes(code);
    if (selected && currentLanguages.length <= 1) return;
    if (!selected && currentLanguages.length >= MAX_STT_LANGUAGE_SELECTION) return;

    const nextLanguages = selected
      ? currentLanguages.filter((language) => language !== code)
      : [...currentLanguages, code];
    setPrimaryLanguages(nextLanguages);
    setIsSavingPrimaryLanguages(true);
    try {
      const saved = await onSavePrimaryLanguages(nextLanguages);
      if (!saved) {
        setPrimaryLanguages(currentLanguages);
        window.alert(copy.primaryLanguagesSaveError);
      }
    } finally {
      setIsSavingPrimaryLanguages(false);
    }
  }, [copy.primaryLanguagesSaveError, isSavingPrimaryLanguages, onSavePrimaryLanguages, primaryLanguages]);

  const handleNativeAppUpdatePress = useCallback(() => {
    if (!nativeAppUpdate?.updateUrl?.trim()) return;
    onClose();
    openNativeAppUpdateStore(nativeAppUpdate.updateUrl);
  }, [nativeAppUpdate?.updateUrl, onClose]);

  const openManagementPage = useCallback((page: ProfileManagementPage) => {
    pushSlideSurfaceHistory({
      scope: MY_PAGE_SETTINGS_SCOPE,
      id: MY_PAGE_MANAGEMENT_SURFACE_ID,
      value: page,
    });
    setManagementPage(page);
  }, []);

  const closeManagementPage = useCallback(() => {
    if (typeof window !== "undefined") {
      const entries = readSlideSurfaceHistoryForScope(MY_PAGE_SETTINGS_SCOPE, window.history.state);
      const topEntry = entries[entries.length - 1];
      if (topEntry?.id === MY_PAGE_MANAGEMENT_SURFACE_ID) {
        window.history.back();
        return;
      }
    }
    setManagementPage(null);
  }, []);

  useEffect(() => registerNativeBackHandler(() => {
    if (!open) return false;
    if (exitSurveyAction) {
      setExitSurveyAction(null);
      return true;
    }
    if (isWithdrawConfirmModalOpen) {
      if (!isWithdrawing) setIsWithdrawConfirmModalOpen(false);
      return true;
    }
    if (isDeactivateModalOpen) {
      if (!isDeactivating) setIsDeactivateModalOpen(false);
      return true;
    }
    if (isAccountActionModalOpen) {
      setIsAccountActionModalOpen(false);
      return true;
    }
    if (!managementPage) return false;
    closeManagementPage();
    return true;
  }, 30), [
    closeManagementPage,
    isAccountActionModalOpen,
    exitSurveyAction,
    isDeactivateModalOpen,
    isDeactivating,
    isWithdrawConfirmModalOpen,
    isWithdrawing,
    managementPage,
    open,
  ]);

  const handleDeactivate = useCallback(async () => {
    if (isDeactivating) return;
    setIsDeactivating(true);
    try {
      const response = await fetch(buildClientApiPath("/account/deactivate"), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ exitSurvey: exitSurveyAnswerRef.current }),
      });
      if (!response.ok) {
        throw new Error("Failed to deactivate account");
      }
      await unregisterNativePushToken();
      resetMinglePostHogIdentity();
      clearMyPageProfileCache();
      await signOut({ callbackUrl: signOutCallbackUrl });
      if (typeof window !== "undefined") {
        window.location.replace(signOutCallbackUrl);
      }
    } catch (err) {
      console.error("Account deactivation failed", err);
      alert(copy.deactivateFailed);
      setIsDeactivating(false);
    }
  }, [copy.deactivateFailed, isDeactivating, signOutCallbackUrl]);

  const handleWithdraw = useCallback(async () => {
    if (isWithdrawing) return;
    setIsWithdrawing(true);
    try {
      const response = await fetch(buildClientApiPath("/account/withdraw"), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ exitSurvey: exitSurveyAnswerRef.current }),
      });
      if (!response.ok) {
        throw new Error("Failed to withdraw account");
      }
      await unregisterNativePushToken();
      resetMinglePostHogIdentity();
      clearMyPageProfileCache();
      await signOut({ callbackUrl: signOutCallbackUrl });
      if (typeof window !== "undefined") {
        window.location.replace(signOutCallbackUrl);
      }
    } catch (err) {
      console.error("Account withdrawal failed", err);
      alert(copy.withdrawAccountFailed);
      setIsWithdrawing(false);
    }
  }, [copy.withdrawAccountFailed, isWithdrawing, signOutCallbackUrl]);

  return (<>
    <SlideSurface
      open={open}
      onClose={onClose}
      ariaLabel={copy.title}
      slideInOnMount={false}
      className="keyboard-safe fixed inset-0 z-[90] flex min-h-0 w-full flex-col bg-white text-slate-950"
      style={{ touchAction: "pan-y" }}
    >
          <header
            className="grid shrink-0 grid-cols-[44px_1fr_44px] items-center border-b border-gray-100 px-4"
            style={{
              height: "calc(54px + env(safe-area-inset-top, 44px))",
              paddingTop: "env(safe-area-inset-top, 44px)",
            }}
          >
            <button
              type="button"
              onClick={onClose}
              className="flex h-10 w-10 items-center justify-center rounded-full transition active:bg-gray-100"
              aria-label={copy.close}
            >
              <ChevronLeft className="rtl:-scale-x-100" size={25} strokeWidth={2.1} aria-hidden="true" />
            </button>
            <h2 className="truncate text-center text-[17px] font-bold">{copy.title}</h2>
            <div aria-hidden="true" />
          </header>

          <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-5 pb-10 pt-6">
            {coinBillingActive ? (
              <button
                type="button"
                onClick={openCoinStore}
                className="mb-3 flex w-full items-center gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-4 text-start transition active:bg-amber-100"
              >
                <HashSeedIcon size={21} />
                <span className="min-w-0 flex-1 text-[15px] font-semibold">{coinCopy.storeTitle}</span>
                <span className="text-[14px] font-bold tabular-nums text-amber-700">{formatCoinCount(coinWallet.balance, locale)}</span>
                <ChevronRight size={19} strokeWidth={2} className="rtl:-scale-x-100 text-amber-500" aria-hidden="true" />
              </button>
            ) : null}
            <button
              type="button"
              onClick={openInviteScreen}
              data-testid="menu-invite"
              className="mb-3 flex w-full items-center gap-3 rounded-2xl border border-gray-100 bg-white px-4 py-4 text-start transition active:bg-gray-50"
            >
              <Ticket size={20} strokeWidth={2} className="text-gray-600" aria-hidden="true" />
              <span data-qa-allow-truncate className="min-w-0 flex-1 truncate text-[15px] font-semibold">{resolveInviteTicketCopy(locale).inviteScreenEntry}</span>
              <ChevronRight size={19} strokeWidth={2} className="rtl:-scale-x-100 shrink-0 text-gray-400" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={openContactSync}
              data-testid="menu-contact-sync"
              className="mb-4 flex w-full items-center gap-3 rounded-2xl border border-gray-100 bg-white px-4 py-4 text-start transition active:bg-gray-50"
            >
              <Contact size={20} strokeWidth={2} className="text-gray-600" aria-hidden="true" />
              {/* The title stays whole; the reward headline gives way (it is long in fr/de). */}
              <span className="shrink-0 text-[15px] font-semibold">{contactSyncCopy.title}</span>
              <span data-qa-allow-truncate className="min-w-0 flex-1 truncate text-end text-[13px] text-gray-400">{contactSyncCopy.headline}</span>
              <ChevronRight size={19} strokeWidth={2} className="rtl:-scale-x-100 shrink-0 text-gray-400" aria-hidden="true" />
            </button>
            {postingFeedSupported !== false ? (
            <div className="mb-4 overflow-hidden rounded-2xl border border-gray-100 bg-white">
              <button
                type="button"
                onClick={() => goToMyPosts("liked")}
                data-testid="menu-liked-posts"
                className="flex w-full items-center gap-3 border-b border-gray-100 px-4 py-4 text-start transition active:bg-gray-50"
              >
                <Heart size={20} strokeWidth={2} className="text-gray-600" aria-hidden="true" />
                <span className="min-w-0 flex-1 text-[15px] font-semibold">{activityPostsCopy.likedTitle}</span>
                <ChevronRight size={19} strokeWidth={2} className="rtl:-scale-x-100 text-gray-400" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => goToMyPosts("commented")}
                data-testid="menu-commented-posts"
                className="flex w-full items-center gap-3 border-b border-gray-100 px-4 py-4 text-start transition active:bg-gray-50"
              >
                <MessageSquareText size={20} strokeWidth={2} className="text-gray-600" aria-hidden="true" />
                <span className="min-w-0 flex-1 text-[15px] font-semibold">{activityPostsCopy.commentedTitle}</span>
                <ChevronRight size={19} strokeWidth={2} className="rtl:-scale-x-100 text-gray-400" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => goToMyPosts("archived")}
                className="flex w-full items-center gap-3 border-b border-gray-100 px-4 py-4 text-start transition active:bg-gray-50"
              >
                <Archive size={20} strokeWidth={2} className="text-gray-600" aria-hidden="true" />
                <span className="min-w-0 flex-1 text-[15px] font-semibold">{postsMenu.archiveTitle}</span>
                <ChevronRight size={19} strokeWidth={2} className="rtl:-scale-x-100 text-gray-400" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => goToMyPosts("trash")}
                className="flex w-full items-center gap-3 border-b border-gray-100 px-4 py-4 text-start transition active:bg-gray-50"
              >
                <Trash2 size={20} strokeWidth={2} className="text-gray-600" aria-hidden="true" />
                <span className="min-w-0 flex-1 text-[15px] font-semibold">{postsMenu.trashTitle}</span>
                <ChevronRight size={19} strokeWidth={2} className="rtl:-scale-x-100 text-gray-400" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => goToMyPosts("hidden")}
                className="flex w-full items-center gap-3 px-4 py-4 text-start transition active:bg-gray-50"
              >
                <EyeOff size={20} strokeWidth={2} className="text-gray-600" aria-hidden="true" />
                <span className="min-w-0 flex-1 text-[15px] font-semibold">{postsMenu.hiddenTitle}</span>
                <ChevronRight size={19} strokeWidth={2} className="rtl:-scale-x-100 text-gray-400" aria-hidden="true" />
              </button>
            </div>
            ) : null}
            <div className="overflow-hidden rounded-2xl border border-gray-100 bg-white">
              <button
                type="button"
                onClick={() => openManagementPage("blocked")}
                className="flex w-full items-center gap-3 border-b border-gray-100 px-4 py-4 text-start transition active:bg-gray-50"
              >
                <UserRoundX size={20} strokeWidth={2} className="text-gray-600" aria-hidden="true" />
                <span className="min-w-0 flex-1 text-[15px] font-semibold">{copy.blocked}</span>
                <ChevronRight size={19} strokeWidth={2} className="rtl:-scale-x-100 text-gray-400" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => openManagementPage("reports")}
                className="flex w-full items-center gap-3 border-b border-gray-100 px-4 py-4 text-start transition active:bg-gray-50"
              >
                <Siren size={20} strokeWidth={2} className="text-gray-600" aria-hidden="true" />
                <span className="min-w-0 flex-1 text-[15px] font-semibold">{copy.reports}</span>
                <ChevronRight size={19} strokeWidth={2} className="rtl:-scale-x-100 text-gray-400" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => openManagementPage("feedback")}
                className="flex w-full items-center gap-3 border-b border-gray-100 px-4 py-4 text-start transition active:bg-gray-50"
              >
                <MessageCircle size={20} strokeWidth={2} className="text-gray-600" aria-hidden="true" />
                <span className="min-w-0 flex-1 text-[15px] font-semibold">{feedbackCopy.feedbackMenuItemLabel}</span>
                <ChevronRight size={19} strokeWidth={2} className="rtl:-scale-x-100 text-gray-400" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => openManagementPage("usage")}
                className="flex w-full items-center gap-3 border-b border-gray-100 px-4 py-4 text-start transition active:bg-gray-50"
              >
                <BarChart3 size={20} strokeWidth={2} className="text-gray-600" aria-hidden="true" />
                <span className="min-w-0 flex-1 text-[15px] font-semibold">{copy.usage.title}</span>
                <ChevronRight size={19} strokeWidth={2} className="rtl:-scale-x-100 text-gray-400" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => openManagementPage("primaryLanguages")}
                className="flex w-full items-center gap-3 border-b border-gray-100 px-4 py-4 text-start transition active:bg-gray-50"
              >
                <Languages size={20} strokeWidth={2} className="text-gray-600" aria-hidden="true" />
                <span className="min-w-0 flex-1 text-[15px] font-semibold">{copy.primaryLanguages}</span>
                <ChevronRight size={19} strokeWidth={2} className="rtl:-scale-x-100 text-gray-400" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => openManagementPage("interestLanguages")}
                className="flex w-full items-center gap-3 border-b border-gray-100 px-4 py-4 text-start transition active:bg-gray-50"
              >
                <Languages size={20} strokeWidth={2} className="text-gray-600" aria-hidden="true" />
                <span className="min-w-0 flex-1 text-[15px] font-semibold">{interestCopy.interestLabel}</span>
                <ChevronRight size={19} strokeWidth={2} className="rtl:-scale-x-100 text-gray-400" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => openManagementPage("defaultLanguages")}
                className="flex w-full items-center gap-3 border-b border-gray-100 px-4 py-4 text-start transition active:bg-gray-50"
              >
                <Languages size={20} strokeWidth={2} className="text-gray-600" aria-hidden="true" />
                <span className="min-w-0 flex-1 text-[15px] font-semibold">{copy.defaultLanguages}</span>
                <ChevronRight size={19} strokeWidth={2} className="rtl:-scale-x-100 text-gray-400" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => openManagementPage("language")}
                className="flex w-full items-center gap-3 px-4 py-4 text-start transition active:bg-gray-50"
              >
                <Languages size={20} strokeWidth={2} className="text-gray-600" aria-hidden="true" />
                <span className="min-w-0 flex-1 text-[15px] font-semibold">{copy.appLanguage}</span>
                <ChevronRight size={19} strokeWidth={2} className="rtl:-scale-x-100 text-gray-400" aria-hidden="true" />
              </button>
            </div>
            {/* On the explore tab or not, without going dormant (owner, 2026-12-29). */}
            {sessionStatus === "authenticated" ? (
              <div className="mt-4 rounded-2xl border border-gray-100 bg-white">
                <ExploreVisibilitySwitch locale={locale} hidden={exploreHidden} onChange={onExploreHiddenChange} className="px-4 py-4" />
              </div>
            ) : null}
            <EarphoneMicrophoneSettingControl
              copy={resolveLivePhoneDemoEarphoneModeCopy(locale)}
              renderRow={({ valueLabel, open }) => (
                <div className="mt-4 overflow-hidden rounded-2xl border border-gray-100 bg-white">
                  <button
                    type="button"
                    data-testid="menu-earphone-microphone"
                    onClick={open}
                    className="flex w-full items-center gap-3 px-4 py-4 text-start transition active:bg-gray-50"
                  >
                    <Headphones size={20} strokeWidth={2} className="text-gray-600" aria-hidden="true" />
                    <span className="min-w-0 flex-1 text-[15px] font-semibold">{resolveLivePhoneDemoEarphoneModeCopy(locale).microphoneMenuLabel}</span>
                    <span className="truncate text-[13px] text-gray-400">{valueLabel}</span>
                    <ChevronRight size={19} strokeWidth={2} className="rtl:-scale-x-100 shrink-0 text-gray-400" aria-hidden="true" />
                  </button>
                </div>
              )}
            />
            <div className="mt-4 overflow-hidden rounded-2xl border border-gray-100 bg-white">
              <div className="flex items-center gap-3 px-4 py-4">
                <Bell size={20} strokeWidth={2} className="text-gray-600" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <p className="text-[15px] font-semibold">{copy.notifications}</p>
                  <p className="mt-0.5 text-[12px] leading-relaxed text-gray-500">{copy.notificationsDescription}</p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={inAppNotificationsEnabled ?? true}
                  aria-label={copy.notifications}
                  disabled={isSavingNotificationsPreference || sessionStatus !== "authenticated"}
                  onClick={() => void handleToggleInAppNotifications()}
                  className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors disabled:opacity-60 ${
                    (inAppNotificationsEnabled ?? true) ? "bg-amber-500" : "bg-gray-300"
                  }`}
                >
                  <span
                    className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                      (inAppNotificationsEnabled ?? true) ? "translate-x-6 rtl:-translate-x-6" : "translate-x-1 rtl:-translate-x-1"
                    }`}
                    aria-hidden="true"
                  />
                </button>
              </div>
            </div>
            {isNativeAppRuntime ? (
              // Moved here from the room menu: where the ad banner sits in a chat room.
              <AdBannerPositionSetting
                label={dictionary.demo.adBannerPositionLabel}
                topLabel={dictionary.demo.adBannerPositionTopLabel}
                bottomLabel={dictionary.demo.adBannerPositionBottomLabel}
              />
            ) : null}
            {isNativeAppRuntime ? (
              <div className="mt-4 px-0">
                <NativeAppUpdateCard
                  {...nativeAppUpdateCardContent}
                  onUpdate={handleNativeAppUpdatePress}
                />
              </div>
            ) : null}
            {/* Korean numbers only: foreigners see it once they have a number or texts go worldwide (owner, 2026-12-07). */}
            {phoneState?.available && (phoneState.phoneE164 || phoneState.worldwide || isKoreanUser(locale)) ? (
              <button
                type="button"
                data-qa="open-phone-verify"
                onClick={() => setPhoneSheetOpen(true)}
                className="mt-8 flex w-full items-center justify-center gap-2 rounded-xl border border-gray-200 bg-white px-4 py-3 text-[14px] font-semibold text-slate-700 transition active:bg-gray-50"
              >
                <Smartphone size={17} strokeWidth={2.1} aria-hidden="true" />
                {resolvePhoneGateCopy(locale).start}
                {phoneState.phoneE164 ? (
                  <span className="flex items-center gap-0.5 text-[13px] font-semibold text-emerald-600">
                    <Check size={14} strokeWidth={3} aria-hidden="true" />
                    {phoneState.phoneE164.replace(/\d(?=\d{4})/g, "•")}
                  </span>
                ) : null}
              </button>
            ) : null}
            {phoneSheetOpen ? (
              <PhoneVerifySheet
                copy={resolvePhoneFriendsCopy(locale)}
                locale={locale}
                koreaOnly={!phoneState?.worldwide}
                onClose={() => setPhoneSheetOpen(false)}
                onVerified={(phoneE164) => {
                  setPhoneSheetOpen(false);
                  setPhoneState((current) => (current ? { ...current, phoneE164 } : current));
                }}
              />
            ) : null}
            <button
              type="button"
              data-qa="open-sign-in-methods"
              onClick={() => setIsSignInMethodsOpen(true)}
              disabled={sessionStatus !== "authenticated"}
              className="mt-3 flex w-full items-center justify-center rounded-xl border border-gray-200 bg-white px-4 py-3 text-[14px] font-semibold text-slate-700 transition active:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {resolveSignInMethodsCopy(locale).title}
            </button>
            {isSignInMethodsOpen ? <SignInMethodsSheet locale={locale} onClose={() => setIsSignInMethodsOpen(false)} /> : null}
            {isSignOutConfirmOpen ? (
              <div className="keyboard-safe fixed inset-0 z-[150] flex items-center justify-center px-8" role="alertdialog" aria-modal="true" aria-label={resolveSignInMethodsCopy(locale).signOutConfirm} data-qa="sign-out-confirm">
                <button type="button" className="absolute inset-0 bg-black/45" aria-label={resolveSignInMethodsCopy(locale).close} disabled={isSigningOut} onClick={() => setIsSignOutConfirmOpen(false)} />
                <div className="relative w-full max-w-[320px] rounded-2xl bg-white p-5 text-center shadow-xl">
                  <p className="text-[15px] font-semibold text-slate-900">{resolveSignInMethodsCopy(locale).signOutConfirm}</p>
                  <div className="mt-4 flex gap-2">
                    <button type="button" disabled={isSigningOut} onClick={() => setIsSignOutConfirmOpen(false)} className="flex h-11 flex-1 items-center justify-center rounded-xl border border-gray-200 bg-white text-[14px] font-semibold text-slate-700 active:bg-gray-100 disabled:opacity-50">
                      {resolveSignInMethodsCopy(locale).close}
                    </button>
                    <button type="button" data-qa="sign-out-confirm-yes" data-busy={isSigningOut ? "true" : undefined} disabled={isSigningOut} onClick={startSignOut} className="flex h-11 flex-1 items-center justify-center rounded-xl bg-slate-950 text-[14px] font-semibold text-white active:bg-slate-800">
                      {isSigningOut ? <Loader2 size={16} className="animate-spin" aria-label={copy.logout} /> : copy.logout}
                    </button>
                  </div>
                </div>
              </div>
            ) : null}
            <button
              type="button"
              onClick={() => setIsSignOutConfirmOpen(true)}
              disabled={sessionStatus !== "authenticated"}
              className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-gray-200 bg-white px-4 py-3 text-[14px] font-semibold text-slate-700 transition active:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <LogOut size={17} strokeWidth={2.1} aria-hidden="true" />
              {copy.logout}
            </button>
            <button
              type="button"
              onClick={() => setIsAccountActionModalOpen(true)}
              disabled={sessionStatus !== "authenticated"}
              className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl border border-transparent px-4 py-2 text-[13px] font-medium text-gray-400 transition hover:text-gray-600 active:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <UserRoundX size={15} strokeWidth={2} aria-hidden="true" />
              {copy.deactivateAccount}
            </button>
            <StaffAdminEntry enabled={open} />
          </div>
          <button type="button" onClick={onClose} className="absolute end-3 top-[calc(env(safe-area-inset-top,44px)+8px)] flex h-9 w-9 items-center justify-center rounded-full text-gray-400 active:bg-gray-100" aria-label={copy.close}>
            <X size={18} aria-hidden="true" />
          </button>
    </SlideSurface>

      {open && isAccountActionModalOpen ? (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16, ease: "easeOut" }}
          className="keyboard-safe fixed inset-0 z-[120] flex items-center justify-center bg-black/40 px-5"
          onClick={() => setIsAccountActionModalOpen(false)}
        >
          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.98 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            role="dialog"
            aria-modal="true"
            aria-label={copy.accountActionSelectTitle}
            onClick={(event) => event.stopPropagation()}
            className="w-full max-w-[19rem] rounded-2xl border border-gray-200 bg-white p-5 shadow-xl text-center"
          >
            <p className="text-[16px] font-bold text-gray-900">
              {copy.accountActionSelectTitle}
            </p>
            <div className="mt-5 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setIsAccountActionModalOpen(false);
                  setExitSurveyAction("withdraw");
                }}
                className="inline-flex h-11 items-center justify-center rounded-xl border border-gray-200 bg-gray-50 text-[13px] font-medium text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-600"
              >
                {copy.withdrawAccount}
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsAccountActionModalOpen(false);
                  setExitSurveyAction("deactivate");
                }}
                className="inline-flex h-11 items-center justify-center rounded-xl bg-amber-500 text-[14px] font-semibold text-white shadow-sm transition-colors hover:bg-amber-600 active:bg-amber-700"
              >
                {copy.deactivateAction}
              </button>
            </div>
          </motion.div>
        </motion.div>
      ) : null}
      {open && exitSurveyAction ? (
        <AccountExitSurvey
          locale={locale}
          onClose={() => setExitSurveyAction(null)}
          onDone={(answer) => {
            exitSurveyAnswerRef.current = answer;
            const action = exitSurveyAction;
            setExitSurveyAction(null);
            if (action === "withdraw") setIsWithdrawConfirmModalOpen(true);
            else setIsDeactivateModalOpen(true);
          }}
        />
      ) : null}
      {open && isWithdrawConfirmModalOpen ? (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16, ease: "easeOut" }}
          className="keyboard-safe fixed inset-0 z-[120] flex items-center justify-center bg-black/40 px-5"
          onClick={() => {
            if (isWithdrawing) return;
            setIsWithdrawConfirmModalOpen(false);
          }}
        >
          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.98 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            role="dialog"
            aria-modal="true"
            aria-label={copy.withdrawAccountConfirmTitle}
            onClick={(event) => event.stopPropagation()}
            className="w-full max-w-[19rem] rounded-2xl border border-gray-200 bg-white p-5 shadow-xl text-center"
          >
            <p className="text-[16px] font-bold text-gray-900">
              {copy.withdrawAccountConfirmTitle}
            </p>
            <p className="mt-2.5 text-[13px] leading-relaxed text-gray-500">
              {copy.withdrawAccountConfirmMessage}
            </p>
            <div className="mt-5 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => void handleWithdraw()}
                disabled={isWithdrawing}
                className="inline-flex h-11 items-center justify-center rounded-xl border border-gray-200 bg-gray-50 text-[13px] font-medium text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-600 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isWithdrawing ? (
                  <Loader2 size={16} className="animate-spin text-gray-400" />
                ) : (
                  copy.withdrawAccountAction
                )}
              </button>
              <button
                type="button"
                onClick={() => setIsWithdrawConfirmModalOpen(false)}
                disabled={isWithdrawing}
                className="inline-flex h-11 items-center justify-center rounded-xl bg-amber-500 text-[14px] font-semibold text-white shadow-sm transition-colors hover:bg-amber-600 active:bg-amber-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {dictionary.profile.cancelAction}
              </button>
            </div>
          </motion.div>
        </motion.div>
      ) : null}
      {open && isDeactivateModalOpen ? (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16, ease: "easeOut" }}
          className="keyboard-safe fixed inset-0 z-[120] flex items-center justify-center bg-black/40 px-5"
          onClick={() => {
            if (isDeactivating || isSigningOut) return;
            setIsDeactivateModalOpen(false);
          }}
        >
          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.98 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            role="dialog"
            aria-modal="true"
            aria-label={copy.deactivateConfirmTitle}
            onClick={(event) => event.stopPropagation()}
            className="w-full max-w-[19rem] rounded-2xl border border-gray-200 bg-white p-5 shadow-xl text-center"
          >
            <p className="text-[16px] font-bold text-gray-900">
              {copy.deactivateConfirmTitle}
            </p>
            <div className="mt-5 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => void handleDeactivate()}
                disabled={isDeactivating || isSigningOut}
                className="inline-flex h-11 items-center justify-center rounded-xl border border-gray-200 bg-gray-50 text-[13px] font-medium text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-600 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isDeactivating ? (
                  <Loader2 size={16} className="animate-spin text-gray-400" />
                ) : (
                  copy.deactivateAction
                )}
              </button>
              <button
                type="button"
                onClick={startSignOut}
                disabled={isDeactivating || isSigningOut}
                className="inline-flex h-11 items-center justify-center rounded-xl bg-amber-500 text-[14px] font-semibold text-white shadow-sm transition-colors hover:bg-amber-600 active:bg-amber-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isSigningOut ? <Loader2 size={16} className="animate-spin" aria-label={copy.deactivateLogoutOnlyAction} /> : copy.deactivateLogoutOnlyAction}
              </button>
            </div>
          </motion.div>
        </motion.div>
      ) : null}
      {myPosts.section ? (
        <MyPostsScreen
          key={myPosts.opening}
          locale={locale}
          section={myPosts.section}
          open={open && openMyPostsSection !== null}
          onClose={closeMyPosts}
          // Not opened from the menu since the page came up: a post opened from it was left.
          slideInOnMount={myPosts.opening > 0}
          onRestored={onPostRestored}
        />
      ) : null}
      <SlideSurface
        open={open && managementPage !== null}
        onClose={closeManagementPage}
        ariaLabel={managementPageTitle}
        nativeBackPriority={30}
        className="keyboard-safe fixed inset-0 z-[100] flex min-h-0 w-full flex-col bg-white text-slate-950"
        style={{ touchAction: "pan-y" }}
      >
          <header
            className="grid shrink-0 grid-cols-[44px_1fr_44px] items-center border-b border-gray-100 px-4"
            style={{
              height: "calc(54px + env(safe-area-inset-top, 44px))",
              paddingTop: "env(safe-area-inset-top, 44px)",
            }}
          >
            <button
              type="button"
              onClick={closeManagementPage}
              className="flex h-10 w-10 items-center justify-center rounded-full transition active:bg-gray-100"
              aria-label={copy.close}
            >
              <ChevronLeft className="rtl:-scale-x-100" size={25} strokeWidth={2.1} aria-hidden="true" />
            </button>
            <h2 className="truncate text-center text-[17px] font-bold">
              {managementPageTitle}
            </h2>
            <div aria-hidden="true" />
          </header>

          <div className={managementPage === "feedback" ? "min-h-0 flex-1 overflow-hidden" : "min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-5 pb-10 pt-6"}>
            {managementPage === "feedback" ? (
              <ProfileFeedbackContent
                uiLocale={locale}
                defaultFeedbackEmail={defaultFeedbackEmail}
              />
            ) : managementPage === "usage" ? (
              <ProfileUsageContent uiLocale={locale} copy={copy.usage} />
            ) : managementPage === "primaryLanguages" ? (
              <div>
                <p className="mb-5 text-[13px] leading-relaxed text-gray-500">{copy.primaryLanguagesDescription}</p>
                <LanguagePreferencePicker
                  selectedLanguages={primaryLanguages}
                  onToggleLanguage={(code) => void handleTogglePrimaryLanguage(code)}
                  uiLocale={locale}
                  searchPlaceholder={roomManagementCopy.languageSelectorSearchPlaceholder}
                  sortLocaleLabel={roomManagementCopy.languageSelectorSortLocaleLabel}
                  sortAlphabeticalLabel={roomManagementCopy.languageSelectorSortAlphabeticalLabel}
                  noResultsLabel={roomManagementCopy.languageSelectorNoResultsLabel}
                  maxLanguages={MAX_STT_LANGUAGE_SELECTION}
                  minLanguages={1}
                  disabled={isSavingPrimaryLanguages}
                />
              </div>
            ) : managementPage === "interestLanguages" ? (
              <div>
                <p className="mb-5 text-[13px] leading-relaxed text-gray-500">{interestCopy.settingsDescription}</p>
                {interestLanguages.length ? (
                  <ul className="mb-5 space-y-2">
                    {interestLanguages.map((entry) => (
                      <li key={entry.code} className="rounded-xl border border-gray-100 bg-gray-50 px-3 py-2">
                        <p className="flex items-center gap-2 text-[14px] font-semibold text-slate-900">
                          <LanguageFlag language={entry.code} className="text-[18px] leading-none" />
                          {getSttLanguageDisplayName(entry.code, locale) ?? entry.code}
                        </p>
                        <LanguageLevelPicker
                          level={entry.level}
                          locale={locale}
                          disabled={isSavingInterestLanguages}
                          onChange={(level) => void saveInterestLanguages(
                            interestLanguages.map((item) => (item.code === entry.code ? { ...item, level } : item)),
                          )}
                        />
                      </li>
                    ))}
                  </ul>
                ) : null}
                <LanguagePreferencePicker
                  selectedLanguages={interestLanguages.map((entry) => entry.code)}
                  onToggleLanguage={handleToggleInterestLanguage}
                  uiLocale={locale}
                  searchPlaceholder={roomManagementCopy.languageSelectorSearchPlaceholder}
                  sortLocaleLabel={roomManagementCopy.languageSelectorSortLocaleLabel}
                  sortAlphabeticalLabel={roomManagementCopy.languageSelectorSortAlphabeticalLabel}
                  noResultsLabel={roomManagementCopy.languageSelectorNoResultsLabel}
                  maxLanguages={MAX_INTEREST_LANGUAGES}
                  minLanguages={0}
                  disabled={isSavingInterestLanguages}
                />
              </div>
            ) : managementPage === "defaultLanguages" ? (
              <div>
                <p className="mb-5 text-[13px] leading-relaxed text-gray-500">{copy.defaultLanguagesDescription}</p>
                <LanguagePreferencePicker
                  selectedLanguages={defaultConversationLanguages}
                  onToggleLanguage={(code) => void handleToggleDefaultConversationLanguage(code)}
                  uiLocale={locale}
                  searchPlaceholder={roomManagementCopy.languageSelectorSearchPlaceholder}
                  sortLocaleLabel={roomManagementCopy.languageSelectorSortLocaleLabel}
                  sortAlphabeticalLabel={roomManagementCopy.languageSelectorSortAlphabeticalLabel}
                  noResultsLabel={roomManagementCopy.languageSelectorNoResultsLabel}
                  disabled={isSavingDefaultConversationLanguages}
                />
              </div>
            ) : managementPage === "language" ? (
              <div>
                <p className="mb-5 text-[13px] leading-relaxed text-gray-500">{copy.appLanguageDescription}</p>
                <div className="overflow-hidden rounded-2xl border border-gray-100 bg-white">
                  {PRIMARY_UI_LANGUAGE_OPTIONS.map((option, index) => {
                    const selected = option.code === locale;
                    return (
                      <button
                        key={option.code}
                        type="button"
                        onClick={() => handleSelectAppLanguage(option.code)}
                        className={`group relative flex w-full items-center gap-3 px-4 py-3.5 text-start transition focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-400/80 ${selected ? "bg-amber-50/95 text-slate-950 shadow-[0_8px_20px_rgba(245,158,11,0.12)] ring-1 ring-inset ring-amber-300" : "bg-white text-slate-900 active:bg-gray-50"} ${index < PRIMARY_UI_LANGUAGE_OPTIONS.length - 1 ? selected ? "border-b border-amber-200" : "border-b border-gray-100" : ""}`}
                        aria-pressed={selected}
                      >
                        <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-lg ${selected ? "border border-amber-300 bg-white shadow-[0_6px_14px_rgba(245,158,11,0.08)]" : "bg-gray-50"}`} aria-hidden="true">
                          <LanguageFlag language={option.code} className="text-lg leading-none" />
                        </span>
                        <span className={`min-w-0 flex-1 text-[15px] ${selected ? "font-bold text-slate-950" : "font-medium text-slate-900"}`}>{option.name}</span>
                        <span
                          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 transition ${selected ? "border-amber-500 bg-amber-500 text-white shadow-sm" : "border-slate-300 bg-white text-transparent group-hover:border-slate-400"}`}
                          aria-hidden="true"
                        >
                          <Check size={21} strokeWidth={3.2} />
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : isLoading ? (
              <div className="flex justify-center pt-8 text-gray-400">
                <Loader2 size={24} className="animate-spin" aria-label={copy.loading} />
              </div>
            ) : managementPage === "blocked" ? (
              requiresAuthentication || blocksLoadState === "unauthorized" ? (
                <p className="rounded-xl bg-gray-50 px-4 py-5 text-center text-[13px] text-gray-500">{copy.authRequired}</p>
              ) : blocksLoadState === "error" ? (
                <p className="rounded-xl bg-gray-50 px-4 py-5 text-center text-[13px] text-gray-500" role="alert">{copy.loadError}</p>
              ) : blocks.length === 0 ? (
                <p className="rounded-xl bg-gray-50 px-4 py-5 text-center text-[13px] text-gray-500">{copy.noBlocked}</p>
              ) : (
                <ul className="divide-y divide-gray-100 rounded-xl border border-gray-100">
                  {blocks.map((block) => {
                    const name = block.user.name?.trim() || block.user.name?.trim() || copy.userFallback;
                    const handle = formatHandle(block.user.handle);
                    return (
                      <li key={block.id} className="flex items-center gap-3 px-3 py-3">
                        <UserMiniAvatar image={block.user.image} label={name} />
                        <div className="min-w-0 flex-1">
                          <p className="flex min-w-0 items-center gap-1">
                            <span className="truncate text-[14px] font-semibold">{name}</span>
                            <AccountBadge kind={resolveAccountBadge(block.user)} locale={locale} tone="dark" />
                          </p>
                          {handle ? <p className="truncate text-[12px] text-gray-500">{handle}</p> : null}
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleUnblock(block.user.id)}
                          disabled={unblockingId === block.user.id}
                          className="shrink-0 rounded-lg border border-gray-200 px-2.5 py-2 text-[12px] font-semibold text-gray-700 transition active:bg-gray-50 disabled:opacity-50"
                        >
                          {unblockingId === block.user.id ? "…" : copy.unblock}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )
            ) : requiresAuthentication || reportsLoadState === "unauthorized" ? (
              <p className="rounded-xl bg-gray-50 px-4 py-5 text-center text-[13px] text-gray-500">{copy.authRequired}</p>
            ) : reportsLoadState === "error" ? (
              <p className="rounded-xl bg-gray-50 px-4 py-5 text-center text-[13px] text-gray-500" role="alert">{copy.loadError}</p>
            ) : reports.length === 0 ? (
              <p className="rounded-xl bg-gray-50 px-4 py-5 text-center text-[13px] text-gray-500">{copy.noReports}</p>
            ) : (
              <div className="space-y-3">
                {reports.map((report) => {
                  const name = report.reportedUser.name?.trim() || report.reportedUser.name?.trim() || copy.userFallback;
                  const handle = formatHandle(report.reportedUser.handle);
                  const statusLabel = report.status === "resolved"
                    ? (dictionary.profile.reportStatusResolved)
                    : report.status === "rejected"
                      ? (dictionary.profile.reportStatusRejected)
                      : report.status === "in_review"
                        ? (dictionary.profile.reportStatusInReview)
                        : copy.pending;
                  const expanded = expandedReportId === report.id;
                  const badge = resolveAccountBadge(report.reportedUser);
                  const reasonLabel = copy.reasonLabels[report.reason] ?? report.reason;
                  return (
                    <article key={report.id} className="rounded-xl border border-gray-100 bg-gray-50 px-4 py-3">
                      {/* The header expands the report; the badge next to the
                          name stays its own button (IdentityRow). */}
                      <IdentityRow
                        action={{
                          kind: "button",
                          onClick: () => setExpandedReportId(expanded ? null : report.id),
                          expanded,
                        }}
                        label={[withAccountBadgeLabel(name, badge, locale), handle, reasonLabel, statusLabel].filter(Boolean).join(", ")}
                        contentClassName="flex items-start justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="flex min-w-0 items-center gap-1">
                            <span className="truncate text-[14px] font-semibold" aria-hidden="true">{name}</span>
                            <AccountBadge kind={badge} locale={locale} tone="dark" />
                          </p>
                          {handle ? <p className="mt-0.5 truncate text-[12px] text-gray-500" aria-hidden="true">{handle}</p> : null}
                          <p className="mt-1 text-[12px] text-gray-500" aria-hidden="true">{reasonLabel}</p>
                        </div>
                        <span className="shrink-0 rounded-full bg-white px-2 py-1 text-[11px] font-semibold text-gray-600" aria-hidden="true">{statusLabel}</span>
                      </IdentityRow>
                      {expanded ? (
                        <div className="mt-3 space-y-3 border-t border-gray-200 pt-3 text-[13px] leading-relaxed">
                          {report.message ? <p><span className="font-semibold text-gray-600">{copy.myMessage}: </span>{report.message}</p> : null}
                          {report.replies.map((reply) => (
                            <div key={reply.id} className="rounded-lg bg-white px-3 py-2">
                              <p className="mb-1 text-[11px] font-semibold text-emerald-600">{copy.teamReply}</p>
                              <p className="whitespace-pre-wrap text-gray-700">{reply.message}</p>
                            </div>
                          ))}
                        </div>
                      ) : null}
                    </article>
                  );
                })}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={closeManagementPage}
            className="absolute end-3 top-[calc(env(safe-area-inset-top,44px)+8px)] flex h-9 w-9 items-center justify-center rounded-full text-gray-400 active:bg-gray-100"
            aria-label={copy.close}
          >
            <X size={18} aria-hidden="true" />
          </button>
      </SlideSurface>
    </>
  );
}

function ProfileEditPanel({
  dictionary,
  locale,
  imageUrl,
  initialImageCrop,
  initialBio,
  initialName,
  initialHandle,
  initialPrimaryLanguages,
  initialNationalityCountry,
  initialBirthDate,
  initialGender,
  initialHeightCm,
  onClose,
  onSave,
  open,
}: {
  dictionary: AppDictionary;
  locale: AppLocale;
  imageUrl?: string | null;
  initialImageCrop?: ProfileImageCropInput;
  initialBio: string;
  initialName: string;
  initialHandle: string;
  initialPrimaryLanguages: readonly string[];
  initialNationalityCountry: string | null;
  initialBirthDate?: BirthDateParts | null;
  initialGender?: ProfileGender | null;
  initialHeightCm?: number | null;
  onClose: () => void;
  onSave: (draft: ProfileDraft) => Promise<ProfileSaveResult>;
  open: boolean;
}) {
  const { data: editingSession } = useSession();
  const [name, setName] = useState(initialName);
  const [handle, setHandle] = useState(initialHandle);
  const [bio, setBio] = useState(initialBio);
  const [primaryLanguages, setPrimaryLanguages] = useState<SttLanguageCode[]>(() => (
    sanitizeSttLanguageSelection(initialPrimaryLanguages)
  ));
  const [birthDate, setBirthDate] = useState<BirthDateParts>(initialBirthDate ?? DEFAULT_PROFILE_EDIT_BIRTH_DATE);
  const [hasBirthDate, setHasBirthDate] = useState(Boolean(initialBirthDate));
  const [gender, setGender] = useState<ProfileGender | null>(initialGender ?? null);
  const [heightValue, setHeightValue] = useState<number>(normalizeHeightCm(initialHeightCm) ?? NO_HEIGHT);
  const heightCopy = useMemo(() => resolveProfileHeightCopy(locale), [locale]);
  // Men always have one on the wheel (it starts at the default); anyone else may pick "—" (none).
  const heightCm = gender === "male" ? normalizeHeightCm(heightValue) ?? DEFAULT_HEIGHT_CM : normalizeHeightCm(heightValue);
  const isHeightValid = gender !== "male" || heightCm !== null;
  const [nationalityCountry, setNationalityCountry] = useState<string | null>(initialNationalityCountry);
  const [imageDraft, setImageDraft] = useState<ProfileImageCropperChange>({
    file: null,
    crop: { ...DEFAULT_PROFILE_IMAGE_CROP },
  });
  const saveEpoch = useRef(0);
  const editOpenRef = useRef(open);
  editOpenRef.current = open;
  useEffect(() => { saveEpoch.current += 1; }, [open]);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const copy = {
    title: dictionary.profile.editProfileTitle,
    handleLabel: dictionary.profile.handleLabel,
    handlePlaceholder: dictionary.profile.handlePlaceholder,
    handleHint: dictionary.profile.handleHint,
    nameLabel: dictionary.profile.profileNameLabel,
    namePlaceholder: dictionary.profile.profileNamePlaceholder,
    bioLabel: dictionary.profile.bioLabel,
    primaryLanguagesLabel: dictionary.profile.primaryLanguagesLabel,
    primaryLanguagesDescription: dictionary.profile.primaryLanguagesDescription,
    saveAction: dictionary.profile.saveAction,
    cancelAction: dictionary.profile.cancelAction,
    saveError: dictionary.profile.profileSaveError,
    handleTaken: dictionary.profile.handleTakenMessage,
    handleInvalid: dictionary.profile.handleInvalidMessage,
  };
  const signupCopy = useMemo(() => resolveSignupCopy(locale), [locale]);
  const genderCopy = useMemo(() => resolveProfileGenderCopy(locale), [locale]);
  const nationalityCopy = useMemo(() => resolveProfileNationalityCopy(locale), [locale]);
  const isEligibleAge = useMemo(() => isOldEnoughForSignup(birthDate), [birthDate]);
  const languageCopy = useMemo(() => resolveLivePhoneDemoRoomManagementCopy(locale), [locale]);
  const initialImageCropScale = initialImageCrop?.scale;
  const initialImageCropX = initialImageCrop?.x;
  const initialImageCropY = initialImageCrop?.y;
  const normalizedInitialImageCrop = useMemo(
    () => normalizeProfileImageCrop({
      scale: initialImageCropScale,
      x: initialImageCropX,
      y: initialImageCropY,
    }),
    [initialImageCropScale, initialImageCropX, initialImageCropY],
  );

  useEffect(() => {
    if (!open) return;
    setName(initialName);
    setHandle(initialHandle);
    setBio(initialBio);
    setPrimaryLanguages(sanitizeSttLanguageSelection(initialPrimaryLanguages));
    setBirthDate(initialBirthDate ?? DEFAULT_PROFILE_EDIT_BIRTH_DATE);
    setHasBirthDate(Boolean(initialBirthDate));
    setGender(initialGender ?? null);
    setHeightValue(normalizeHeightCm(initialHeightCm) ?? NO_HEIGHT);
    setNationalityCountry(initialNationalityCountry);
    setImageDraft({
      file: null,
      crop: normalizedInitialImageCrop,
    });
    setSaveError(null);
  }, [initialBirthDate, initialBio, initialGender, initialHeightCm, initialHandle, initialName, initialNationalityCountry, initialPrimaryLanguages, normalizedInitialImageCrop, open]);

  const handleSave = useCallback(async () => {
    if (isSaving) return;

    const epoch = saveEpoch.current;
    setIsSaving(true);
    setSaveError(null);
    try {
      const saved = await onSave({
        imageFile: imageDraft.file,
        imageCrop: imageDraft.crop,
        handle: handle.trim(),
        name: name.trim(),
        bio: bio.trim(),
        nationality: primaryLanguages[0] ?? null,
        nationalityCountry,
        primaryLanguages,
        birthDate: hasBirthDate ? birthDate : null,
        gender,
        heightCm,
      });
      if (saved === "saved") {
        if (editOpenRef.current && epoch === saveEpoch.current) onClose();
      } else {
        setSaveError(saved === "handle_taken" ? copy.handleTaken : saved === "handle_invalid" ? copy.handleInvalid : copy.saveError);
      }
    } catch {
      setSaveError(copy.saveError);
    } finally {
      setIsSaving(false);
    }
  }, [bio, birthDate, copy.handleInvalid, copy.handleTaken, copy.saveError, gender, heightCm, handle, hasBirthDate, imageDraft, isSaving, name, nationalityCountry, onClose, onSave, primaryLanguages]);

  return (
    <SlideSurface
      open={open}
      onClose={onClose}
      ariaLabel={copy.title}
      className="keyboard-safe fixed inset-0 z-[90] flex min-h-0 w-full flex-col bg-white text-slate-950"
      style={{ touchAction: "pan-y" }}
    >
          <header
            className="grid shrink-0 grid-cols-[44px_1fr_auto] items-center border-b border-gray-100 px-4"
            style={{
              height: "calc(54px + env(safe-area-inset-top, 44px))",
              paddingTop: "env(safe-area-inset-top, 44px)",
            }}
          >
            <button
              type="button"
              onClick={onClose}
              className="flex h-10 w-10 items-center justify-center rounded-full transition active:bg-gray-100 disabled:opacity-50"
              aria-label={copy.cancelAction}
            >
              <ChevronLeft className="rtl:-scale-x-100" size={25} strokeWidth={2.1} aria-hidden="true" />
            </button>
            <h2 className="truncate text-center text-[17px] font-bold">{copy.title}</h2>
            <button
              type="button"
              onClick={() => void handleSave()}
              disabled={isSaving || !isEligibleAge || !isHeightValid}
              className="min-w-[52px] text-[15px] font-semibold text-blue-600 transition active:opacity-60 disabled:opacity-50"
            >
              {isSaving ? "…" : copy.saveAction}
            </button>
          </header>

          <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-5 pb-10 pt-6">
            <div className="flex justify-center pb-7">
              <ProfileImageCropper
                key={`${open ? "open" : "closed"}:${imageUrl ?? ""}:${initialImageCrop?.scale ?? ""}:${initialImageCrop?.x ?? ""}:${initialImageCrop?.y ?? ""}`}
                imageUrl={imageUrl ?? null}
                initialCrop={initialImageCrop}
                locale={locale}
                onChange={setImageDraft}
                open={open}
              />
            </div>

            <div className="space-y-5">
              <label className="block">
                <span className="mb-1.5 block text-[13px] font-semibold text-gray-600">{copy.handleLabel}</span>
                <div className="flex items-center rounded-xl border border-gray-200 bg-gray-50 px-4 transition focus-within:border-gray-400 focus-within:bg-white">
                  <span className="text-[15px] text-gray-500">@</span>
                  <input
                    type="text"
                    value={handle}
                    maxLength={HANDLE_MAX_LENGTH}
                    onChange={(event) => setHandle(event.target.value.replace(/[^A-Za-z0-9_.]/g, "").toLowerCase())}
                    placeholder={copy.handlePlaceholder}
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    className="h-12 min-w-0 flex-1 bg-transparent ps-1 text-[15px] outline-none"
                  />
                </div>
                <span className="mt-1 block text-[12px] text-gray-400">{copy.handleHint}</span>
              </label>

              <label className="block">
                <span className="mb-1.5 block text-[13px] font-semibold text-gray-600">{copy.nameLabel}</span>
                <input
                  type="text"
                  value={name}
                  maxLength={40}
                  onChange={(event) => setName(event.target.value)}
                  placeholder={copy.namePlaceholder}
                  className="w-full rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-[15px] outline-none transition focus:border-gray-400 focus:bg-white"
                />
              </label>

              <label className="block">
                <span className="mb-1.5 block text-[13px] font-semibold text-gray-600">{copy.bioLabel}</span>
                <textarea
                  value={bio}
                  maxLength={160}
                  rows={3}
                  onChange={(event) => setBio(event.target.value)}
                  className="w-full resize-none rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-[15px] leading-relaxed outline-none transition focus:border-gray-400 focus:bg-white"
                />
                <span className="mt-1 block text-end text-[12px] text-gray-400">{bio.length}/160</span>
                {editingSession?.user?.id && <ProfileBio userId={editingSession.user.id} locale={locale} editing />}
              </label>

              <fieldset className="min-w-0 w-full max-w-full">
                <legend className="mb-2 text-[13px] font-semibold text-gray-600">{genderCopy.label}</legend>
                {initialGender ? (
                  // Set once, then locked (the server refuses a change).
                  <p data-qa="profile-edit-gender-locked" className="rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-[15px] text-gray-500">
                    {initialGender === "female" ? genderCopy.female : genderCopy.male}
                  </p>
                ) : (
                  <ProfileGenderPicker value={gender} onChange={setGender} copy={genderCopy} disabled={isSaving} />
                )}
              </fieldset>

              <div className="block" data-qa="profile-edit-height">
                <span className="mb-2 block text-[13px] font-semibold text-gray-600">{heightCopy.label}</span>
                {/* A wheel like the birth date: no keyboard to cover Save. Men must give a height; others may pick "—".
                    Set once, then locked (owner, 2026-11-25; the server refuses a change). */}
                {normalizeHeightCm(initialHeightCm) !== null ? (
                  <p data-qa="profile-edit-height-locked" className="rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-[15px] text-gray-500">
                    {normalizeHeightCm(initialHeightCm)} cm
                  </p>
                ) : (
                  <ProfileHeightWheel
                    value={gender === "male" && heightValue === NO_HEIGHT ? DEFAULT_HEIGHT_CM : heightValue}
                    onChange={setHeightValue}
                    optional={gender !== "male"}
                  />
                )}
                <span className="mt-2 block text-[12px] leading-relaxed text-gray-400">{heightCopy.hint}</span>
              </div>

              <fieldset className="min-w-0 w-full max-w-full">
                <legend className="mb-2 text-[13px] font-semibold text-gray-600">{nationalityCopy.label}</legend>
                <ProfileNationalityPicker
                  value={nationalityCountry}
                  onChange={setNationalityCountry}
                  copy={nationalityCopy}
                  locale={locale}
                  suggestedLanguages={primaryLanguages}
                  disabled={isSaving}
                />
              </fieldset>

              <fieldset className="min-w-0 w-full max-w-full">
                <legend className="mb-2 text-[13px] font-semibold text-gray-600">
                  {signupCopy.birthDateTitle}
                </legend>
                {initialBirthDate ? (
                  <p data-qa="profile-edit-birth-date-locked" className="rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-[15px] tabular-nums text-gray-500">
                    {formatBirthDate(initialBirthDate)}
                  </p>
                ) : (
                  <SignupBirthDatePicker
                    value={birthDate}
                    onChange={setBirthDate}
                    // Saved only once year, month and day were each picked.
                    onPickedChange={setHasBirthDate}
                    yearLabel={signupCopy.yearLabel}
                    monthLabel={signupCopy.monthLabel}
                    dayLabel={signupCopy.dayLabel}
                  />
                )}
                <p className="mt-2 text-[12px] leading-relaxed text-gray-400">
                  {initialBirthDate || initialGender ? resolveProfileLockedNote(locale) : signupCopy.birthDateDescription}
                </p>
                {!initialBirthDate && !isEligibleAge ? (
                  <p className="mt-2 text-[12px] font-medium text-rose-600" role="alert">
                    {signupCopy.birthDateUnderage}
                  </p>
                ) : null}
              </fieldset>

              <fieldset className="min-w-0 w-full max-w-full">
                <legend className="mb-2 text-[13px] font-semibold text-gray-600">{copy.primaryLanguagesLabel}</legend>
                <p className="mb-3 text-[12px] leading-relaxed text-gray-500">
                  {copy.primaryLanguagesDescription}
                </p>
                <LanguagePreferencePicker
                  selectedLanguages={primaryLanguages}
                  onToggleLanguage={(code) => {
                    setPrimaryLanguages((current) => {
                      const selected = current.includes(code);
                      if (selected) {
                        return current.length > 1 ? current.filter((language) => language !== code) : current;
                      }
                      return current.length < MAX_STT_LANGUAGE_SELECTION ? [...current, code] : current;
                    });
                  }}
                  uiLocale={locale}
                  searchPlaceholder={languageCopy.languageSelectorSearchPlaceholder}
                  sortLocaleLabel={languageCopy.languageSelectorSortLocaleLabel}
                  sortAlphabeticalLabel={languageCopy.languageSelectorSortAlphabeticalLabel}
                  noResultsLabel={languageCopy.languageSelectorNoResultsLabel}
                  maxLanguages={MAX_STT_LANGUAGE_SELECTION}
                  minLanguages={1}
                  disabled={isSaving}
                />
              </fieldset>

              {saveError ? (
                <p role="alert" className="text-center text-[13px] font-medium text-red-500">{saveError}</p>
              ) : null}
            </div>
          </div>
    </SlideSurface>
  );
}

// Up to two lines, split evenly; a word longer than the line breaks rather than running out of the button.
const CHECK_BUTTON_LABEL_CLASS = "min-w-0 text-center [overflow-wrap:anywhere] [text-wrap:balance]";

export default function MyPage({ dictionary, initialProfile, locale }: MyPageProps) {
  const { data: session, status: sessionStatus } = useSession();
  const coinBillingActive = isCoinBillingActive(useCoinWallet().wallet);
  const router = useRouter();
  const searchParams = useSearchParams();
  // Rollout gate (W4): hide the post grid for a pre-2.2.0 client (its posts
  // endpoints 404). `null` before mount → shown, matching the server render;
  // hidden once a client is known to be unsupported.
  const postingFeedSupported = useIsPostingFeedSupported();
  // Compose slides in over My page (like the notification panel), no route change.
  const [composeOpen, setComposeOpen] = useState(false);
  // A native tab switch reuses a prefetched route payload that carries no
  // profile, so the first frame comes from the last profile this session saw.
  // Only the memory cache is read here: it is empty on a fresh page load, which
  // keeps hydration identical to the server render.
  const [initialProfileSeed] = useState(() => {
    const seedUserId = session?.user?.id ?? "";
    const seededProfile = initialProfile ?? readMyPageProfileMemoryCache(seedUserId);
    return {
      profile: seededProfile ?? createEmptyMyPageProfile(),
      ownerUserId: seededProfile ? seedUserId : "",
    };
  });
  const [profile, setProfile] = useState<ProfileRecord>(initialProfileSeed.profile);
  const [selfieVerifyOpen, setSelfieVerifyOpen] = useState(false);
  // The two checks side by side on the profile (owner, 2026-11-25: one
  // "인증 완료" did not say which). The phone one opens the number sheet.
  const [myPhone, setMyPhone] = useState<{ verified: boolean; available: boolean; worldwide: boolean } | null>(null);
  // Korean numbers only: the button is for Koreans, or anyone once texts go worldwide (owner, 2026-12-07).
  const showMyPhoneVerify = Boolean(myPhone?.verified || myPhone?.worldwide || isKoreanUser(locale));
  const [myPhoneSheetOpen, setMyPhoneSheetOpen] = useState(false);
  const [blockMaleDmsSaving, setBlockMaleDmsSaving] = useState(false);
  const handleBlockMaleDmsChange = useCallback(async (next: boolean) => {
    setBlockMaleDmsSaving(true);
    setProfile((current) => ({ ...current, blockMaleDms: next }));
    try {
      const response = await fetch(buildClientApiPath("/profile"), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ blockMaleDms: next }),
      });
      if (!response.ok) throw new Error("save_failed");
    } catch {
      setProfile((current) => ({ ...current, blockMaleDms: !next }));
    } finally {
      setBlockMaleDmsSaving(false);
    }
  }, []);
  useEffect(() => {
    if (sessionStatus !== "authenticated") return;
    let cancelled = false;
    void Promise.all([
      fetch(buildClientApiPath("/phone"), { cache: "no-store" }).then((response) => (response.ok ? response.json() : null)).catch(() => null),
      fetch(buildClientApiPath("/phone/sign-in"), { cache: "no-store" }).then((response) => (response.ok ? response.json() : null)).catch(() => null),
    ]).then(([phone, signIn]) => {
      if (cancelled || !phone) return;
      setMyPhone({
        verified: typeof phone.phoneE164 === "string" && phone.phoneE164.length > 0,
        available: phone.available !== false,
        worldwide: signIn?.worldwide === true,
      });
    });
    return () => {
      cancelled = true;
    };
  }, [sessionStatus]);
  // The account whose data `profile` currently holds. Empty until a snapshot or
  // an API response arrives, so a placeholder is never cached as a real profile.
  const profileOwnerUserIdRef = useRef(initialProfileSeed.ownerUserId);
  const [myPageSurfaceHistory, setMyPageSurfaceHistory] = useState(() => (
    typeof window === "undefined" ? [] : readSlideSurfaceHistoryForScope(MY_PAGE_SURFACE_SCOPE)
  ));
  const [showProfileImagePreview, setShowProfileImagePreview] = useState(false);
  const pendingDirectConversationNavigationRef = useRef(false);
  const directConversationNavigationReleaseTimerRef = useRef<number | null>(null);

  const showProfileEdit = myPageSurfaceHistory.some(
    (entry) => entry.id === MY_PAGE_PROFILE_EDIT_SURFACE_ID,
  );
  const showProfileSettings = myPageSurfaceHistory.some(
    (entry) => entry.id === MY_PAGE_PROFILE_SETTINGS_SURFACE_ID,
  );
  const showProfileShare = myPageSurfaceHistory.some(
    (entry) => entry.id === MY_PAGE_PROFILE_SHARE_SURFACE_ID,
  );
  const showFollowList = myPageSurfaceHistory.some(
    (entry) => entry.id === MY_PAGE_FOLLOW_LIST_SURFACE_ID,
  );
  const followListSurface = [...myPageSurfaceHistory]
    .reverse()
    .find((entry) => entry.id === MY_PAGE_FOLLOW_LIST_SURFACE_ID);
  const followListTab = followListSurface?.value === "following" ? "following" : "followers";
  const publicProfileSurface = [...myPageSurfaceHistory]
    .reverse()
    .find((entry) => entry.id === MY_PAGE_PUBLIC_PROFILE_SURFACE_ID);
  const [isLocationMapOpen, setIsLocationMapOpen] = useState(false);
  const [locationPermission, setLocationPermission] = useState<NativeLocationPermission | "checking">(
    () => "checking",
  );
  const locationPermissionSyncVersionRef = useRef(0);

  const sessionUserId = session?.user?.id ?? "";
  const currentAccountRef = useRef(sessionUserId);
  currentAccountRef.current = sessionUserId;
  // A post written from My page stays here (owner, 2026-12-03): the grid
  // reloads with it, and the post opens over My page, so back returns here.
  const [postsVersion, setPostsVersion] = useState(0);
  const publishedHereRef = useRef(false);
  const openOwnPost = useCallback((postId: string) => {
    if (!sessionUserId) return;
    router.push(postViewerHref(locale, { kind: "author", authorId: sessionUserId }, postId));
  }, [locale, router, sessionUserId]);
  useEffect(() => onPublishSuccess(({ postId }) => {
    setPostsVersion((current) => current + 1);
    if (!publishedHereRef.current) return;
    publishedHereRef.current = false;
    clearPublishJob();
    openOwnPost(postId);
  }), [openOwnPost]);
  const handleComposePublished = useCallback(() => {
    publishedHereRef.current = true;
    setComposeOpen(false);
  }, []);
  // The profile's real scroller; the post grid restores its offset on return.
  const profileScrollRef = useRef<HTMLDivElement | null>(null);
  const fallbackName = session?.user?.name?.trim() || dictionary.titles.my;
  const profileImageUrl = profile.image || session?.user?.image || null;
  const name = profile.name?.trim() || fallbackName;
  const bio = profile.bio?.trim() || "";
  const primaryLanguages = useMemo(
    () => sanitizeSttLanguageSelection(
      profile.primaryLanguages,
      profile.nationality ? [profile.nationality] : [],
    ),
    [profile.nationality, profile.primaryLanguages],
  );
  const nationalityCountry = resolveNationalityCountry(profile.nationalityCountry, primaryLanguages);
  // On the profile only while this phone allows its location; whether it does may be known later than the place.
  const visibleLocation = locationPermission === "granted" ? profile.location : null;
  const signOutCallbackUrl = buildNativeAwareTabPath(`/${locale}`, searchParams, {
    skipConversationRestore: true,
    tabRoot: true,
  });

  useEffect(() => {
    if (typeof window === "undefined") return;

    const syncMyPageSurfaceHistory = () => {
      const nextHistory = readSlideSurfaceHistoryForScope(MY_PAGE_SURFACE_SCOPE);
      if (pendingDirectConversationNavigationRef.current) {
        const filteredHistory = nextHistory.filter((entry) => entry.id !== MY_PAGE_PUBLIC_PROFILE_SURFACE_ID);
        if (filteredHistory.length !== nextHistory.length) {
          setMyPageSurfaceHistory(filteredHistory);
          return;
        }
      }
      setMyPageSurfaceHistory(nextHistory);
    };

    window.addEventListener("popstate", syncMyPageSurfaceHistory);
    return () => window.removeEventListener("popstate", syncMyPageSurfaceHistory);
  }, []);

  const openMyPageSurface = useCallback((entry: {
    id: string;
    value?: string;
  }) => {
    pushSlideSurfaceHistory({
      scope: MY_PAGE_SURFACE_SCOPE,
      ...entry,
    });
    setMyPageSurfaceHistory(readSlideSurfaceHistoryForScope(MY_PAGE_SURFACE_SCOPE));
  }, []);

  // `?menu=1` (the menu button on the post viewer's My page bar) opens the
  // menu on arrival; the flag is dropped so back / reload do not reopen it.
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get("menu") !== "1") return;
    url.searchParams.delete("menu");
    window.history.replaceState(window.history.state, "", url.toString());
    openMyPageSurface({ id: MY_PAGE_PROFILE_SETTINGS_SURFACE_ID });
  }, [openMyPageSurface]);

  const closeMyPageSurface = useCallback((entry: {
    id: string;
    value?: string;
  }) => {
    if (typeof window !== "undefined") {
      const allEntries = readSlideSurfaceHistory(window.history.state);
      const entryIndex = [...allEntries].reverse().findIndex((candidate) => (
        candidate.scope === MY_PAGE_SURFACE_SCOPE
        && candidate.id === entry.id
        && (entry.value === undefined || candidate.value === entry.value)
      ));
      if (entryIndex >= 0) {
        const actualIndex = allEntries.length - 1 - entryIndex;
        window.history.go(-(allEntries.length - actualIndex));
        return;
      }
    }

    setMyPageSurfaceHistory((current) => {
      const entryIndex = [...current].reverse().findIndex((candidate) => (
        candidate.id === entry.id
        && (entry.value === undefined || candidate.value === entry.value)
      ));
      if (entryIndex < 0) return current;
      const actualIndex = current.length - 1 - entryIndex;
      return current.filter((_candidate, index) => index !== actualIndex);
    });
  }, []);

  useEffect(() => registerNativeBackHandler(() => {
    if (showProfileImagePreview) {
      setShowProfileImagePreview(false);
      return true;
    }
    if (isLocationMapOpen) {
      setIsLocationMapOpen(false);
      return true;
    }
    if (showProfileEdit) {
      closeMyPageSurface({ id: MY_PAGE_PROFILE_EDIT_SURFACE_ID });
      return true;
    }
    if (showProfileSettings) {
      closeMyPageSurface({ id: MY_PAGE_PROFILE_SETTINGS_SURFACE_ID });
      return true;
    }
    if (showProfileShare) {
      closeMyPageSurface({ id: MY_PAGE_PROFILE_SHARE_SURFACE_ID });
      return true;
    }
    if (showFollowList) {
      closeMyPageSurface({ id: MY_PAGE_FOLLOW_LIST_SURFACE_ID });
      return true;
    }
    if (publicProfileSurface?.value) {
      closeMyPageSurface({
        id: MY_PAGE_PUBLIC_PROFILE_SURFACE_ID,
        value: publicProfileSurface.value,
      });
      return true;
    }
    return false;
  }, 10), [
    closeMyPageSurface,
    isLocationMapOpen,
    publicProfileSurface?.value,
    showFollowList,
    showProfileEdit,
    showProfileImagePreview,
    showProfileSettings,
    showProfileShare,
  ]);

  useEffect(() => {
    const canHandleAndroidBack = Boolean(
      isLocationMapOpen
      || showProfileImagePreview
      || showProfileEdit
      || showProfileSettings
      || showProfileShare
      || showFollowList
      || publicProfileSurface?.value
    );
    postNativeAndroidBackCapability(canHandleAndroidBack);
    return () => {
      postNativeAndroidBackCapability(false);
    };
  }, [
    isLocationMapOpen,
    publicProfileSurface?.value,
    showFollowList,
    showProfileEdit,
    showProfileImagePreview,
    showProfileSettings,
    showProfileShare,
  ]);

  const handleOpenPublicProfile = useCallback((userId: string) => {
    const normalizedUserId = userId.trim();
    if (!normalizedUserId) return;
    openMyPageSurface({
      id: MY_PAGE_PUBLIC_PROFILE_SURFACE_ID,
      value: normalizedUserId,
    });
  }, [openMyPageSurface]);

  const startDirectConversationFromMyPageProfile = useCallback(async (
    conversation: ConversationChannelSummary,
  ) => {
    if (!conversation.id || pendingDirectConversationNavigationRef.current) return;

    pendingDirectConversationNavigationRef.current = true;
    if (directConversationNavigationReleaseTimerRef.current !== null) {
      window.clearTimeout(directConversationNavigationReleaseTimerRef.current);
      directConversationNavigationReleaseTimerRef.current = null;
    }

    try {
      await consumeSlideSurfaceHistoryForScope(MY_PAGE_SURFACE_SCOPE);
      if (typeof window !== "undefined") {
        replaceSlideSurfaceHistory(readSlideSurfaceHistory(window.history.state).filter((entry) => (
          entry.scope !== MY_PAGE_SURFACE_SCOPE
        )));
      }
      setMyPageSurfaceHistory([]);

      const conversationListHref = buildNativeAwareTabPath(
        `/${locale}/conversations`,
        searchParams,
        { skipConversationRestore: true, tabRoot: true },
      );
      await replaceWithConversationListThenPush(router, conversationListHref, conversation.id, conversation);
    } finally {
      directConversationNavigationReleaseTimerRef.current = window.setTimeout(() => {
        pendingDirectConversationNavigationRef.current = false;
        directConversationNavigationReleaseTimerRef.current = null;
      }, DIRECT_CONVERSATION_NAVIGATION_GUARD_MS);
    }
  }, [locale, router, searchParams]);

  useEffect(() => {
    if (!sessionUserId) return;

    let cancelled = false;
    if (profileOwnerUserIdRef.current !== sessionUserId) {
      // Cold start: show the persisted header until the request below lands.
      const cachedProfile = readMyPageProfileCache(sessionUserId);
      if (cachedProfile) {
        profileOwnerUserIdRef.current = sessionUserId;
        setProfile(cachedProfile);
      }
    }
    void fetch(buildClientApiPath("/profile"), { cache: "no-store" })
      .then(async (response) => (response.ok ? response.json() as Promise<Partial<ProfileRecord>> : null))
      .then((data) => {
        if (cancelled || !data) return;
        profileOwnerUserIdRef.current = sessionUserId;
        setProfile({
          image: typeof data.image === "string" ? data.image : null,
          imageCropScale: typeof data.imageCropScale === "number" ? data.imageCropScale : null,
          imageCropX: typeof data.imageCropX === "number" ? data.imageCropX : null,
          imageCropY: typeof data.imageCropY === "number" ? data.imageCropY : null,
          handle: typeof data.handle === "string" ? data.handle : null,
          name: typeof data.name === "string" ? data.name : null,
          bio: typeof data.bio === "string" ? data.bio : null,
          bioDraft: typeof data.bioDraft === "string" ? data.bioDraft : data.bioDraft === null ? null : undefined,
          nationality: typeof data.nationality === "string" ? data.nationality : null,
          nationalityCountry: normalizeNationalityCountry(data.nationalityCountry),
          primaryLanguages: sanitizeSttLanguageSelection(
            data.primaryLanguages,
            typeof data.nationality === "string" && data.nationality ? [data.nationality] : [],
          ),
          interestLanguages: sanitizeInterestLanguages(data.interestLanguages),
          defaultConversationLanguages: sanitizeSttLanguageSelection(data.defaultConversationLanguages),
          location: normalizeProfileLocation(data.location),
          birthDate: parseProfileBirthDate(data.birthDate),
          gender: normalizeProfileGender(data.gender),
          age: typeof data.age === "number" ? data.age : null,
          heightCm: typeof data.heightCm === "number" ? data.heightCm : null,
          followersCount: typeof data.followersCount === "number" ? data.followersCount : 0,
          followingCount: typeof data.followingCount === "number" ? data.followingCount : 0,
          isOfficial: data.isOfficial === true,
          faceVerified: data.faceVerified === true,
          memberNumber: typeof data.memberNumber === "number" ? data.memberNumber : null,
          blockMaleDms: data.blockMaleDms === true,
          exploreHidden: data.exploreHidden === true,
          socialLinks: sanitizeSocialLinks(data.socialLinks),
        });
      })
      .catch(() => {
        // The session-backed name remains available when profile hydration fails.
      });

    return () => {
      cancelled = true;
    };
  }, [sessionUserId]);

  useEffect(() => {
    if (!sessionUserId || profileOwnerUserIdRef.current !== sessionUserId) return;
    writeMyPageProfileCache(sessionUserId, profile);
  }, [profile, sessionUserId]);

  const syncLocationPermission = useCallback(async () => {
    if (!sessionUserId) return;
    const syncVersion = ++locationPermissionSyncVersionRef.current;
    const nextPermission = await checkProfileLocationPermission();
    if (syncVersion !== locationPermissionSyncVersionRef.current) return;
    setLocationPermission(nextPermission);
    if (nextPermission === "granted") {
      try {
        await patchProfileLocation(
          { locationPermissionStatus: "granted" },
          { operation: "permission_sync" },
        );
      } catch {
        // The native permission remains authoritative for the current screen.
      }
      return;
    }
    setProfile((current) => ({ ...current, location: null }));
    const cleanupStatus = nextPermission === "unknown" ? "unavailable" : nextPermission;
    try {
      await patchProfileLocation(
        { locationPermissionStatus: cleanupStatus },
        { operation: "permission_sync" },
      );
    } catch {
      // The local profile is cleared immediately even if the cleanup request is retried later.
    }
  }, [sessionUserId]);

  useEffect(() => {
    if (!sessionUserId) return;
    const initialSyncTimer = window.setTimeout(() => {
      void syncLocationPermission();
    }, 0);

    const handlePageVisible = () => {
      if (document.visibilityState === "hidden") return;
      void syncLocationPermission();
    };
    window.addEventListener("pageshow", handlePageVisible);
    document.addEventListener("visibilitychange", handlePageVisible);
    return () => {
      window.clearTimeout(initialSyncTimer);
      window.removeEventListener("pageshow", handlePageVisible);
      document.removeEventListener("visibilitychange", handlePageVisible);
    };
  }, [sessionUserId, syncLocationPermission]);

  const handleSaveLocation = useCallback(async (
    nextLocation: ProfileLocationRecord,
    context?: { requestId?: string },
  ) => {
    locationPermissionSyncVersionRef.current += 1;
    const response = await patchProfileLocation({
      location: nextLocation,
      locationPermissionStatus: "granted",
    }, {
      operation: "save",
      requestId: context?.requestId,
    });
    if (!response.ok) throw new Error("location_save_failed");
    const data = await response.json() as { location?: unknown };
    const savedLocation = normalizeProfileLocation(data.location) ?? nextLocation;
    setLocationPermission("granted");
    setProfile((current) => ({ ...current, location: savedLocation }));
  }, []);

  const handleClearLocation = useCallback(async (context?: { requestId?: string }) => {
    locationPermissionSyncVersionRef.current += 1;
    setLocationPermission("denied");
    setProfile((current) => ({ ...current, location: null }));
    const response = await patchProfileLocation(
      { locationPermissionStatus: "denied" },
      { operation: "clear", requestId: context?.requestId },
    );
    if (!response.ok) throw new Error("location_clear_failed");
  }, []);

  const handleLocationMapOpenChange = useCallback((open: boolean) => {
    if (open) locationPermissionSyncVersionRef.current += 1;
    setIsLocationMapOpen(open);
  }, []);

  const handleSaveProfile = useCallback(async (draft: ProfileDraft): Promise<ProfileSaveResult> => {
    if (!sessionUserId) return "failed";
    try {
      if (draft.imageFile) {
        const imageFormData = new FormData();
        imageFormData.append("file", draft.imageFile);
        imageFormData.append("imageCropScale", String(draft.imageCrop.scale));
        imageFormData.append("imageCropX", String(draft.imageCrop.x));
        imageFormData.append("imageCropY", String(draft.imageCrop.y));
        imageFormData.append("faceCheck", await checkPhotoForFace(draft.imageFile));

        const imageResponse = await fetch(buildClientApiPath("/profile/image"), {
          method: "POST",
          headers: { "x-mingle-expected-account-id": sessionUserId },
          body: imageFormData,
        });
        if (!imageResponse.ok) return "failed";

        const imageSaved = await imageResponse.json() as Partial<ProfileRecord>;
        if (currentAccountRef.current !== sessionUserId) return "failed";
        setProfile((current) => ({
          ...current,
          image: typeof imageSaved.image === "string" ? imageSaved.image : current.image,
          imageCropScale: typeof imageSaved.imageCropScale === "number" ? imageSaved.imageCropScale : current.imageCropScale,
          imageCropX: typeof imageSaved.imageCropX === "number" ? imageSaved.imageCropX : current.imageCropX,
          imageCropY: typeof imageSaved.imageCropY === "number" ? imageSaved.imageCropY : current.imageCropY,
        }));
      }

      const response = await fetch(buildClientApiPath("/profile"), {
        method: "PATCH",
        headers: { "Content-Type": "application/json", "x-mingle-expected-account-id": sessionUserId },
        body: JSON.stringify({
          handle: draft.handle,
          name: draft.name,
          bio: draft.bio,
          nationality: draft.nationality,
          ...(draft.nationalityCountry ? { nationalityCountry: draft.nationalityCountry } : {}),
          primaryLanguages: draft.primaryLanguages,
          birthDate: draft.birthDate ? formatBirthDate(draft.birthDate) : null,
          ...(draft.gender ? { gender: draft.gender } : {}),
          heightCm: draft.heightCm,
          imageCropScale: draft.imageCrop.scale,
          imageCropX: draft.imageCrop.x,
          imageCropY: draft.imageCrop.y,
        }),
      });
      if (!response.ok) {
        if (response.status === 409) {
          const errorBody = await response.json().catch(() => null) as { error?: unknown } | null;
          if (errorBody?.error === "handle_taken") return "handle_taken";
          return "failed";
        }
        if (response.status === 400) {
          const errorBody = await response.json().catch(() => null) as { error?: unknown } | null;
          if (errorBody?.error === "invalid_handle") return "handle_invalid";
        }
        return "failed";
      }

      const saved = await response.json() as Partial<ProfileRecord>;
      if (currentAccountRef.current !== sessionUserId) return "failed";
      setProfile((current) => ({
        ...current,
        handle: typeof saved.handle === "string" ? saved.handle : current.handle,
        name: typeof saved.name === "string" ? saved.name : saved.name === null ? null : current.name,
        bio: typeof saved.bio === "string" ? saved.bio : saved.bio === null ? null : current.bio,
        bioDraft: typeof saved.bioDraft === "string" ? saved.bioDraft : saved.bioDraft === null ? null : current.bioDraft,
        birthDate: parseProfileBirthDate(saved.birthDate) ?? current.birthDate,
        gender: normalizeProfileGender(saved.gender) ?? current.gender,
        age: typeof saved.age === "number" ? saved.age : current.age,
        heightCm: typeof saved.heightCm === "number" ? saved.heightCm : null,
        nationality: typeof saved.nationality === "string" ? saved.nationality : current.nationality,
        nationalityCountry: normalizeNationalityCountry(saved.nationalityCountry) ?? current.nationalityCountry,
        primaryLanguages: sanitizeSttLanguageSelection(
          saved.primaryLanguages,
          typeof saved.nationality === "string" && saved.nationality ? [saved.nationality] : [],
        ),
      }));
      window.dispatchEvent(new Event(BIO_CHANGED_EVENT));
      return "saved";
    } catch {
      return "failed";
    }
  }, [sessionUserId]);

  const handleSavePrimaryLanguages = useCallback(async (languages: SttLanguageCode[]) => {
    try {
      const normalizedLanguages = sanitizeSttLanguageSelection(languages);
      if (normalizedLanguages.length === 0) return false;
      const response = await fetch(buildClientApiPath("/profile"), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ primaryLanguages: normalizedLanguages }),
      });
      if (!response.ok) return false;

      const saved = await response.json() as Partial<ProfileRecord>;
      setProfile((current) => ({
        ...current,
        primaryLanguages: sanitizeSttLanguageSelection(saved.primaryLanguages, normalizedLanguages),
      }));
      return true;
    } catch {
      return false;
    }
  }, []);

  const [interestSheetOpen, setInterestSheetOpen] = useState(false);
  const [socialSheetOpen, setSocialSheetOpen] = useState(false);
  const socialCopy = resolveSocialLinksCopy(locale);
  const interestLanguageCopy = useMemo(() => resolveInterestLanguageCopy(locale), [locale]);
  const handleSaveInterestLanguages = useCallback(async (languages: InterestLanguage[]) => {
    try {
      const response = await fetch(buildClientApiPath("/profile"), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ interestLanguages: languages }),
      });
      if (!response.ok) return false;
      const saved = await response.json() as Partial<ProfileRecord>;
      setProfile((current) => ({ ...current, interestLanguages: sanitizeInterestLanguages(saved.interestLanguages) }));
      return true;
    } catch {
      return false;
    }
  }, []);

  const defaultConversationLanguages = useMemo(() => {
    const storedLanguages = sanitizeSttLanguageSelection(profile.defaultConversationLanguages);
    return storedLanguages.length > 0
      ? storedLanguages
      : deriveDefaultConversationLanguages(primaryLanguages, locale);
  }, [locale, primaryLanguages, profile.defaultConversationLanguages]);

  const handleSaveDefaultConversationLanguages = useCallback(async (languages: SttLanguageCode[]) => {
    try {
      const normalizedLanguages = sanitizeSttLanguageSelection(languages);
      if (normalizedLanguages.length === 0) return false;
      const response = await fetch(buildClientApiPath("/profile"), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ defaultConversationLanguages: normalizedLanguages }),
      });
      if (!response.ok) return false;

      const saved = await response.json() as Partial<ProfileRecord>;
      const savedLanguages = sanitizeSttLanguageSelection(saved.defaultConversationLanguages, normalizedLanguages);
      setProfile((current) => ({
        ...current,
        defaultConversationLanguages: savedLanguages,
      }));
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent(DEFAULT_CONVERSATION_LANGUAGES_SYNC_EVENT, {
          detail: savedLanguages,
        }));
      }
      return true;
    } catch {
      return false;
    }
  }, []);

  const handleSignOut = useCallback(async () => {
    await unregisterNativePushToken().catch(() => undefined);
    resetMinglePostHogIdentity();
    clearMyPageProfileCache();
    await signOut({ callbackUrl: signOutCallbackUrl });
    if (typeof window !== "undefined") {
      window.location.replace(signOutCallbackUrl);
    }
  }, [signOutCallbackUrl]);

  const handleChangeAppLanguage = useCallback((nextLocale: PrimaryUiLocale) => {
    if (typeof window !== "undefined") {
      replaceSlideSurfaceHistory(readSlideSurfaceHistory(window.history.state).filter((entry) => (
        entry.scope !== MY_PAGE_SURFACE_SCOPE && entry.scope !== MY_PAGE_SETTINGS_SCOPE
      )));
    }
    setMyPageSurfaceHistory([]);
    router.replace(buildNativeAwareTabPath(`/${nextLocale}/mypage`, searchParams, { tabRoot: true }));
  }, [router, searchParams]);

  return (
    <main className="relative flex h-full min-h-0 w-full flex-col overflow-hidden bg-white text-slate-900">
      <ProfileEditPanel
        dictionary={dictionary}
        locale={locale}
        imageUrl={profileImageUrl}
        initialImageCrop={{
          scale: profile.imageCropScale,
          x: profile.imageCropX,
          y: profile.imageCropY,
        }}
        initialBio={profile.bioDraft !== undefined ? profile.bioDraft ?? "" : profile.bio ?? ""}
        initialName={name}
        initialHandle={profile.handle ?? ""}
        initialPrimaryLanguages={primaryLanguages}
        initialNationalityCountry={nationalityCountry}
        initialBirthDate={profile.birthDate}
        initialGender={profile.gender}
        initialHeightCm={profile.heightCm ?? null}
        onClose={() => closeMyPageSurface({ id: MY_PAGE_PROFILE_EDIT_SURFACE_ID })}
        onSave={handleSaveProfile}
        open={showProfileEdit}
      />
      {socialSheetOpen ? (
        <SocialLinksEditSheet
          locale={locale}
          links={profile.socialLinks ?? {}}
          expectedAccountId={sessionUserId}
          onClose={() => setSocialSheetOpen(false)}
          onSaved={(socialLinks) => setProfile((current) => ({ ...current, socialLinks }))}
        />
      ) : null}
      {interestSheetOpen ? (
        <InterestLanguageSheet
          locale={locale}
          onSave={(language) => handleSaveInterestLanguages([language])}
          onClose={() => setInterestSheetOpen(false)}
        />
      ) : null}
      <ProfileSettingsPanel
        dictionary={dictionary}
        locale={locale}
        onClose={() => closeMyPageSurface({ id: MY_PAGE_PROFILE_SETTINGS_SURFACE_ID })}
        onChangeAppLanguage={handleChangeAppLanguage}
        initialPrimaryLanguages={primaryLanguages}
        onSavePrimaryLanguages={handleSavePrimaryLanguages}
        initialInterestLanguages={profile.interestLanguages ?? NO_INTEREST_LANGUAGES}
        onSaveInterestLanguages={handleSaveInterestLanguages}
        initialDefaultConversationLanguages={defaultConversationLanguages}
        onSaveDefaultConversationLanguages={handleSaveDefaultConversationLanguages}
        onSignOut={handleSignOut}
        signOutCallbackUrl={signOutCallbackUrl}
        defaultFeedbackEmail={session?.user?.email ?? ""}
        open={showProfileSettings}
        sessionStatus={sessionStatus}
        exploreHidden={profile.exploreHidden === true}
        onExploreHiddenChange={(exploreHidden) => setProfile((current) => ({ ...current, exploreHidden }))}
        onPostRestored={() => setPostsVersion((current) => current + 1)}
      />
      <ProfileShareScreen
        dictionary={dictionary}
        locale={locale}
        initialHandle={profile.handle ?? ""}
        open={showProfileShare}
        onClose={() => closeMyPageSurface({ id: MY_PAGE_PROFILE_SHARE_SURFACE_ID })}
      />
      <FollowListScreen
        key={`follow-list-${followListTab}`}
        dictionary={dictionary}
        locale={locale}
        initialQuery=""
        initialTab={followListTab}
        open={showFollowList}
        onClose={() => closeMyPageSurface({ id: MY_PAGE_FOLLOW_LIST_SURFACE_ID })}
        onOpenProfile={handleOpenPublicProfile}
      />
      <PublicUserProfileScreen
        dictionary={dictionary}
        locale={locale}
        userId={publicProfileSurface?.value ?? ""}
        open={Boolean(publicProfileSurface?.value)}
        slideInOnMount={false}
        onStartDirectConversation={startDirectConversationFromMyPageProfile}
        onClose={() => {
          if (!publicProfileSurface?.value) return;
          closeMyPageSurface({
            id: MY_PAGE_PUBLIC_PROFILE_SURFACE_ID,
            value: publicProfileSurface.value,
          });
        }}
      />
      <ProfileImagePreview
        open={showProfileImagePreview}
        image={profileImageUrl}
        alt={name}
        country={nationalityCountry}
        gender={profile.gender}
        age={profile.age}
        heightCm={profile.heightCm}
        memberNumber={profile.memberNumber}
        primaryLanguages={primaryLanguages}
        interestLanguages={profile.interestLanguages ?? NO_INTEREST_LANGUAGES}
        location={visibleLocation}
        name={name}
        handle={profile.handle}
        bio={bio}
        bioUserId={sessionUserId}
        locale={locale}
        closeLabel={dictionary.profile.settingsCloseLabel}
        onClose={() => setShowProfileImagePreview(false)}
      />

      <header
        className="flex shrink-0 items-center px-4"
        style={{
          height: "calc(54px + env(safe-area-inset-top, 44px))",
          paddingTop: "env(safe-area-inset-top, 44px)",
        }}
      >
        {/* Both sides share a width so the name stays centered next to the coin chip. */}
        <div className={`flex shrink-0 items-center ${coinBillingActive ? "w-[124px]" : ""}`}>
          {sessionUserId && postingFeedSupported !== false ? (
            <button
              type="button"
              onClick={() => setComposeOpen(true)}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition active:bg-gray-100"
              aria-label={feedCopy(locale).compose}
            >
              <SquarePen size={22} strokeWidth={2} />
            </button>
          ) : (
            <div aria-hidden="true" className="h-10 w-10 shrink-0" />
          )}
        </div>
        <h1 className="min-w-0 flex-1 truncate text-center text-[17px] font-bold text-slate-950">
          {name}
        </h1>
        <div className={`flex shrink-0 items-center justify-end gap-1 ${coinBillingActive ? "w-[124px]" : ""}`}>
          <CoinBalanceChip locale={locale} />
          <button
            type="button"
            onClick={() => openMyPageSurface({ id: MY_PAGE_PROFILE_SETTINGS_SURFACE_ID })}
            className="flex h-10 w-10 items-center justify-center rounded-full transition"
            aria-label={dictionary.profile.menuLabel}
          >
            <Menu size={23} strokeWidth={2.2} />
          </button>
        </div>
      </header>

      <div ref={profileScrollRef} data-restore-scroll="mypage" className="min-h-0 flex-1 overflow-y-auto">
        <section className="px-4 pb-4 pt-5">
          <div className="flex items-center gap-6 ps-2">
            <div className="flex shrink-0 flex-col items-center">
              <ProfileAvatar
                alt={name}
                country={nationalityCountry}
                imageUrl={profileImageUrl}
                imageCrop={{
                  scale: profile.imageCropScale,
                  x: profile.imageCropX,
                  y: profile.imageCropY,
                }}
                onClick={() => setShowProfileImagePreview(true)}
              />
            </div>
            <div className="min-w-0 flex-1 grid grid-cols-2 gap-1 text-center">
              <button
                type="button"
                onClick={() => openMyPageSurface({ id: MY_PAGE_FOLLOW_LIST_SURFACE_ID, value: "followers" })}
                className="rounded-xl px-2 py-1 transition active:bg-gray-50"
                aria-label={`${profile.followersCount} ${dictionary.profile.followersLabel}`}
              >
                <p className="text-[18px] font-semibold leading-tight">{profile.followersCount}</p>
                <p className="mt-0.5 text-[13px] text-gray-500">{dictionary.profile.followersLabel}</p>
              </button>
              <button
                type="button"
                onClick={() => openMyPageSurface({ id: MY_PAGE_FOLLOW_LIST_SURFACE_ID, value: "following" })}
                className="rounded-xl px-2 py-1 transition active:bg-gray-50"
                aria-label={`${profile.followingCount} ${dictionary.profile.followingLabel}`}
              >
                <p className="text-[18px] font-semibold leading-tight">{profile.followingCount}</p>
                <p className="mt-0.5 text-[13px] text-gray-500">{dictionary.profile.followingLabel}</p>
              </button>
            </div>
          </div>

          <div className="mt-4 ps-2">
            <p className="flex min-w-0 items-center gap-1.5">
              <span className="truncate text-[15px] font-semibold text-slate-950">{name}</span>
              <AccountBadge kind={resolveAccountBadge(profile)} locale={locale} tone="dark" />
              <ProfileGenderAgeBadge gender={profile.gender} age={profile.age} heightCm={profile.heightCm} locale={locale} />
              {profile.handle ? <span className="min-w-0 truncate text-[13px] text-gray-500">{formatHandle(profile.handle)}</span> : null}
            </p>
            <MemberNumberLine memberNumber={profile.memberNumber} locale={locale} />
            <ProfileLanguageLevels
              primaryLanguages={primaryLanguages}
              interestLanguages={profile.interestLanguages ?? NO_INTEREST_LANGUAGES}
              locale={locale}
              className="mt-2.5"
            />
            {(profile.interestLanguages ?? NO_INTEREST_LANGUAGES).length === 0 ? (
              <button
                type="button"
                onClick={() => setInterestSheetOpen(true)}
                className="mt-2 inline-flex items-center gap-1 rounded-full border border-dashed border-amber-300 px-3 py-1 text-[13px] font-semibold text-amber-700 transition active:bg-amber-50"
              >
                <Plus size={14} strokeWidth={2.6} aria-hidden="true" />
                {interestLanguageCopy.addAction}
              </button>
            ) : null}
            <ProfileLocation
              profileLocation={visibleLocation}
              locale={locale}
              isOwnProfile
              onSaveLocation={handleSaveLocation}
              onClearLocation={handleClearLocation}
              onMapOpenChange={handleLocationMapOpenChange}
            />
            <ProfileBio userId={sessionUserId} initialBio={bio} locale={locale} holdFlagsRow />
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              <ProfileSocialLinks links={profile.socialLinks ?? {}} copiedLabel={socialCopy.copied} />
              <button
                type="button"
                onClick={() => setSocialSheetOpen(true)}
                className={hasSocialLinks(profile.socialLinks)
                  ? "flex h-9 w-9 items-center justify-center rounded-full border border-gray-200 text-slate-600 transition active:bg-gray-100"
                  : "inline-flex items-center gap-1 rounded-full border border-dashed border-gray-300 px-3 py-1 text-[13px] font-semibold text-slate-600 transition active:bg-gray-50"}
                aria-label={hasSocialLinks(profile.socialLinks) ? socialCopy.edit : socialCopy.add}
                data-qa="my-social-links-edit"
              >
                {hasSocialLinks(profile.socialLinks)
                  ? <Pencil size={15} strokeWidth={2.4} aria-hidden="true" />
                  : <><Plus size={14} strokeWidth={2.6} aria-hidden="true" />{socialCopy.add}</>}
              </button>
            </div>
          </div>

          <div className="mt-4 flex gap-2">
            <button
              type="button"
              onClick={() => openMyPageSurface({ id: MY_PAGE_PROFILE_EDIT_SURFACE_ID })}
              className="flex h-10 min-w-0 flex-1 items-center justify-center rounded-lg border border-gray-200 bg-white px-2 text-[13px] font-semibold text-slate-900 transition active:bg-gray-100"
            >
              {dictionary.profile.editProfile}
            </button>
            <button
              type="button"
              onClick={() => openMyPageSurface({ id: MY_PAGE_PROFILE_SHARE_SURFACE_ID })}
              className="flex h-10 min-w-0 flex-1 items-center justify-center rounded-lg border border-gray-200 bg-white px-2 text-[13px] font-semibold text-slate-900 transition active:bg-gray-100"
            >
              {dictionary.profile.shareProfile}
            </button>
          </div>
          {/* The invite page (ticket, own code, entering a code) is always one
              tap away here; the chat list only shows the ticket while there
              are few rooms. */}
          <button
            type="button"
            onClick={openInviteScreen}
            data-testid="my-page-invite"
            className="mt-2 flex h-10 w-full items-center justify-center gap-1.5 rounded-lg bg-blue-50 px-2 text-[13px] font-bold text-blue-700 transition active:bg-blue-100"
          >
            <Ticket size={16} strokeWidth={2.2} aria-hidden="true" />
            <span className="truncate">{resolveInviteTicketCopy(locale).inviteScreenEntry}</span>
          </button>
          {/* The checks, one button each with its own icon: done ones are green
              and say which check it was; the others open it (see @/lib/selfie-liveness).
              A label too long for half the row (vi, ru) takes a second line; it is never cut. */}
          <div className={`mt-2 grid gap-2 ${showMyPhoneVerify ? "grid-cols-2" : "grid-cols-1"}`}>
            <button
              type="button"
              onClick={() => setSelfieVerifyOpen(true)}
              disabled={profile.faceVerified === true}
              data-qa="my-page-selfie-verify"
              className={`flex min-h-10 min-w-0 items-center justify-center gap-1.5 rounded-lg px-2 py-1 text-[13px] font-bold leading-[1.15] transition ${profile.faceVerified ? "bg-emerald-50 text-emerald-700" : "bg-gray-100 text-slate-900 active:bg-gray-200"}`}
            >
              <ScanFace size={16} strokeWidth={2.2} className="shrink-0" aria-hidden="true" />
              <span className={CHECK_BUTTON_LABEL_CLASS}>
                {profile.faceVerified ? resolveVerificationBadgesCopy(locale).face : resolveSelfieVerifyCopy(locale).entry}
              </span>
              {profile.faceVerified ? <Check size={14} strokeWidth={3} className="shrink-0" aria-hidden="true" /> : null}
            </button>
            {showMyPhoneVerify ? (
            <button
              type="button"
              onClick={() => setMyPhoneSheetOpen(true)}
              disabled={!myPhone || myPhone.verified || !myPhone.available}
              data-qa="my-page-phone-verify"
              className={`flex min-h-10 min-w-0 items-center justify-center gap-1.5 rounded-lg px-2 py-1 text-[13px] font-bold leading-[1.15] transition ${myPhone?.verified ? "bg-emerald-50 text-emerald-700" : "bg-gray-100 text-slate-900 active:bg-gray-200 disabled:opacity-50"}`}
            >
              <Smartphone size={16} strokeWidth={2.2} className="shrink-0" aria-hidden="true" />
              <span className={CHECK_BUTTON_LABEL_CLASS}>
                {myPhone?.verified ? resolveVerificationBadgesCopy(locale).phone : resolvePhoneGateCopy(locale).start}
              </span>
              {myPhone?.verified ? <Check size={14} strokeWidth={3} className="shrink-0" aria-hidden="true" /> : null}
            </button>
            ) : null}
          </div>
          {/* Women only (owner, 2026-11-25): men cannot open a new chat with her. */}
          {profile.gender === "female" ? (
            <label data-qa="my-page-block-male-dms" className="mt-2 flex cursor-pointer items-start gap-3 rounded-lg bg-gray-50 px-3 py-2.5">
              <span className="min-w-0 flex-1">
                <span className="block text-[13px] font-bold text-slate-900">{resolvePeopleSafetyCopy(locale).blockMenTitle}</span>
                <span className="mt-0.5 block text-[12px] leading-snug text-slate-500">{resolvePeopleSafetyCopy(locale).blockMenHint}</span>
              </span>
              <input
                type="checkbox"
                role="switch"
                checked={profile.blockMaleDms === true}
                disabled={blockMaleDmsSaving}
                onChange={(event) => void handleBlockMaleDmsChange(event.target.checked)}
                className="peer sr-only"
              />
              <span aria-hidden="true" className={`relative mt-0.5 inline-flex h-6 w-10 shrink-0 rounded-full transition ${profile.blockMaleDms ? "bg-amber-500" : "bg-gray-300"}`}>
                <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${profile.blockMaleDms ? "start-[18px]" : "start-0.5"}`} />
              </span>
            </label>
          ) : null}
          {/* Who viewed my profile: blurred until paid for (owner, 2026-11-25). */}
          {sessionStatus === "authenticated" ? <ProfileVisitorsSection locale={locale} /> : null}
          {myPhoneSheetOpen ? (
            <PhoneVerifySheet
              copy={resolvePhoneFriendsCopy(locale)}
              locale={locale}
              koreaOnly={!myPhone?.worldwide}
              onClose={() => setMyPhoneSheetOpen(false)}
              onVerified={() => {
                setMyPhoneSheetOpen(false);
                setMyPhone((current) => (current ? { ...current, verified: true } : current));
              }}
            />
          ) : null}
          {selfieVerifyOpen ? (
            <SelfieVerifyScreen
              locale={locale}
              hasPhoto={Boolean(profile.image)}
              onClose={() => setSelfieVerifyOpen(false)}
              onVerified={() => setProfile((current) => ({ ...current, faceVerified: true }))}
              onPhotoUploaded={(image) => setProfile((current) => ({ ...current, image: image ?? current.image, imageCropScale: 1, imageCropX: 0, imageCropY: 0, faceVerified: false }))}
            />
          ) : null}
        </section>

          {sessionUserId && postingFeedSupported !== false ? (
          <section className="border-t border-gray-100 pt-0.5">
            <ProfilePostGrid key={postsVersion} locale={locale} authorId={sessionUserId} scrollContainerRef={profileScrollRef} />
          </section>
        ) : null}

      </div>

      <BottomTabBar
        activeRoute="mypage"
        dictionary={dictionary}
        locale={locale}
      />
      <AttendanceStampSheet locale={locale} />
      {/* Posting progress over My page, under its header. */}
      <div className="pointer-events-none fixed inset-x-0 z-[25]" style={{ top: "calc(54px + env(safe-area-inset-top, 44px))" }}>
        <div className="pointer-events-auto">
          <PublishStatusBanner locale={locale} onViewPost={openOwnPost} />
        </div>
      </div>
      <ComposeOverlay open={composeOpen} locale={locale} onClose={() => setComposeOpen(false)} onPublished={handleComposePublished} />
    </main>
  );
}
