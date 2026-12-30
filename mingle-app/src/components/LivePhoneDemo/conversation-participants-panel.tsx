"use client";

import { useReaderNames } from "@/lib/reader-names";
import ProfileNationalityBadge from "@/components/profile-nationality-badge";
import { normalizeNationalityCountry, resolveNationalityCountry } from "@/lib/nationality";
import { buildClientApiPath } from "@/lib/api-contract";
import { formatHandle } from "@/lib/handles";
import { buildProfileImageTransform } from "@/lib/profile-image-crop";
import {
  sanitizeSttLanguageSelection,
} from "@/lib/stt-languages";
import { ChevronLeft, Loader2, RotateCcw, UserPlus, UserRound } from "lucide-react";
import { useSession } from "next-auth/react";
import { DEFAULT_LOCALE, resolveSupportedLocaleTag } from "@/i18n/config";
import { getPrimaryUiCopy } from "@/i18n/primary-ui-copy";
import { resolveAccountBadge, withAccountBadgeLabel, type AccountBadgeKind } from "@/lib/account-badge";
import IdentityRow from "@/components/posts/identity-row";
import { useCallback, useEffect, useMemo, useState } from "react";
import ChatAccountBadge from "./ChatAccountBadge";
import type { ConversationChannelOtherMember } from "@/lib/app-conversations";
import HashSeedIcon from "@/components/coins/hash-seed-icon";
import { fillCoinCopy, getCoinCopy } from "@/i18n/coin-copy";
import { showsCoinBalance, useCoinWallet } from "@/lib/coin-wallet-client";
import { readAccountBadgeFlags } from "./chat-account-badge.logic";

type ConversationParticipantsPanelProps = {
  active: boolean;
  uiLocale: string;
  pageTitle: string;
  backLabel: string;
  selfLabel: string;
  loadingLabel: string;
  errorLabel: string;
  retryLabel: string;
  onOpenProfile?: (userId: string) => void;
  onBack: () => void;
  // Solo (0-1 member) rooms have no membership list worth fetching — the
  // panel just shows the signed-in user, same as before this prop existed.
  conversationId?: string | null;
  // Label + handler for the header's invite button. Omitting onInvite hides
  // the button entirely (e.g. when there's no conversationId to invite into).
  inviteButtonLabel?: string;
  onInvite?: () => void;
  // The room's members as the chat list already knows them: the list shows
  // these at once and fills in the rest when the members request answers.
  initialOtherMembers?: ConversationChannelOtherMember[];
};

// The last members list per room while the app is open, so reopening the
// panel shows it at once instead of a spinner.
const MEMBERS_CACHE = new Map<string, ParticipantProfile[]>();

function seedMembersFromChannel(members: ConversationChannelOtherMember[] | undefined): ParticipantProfile[] {
  return (members ?? []).map((member) => ({
    id: member.userId,
    name: member.name,
    image: member.image,
    imageCropScale: member.imageCropScale,
    imageCropX: member.imageCropX,
    imageCropY: member.imageCropY,
    handle: null,
    nationality: null,
    nationalityCountry: null,
    primaryLanguages: [],
    blocked: false,
    accountBadge: resolveAccountBadge(member),
  }));
}

type ParticipantProfile = {
  id: string;
  name: string | null;
  image: string | null;
  imageCropScale: number | null;
  imageCropX: number | null;
  imageCropY: number | null;
  handle: string | null;
  nationality: string | null;
  nationalityCountry: string | null;
  primaryLanguages: string[];
  blocked: boolean;
  // Another member's account badge ('operator' = run by HashChat staff), from
  // the members API flags. Always null for the signed-in user's own row.
  accountBadge: AccountBadgeKind | null;
};

type ProfileLoadState = "idle" | "loading" | "ready" | "error";

/** Hash spent in this room per member id; null until loaded or when billing is off. */
type RoomCoinUsage = { byUser: Map<string, number>; total: number } | null;

