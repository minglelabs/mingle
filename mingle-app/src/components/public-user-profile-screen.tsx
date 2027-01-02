"use client";

import FollowButton from "@/components/follow-button";
import { followCopy } from "@/i18n/follow-copy";
import NamePronunciationButton from "@/components/name-pronunciation-button";
import { resolveNamePronunciationLabel } from "@/i18n/name-pronunciation-copy";
import { resolvePeopleSafetyCopy } from "@/i18n/people-safety-copy";
import { isRecipientBlocksMen } from "@/lib/use-start-direct-conversation";
import { requestProfileBasics } from "@/lib/profile-basics";
import { passDmOpenCoins } from "@/lib/dm-open-coins";
import { parseFirstMessageSetupNeeds, requestFirstMessageSetup } from "@/lib/first-message-setup";
import { resolveVerificationBadgesCopy } from "@/i18n/verification-badges-copy";
import ProfileBio from "@/components/profile-bio";
import { ProfileSocialLinks } from "@/components/profile-social-links";
import { sanitizeSocialLinks } from "@/lib/social-links";
import { resolveSocialLinksCopy } from "@/i18n/social-links-copy";
import ProfileGenderAgeBadge from "@/components/profile-gender-age-badge";
import MemberNumberLine from "@/components/member-number-line";
import type { AppDictionary, AppLocale } from "@/i18n";
import type { ConversationChannelSummary } from "@/lib/app-conversations";
import { getConversationDictionary } from "@/i18n/conversations";
import { buildClientApiPath, clientApiNamespace } from "@/lib/api-contract";
import { findKnownDirectRoom } from "@/components/conversation-list-cache";
import { announceFollowChange } from "@/lib/follow-change-event";
import { requestPushPromptAfterFollow } from "@/lib/push-prompt";
import { PROFILE_FROM_POST_QUERY_KEY } from "@/lib/feed-routes";
import { useIsPostingFeedSupported } from "@/components/feed/use-posting-feed-guard";
import { replaceWithConversationListThenPush } from "@/lib/direct-conversation-navigation";
import { formatHandle } from "@/lib/handles";
import { buildProfileImageTransform, type ProfileImageCropInput } from "@/lib/profile-image-crop";
import { buildNativeAwareTabPath } from "@/lib/tab-navigation";
import ExistingConversationChoiceDialog from "@/components/existing-conversation-choice-dialog";
import ProfileImagePreview from "@/components/profile-image-preview";
import ProfileNationalityBadge from "@/components/profile-nationality-badge";
import { resolveNationalityCountry } from "@/lib/nationality";
import ProfileLanguageLevels from "@/components/profile-language-levels";
import { sanitizeInterestLanguages } from "@/lib/interest-languages";
import ProfileShareScreen from "@/components/profile-share-screen";
import SlideSurface from "@/components/slide-surface";
import CoinGiftSheet from "@/components/coins/coin-gift-sheet";
import { resolveHomeCopy } from "@/i18n/home-copy";
import HashSeedIcon from "@/components/coins/hash-seed-icon";
import { getCoinCopy } from "@/i18n/coin-copy";
import { isCoinBillingActive, useCoinWallet } from "@/lib/coin-wallet-client";
import ProfileLocation from "@/components/profile-location";
import ProfilePostGrid from "@/components/search/profile-post-grid";
import StaffUserStats from "@/components/staff-user-stats";
import StaffDormancyToggle from "@/components/staff-dormancy-toggle";
import StaffPhotoChangeToggle from "@/components/staff-photo-change-toggle";
import StaffOperatorTakedown from "@/components/staff-operator-takedown";
import StaffAccountStatusNote, { StaffBlockedByNote, type StaffAccountStatus, type StaffBlockedByUser } from "@/components/staff-account-status-note";
import AccountBadge from "@/components/posts/account-badge";
import { resolveAccountBadge, withAccountBadgeLabel } from "@/lib/account-badge";
import { isDuplicateReportBody } from "@/components/reports/report-response";
import { reportCopy } from "@/i18n/report-copy";
import { sanitizeSttLanguageSelection } from "@/lib/stt-languages";
import {
  AlertTriangle,
  Check,
  ChevronLeft,
  Loader2,
  MessageCircle,
  MoreHorizontal,
  ScanFace,
  Smartphone,
  UserRound,
  UserX,
  X,
} from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  postNativeAndroidBackCapability,
  registerNativeBackHandler,
} from "@/lib/native-back-handler";
import { normalizeProfileLocation, type ProfileLocationRecord } from "@/lib/profile-location";

type PublicUserProfileScreenProps = {
  dictionary: AppDictionary;
  locale: AppLocale;
  userId: string;
  open?: boolean;
  onClose?: () => void;
  onStartDirectConversation?: (
    conversation: ConversationChannelSummary,
  ) => void | Promise<void>;
  /** Its layer, where 110 is not enough (see native-profile-link-overlay). */
  zIndex?: number;
  /** "instant": there at once instead of sliding in. */
  transitionMode?: "animate" | "instant";
  /** See SlideSurface: false where the screen stays mounted while it is closed. */
  slideInOnMount?: boolean;
};

