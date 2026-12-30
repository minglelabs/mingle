"use client";

import { useReaderNames } from "@/lib/reader-names";
import { requestProfileBasics } from "@/lib/profile-basics";
import type { AppDictionary, AppLocale } from "@/i18n";
import { resolveLegalDocumentLocale } from "@/i18n/config";
import FollowStatusIndicator from "@/components/follow-status-indicator";
import { resolveNotificationCopy, type NotificationCopy } from "@/i18n/notification-copy";
import { resolveTeamNotificationCopy, resolveTeamNotificationText } from "@/i18n/team-notification-copy";
import { buildClientApiPath } from "@/lib/api-contract";
import { FOLLOW_CHANGE_EVENT, type FollowChange } from "@/lib/follow-change-event";
import { formatHandle } from "@/lib/handles";
import { isTeamNotificationType, TEAM_NOTIFICATION_TYPES, type TeamNotificationType } from "@/lib/user-notification-types";
import ProfileFeedbackContent from "@/components/profile-feedback-content";
import SlideSurface from "@/components/slide-surface";
import {
  mergeNotificationPage,
  refreshNotificationPages,
  type NotificationPages,
} from "@/components/notifications/notification-pages";
import { markNotificationsReadOptimistically } from "@/components/notifications/notification-read-sync";
import AccountBadge from "@/components/posts/account-badge";
import { resolveContactJoinedCopy } from "@/i18n/contact-joined-copy";
import { resolveVoiceRoomInviteCopy } from "@/i18n/voice-room-invite-copy";
import { displayRoomTitle } from "@/lib/royce-room-title";
import { voiceRoomInviteHref } from "@/lib/voice-room-invite";
import ProfileNationalityBadge from "@/components/profile-nationality-badge";
import IdentityRow from "@/components/posts/identity-row";
import { resolveAccountBadge, withAccountBadgeLabel } from "@/lib/account-badge";
import { resolveLivePhoneDemoFeedbackCopy } from "@/components/LivePhoneDemo/live-phone-demo.feedback-copy";
import { ArrowLeft, Check, Loader2, MessageSquareText, UserRound } from "lucide-react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

type NotificationType =
  | "follow"
  | "contact_joined"
  | "voice_room_invite"
  | "post_like"
  | "comment_like"
  | "comment"
  | "comment_reply"
  | "report_resolved"
  | TeamNotificationType;

type NotificationPanelProps = {
  open: boolean;
  enabled: boolean;
  locale: AppLocale;
  dictionary: AppDictionary;
  nativeTopInsetPx?: number;
  /** "instant" for the dedicated route (no slide-in over a blank page). */
  transitionMode?: "animate" | "instant";
  onClose: () => void;
  /** Gets the person's id, never the handle: a handle may have dots, which the profile overlay does not take. */
  onOpenProfile: (userId: string) => void;
  /**
   * Open a post (and optionally its comment thread) for like/comment/reply
   * notifications. Omitted in contexts that only surface follows. The panel
   * stays open under it: going back comes back to the list.
   */
  onOpenPost?: (postId: string, commentId: string | null) => void;
  onUnreadCountChange?: (count: number) => void;
};

type NotificationActor = {
  id: string;
  handle: string | null;
  name: string | null;
  image: string | null;
  /** The flag on the photo; null when unknown. */
  nationalityCountry: string | null;
  /** Badge flags; absent means false. */
  isOfficial?: true;
  isOperator?: true;
};

type NotificationRecord = {
  id: string;
  type: NotificationType;
  postId: string | null;
  commentId: string | null;
  isRead: boolean;
  createdAt: string;
  actors: NotificationActor[];
  actorCount: number;
  isFollowing: boolean;
  /** Server grouping key; entries sharing a grouped key merge across pages. */
  groupKey: string;
  actorIds: string[];  /** Team notifications only: the reply text, or the new report status. */
  body?: string;
  /** Team notifications only: the feedback or report id. */
  targetId?: string | null;
};

const PAGE_SIZE = 50;

type NotificationPage = NotificationPages<NotificationRecord> & {
  unreadCount: number;
  readBefore: string | null;
};