function parseRoomCoinUsage(value: unknown): RoomCoinUsage {
  if (!isRecord(value) || !Array.isArray(value.members)) return null;
  const byUser = new Map<string, number>();
  for (const member of value.members) {
    if (isRecord(member) && typeof member.userId === "string" && typeof member.coins === "number") {
      byUser.set(member.userId, member.coins);
    }
  }
  return { byUser, total: typeof value.totalCoins === "number" ? value.totalCoins : 0 };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function nullableString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function finiteNumberOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function parseParticipantProfile(value: unknown): ParticipantProfile | null {
  if (!isRecord(value) || typeof value.id !== "string" || !value.id.trim()) return null;

  const nationality = nullableString(value.nationality);
  const primaryLanguages = sanitizeSttLanguageSelection(
    Array.isArray(value.primaryLanguages) ? value.primaryLanguages : [],
    nationality ? [nationality] : [],
  );

  return {
    id: value.id.trim(),
    name: nullableString(value.name),
    image: nullableString(value.image),
    imageCropScale: finiteNumberOrNull(value.imageCropScale),
    imageCropX: finiteNumberOrNull(value.imageCropX),
    imageCropY: finiteNumberOrNull(value.imageCropY),
    handle: nullableString(value.handle),
    nationality: primaryLanguages[0] ?? nationality,
    nationalityCountry: normalizeNationalityCountry(value.nationalityCountry),
    primaryLanguages,
    blocked: false,
    accountBadge: null,
  };
}

function parseConversationMemberProfile(value: unknown): ParticipantProfile | null {
  if (!isRecord(value) || typeof value.userId !== "string" || !value.userId.trim()) return null;

  const nationality = nullableString(value.nationality);
  const primaryLanguages = sanitizeSttLanguageSelection(
    Array.isArray(value.primaryLanguages) ? value.primaryLanguages : [],
    nationality ? [nationality] : [],
  );

  return {
    id: value.userId.trim(),
    name: nullableString(value.name),
    image: nullableString(value.image),
    imageCropScale: finiteNumberOrNull(value.imageCropScale),
    imageCropX: finiteNumberOrNull(value.imageCropX),
    imageCropY: finiteNumberOrNull(value.imageCropY),
    handle: nullableString(value.handle),
    nationality: primaryLanguages[0] ?? nationality,
    nationalityCountry: normalizeNationalityCountry(value.nationalityCountry),
    primaryLanguages,
    blocked: value.blocked === true,
    accountBadge: resolveAccountBadge(readAccountBadgeFlags(value)),
  };
}

function parseConversationMemberList(value: unknown): ParticipantProfile[] {
  if (!isRecord(value) || !Array.isArray(value.members)) return [];
  return value.members
    .map(parseConversationMemberProfile)
    .filter((member): member is ParticipantProfile => member !== null);
}

function buildSessionFallbackProfile(
  sessionUser: { id?: unknown; name?: unknown; image?: unknown } | null | undefined,
): ParticipantProfile | null {
  if (typeof sessionUser?.id !== "string" || !sessionUser.id.trim()) return null;

  return {
    id: sessionUser.id.trim(),
    name: nullableString(sessionUser.name),
    image: nullableString(sessionUser.image),
    imageCropScale: null,
    imageCropX: null,
    imageCropY: null,
    handle: null,
    nationality: null,
    nationalityCountry: null,
    primaryLanguages: [],
    blocked: false,
    accountBadge: null,
  };
}

function ParticipantRow({
  member,
  fallbackName,
  badgeLabel,
  locale,
  usedLabel,
  onOpenProfile,
}: {
  member: ParticipantProfile;
  fallbackName: string;
  badgeLabel?: string;
  locale: string;
  // "123 used" in this room; omitted while billing is off.
  usedLabel?: string | null;
  onOpenProfile?: (userId: string) => void;
}) {
  // Blocking hides the photo and stops profile taps, but the name/handle
  // stay real — the point is hiding what's new (their current photo,
  // reachability), not making someone you already know unrecognizable.
  const readerNameOf = useReaderNames(locale);
  const displayName = (badgeLabel ? member.name?.trim() : readerNameOf(member.id, member.name)) || fallbackName;
  const displayLanguages = sanitizeSttLanguageSelection(
    member.primaryLanguages,
    member.nationality ? [member.nationality] : [],
  );
  const displayHandle = formatHandle(member.handle);
  const resolvedOnOpenProfile = member.blocked ? undefined : onOpenProfile;
  const hasProfileAction = Boolean(resolvedOnOpenProfile);
  const rowLabel = [
    withAccountBadgeLabel(displayName, member.accountBadge, locale),
    displayHandle,
    badgeLabel,
    usedLabel,
  ].filter(Boolean).join(", ");
  const content = (
    <>
      <div
        aria-hidden={hasProfileAction || undefined}
        className="relative flex h-14 w-14 shrink-0 items-center justify-center overflow-visible rounded-full bg-gray-100"
      >
        <div className="flex h-full w-full items-center justify-center overflow-hidden rounded-full border border-gray-200 bg-gray-100">
          {member.image && !member.blocked ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={member.image}
              alt=""
              width={56}
              height={56}
              className="h-full w-full object-cover"
              style={{
                transform: buildProfileImageTransform(56, {
                  scale: member.imageCropScale,
                  x: member.imageCropX,
                  y: member.imageCropY,
                }),
              }}
            />
          ) : (
            <UserRound size={28} className="text-gray-400" aria-hidden="true" />
          )}
        </div>
        <ProfileNationalityBadge
          country={resolveNationalityCountry(member.nationalityCountry, displayLanguages)}
          size={56}
        />
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <p aria-hidden={hasProfileAction || undefined} className="min-w-0 truncate text-[0.98rem] font-semibold text-gray-950">
            {displayName}
          </p>
          {member.accountBadge ? (
            <span data-participant-account-badge className="inline-flex shrink-0 items-center">
              <ChatAccountBadge kind={member.accountBadge} locale={locale} tone="dark" />
            </span>
          ) : null}
          {badgeLabel ? (
            <span aria-hidden={hasProfileAction || undefined} className="shrink-0 rounded-full bg-amber-50 px-2 py-0.5 text-[0.72rem] font-semibold text-amber-700">
              {badgeLabel}
            </span>
          ) : null}
        </div>
        {displayHandle ? (
          <p aria-hidden={hasProfileAction || undefined} className="mt-0.5 truncate text-[0.82rem] text-gray-500">
            {displayHandle}
          </p>
        ) : null}
      </div>
      {usedLabel ? (
        <span aria-hidden={hasProfileAction || undefined} className="flex shrink-0 items-center gap-1 text-[0.8rem] font-semibold tabular-nums text-amber-700">
          <HashSeedIcon size={14} />
          {usedLabel}
        </span>
      ) : null}
    </>
  );
  const contentClassName = "flex items-center gap-3 rounded-2xl px-3.5 py-3.5";
  const rowClassName = "w-full rounded-2xl border border-gray-200 bg-white text-left shadow-[0_8px_20px_rgba(15,23,42,0.04)]";
  const actionClassName = "rounded-2xl transition hover:border-gray-300 hover:bg-gray-50 active:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400";

  if (!resolvedOnOpenProfile) {
    return <div className={rowClassName}><div className={contentClassName}>{content}</div></div>;
  }

  return (
    <IdentityRow
      action={{ kind: "button", onClick: () => resolvedOnOpenProfile(member.id) }}
      label={rowLabel}
      className={rowClassName}
      actionClassName={actionClassName}
      contentClassName={contentClassName}
    >
      {content}
    </IdentityRow>
  );
}