type PublicUserProfile = {
  id: string;
  handle: string | null;
  name: string | null;
  image: string | null;
  imageCropScale: number | null;
  imageCropX: number | null;
  imageCropY: number | null;
  bio: string | null;
  age?: number;
  gender?: string | null;
  heightCm?: number;
  /** Own SNS handles; absent from older servers and when none is set. */
  socialLinks?: unknown;
  nationality: string | null;
  /** 국적 (ISO 3166-1 alpha-2). Absent from older servers. */
  nationalityCountry?: string | null;
  primaryLanguages: string[];
  /** Absent from older servers. */
  interestLanguages?: unknown;
  location: ProfileLocationRecord | null;
  followersCount: number;
  followingCount: number;
  isFollowing: boolean;
  /** They follow the reader: the button says "follow back". */
  followsViewer: boolean;
  isBlocked: boolean;
  /** The HashChat team's official account; absent means false. */
  isOfficial?: boolean;
  /** An account run by HashChat staff; absent means false. */
  isOperator?: boolean;
  /** Passed the selfie check for the current photo; absent means false. */
  faceVerified?: boolean;
  phoneVerified?: boolean;
  /** The name written for this reader (李伟 → 리웨이), when it differs from the original. */
  readerName?: string;
  /** "Member #N" (see @/server/member-number); absent for the official account. */
  memberNumber?: number;
  /** Staff readers only: the account is deactivated, leaving, deleted or dormant. */
  staffAccountStatus?: StaffAccountStatus;
  /** Staff readers only: this member blocked the signed-in account. */
  staffBlockedByUser?: StaffBlockedByUser;
};

type ReportReason = "spam" | "harassment" | "inappropriate" | "impersonation" | "ai_generated" | "other";

const PROFILE_SHARE_HISTORY_STATE_KEY = "__MINGLE_PUBLIC_PROFILE_SHARE_SURFACE__";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasProfileShareHistoryEntry(userId: string): boolean {
  if (typeof window === "undefined" || !userId || !isRecord(window.history.state)) return false;
  const entry = window.history.state[PROFILE_SHARE_HISTORY_STATE_KEY];
  return isRecord(entry) && entry.userId === userId;
}

function getCopy(dictionary: AppDictionary) {
  return {
    back: dictionary.profile.profileShareBackLabel,
    userFallback: dictionary.connect.userFallbackLabel,
    profileLoadError: dictionary.profile.profileLoadError,
    block: dictionary.profile.blockAction,
    unblock: dictionary.profile.unblockAction,
    message: dictionary.profile.messageAction,
    messageError: dictionary.profile.messageError,
    report: dictionary.profile.reportAction,
    blockConfirm: dictionary.profile.blockConfirm,
    unblockConfirm: dictionary.profile.unblockConfirm,
    blockError: dictionary.profile.blockError,
    reportTitle: dictionary.profile.reportTitle,
    reportReasonLabel: dictionary.profile.reportReasonLabel,
    reportMessageLabel: dictionary.profile.reportMessageLabel,
    reportMessagePlaceholder: dictionary.profile.reportMessagePlaceholder,
    reportSubmit: dictionary.profile.reportSubmitAction,
    reportCancel: dictionary.profile.reportCancelAction,
    reportSubmitted: dictionary.profile.reportSubmitted,
    reportError: dictionary.profile.reportError,
    status: dictionary.profile.reportPendingLabel,
    loading: dictionary.profile.profileLoadingLabel,
    reasons: {
      spam: dictionary.profile.reportReasonSpam,
      harassment: dictionary.profile.reportReasonHarassment,
      inappropriate: dictionary.profile.reportReasonInappropriate,
      impersonation: dictionary.profile.reportReasonImpersonation,
      ai_generated: dictionary.profile.reportReasonAiGenerated,
      other: dictionary.profile.reportReasonOther,
    } satisfies Record<ReportReason, string>,
  };
}

function ProfileAvatar({
  image,
  label,
  crop,
  country,
  size = 88,
  faceVerified = false,
  onClick,
}: {
  image: string | null;
  label: string;
  crop?: ProfileImageCropInput;
  country: string | null;
  size?: number;
  /** Passed the selfie check: a check at the top right (owner, 2026-11-25). */
  faceVerified?: boolean;
  onClick?: () => void;
}) {
  // Remember WHICH url failed, so a changed photo is tried again.
  const [failedImage, setFailedImage] = useState<string | null>(null);
  const showImage = Boolean(image) && failedImage !== image;
  return (
    <button
      type="button"
      onClick={onClick}
      className="relative shrink-0 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/80"
      style={{ height: size, width: size }}
      aria-label={label}
    >
      <div className="flex h-full w-full items-center justify-center overflow-hidden rounded-full border border-gray-200 bg-gray-100">
        {showImage && image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={image}
            alt=""
            width={size}
            height={size}
            onError={() => setFailedImage(image)}
            className="h-full w-full object-cover"
            style={{ transform: buildProfileImageTransform(size, crop) }}
          />
        ) : (
          <UserRound size={Math.round(size * 0.58)} className="text-gray-400" aria-hidden="true" />
        )}
      </div>
      <ProfileNationalityBadge country={country} size={size} />
      {faceVerified ? (
        <span
          data-qa="profile-avatar-face-verified"
          className="absolute end-0 top-0 flex h-6 w-6 items-center justify-center rounded-full border-2 border-white bg-emerald-500 text-white shadow"
          aria-hidden="true"
        >
          <Check size={14} strokeWidth={3.2} />
        </span>
      ) : null}
    </button>
  );
}

/**
 * The checks this account passed, one chip each with its own icon (owner,
 * 2026-11-25): the face (selfie check) and the phone number. More can join.
 */