const NO_NOTIFICATIONS: NotificationPages<NotificationRecord> = { items: [], nextCursor: null };

/**
 * The list as it was when something was opened from it. Its history entry
 * carries the mark, so coming back to that entry shows the same rows at the
 * same place at once, and opening the notifications anew starts at the top.
 */
type LeftList = { mark: number; userId: string; pages: NotificationPages<NotificationRecord>; scrollTop: number };
const LEFT_LIST_HISTORY_KEY = "__mingle_notifications_left";
let leftList: LeftList | null = null;

function readLeftList(userId: string | null): LeftList | null {
  if (typeof window === "undefined" || !leftList || leftList.userId !== userId) return null;
  const state: unknown = window.history.state;
  return isRecord(state) && state[LEFT_LIST_HISTORY_KEY] === leftList.mark ? leftList : null;
}

const NOTIFICATION_TYPES: ReadonlySet<string> = new Set([
  "follow",
  "contact_joined",
  "voice_room_invite",
  "post_like",
  "comment_like",
  "comment",
  "comment_reply",
  "report_resolved",
  // Sent by the HashChat team: a feedback or report reply, or a report outcome.
  ...TEAM_NOTIFICATION_TYPES,
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function nullableString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function parseActor(value: unknown): NotificationActor | null {
  if (!isRecord(value) || typeof value.id !== "string") return null;
  return {
    id: value.id,
    handle: nullableString(value.handle),
    name: nullableString(value.name),
    image: nullableString(value.image),
    nationalityCountry: nullableString(value.nationalityCountry),
    ...(value.isOfficial === true ? { isOfficial: true as const } : {}),
    ...(value.isOperator === true ? { isOperator: true as const } : {}),
  };
}

function parseNotification(value: unknown): NotificationRecord | null {
  if (!isRecord(value)) return null;
  if (typeof value.type !== "string" || !NOTIFICATION_TYPES.has(value.type)) return null;
  if (typeof value.id !== "string" || typeof value.createdAt !== "string") return null;

  // Support the grouped `actors` array, and fall back to a single `actor`.
  const rawActors = Array.isArray(value.actors)
    ? value.actors
    : isRecord(value.actor)
      ? [value.actor]
      : [];
  const actors = rawActors
    .map(parseActor)
    .filter((actor): actor is NotificationActor => actor !== null);

  // report_resolved and team notifications have no actor; every other type needs one.
  const actorless = value.type === "report_resolved" || isTeamNotificationType(value.type);
  if (actors.length === 0 && !actorless) return null;

  const actorCount = typeof value.actorCount === "number" && value.actorCount > 0
    ? value.actorCount
    : actorless ? actors.length : Math.max(actors.length, 1);

  const actorIds = Array.isArray(value.actorIds)
    ? value.actorIds.filter((id): id is string => typeof id === "string")
    : actors.map((actor) => actor.id);

  return {
    id: value.id,
    type: value.type as NotificationType,
    postId: nullableString(value.postId),
    commentId: nullableString(value.commentId),
    isRead: value.isRead === true,
    createdAt: value.createdAt,
    actors,
    actorCount,
    isFollowing: value.isFollowing === true,
    groupKey: nullableString(value.groupKey) ?? `row:${value.id}`,
    actorIds,
    ...(isTeamNotificationType(value.type) || value.type === "voice_room_invite"
      ? { body: typeof value.body === "string" ? value.body : "", targetId: nullableString(value.targetId) }
      : {}),
  };
}

function parsePage(payload: unknown): NotificationPage {
  const record = isRecord(payload) ? payload : {};
  const items = Array.isArray(record.notifications)
    ? record.notifications.map(parseNotification).filter((item): item is NotificationRecord => item !== null)
    : [];
  return {
    items,
    unreadCount: typeof record.unreadCount === "number" ? record.unreadCount : items.filter((item) => !item.isRead).length,
    nextCursor: nullableString(record.nextCursor),
    readBefore: nullableString(record.readBefore),
  };
}

function formatNotificationTime(
  isoTimestamp: string,
  locale: AppLocale,
  copy: Pick<NotificationCopy, "justNow" | "minutesAgo" | "hoursAgo">,
): string {
  const timestamp = new Date(isoTimestamp);
  if (Number.isNaN(timestamp.getTime())) return "";

  const elapsedMs = Math.max(0, Date.now() - timestamp.getTime());
  const elapsedMinutes = Math.floor(elapsedMs / 60_000);
  const elapsedHours = Math.floor(elapsedMs / 3_600_000);

  if (elapsedMinutes < 1) return copy.justNow;
  if (elapsedMinutes < 60) return copy.minutesAgo.replace("{count}", String(elapsedMinutes));
  if (elapsedHours < 24) return copy.hoursAgo.replace("{count}", String(elapsedHours));

  try {
    return new Intl.DateTimeFormat(resolveLegalDocumentLocale(locale), {
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }).format(timestamp);
  } catch {
    return timestamp.toLocaleDateString();
  }
}

function NotificationAvatar({
  image,
  label,
}: {
  image: string | null;
  label: string;
}) {
  return (
    <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full bg-gray-100">
      {image ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={image} alt={label} className="h-full w-full object-cover" />
      ) : (
        <UserRound size={24} className="text-gray-400" aria-hidden="true" />
      )}
    </div>
  );
}

export default function NotificationPanel({
  open,
  enabled,
  locale,
  dictionary,
  nativeTopInsetPx = 0,
  transitionMode = "animate",
  onClose,
  onOpenProfile,
  onOpenPost,
  onUnreadCountChange,
}: NotificationPanelProps) {
  const copy = useMemo(() => resolveNotificationCopy(locale), [locale]);
  const contactJoinedCopy = useMemo(() => resolveContactJoinedCopy(locale), [locale]);
  const router = useRouter();
  const teamCopy = useMemo(() => resolveTeamNotificationCopy(locale), [locale]);
  const feedbackCopy = useMemo(() => resolveLivePhoneDemoFeedbackCopy(locale), [locale]);
  const { data: session } = useSession();
  const viewerId = session?.user?.id ?? null;
  // Open from the start: something opened from the list was left.
  const [returnedTo] = useState(() => (open ? readLeftList(viewerId) : null));
  const keepsPlaceRef = useRef(returnedTo !== null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const [expandedTeamNotificationId, setExpandedTeamNotificationId] = useState<string | null>(null);
  // Feedback thread opened from a reply notification. The id outlives `open`
  // so the surface keeps its content while it slides out.
  const [feedbackThreadId, setFeedbackThreadId] = useState<string | null>(null);
  const [isFeedbackThreadOpen, setIsFeedbackThreadOpen] = useState(false);
  const [pages, setPages] = useState(returnedTo?.pages ?? NO_NOTIFICATIONS);
  const { items: notifications, nextCursor } = pages;
  const updateNotifications = useCallback((update: (notification: NotificationRecord) => NotificationRecord) => {
    setPages((current) => ({ ...current, items: current.items.map(update) }));
  }, []);
  const [unreadCount, setUnreadCount] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [hasLoaded, setHasLoaded] = useState(returnedTo !== null);
  const [loadError, setLoadError] = useState(false);
  const [pendingFollowIds, setPendingFollowIds] = useState<Set<string>>(() => new Set());
  const [followErrorId, setFollowErrorId] = useState<string | null>(null);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState(false);
  const abortControllerRef = useRef<AbortController | null>(null);
  const loadMoreAbortRef = useRef<AbortController | null>(null);
  const loadMoreSentinelRef = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    if (!open) {
      keepsPlaceRef.current = false;
      return;
    }
    if (listRef.current) listRef.current.scrollTop = keepsPlaceRef.current ? returnedTo?.scrollTop ?? 0 : 0;
  }, [open, returnedTo]);

  const updateUnreadCount = useCallback((nextCount: number) => {
    const normalizedCount = Math.max(0, Math.floor(nextCount));
    setUnreadCount(normalizedCount);
    onUnreadCountChange?.(normalizedCount);
  }, [onUnreadCountChange]);

  // Entry marks everything that had arrived by the list read (`readBefore`) as
  // read — always, even when no unread row is visible (hidden/blocked rows
  // must not keep the dot on). The dot clears at once, before the PATCH ends.
  const markAllNotificationsAsRead = useCallback((readBefore: string | null) => {
    updateNotifications((notification) => (notification.isRead ? notification : { ...notification, isRead: true }));
    updateUnreadCount(0);
    const request = fetch(buildClientApiPath("/notifications"), {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(readBefore ? { before: readBefore } : {}),
    });
    markNotificationsReadOptimistically(request);
    void request.catch(() => {
      // The panel remains optimistically read; the next refresh reconciles it.
    });
  }, [updateNotifications, updateUnreadCount]);

  const loadNotifications = useCallback(async (): Promise<{ unreadCount: number; readBefore: string | null } | null> => {
    if (!enabled || !open) return null;

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;
    setIsLoading(true);
    setLoadError(false);

    try {
      loadMoreAbortRef.current?.abort();
      const response = await fetch(buildClientApiPath(`/notifications?limit=${PAGE_SIZE}`), {
        cache: "no-store",
        signal: controller.signal,
      });
      if (!response.ok) throw new Error("notifications_load_failed");

      const page = parsePage(await response.json());
      const newest = { items: page.items, nextCursor: page.nextCursor };
      const keepsPlace = keepsPlaceRef.current;
      setPages((current) => (keepsPlace ? refreshNotificationPages(current, newest) : newest));
      setLoadMoreError(false);
      updateUnreadCount(page.unreadCount);
      setHasLoaded(true);
      return { unreadCount: page.unreadCount, readBefore: page.readBefore };
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return null;
      setLoadError(true);
      return null;
    } finally {
      if (!controller.signal.aborted) setIsLoading(false);
    }
  }, [enabled, open, updateUnreadCount]);

  useEffect(() => {
    if (!enabled || !open) {
      abortControllerRef.current?.abort();
      if (!enabled) {
        setPages(NO_NOTIFICATIONS);
        setHasLoaded(false);
        setLoadError(false);
        updateUnreadCount(0);
      }
      return;
    }

    let isCurrent = true;
    // Entry marks everything that had arrived by the list read as read,
    // regardless of whether the row is ever scrolled into view or tapped, and
    // even when no visible row is unread.
    void loadNotifications().then((result) => {
      if (!isCurrent || !result) return;
      markAllNotificationsAsRead(result.readBefore);
    });
    return () => {
      isCurrent = false;
      abortControllerRef.current?.abort();
    };
  }, [enabled, loadNotifications, markAllNotificationsAsRead, open, updateUnreadCount]);

  // ── Load more (older pages via nextCursor) ─────────────────────────────
  const loadMore = useCallback(async () => {
    if (!enabled || !open || !nextCursor || isLoadingMore) return;
    const controller = new AbortController();
    loadMoreAbortRef.current = controller;
    setIsLoadingMore(true);
    setLoadMoreError(false);
    try {
      const query = new URLSearchParams({ limit: String(PAGE_SIZE), cursor: nextCursor }).toString();
      const response = await fetch(buildClientApiPath(`/notifications?${query}`), {
        cache: "no-store",
        signal: controller.signal,
      });
      if (!response.ok) throw new Error("notifications_load_more_failed");
      const page = parsePage(await response.json());
      // Older pages were all created before the entry snapshot, which entry
      // already marked read.
      const olderItems = page.items.map((item) => (item.isRead ? item : { ...item, isRead: true }));
      setPages((current) => ({ items: mergeNotificationPage(current.items, olderItems), nextCursor: page.nextCursor }));
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      setLoadMoreError(true);
    } finally {
      if (!controller.signal.aborted) setIsLoadingMore(false);
    }
  }, [enabled, isLoadingMore, nextCursor, open]);

  useEffect(() => {
    const sentinel = loadMoreSentinelRef.current;
    if (!sentinel || !nextCursor || loadMoreError || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) void loadMore();
    }, { rootMargin: "200px 0px" });
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [loadMore, loadMoreError, nextCursor]);

  useEffect(() => () => loadMoreAbortRef.current?.abort(), []);

  useEffect(() => {
    if (!open || isFeedbackThreadOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isFeedbackThreadOpen, onClose, open]);

  // Entry already marked the list read; a team notification only expands, or
  // opens the feedback thread it answers.
  const handleToggleTeamNotification = useCallback((notification: NotificationRecord) => {
    if (notification.type === "feedback_reply" && notification.targetId) {
      setFeedbackThreadId(notification.targetId);
      setIsFeedbackThreadOpen(true);
      return;
    }
    setExpandedTeamNotificationId((current) => (current === notification.id ? null : notification.id));
  }, []);

  const closeFeedbackThread = useCallback(() => {
    setIsFeedbackThreadOpen(false);
  }, []);

  useEffect(() => {
    if (!open) setIsFeedbackThreadOpen(false);
  }, [open]);

  const rememberLeftList = () => {
    if (!viewerId) return;
    leftList = { mark: Date.now(), userId: viewerId, pages, scrollTop: listRef.current?.scrollTop ?? 0 };
    window.history.replaceState({ ...window.history.state, [LEFT_LIST_HISTORY_KEY]: leftList.mark }, "");
  };

  const handleOpenNotification = (notification: NotificationRecord) => {
    const primaryActor = notification.actors[0] ?? null;
    rememberLeftList();
    switch (notification.type) {
      case "follow":
      case "contact_joined":
        if (primaryActor) onOpenProfile(primaryActor.id);
        return;
      case "voice_room_invite":
        // The voice tab goes into the room and opens it (voice-rooms-page.tsx).
        if (notification.targetId) router.push(voiceRoomInviteHref(locale, notification.targetId, new URLSearchParams(window.location.search)));
        return;
      case "post_like":
        if (notification.postId) onOpenPost?.(notification.postId, null);
        return;
      case "comment":
      case "comment_reply":
      case "comment_like":
        if (notification.postId) onOpenPost?.(notification.postId, notification.commentId);
        return;
      case "report_resolved":
        // Read-only: entry already marked it read, no navigation.
        return;
      case "feedback_reply":
      case "report_reply":
      case "report_status":
      case "sign_in_attached":
      case "post_removed":
        handleToggleTeamNotification(notification);
        return;
    }
  };

  // Followed or unfollowed on the profile over the list: its row says so on the way back.
  useEffect(() => {
    const onFollowChange = (event: Event) => {
      const { userId, isFollowing } = (event as CustomEvent<FollowChange>).detail;
      updateNotifications((notification) => (
        notification.actors[0]?.id === userId ? { ...notification, isFollowing } : notification
      ));
    };
    window.addEventListener(FOLLOW_CHANGE_EVENT, onFollowChange);
    return () => window.removeEventListener(FOLLOW_CHANGE_EVENT, onFollowChange);
  }, [updateNotifications]);

  const handleFollowBack = useCallback(async (notification: NotificationRecord) => {
    const actor = notification.actors[0];
    if (!actor || notification.isFollowing || pendingFollowIds.has(notification.id)) return;
    if (!(await requestProfileBasics())) return;

    setFollowErrorId(null);
    setPendingFollowIds((current) => new Set(current).add(notification.id));
    try {
      const response = await fetch(
        buildClientApiPath(`/users/${encodeURIComponent(actor.id)}/follow`),
        { method: "POST" },
      );
      if (!response.ok) throw new Error("follow_failed");

      updateNotifications((item) => (item.id === notification.id ? { ...item, isFollowing: true } : item));
    } catch {
      setFollowErrorId(notification.id);
    } finally {
      setPendingFollowIds((current) => {
        const next = new Set(current);
        next.delete(notification.id);
        return next;
      });
    }
  }, [pendingFollowIds, updateNotifications]);

  const unreadNotifications = notifications.filter((notification) => !notification.isRead);
  const readNotifications = notifications.filter((notification) => notification.isRead);

  const readerNameOf = useReaderNames(locale);
  const resolveActorName = useCallback((actor: NotificationActor | null): string => {
    if (!actor) return dictionary.connect.userFallbackLabel ?? "HashChat user";
    return readerNameOf(actor.id, actor.name)
      || (actor.handle ? formatHandle(actor.handle) : (dictionary.connect.userFallbackLabel ?? "HashChat user"));
  }, [dictionary.connect.userFallbackLabel, readerNameOf]);

  const resolveMessage = useCallback((notification: NotificationRecord): string => {
    switch (notification.type) {
      case "follow": return copy.followMessage;
      case "contact_joined": return contactJoinedCopy.listMessage;
      case "voice_room_invite": return resolveVoiceRoomInviteCopy(locale).listMessage.replace("{room}", () => displayRoomTitle(notification.body?.trim() || "…", locale));
      case "post_like": return copy.postLikeMessage;
      case "comment_like": return copy.commentLikeMessage;
      case "comment": return copy.commentMessage;
      case "comment_reply": return copy.replyMessage;
      case "report_resolved": return copy.reportResolvedMessage;
      case "feedback_reply":
      case "report_reply":
      case "report_status":
      case "sign_in_attached": return "";
      case "post_removed": return "";
    }
  }, [contactJoinedCopy, copy, locale]);

  const renderTeamNotification = (notification: NotificationRecord) => {
    const text = resolveTeamNotificationText(teamCopy, notification.type as TeamNotificationType, notification.body ?? "");
    const expanded = expandedTeamNotificationId === notification.id;

    return (
      <li
        key={notification.id}
        className={`border-b border-gray-100 px-4 py-3 ${notification.isRead ? "bg-white" : "bg-amber-50/60"}`}
      >
        <button
          type="button"
          onClick={() => handleToggleTeamNotification(notification)}
          className="flex w-full min-w-0 items-start gap-3 rounded-xl text-start transition active:bg-gray-100"
          aria-expanded={expanded}
        >
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-amber-100">
            <MessageSquareText size={22} className="text-amber-700" aria-hidden="true" />
          </div>
          <span className="min-w-0 flex-1">
            <strong className="block text-[14px] font-semibold leading-5 text-slate-900">{text.title}</strong>
            {text.body ? (
              <span className={`mt-0.5 block whitespace-pre-wrap break-words text-[14px] leading-5 text-slate-700 ${expanded ? "" : "line-clamp-3"}`}>
                {text.body}
              </span>
            ) : null}
            <span className="mt-0.5 block truncate text-[12px] text-gray-500">
              {formatNotificationTime(notification.createdAt, locale, copy)}
            </span>
          </span>
        </button>
      </li>
    );
  };

  const renderNotification = (notification: NotificationRecord) => {
    if (isTeamNotificationType(notification.type)) return renderTeamNotification(notification);

    const primaryActor = notification.actors[0] ?? null;
    const actorName = resolveActorName(primaryActor);
    // Only the primary actor is named (grouped likes add a count), so only
    // that actor carries a badge.
    const actorBadge = resolveAccountBadge(primaryActor);
    const actorHandle = primaryActor?.handle ? formatHandle(primaryActor.handle) : "";
    const isPending = pendingFollowIds.has(notification.id);
    const message = resolveMessage(notification);
    const isContactJoined = notification.type === "contact_joined";
    const isFollow = notification.type === "follow" || isContactJoined;
    const followLabel = isContactJoined ? contactJoinedCopy.followAction : copy.followBackAction;
    const isReportResolved = notification.type === "report_resolved";
    // Grouped likes: "A and N others liked …". others = distinct actors - 1.
    const groupedSuffix = notification.actorCount > 1
      ? ` ${copy.andOthers.replace("{count}", String(notification.actorCount - 1))}`
      : "";

    const label = isReportResolved
      ? message
      : `${withAccountBadgeLabel(actorName, actorBadge, locale)}${groupedSuffix} ${message}`;

    return (
      <li
        key={notification.id}
        className={`border-b border-gray-100 px-4 py-3 ${notification.isRead ? "bg-white" : "bg-amber-50/60"}`}
      >
        <div className="flex min-w-0 items-center gap-3">
          {/* The whole row opens the notification; the actor's badge stays its
              own button (IdentityRow). */}
          <IdentityRow
            action={{ kind: "button", onClick: () => handleOpenNotification(notification) }}
            label={label}
            className="min-w-0 flex-1"
            actionClassName="rounded-xl transition active:bg-gray-100"
            contentClassName="flex min-w-0 items-center gap-3"
          >
            {isReportResolved ? (
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-slate-100" aria-hidden="true">
                <Check size={22} className="text-slate-500" aria-hidden="true" />
              </div>
            ) : (
              <div className="relative shrink-0" aria-hidden="true">
                <NotificationAvatar image={primaryActor?.image ?? null} label={actorName} />
                <ProfileNationalityBadge country={primaryActor?.nationalityCountry} size={48} badgeSize={20} />
              </div>
            )}
            <span className="min-w-0 flex-1">
              <span className="line-clamp-2 block break-words text-[14px] leading-5 text-slate-900">
                {isReportResolved ? (
                  <span aria-hidden="true">{message}</span>
                ) : (
                  <>
                    <strong className="font-semibold" aria-hidden="true">{actorName}</strong>
                    <AccountBadge kind={actorBadge} locale={locale} tone="dark" className="ms-1 align-[1px]" />
                    {groupedSuffix ? <span aria-hidden="true">{groupedSuffix}</span> : null}{" "}
                    <span aria-hidden="true">{message}</span>
                  </>
                )}
              </span>
              <span className="mt-0.5 block truncate text-[12px] text-gray-500" aria-hidden="true">
                {actorHandle || "\u00A0"}
                {actorHandle ? " · " : ""}
                {formatNotificationTime(notification.createdAt, locale, copy)}
              </span>
            </span>
          </IdentityRow>

          {isFollow && primaryActor && notification.isFollowing ? (
            <FollowStatusIndicator
              label={isContactJoined ? copy.followingAction : dictionary.profile.mutualFollowLabel ?? copy.followingAction}
              mutual={!isContactJoined}
            />
          ) : isFollow && primaryActor ? (
            <button
              type="button"
              onClick={() => void handleFollowBack(notification)}
              disabled={isPending}
              className="min-h-9 shrink-0 rounded-full bg-slate-900 px-3 text-[12px] font-semibold text-white transition active:bg-slate-700 disabled:opacity-60"
              aria-label={followLabel}
            >
              {isPending ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : null}
              {isPending ? <span className="sr-only">{followLabel}</span> : followLabel}
            </button>
          ) : notification.type === "voice_room_invite" ? (
            <button
              type="button"
              data-qa="voice-room-invite-enter"
              onClick={() => handleOpenNotification(notification)}
              className="min-h-9 shrink-0 rounded-full bg-slate-900 px-3 text-[12px] font-semibold text-white transition active:bg-slate-700"
            >
              {resolveVoiceRoomInviteCopy(locale).enter}
            </button>
          ) : null}
        </div>
        {followErrorId === notification.id ? (
          <p className="mt-1 ps-[60px] text-[12px] text-red-500" role="alert">{copy.followError}</p>
        ) : null}
      </li>
    );
  };
  void unreadCount;

  return (
    <>
    <SlideSurface
      open={open}
      onClose={onClose}
      transitionMode={transitionMode}
      slideInOnMount={false}
      ariaLabel={copy.title}
      className="fixed inset-0 z-[100] flex min-h-0 w-full flex-col bg-white text-slate-950 shadow-2xl"
      style={{ touchAction: "pan-y" }}
    >
            <header
              className="flex shrink-0 items-center gap-2 border-b border-gray-100 px-4"
              style={{
                paddingTop: "env(safe-area-inset-top, 44px)",
                height: "calc(56px + env(safe-area-inset-top, 44px))",
              }}
            >
              <button
                type="button"
                onClick={onClose}
                className="flex min-h-11 min-w-11 items-center justify-center rounded-full transition active:bg-gray-100"
                aria-label={copy.closeAction}
              >
                <ArrowLeft className="rtl:-scale-x-100" size={22} strokeWidth={2} aria-hidden="true" />
              </button>
              <h1 className="truncate text-[17px] font-bold text-slate-900">{copy.title}</h1>
              {isLoading ? <Loader2 size={17} className="ms-auto animate-spin text-gray-400" aria-label={copy.loadingLabel} /> : null}
            </header>

            <div
              ref={listRef}
              data-restore-scroll="notifications"
              className="min-h-0 flex-1 overflow-y-auto pb-[calc(1rem+env(safe-area-inset-bottom,0px))]"
              style={{
                paddingTop: nativeTopInsetPx > 0 ? `${Math.round(nativeTopInsetPx)}px` : undefined,
              }}
            >
              {loadError && !hasLoaded ? (
                <div className="flex flex-col items-center gap-3 px-6 py-16 text-center">
                  <p className="text-[14px] text-gray-500" role="alert">{copy.loadError}</p>
                  <button
                    type="button"
                    onClick={() => void loadNotifications()}
                    className="rounded-full bg-slate-900 px-4 py-2 text-[13px] font-semibold text-white"
                  >
                    {copy.retryAction}
                  </button>
                </div>
              ) : isLoading && !hasLoaded ? (
                <div className="flex flex-col items-center gap-3 py-16 text-gray-400" aria-live="polite">
                  <Loader2 size={24} className="animate-spin" aria-hidden="true" />
                  <span className="text-[13px]">{copy.loadingLabel}</span>
                </div>
              ) : notifications.length === 0 ? (
                <p className="px-6 py-16 text-center text-[14px] text-gray-400">{copy.emptyLabel}</p>
              ) : (
                <div>
                  {unreadNotifications.length > 0 ? (
                    <section>
                      <h2 className="px-4 pb-2 pt-4 text-[12px] font-semibold tracking-[0.08em] text-gray-500">
                        {copy.unreadSectionLabel}
                      </h2>
                      <ul>{unreadNotifications.map(renderNotification)}</ul>
                    </section>
                  ) : null}
                  {readNotifications.length > 0 ? (
                    <section>
                      <h2 className="px-4 pb-2 pt-4 text-[12px] font-semibold tracking-[0.08em] text-gray-500">
                        {copy.readSectionLabel}
                      </h2>
                      <ul>{readNotifications.map(renderNotification)}</ul>
                    </section>
                  ) : null}
                  {nextCursor ? (
                    <div ref={loadMoreSentinelRef} className="flex justify-center px-4 py-4">
                      {isLoadingMore ? (
                        <Loader2 size={20} className="animate-spin text-gray-400" aria-label={copy.loadingLabel} />
                      ) : (
                        <button
                          type="button"
                          onClick={() => void loadMore()}
                          className="min-h-11 rounded-full bg-gray-100 px-4 text-[13px] font-semibold text-slate-700 active:bg-gray-200"
                        >
                          {loadMoreError ? copy.retryAction : copy.loadMoreAction}
                        </button>
                      )}
                    </div>
                  ) : null}
                </div>
              )}
            </div>
    </SlideSurface>
    <SlideSurface
      open={open && isFeedbackThreadOpen}
      onClose={closeFeedbackThread}
      ariaLabel={feedbackCopy.pageTitle}
      nativeBackPriority={30}
      className="fixed inset-0 z-[110] flex min-h-0 w-full flex-col bg-white text-slate-950"
      style={{ touchAction: "pan-y" }}
    >
            <header
              className="flex shrink-0 items-center gap-2 border-b border-gray-100 px-4"
              style={{
                paddingTop: "env(safe-area-inset-top, 44px)",
                height: "calc(56px + env(safe-area-inset-top, 44px))",
              }}
            >
              <button
                type="button"
                onClick={closeFeedbackThread}
                className="flex min-h-11 min-w-11 items-center justify-center rounded-full transition active:bg-gray-100"
                aria-label={feedbackCopy.backButtonLabel}
              >
                <ArrowLeft className="rtl:-scale-x-100" size={22} strokeWidth={2} aria-hidden="true" />
              </button>
              <h1 className="truncate text-[17px] font-bold text-slate-900">{feedbackCopy.pageTitle}</h1>
            </header>
            <div className="min-h-0 flex-1 overflow-hidden">
              {feedbackThreadId ? (
                <ProfileFeedbackContent
                  key={feedbackThreadId}
                  uiLocale={locale}
                  defaultFeedbackEmail={session?.user?.email ?? ""}
                  initialTab="history"
                  focusThreadId={feedbackThreadId}
                />
              ) : null}
            </div>
    </SlideSurface>
    </>
  );
}