function fallbackLocaleFor(uiLocale: string) {
  return resolveSupportedLocaleTag(uiLocale) ?? DEFAULT_LOCALE;
}

// One decimal: a room's usage is often under 1 (a translated message costs well under one Hash).
function formatRoomCoins(value: number, uiLocale: string): string {
  try {
    return new Intl.NumberFormat(uiLocale, { maximumFractionDigits: 1 }).format(Math.max(0, value));
  } catch {
    return String(Math.round(Math.max(0, value) * 10) / 10);
  }
}

export default function ConversationParticipantsPanel({
  active,
  uiLocale,
  pageTitle,
  backLabel,
  selfLabel,
  loadingLabel,
  errorLabel,
  retryLabel,
  onOpenProfile,
  onBack,
  conversationId,
  inviteButtonLabel,
  onInvite,
  initialOtherMembers,
}: ConversationParticipantsPanelProps) {
  const { data: session } = useSession();
  const fallbackProfile = useMemo(
    () => buildSessionFallbackProfile(session?.user),
    [session?.user],
  );
  const [profile, setProfile] = useState<ParticipantProfile | null>(fallbackProfile);
  const [loadState, setLoadState] = useState<ProfileLoadState>("idle");
  const normalizedConversationId = conversationId?.trim() || "";
  const [otherMembers, setOtherMembers] = useState<ParticipantProfile[]>(
    () => MEMBERS_CACHE.get(normalizedConversationId) ?? seedMembersFromChannel(initialOtherMembers),
  );
  const [membersLoadState, setMembersLoadState] = useState<ProfileLoadState>("idle");
  const coinBillingActive = showsCoinBalance(useCoinWallet().wallet);
  const [roomCoinUsage, setRoomCoinUsage] = useState<RoomCoinUsage>(null);

  const loadProfile = useCallback(async () => {
    setLoadState("loading");
    try {
      const response = await fetch(buildClientApiPath("/profile"), { cache: "no-store" });
      if (!response.ok) throw new Error("participant_profile_load_failed");
      const nextProfile = parseParticipantProfile(await response.json());
      if (!nextProfile) throw new Error("participant_profile_invalid");
      setProfile(nextProfile);
      setLoadState("ready");
    } catch {
      setProfile(fallbackProfile);
      setLoadState(fallbackProfile ? "ready" : "error");
    }
  }, [fallbackProfile]);

  const loadMembers = useCallback(async () => {
    if (!normalizedConversationId) {
      setOtherMembers([]);
      setMembersLoadState("ready");
      return;
    }
    setMembersLoadState("loading");
    try {
      const response = await fetch(
        buildClientApiPath(`/conversations/${normalizedConversationId}/members`),
        { cache: "no-store" },
      );
      if (!response.ok) throw new Error("participant_members_load_failed");
      const members = parseConversationMemberList(await response.json());
      const selfId = profile?.id || fallbackProfile?.id || "";
      const others = members.filter((member) => member.id !== selfId);
      MEMBERS_CACHE.set(normalizedConversationId, others);
      setOtherMembers(others);
      setMembersLoadState("ready");
    } catch {
      // Keep what is already shown (cache or the chat list's members).
      setMembersLoadState("error");
    }
  }, [normalizedConversationId, profile?.id, fallbackProfile?.id]);

  useEffect(() => {
    if (!active) return;
    void loadProfile();
  }, [active, loadProfile]);

  useEffect(() => {
    if (!active) return;
    void loadMembers();
  }, [active, loadMembers]);

  // Best effort: the list still works when the usage request fails.
  useEffect(() => {
    if (!active || !coinBillingActive || !normalizedConversationId) {
      setRoomCoinUsage(null);
      return;
    }
    let cancelled = false;
    void fetch(buildClientApiPath(`/conversations/${normalizedConversationId}/coin-usage`), { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((body) => { if (!cancelled) setRoomCoinUsage(parseRoomCoinUsage(body)); })
      .catch(() => { if (!cancelled) setRoomCoinUsage(null); });
    return () => { cancelled = true; };
  }, [active, coinBillingActive, normalizedConversationId]);

  const coinCopy = getCoinCopy(fallbackLocaleFor(uiLocale));
  const usedLabelFor = (userId: string | undefined) => {
    if (!roomCoinUsage || !userId) return null;
    return fillCoinCopy(coinCopy.roomUsed, { coins: formatRoomCoins(roomCoinUsage.byUser.get(userId) ?? 0, uiLocale) });
  };

  const fallbackLocale = resolveSupportedLocaleTag(uiLocale) ?? DEFAULT_LOCALE;
  const fallbackName = getPrimaryUiCopy(fallbackLocale).connect.userFallbackLabel ?? "HashChat user";

  return (
    <section className="flex h-full min-h-0 flex-col bg-white">
      <header
        className="flex shrink-0 items-center border-b border-gray-200 px-4"
        style={{
          paddingTop: "env(safe-area-inset-top, 0px)",
          height: "calc(55px + env(safe-area-inset-top, 0px))",
        }}
      >
        <button
          type="button"
          aria-label={backLabel}
          onClick={onBack}
          className="inline-flex h-[38px] w-10 items-center justify-center text-gray-700 transition hover:text-gray-900 active:text-gray-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
        >
          <ChevronLeft className="rtl:-scale-x-100" size={22} strokeWidth={2.2} aria-hidden="true" />
        </button>
        <div className="flex-1 text-center text-[1rem] font-semibold text-gray-950">{pageTitle}</div>
        {onInvite ? (
          <button
            type="button"
            aria-label={inviteButtonLabel}
            onClick={onInvite}
            className="inline-flex h-[38px] w-10 items-center justify-center text-gray-700 transition hover:text-gray-900 active:text-gray-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
          >
            <UserPlus size={20} strokeWidth={2.2} aria-hidden="true" />
          </button>
        ) : (
          <div className="w-10" aria-hidden="true" />
        )}
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4">
        {loadState === "loading" && !profile ? (
          <div className="flex items-center justify-center gap-2 py-12 text-[0.94rem] text-gray-500" role="status">
            <Loader2 size={16} className="animate-spin" aria-hidden="true" />
            <span>{loadingLabel}</span>
          </div>
        ) : null}

        {roomCoinUsage ? (
          <div className="mb-3 flex items-center justify-between rounded-2xl bg-amber-50 px-3.5 py-2.5 text-[0.86rem] text-amber-800">
            <span className="font-semibold">{coinCopy.roomUsageTitle}</span>
            <span className="flex items-center gap-1 font-bold tabular-nums">
              <HashSeedIcon size={15} />
              {formatRoomCoins(roomCoinUsage.total, uiLocale)}
            </span>
          </div>
        ) : null}

        <div className="flex flex-col gap-2.5">
          {profile ? (
            <ParticipantRow
              member={profile}
              fallbackName={fallbackName}
              badgeLabel={selfLabel}
              locale={uiLocale}
              usedLabel={usedLabelFor(profile.id)}
              onOpenProfile={onOpenProfile}
            />
          ) : null}

          {otherMembers.map((member) => (
            <ParticipantRow
              key={member.id}
              member={member}
              fallbackName={fallbackName}
              locale={uiLocale}
              usedLabel={usedLabelFor(member.id)}
              onOpenProfile={onOpenProfile}
            />
          ))}
        </div>

        {membersLoadState === "loading" && otherMembers.length === 0 ? (
          <div className="flex items-center justify-center gap-2 py-6 text-[0.94rem] text-gray-500" role="status">
            <Loader2 size={16} className="animate-spin" aria-hidden="true" />
            <span>{loadingLabel}</span>
          </div>
        ) : null}

        {membersLoadState === "error" && otherMembers.length === 0 ? (
          <div className="flex flex-col items-center gap-3 py-6 text-center">
            <p className="text-[0.94rem] text-gray-500">{errorLabel}</p>
            <button
              type="button"
              onClick={() => void loadMembers()}
              className="inline-flex items-center gap-1.5 rounded-full border border-gray-200 px-3.5 py-2 text-[0.86rem] font-semibold text-gray-700 transition hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gray-300"
            >
              <RotateCcw size={14} aria-hidden="true" />
              <span>{retryLabel}</span>
            </button>
          </div>
        ) : null}

        {loadState === "error" ? (
          <div className="flex flex-col items-center gap-3 py-12 text-center">
            <p className="text-[0.94rem] text-gray-500">{errorLabel}</p>
            <button
              type="button"
              onClick={() => void loadProfile()}
              className="inline-flex items-center gap-1.5 rounded-full border border-gray-200 px-3.5 py-2 text-[0.86rem] font-semibold text-gray-700 transition hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gray-300"
            >
              <RotateCcw size={14} aria-hidden="true" />
              <span>{retryLabel}</span>
            </button>
          </div>
        ) : null}
      </div>
    </section>
  );
}