function VerificationChips({ faceVerified, phoneVerified, locale }: { faceVerified: boolean; phoneVerified: boolean; locale: string }) {
  if (!faceVerified && !phoneVerified) return null;
  const copy = resolveVerificationBadgesCopy(locale);
  const chips = [
    faceVerified ? { key: "face", label: copy.face, icon: <ScanFace size={14} strokeWidth={2.3} aria-hidden="true" /> } : null,
    phoneVerified ? { key: "phone", label: copy.phone, icon: <Smartphone size={14} strokeWidth={2.3} aria-hidden="true" /> } : null,
  ].filter((chip): chip is { key: string; label: string; icon: React.ReactElement } => chip !== null);
  return (
    <div data-qa="profile-verification-chips" className="mt-2 flex flex-wrap gap-1.5">
      {chips.map((chip) => (
        <span
          key={chip.key}
          data-qa={`profile-verified-${chip.key}`}
          className="inline-flex items-center gap-1 rounded-full bg-emerald-50 py-1 ps-1.5 pe-2.5 text-[12px] font-semibold text-emerald-700"
        >
          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-500 text-white">{chip.icon}</span>
          {chip.label}
          <Check size={13} strokeWidth={3} aria-hidden="true" />
        </span>
      ))}
    </div>
  );
}

export default function PublicUserProfileScreen({
  dictionary,
  locale,
  userId,
  open = true,
  onClose,
  onStartDirectConversation,
  zIndex,
  transitionMode,
  slideInOnMount,
}: PublicUserProfileScreenProps) {
  const { data: session, status: sessionStatus } = useSession();
  const router = useRouter();
  const searchParams = useSearchParams();
  // Rollout gate (W4): hide another user's post grid for a pre-2.2.0 client.
  const postingFeedSupported = useIsPostingFeedSupported();
  const [profile, setProfile] = useState<PublicUserProfile | null>(null);
  // Whose profile `profile` is, as asked for (`userId`): the screen can stay
  // mounted while another person is opened (ConnectPage), and until that
  // profile lands the header must not carry the previous person's name.
  const [profileRequestKey, setProfileRequestKey] = useState("");
  // The profile's real scroller; the post grid restores its offset on return.
  const profileScrollRef = useRef<HTMLDivElement | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isLeavingRoute, setIsLeavingRoute] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [isActionPending, setIsActionPending] = useState(false);
  const [actionError, setActionError] = useState(false);
  const [isMessagePending, setIsMessagePending] = useState(false);
  const [messageError, setMessageError] = useState(false);
  const [recipientBlocksMen, setRecipientBlocksMen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  /** Ending a follow is asked once more, as on Instagram. */
  const [unfollowOpen, setUnfollowOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState<ReportReason>("spam");
  const [reportMessage, setReportMessage] = useState("");
  const [reportPending, setReportPending] = useState(false);
  const [reportSubmitted, setReportSubmitted] = useState(false);
  const [reportDuplicate, setReportDuplicate] = useState(false);
  const [showProfileImagePreview, setShowProfileImagePreview] = useState(false);
  const [showProfileShare, setShowProfileShare] = useState(false);
  const [giftOpen, setGiftOpen] = useState(false);
  // Hash UI exists only while billing is enforced for the viewer.
  const coinBillingActive = isCoinBillingActive(useCoinWallet().wallet);
  const [existingConversation, setExistingConversation] = useState<ConversationChannelSummary | null>(null);
  const copy = useMemo(() => getCopy(dictionary), [dictionary]);
  const conversationCopy = useMemo(() => getConversationDictionary(locale, dictionary), [dictionary, locale]);
  const normalizedUserId = userId.trim();
  const profileShareHistoryId = normalizedUserId || profile?.id?.trim() || "";
  const sessionUserId = typeof session?.user?.id === "string" ? session.user.id.trim() : "";
  const isOwnProfile = Boolean(sessionUserId && sessionUserId === normalizedUserId);
  // The profile owner's post this screen was opened from (feed card, post
  // viewer), sent with the visit and a follow for the staff-only post stats.
  const sourcePostId = searchParams.get(PROFILE_FROM_POST_QUERY_KEY)?.trim() || null;
  useEffect(() => {
    if (!open || sessionStatus === "loading") return;

    let cancelled = false;
    setIsLoading(true);
    setLoadError(false);
    const profilePath: `/${string}` = isOwnProfile
      ? "/profile"
      : `/users/${encodeURIComponent(normalizedUserId)}`;
    void fetch(buildClientApiPath(profilePath), { cache: "no-store" })
      .then((response) => (
        // No app login (401), or an app account this member blocked (403):
        // staff opening the profile from the admin tool read it through the
        // admin's own path, the only one its cookie is sent to.
        (response.status === 401 || response.status === 403) && !isOwnProfile
          ? fetch(`/admin/api/user-profile/${encodeURIComponent(normalizedUserId)}`, { cache: "no-store" })
          : response
      ))
      .then(async (response) => {
        if (!response.ok) throw new Error("profile_load_failed");
        const data = await response.json() as Partial<PublicUserProfile>;
        return {
          ...data,
          location: normalizeProfileLocation(data.location),
          isFollowing: data.isFollowing === true,
          followsViewer: data.followsViewer === true,
          isBlocked: data.isBlocked === true,
        } as PublicUserProfile;
      })
      .then((data) => {
        if (cancelled) return;
        setProfile(data);
        setProfileRequestKey(normalizedUserId);
      })
      .catch(() => {
        if (!cancelled) setLoadError(true);
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOwnProfile, normalizedUserId, open, sessionStatus]);

  useEffect(() => {
    if (!open) {
      setShowProfileShare(false);
      setExistingConversation(null);
      return;
    }

    const handlePopState = () => {
      if (!hasProfileShareHistoryEntry(profileShareHistoryId)) {
        setShowProfileShare(false);
      }
    };

    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [open, profileShareHistoryId]);

  useEffect(() => {
    setExistingConversation(null);
    setMessageError(false);
  }, [normalizedUserId]);

  // One profile-visit record per opening of another user's profile, once it
  // loaded. Fire-and-forget: a failed record never disturbs the screen.
  const recordedVisitRef = useRef<string | null>(null);
  useEffect(() => {
    if (!open) {
      recordedVisitRef.current = null;
      return;
    }
    if (!profile || isOwnProfile) return;
    const visitKey = `${profile.id}\u0000${sourcePostId ?? ""}`;
    if (recordedVisitRef.current === visitKey) return;
    recordedVisitRef.current = visitKey;
    void fetch(buildClientApiPath(`/users/${encodeURIComponent(profile.id)}/view`), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(sourcePostId ? { sourcePostId } : {}),
      cache: "no-store",
      keepalive: true,
    }).catch(() => {});
  }, [isOwnProfile, open, profile, sourcePostId]);

  const closeProfileShare = useCallback(() => {
    if (hasProfileShareHistoryEntry(profileShareHistoryId)) {
      window.history.back();
      return;
    }
    setShowProfileShare(false);
  }, [profileShareHistoryId]);

  const navigateBack = useCallback(() => {
    if (showProfileShare) {
      closeProfileShare();
      return;
    }
    if (onClose) {
      onClose();
      return;
    }
    setIsLeavingRoute(true);
    if (window.history.length > 1) {
      router.back();
      return;
    }
    router.push(`/${locale}/connect`);
  }, [closeProfileShare, locale, onClose, router, showProfileShare]);

  useEffect(() => {
    if (!open) return;
    postNativeAndroidBackCapability(true);
    return () => {
      postNativeAndroidBackCapability(false);
    };
  }, [open]);

  useEffect(() => registerNativeBackHandler(() => {
    if (!open) return false;
    if (unfollowOpen) {
      setUnfollowOpen(false);
      return true;
    }
    if (reportOpen) {
      setReportOpen(false);
      return true;
    }
    return false;
  }, 70), [open, reportOpen, unfollowOpen]);

  const handleToggleFollow = useCallback(async () => {
    if (isOwnProfile || !profile || isActionPending || profile.isBlocked || profile.staffBlockedByUser) return;
    const nextIsFollowing = !profile.isFollowing;
    if (nextIsFollowing && !(await requestProfileBasics())) return;
    setIsActionPending(true);
    setActionError(false);
    try {
      const response = await fetch(
        buildClientApiPath(`/users/${encodeURIComponent(profile.id)}/follow`),
        nextIsFollowing && sourcePostId
          ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sourcePostId }) }
          : { method: nextIsFollowing ? "POST" : "DELETE" },
      );
      if (!response.ok) throw new Error("follow_failed");
      setProfile((current) => current ? { ...current, isFollowing: nextIsFollowing, followersCount: Math.max(0, current.followersCount + (nextIsFollowing ? 1 : -1)) } : current);
      announceFollowChange({ userId: profile.id, isFollowing: nextIsFollowing });
      if (nextIsFollowing) requestPushPromptAfterFollow();
    } catch {
      setActionError(true);
    } finally {
      setIsActionPending(false);
    }
  }, [isActionPending, isOwnProfile, profile, sourcePostId]);

  const handleToggleBlock = useCallback(async () => {
    if (isOwnProfile || !profile || isActionPending) return;
    // Block / unblock applies at once, without a confirmation dialog (plan 80).
    const nextIsBlocked = !profile.isBlocked;
    setIsActionPending(true);
    setActionError(false);
    try {
      const response = await fetch(
        buildClientApiPath(`/users/${encodeURIComponent(profile.id)}/block`),
        { method: nextIsBlocked ? "POST" : "DELETE" },
      );
      if (!response.ok) throw new Error("block_failed");
      setProfile((current) => current ? {
        ...current,
        isBlocked: nextIsBlocked,
        isFollowing: nextIsBlocked ? false : current.isFollowing,
      } : current);
      if (nextIsBlocked) announceFollowChange({ userId: profile.id, isFollowing: false });
    } catch {
      setActionError(true);
    } finally {
      setIsActionPending(false);
    }
  }, [isActionPending, isOwnProfile, profile]);

  const requestDirectConversation = useCallback(async (force: boolean) => {
    if (!profile) throw new Error("direct_conversation_failed");
    const send = (extra: { acceptDmOpenCoins?: number } = {}) => fetch(buildClientApiPath("/conversations/direct"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ targetUserId: profile.id, locale, force, ...extra }),
    });
    let response = await send();
    if (response.status === 403) {
      // A first room with someone new needs a verified number and a photo with
      // a face first (server/first-message-gate): ask for them, then send again.
      // She does not take new rooms from men (server/male-dm-block).
      if (await isRecipientBlocksMen(response)) {
        setRecipientBlocksMen(true);
        throw new Error("recipient_blocks_men");
      }
      const refused = await response.clone().json().catch(() => null);
      const needs = parseFirstMessageSetupNeeds(response.status, refused);
      if (needs) {
        if (!(await requestFirstMessageSetup(needs))) throw new Error("first_message_setup");
        response = await send();
      }
    }
    // A new room with her costs Hash: asked first (see @/lib/dm-open-coins).
    const paid = await passDmOpenCoins(response, (extra) => send(extra));
    if (!paid) throw new Error("dm_open_cancelled");
    response = paid;
    if (!response.ok) throw new Error("direct_conversation_failed");
    const data = await response.json() as {
      conversation?: ConversationChannelSummary;
      reused?: boolean;
    };
    const conversation = data.conversation;
    if (!conversation?.id) throw new Error("direct_conversation_failed");
    return { conversation, reused: data.reused === true };
  }, [locale, profile]);

  const openDirectConversation = useCallback(async (conversation: ConversationChannelSummary) => {
    if (onStartDirectConversation) {
      await onStartDirectConversation(conversation);
      return;
    }
    const conversationListHref = buildNativeAwareTabPath(
      `/${locale}/conversations`,
      searchParams,
      { skipConversationRestore: true, tabRoot: true },
    );
    await replaceWithConversationListThenPush(router, conversationListHref, conversation.id, conversation);
  }, [locale, onStartDirectConversation, router, searchParams]);

  const handleMessage = useCallback(async () => {
    if (isOwnProfile || !profile || isMessagePending || profile.isBlocked || profile.staffBlockedByUser) return;
    if (!(await requestProfileBasics())) return;
    setMessageError(false);
    // The phone has the room already: the question about it comes up at once.
    const known = sessionUserId
      ? findKnownDirectRoom({ apiNamespace: clientApiNamespace, authenticatedUserId: sessionUserId }, profile.id)
      : null;
    if (known) {
      setExistingConversation(known);
      return;
    }
    setIsMessagePending(true);
    try {
      const { conversation, reused } = await requestDirectConversation(false);
      if (reused) {
        setExistingConversation(conversation);
        return;
      }
      await openDirectConversation(conversation);
    } catch (error) {
      if (!(error instanceof Error && (error.message === "first_message_setup" || error.message === "recipient_blocks_men" || error.message === "dm_open_cancelled"))) setMessageError(true);
    } finally {
      setIsMessagePending(false);
    }
  }, [isMessagePending, isOwnProfile, openDirectConversation, profile, requestDirectConversation, sessionUserId]);

  const handleContinueExistingConversation = useCallback(async () => {
    if (!existingConversation || isMessagePending) return;
    setIsMessagePending(true);
    setMessageError(false);
    try {
      await openDirectConversation(existingConversation);
      setExistingConversation(null);
    } catch (error) {
      if (!(error instanceof Error && (error.message === "first_message_setup" || error.message === "recipient_blocks_men" || error.message === "dm_open_cancelled"))) setMessageError(true);
    } finally {
      setIsMessagePending(false);
    }
  }, [existingConversation, isMessagePending, openDirectConversation]);

  const handleCreateNewDirectConversation = useCallback(async () => {
    if (isMessagePending) return;
    setIsMessagePending(true);
    setMessageError(false);
    try {
      const { conversation } = await requestDirectConversation(true);
      await openDirectConversation(conversation);
      setExistingConversation(null);
    } catch (error) {
      if (!(error instanceof Error && (error.message === "first_message_setup" || error.message === "recipient_blocks_men" || error.message === "dm_open_cancelled"))) setMessageError(true);
    } finally {
      setIsMessagePending(false);
    }
  }, [isMessagePending, openDirectConversation, requestDirectConversation]);

  const handleReportSubmit = useCallback(async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isOwnProfile || !profile || reportPending) return;
    setReportPending(true);
    setReportSubmitted(false);
    setReportDuplicate(false);
    setActionError(false);
    try {
      const response = await fetch(
        buildClientApiPath(`/users/${encodeURIComponent(profile.id)}/report`),
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            reason: reportReason,
            message: reportMessage.trim() || undefined,
          }),
        },
      );
      if (!response.ok) throw new Error("report_failed");
      // A repeat report of this person says "already reported", not "received".
      const payload: unknown = await response.json().catch(() => ({}));
      if (isDuplicateReportBody(payload)) setReportDuplicate(true);
      else setReportSubmitted(true);
      setReportMessage("");
      window.setTimeout(() => setReportOpen(false), 1400);
    } catch {
      setActionError(true);
    } finally {
      setReportPending(false);
    }
  }, [isOwnProfile, profile, reportMessage, reportPending, reportReason]);

  // Read in the viewer's own script by default (owner, 2026-11-25); the original stays beside it.
  const originalName = profile?.name?.trim() || "";
  const name = profile?.readerName?.trim() || originalName || copy.userFallback;
  // Closing (`userId` already empty) keeps the name while the screen slides away.
  const headerName = normalizedUserId && profileRequestKey !== normalizedUserId ? copy.userFallback : name;
  const showOriginalName = Boolean(profile?.readerName?.trim() && originalName && profile.readerName.trim() !== originalName);
  const badge = resolveAccountBadge(profile);
  // The name as screen readers hear it: with the badge label.
  const nameLabel = withAccountBadgeLabel(name, badge, locale);
  const repeatedNameBadge = null;
  const bio = profile?.bio?.trim() || "";
  const primaryLanguages = sanitizeSttLanguageSelection(
    profile?.primaryLanguages,
    profile?.nationality ? [profile.nationality] : [],
  );
  const nationalityCountry = resolveNationalityCountry(profile?.nationalityCountry, primaryLanguages);
  const interestLanguages = sanitizeInterestLanguages(profile?.interestLanguages, primaryLanguages);
  const handleOpenProfileShare = useCallback(() => {
    if (!profile) return;
    if (typeof window !== "undefined" && !hasProfileShareHistoryEntry(profileShareHistoryId)) {
      const currentState = isRecord(window.history.state) ? window.history.state : {};
      window.history.pushState(
        {
          ...currentState,
          [PROFILE_SHARE_HISTORY_STATE_KEY]: { userId: profileShareHistoryId },
        },
        "",
        window.location.href,
      );
    }
    setShowProfileShare(true);
  }, [profile, profileShareHistoryId]);

  return (
    <>
      {onClose ? null : (
        // As its own route the profile has no screen under it: once it slides
        // away, the page is bare until the router commits the previous route
        // (a server round-trip on a slow network). Keep a loading layer there.
        <div
          aria-hidden="true"
          className="fixed inset-0 z-[105] flex items-center justify-center bg-white text-gray-400"
        >
          {/* Only once the profile has left: a spinner in the page from the
              start reads as "still loading" to the native startup splash. */}
          {isLeavingRoute ? <Loader2 size={26} className="animate-spin" /> : null}
        </div>
      )}
      <SlideSurface
        open={open}
        onClose={navigateBack}
        ariaLabel={nameLabel}
        nativeBackPriority={40}
        zIndex={zIndex}
        transitionMode={transitionMode}
        slideInOnMount={slideInOnMount}
        className="fixed inset-0 z-[110] flex min-h-0 w-full flex-col overflow-hidden bg-white text-slate-950"
        style={{ touchAction: "pan-y" }}
      >
      <header
        className="grid shrink-0 grid-cols-[44px_1fr_44px] items-center px-4"
        style={{
          height: "calc(54px + env(safe-area-inset-top, 44px))",
          paddingTop: "env(safe-area-inset-top, 44px)",
        }}
      >
        <button
          type="button"
          onClick={navigateBack}
          className="flex h-10 w-10 items-center justify-center rounded-full transition active:bg-gray-100"
          aria-label={copy.back}
        >
          <ChevronLeft className="rtl:-scale-x-100" size={25} strokeWidth={2.1} aria-hidden="true" />
        </button>
        <h1 className="flex min-w-0 items-center justify-center gap-1.5 text-[17px] font-bold">
          <span className="truncate">{headerName}</span>
          <AccountBadge kind={repeatedNameBadge} locale={locale} tone="dark" />
        </h1>
        <div aria-hidden="true" />
      </header>

      <div ref={profileScrollRef} data-restore-scroll="user-profile" className="min-h-0 flex-1 overflow-y-auto">
        {isLoading ? (
          <div className="flex justify-center px-4 pt-12 text-gray-400" aria-live="polite">
            <Loader2 size={26} className="animate-spin" aria-label={copy.loading} />
          </div>
        ) : loadError || !profile ? (
          <p className="px-4 pt-12 text-center text-[14px] text-gray-500" role="alert">{copy.profileLoadError}</p>
        ) : (
          <>
            <StaffBlockedByNote blockedBy={profile.staffBlockedByUser} />
            <ProfileImagePreview
              open={showProfileImagePreview}
              image={profile.image}
              alt={nameLabel}
              country={nationalityCountry}
              gender={profile.gender}
              age={profile.age}
              heightCm={profile.heightCm}
              memberNumber={profile.memberNumber}
              primaryLanguages={primaryLanguages}
              interestLanguages={interestLanguages}
              location={isOwnProfile ? null : profile.location}
              name={name}
              nameBadge={repeatedNameBadge}
              handle={profile.handle}
              bio={bio}
              bioUserId={profile.id}
              locale={locale}
              closeLabel={dictionary.profile.settingsCloseLabel}
              onClose={() => setShowProfileImagePreview(false)}
            />
            <section className="px-4 pb-4 pt-5">
              <div className="flex items-center gap-6 ps-2">
                <div className="flex shrink-0 flex-col items-center">
                  <ProfileAvatar
                    image={profile.image}
                    label={nameLabel}
                    country={nationalityCountry}
                    faceVerified={profile.faceVerified === true}
                    crop={{
                      scale: profile.imageCropScale,
                      x: profile.imageCropX,
                      y: profile.imageCropY,
                    }}
                    onClick={() => setShowProfileImagePreview(true)}
                  />
                </div>
                <div className="min-w-0 flex-1 grid grid-cols-2 gap-1 text-center">
                  <div className="rounded-xl px-2 py-1">
                    <p className="text-[18px] font-semibold leading-tight">{profile.followersCount}</p>
                    <p className="mt-0.5 text-[13px] text-gray-500">{dictionary.profile.followersLabel}</p>
                  </div>
                  <div className="rounded-xl px-2 py-1">
                    <p className="text-[18px] font-semibold leading-tight">{profile.followingCount}</p>
                    <p className="mt-0.5 text-[13px] text-gray-500">{dictionary.profile.followingLabel}</p>
                  </div>
                </div>
              </div>

              <div className="mt-4 ps-2">
                <p className="flex min-w-0 items-center gap-1.5">
                  <span className="truncate text-[15px] font-semibold text-slate-950">{name}</span>
                  {showOriginalName ? <span data-qa="profile-original-name" className="shrink-0 text-[13px] text-gray-500">{originalName}</span> : null}
                  {/* The name spelled the way it sounds, in English letters (owner, 2026-11-25). */}
                  {!isOwnProfile && profile.name ? <NamePronunciationButton userId={userId} name={profile.name} label={resolveNamePronunciationLabel(locale)} /> : null}
                  <AccountBadge kind={badge} locale={locale} tone="dark" />
                  <ProfileGenderAgeBadge gender={profile.gender} age={profile.age} heightCm={profile.heightCm} locale={locale} />
                  {profile.handle ? <span className="min-w-0 truncate text-[13px] text-gray-500">{formatHandle(profile.handle)}</span> : null}
                </p>
                <MemberNumberLine memberNumber={profile.memberNumber} locale={locale} />
                <VerificationChips faceVerified={profile.faceVerified === true} phoneVerified={profile.phoneVerified === true} locale={locale} />
                <ProfileLanguageLevels
                  primaryLanguages={primaryLanguages}
                  interestLanguages={interestLanguages}
                  locale={locale}
                  className="mt-2.5"
                />
                {!isOwnProfile ? (
                  <ProfileLocation
                    profileLocation={profile.location}
                    locale={locale}
                    isOwnProfile={false}
                  />
                ) : null}
                <ProfileBio userId={profile.id} initialBio={bio} locale={locale} holdFlagsRow />
                <ProfileSocialLinks links={sanitizeSocialLinks(profile.socialLinks)} copiedLabel={resolveSocialLinksCopy(locale).copied} className="mt-2.5" />
              </div>

              {/* Row 1: follow and share. Row 2: message (the main action) and gift. Block and report sit behind "…". */}
              <div className="mt-4 flex gap-2">
                {!isOwnProfile ? (
                  <FollowButton
                    size="profile"
                    dataQa="profile-follow"
                    locale={locale}
                    following={profile.isFollowing}
                    followsYou={profile.followsViewer}
                    pending={isActionPending}
                    disabled={profile.isBlocked || Boolean(profile.staffBlockedByUser)}
                    onPress={() => (profile.isFollowing ? setUnfollowOpen(true) : void handleToggleFollow())}
                  />
                ) : null}
                <button
                  type="button"
                  onClick={handleOpenProfileShare}
                  className={`${isOwnProfile ? "w-full" : "flex-1"} flex h-10 min-w-0 items-center justify-center rounded-lg border border-gray-200 bg-white px-2 text-[13px] font-semibold text-slate-900 transition active:bg-gray-100`}
                >
                  {dictionary.profile.shareProfileShort ?? dictionary.profile.shareProfile}
                </button>
                {!isOwnProfile ? (
                  <button
                    type="button"
                    onClick={() => setMoreOpen((value) => !value)}
                    aria-label={resolveHomeCopy(locale).more}
                    aria-expanded={moreOpen}
                    data-qa="profile-more"
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-gray-200 bg-white text-slate-700 transition active:bg-gray-100"
                  >
                    <MoreHorizontal size={18} strokeWidth={2.2} aria-hidden="true" />
                  </button>
                ) : null}
              </div>

              {!isOwnProfile ? (
                <div className="mt-2 flex gap-2">
                  <button
                    type="button"
                    data-qa="profile-message"
                    onClick={() => void handleMessage()}
                    disabled={isMessagePending || profile.isBlocked || Boolean(profile.staffBlockedByUser)}
                    className="flex h-12 min-w-0 flex-[2] items-center justify-center gap-1.5 rounded-lg bg-amber-500 px-2 text-[15px] font-bold text-white transition active:bg-amber-600 disabled:opacity-50"
                  >
                    {isMessagePending ? "…" : (
                      <>
                        <MessageCircle size={18} strokeWidth={2.2} aria-hidden="true" />
                        {copy.message}
                      </>
                    )}
                  </button>
                  {coinBillingActive && !profile.isBlocked && !profile.staffBlockedByUser ? (
                    <button
                      type="button"
                      onClick={() => setGiftOpen(true)}
                      className="flex h-12 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2 text-[13px] font-semibold text-amber-800 transition active:bg-amber-100"
                    >
                      <HashSeedIcon size={17} />
                      {getCoinCopy(locale).gift}
                    </button>
                  ) : null}
                </div>
              ) : null}
              {recipientBlocksMen ? (
                <p className="mt-2 text-center text-[13px] leading-relaxed text-slate-700" role="status" data-qa="profile-recipient-blocks-men">
                  {resolvePeopleSafetyCopy(locale).recipientBlocksMen}
                </p>
              ) : null}
              {!isOwnProfile && (moreOpen || profile.isBlocked) ? (
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => void handleToggleBlock()}
                    disabled={isActionPending}
                    className="flex h-10 items-center justify-center gap-2 rounded-lg border border-gray-200 bg-white text-[13px] font-semibold text-slate-800 transition active:bg-gray-50 disabled:opacity-50"
                  >
                    <UserX size={17} strokeWidth={2} aria-hidden="true" />
                    {profile.isBlocked ? copy.unblock : copy.block}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setReportSubmitted(false);
                      setReportDuplicate(false);
                      setActionError(false);
                      setReportOpen(true);
                    }}
                    className="flex h-10 items-center justify-center gap-2 rounded-lg border border-rose-200 bg-rose-50 text-[13px] font-semibold text-rose-600 transition active:bg-rose-100"
                  >
                    <AlertTriangle size={17} strokeWidth={2} aria-hidden="true" />
                    {copy.report}
                  </button>
                </div>
              ) : null}
              <StaffAccountStatusNote status={profile.staffAccountStatus} />
              <StaffUserStats userId={profile.id} />
              <StaffOperatorTakedown userId={profile.id} />
              <StaffPhotoChangeToggle userId={profile.id} />
              <StaffDormancyToggle userId={profile.id} />
              {actionError ? (
                <p className="mt-2 text-center text-[13px] text-red-500" role="alert">{copy.blockError}</p>
              ) : null}
              {messageError ? (
                <p className="mt-2 text-center text-[13px] text-red-500" role="alert">{copy.messageError}</p>
              ) : null}
            </section>
            {!profile.isBlocked && !profile.staffBlockedByUser && postingFeedSupported !== false ? (
              <section className="border-t border-gray-100 pt-0.5">
                <ProfilePostGrid locale={locale} authorId={profile.id} scrollContainerRef={profileScrollRef} />
              </section>
            ) : null}
          </>
        )}
      </div>

      {unfollowOpen && profile?.isFollowing ? (
        <div className="fixed inset-0 z-[120] flex items-end justify-center bg-black/35" onClick={() => setUnfollowOpen(false)}>
          <section
            className="w-full rounded-t-[24px] bg-white px-5 pb-[max(env(safe-area-inset-bottom),20px)] pt-5 shadow-2xl"
            role="dialog"
            aria-modal="true"
            aria-label={name}
            data-qa="unfollow-sheet"
            onClick={(event) => event.stopPropagation()}
          >
            <h2 className="truncate pb-3 text-center text-[16px] font-bold">{name}</h2>
            <button
              type="button"
              data-qa="unfollow-confirm"
              onClick={() => {
                setUnfollowOpen(false);
                void handleToggleFollow();
              }}
              className="flex h-12 w-full items-center justify-center rounded-xl bg-gray-100 text-[15px] font-bold text-rose-600 transition active:bg-gray-200"
            >
              {followCopy(locale).unfollow}
            </button>
            <button
              type="button"
              onClick={() => setUnfollowOpen(false)}
              className="mt-2 flex h-12 w-full items-center justify-center rounded-xl text-[15px] font-semibold text-slate-700 transition active:bg-gray-100"
            >
              {followCopy(locale).cancel}
            </button>
          </section>
        </div>
      ) : null}

      {reportOpen ? (
        <div className="keyboard-safe fixed inset-0 z-[120] flex items-end justify-center bg-black/35" onClick={() => setReportOpen(false)}>
          <section
            className="w-full rounded-t-[24px] bg-white px-5 pb-[max(env(safe-area-inset-bottom),20px)] pt-5 shadow-2xl"
            role="dialog"
            aria-modal="true"
            aria-label={copy.reportTitle}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mb-5 flex items-center justify-between">
              <h2 className="text-[18px] font-bold">{copy.reportTitle}</h2>
              <button
                type="button"
                onClick={() => setReportOpen(false)}
                className="flex h-9 w-9 items-center justify-center rounded-full text-gray-500 transition active:bg-gray-100"
                aria-label={copy.reportCancel}
              >
                <X size={20} aria-hidden="true" />
              </button>
            </div>
            <form className="space-y-4" onSubmit={handleReportSubmit}>
              <label className="block">
                <span className="mb-1.5 block text-[13px] font-semibold text-gray-600">{copy.reportReasonLabel}</span>
                <select
                  value={reportReason}
                  onChange={(event) => setReportReason(event.target.value as ReportReason)}
                  className="h-11 w-full rounded-xl border border-gray-200 bg-gray-50 px-3 text-[14px] outline-none focus:border-gray-400"
                >
                  {(Object.keys(copy.reasons) as ReportReason[]).map((reason) => (
                    <option key={reason} value={reason}>{copy.reasons[reason]}</option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="mb-1.5 block text-[13px] font-semibold text-gray-600">{copy.reportMessageLabel}</span>
                <textarea
                  value={reportMessage}
                  onChange={(event) => setReportMessage(event.target.value)}
                  maxLength={500}
                  rows={4}
                  placeholder={copy.reportMessagePlaceholder}
                  className="w-full resize-none rounded-xl border border-gray-200 bg-gray-50 px-3 py-3 text-[14px] leading-relaxed outline-none focus:border-gray-400"
                />
              </label>
              {actionError ? <p className="text-[13px] text-red-500" role="alert">{copy.reportError}</p> : null}
              {reportSubmitted ? (
                <p className="flex items-center gap-1.5 text-[13px] font-medium text-emerald-600" role="status">
                  <Check size={16} aria-hidden="true" /> {copy.reportSubmitted}
                </p>
              ) : null}
              {reportDuplicate ? (
                <p className="flex items-center gap-1.5 text-[13px] font-medium text-slate-600" role="status">
                  <Check size={16} aria-hidden="true" /> {reportCopy(locale).alreadyReported}
                </p>
              ) : null}
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setReportOpen(false)}
                  className="h-11 rounded-xl border border-gray-200 text-[14px] font-semibold text-gray-700 transition active:bg-gray-50"
                >
                  {copy.reportCancel}
                </button>
                <button
                  type="submit"
                  disabled={reportPending || reportSubmitted || reportDuplicate}
                  className="h-11 rounded-xl bg-rose-500 text-[14px] font-semibold text-white transition active:bg-rose-600 disabled:opacity-50"
                >
                  {reportPending ? "…" : copy.reportSubmit}
                </button>
              </div>
            </form>
          </section>
        </div>
      ) : null}
      {existingConversation ? (
        <ExistingConversationChoiceDialog
          title={conversationCopy.inviteFriendsExistingConversationTitle}
          message={conversationCopy.inviteFriendsExistingConversationMessage}
          createNewLabel={conversationCopy.inviteFriendsCreateNewAction}
          continueLabel={conversationCopy.inviteFriendsContinuePreviousAction}
          isPending={isMessagePending}
          onCreateNew={handleCreateNewDirectConversation}
          onContinue={handleContinueExistingConversation}
          onDismiss={() => setExistingConversation(null)}
        />
      ) : null}
      </SlideSurface>
      {profile && !isOwnProfile ? (
        <CoinGiftSheet
          open={open && giftOpen}
          onClose={() => setGiftOpen(false)}
          recipientId={profile.id}
          recipientName={name}
          locale={locale}
        />
      ) : null}
      <ProfileShareScreen
        dictionary={dictionary}
        locale={locale}
        initialHandle={profile?.handle ?? ""}
        initialUserId={profile?.id ?? ""}
        open={open && showProfileShare && Boolean(profile)}
        onClose={closeProfileShare}
        nativeBackPriority={60}
        zIndex={130}
      />
    </>
  );
}
