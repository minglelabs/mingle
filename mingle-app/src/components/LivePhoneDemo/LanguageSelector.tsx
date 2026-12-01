"use client";

import { ChevronLeft, Search } from "lucide-react";
import { createPortal } from "react-dom";
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from "react";
import {
  buildRecentLanguageChipCodes,
  buildLanguageSelectorItems,
  buildLanguageSelectorFeaturedItems,
  filterLanguageSelectorItems,
  registerDeselectedLanguageCode,
  resolveLanguageSelectorOwnSelectedLanguages,
  sanitizeRecentLanguageCodes,
  resolveDefaultLanguageSelectorSortMode,
  resolveLanguageSelectorLocale,
  resolveLanguageSelectorSectionCopy,
  resolveLanguageSelectorShowsSortToggle,
  shouldDisableLanguageSelectorOption,
  syncDeselectedLanguageCodes,
  sortLanguageSelectorItems,
  type LanguageSelectorSortMode,
} from "@/components/LivePhoneDemo/language-selector.logic";
import type { LivePhoneDemoRoomManagementCopy } from "@/components/LivePhoneDemo/live-phone-demo.room-management-copy";
import LanguageFlag from "@/components/language-flag";
import LanguageRowAvatarStack, {
  type LanguageRowAttributionMember,
} from "@/components/LivePhoneDemo/language-row-avatar-stack";
import SlideSurface from "@/components/slide-surface";
import {
  mergeConversationMemberProfiles,
  readConversationMemberProfileCache,
  writeConversationMemberProfileCache,
  type ConversationMemberProfile,
} from "@/components/conversation-member-profile-cache";
import { buildClientApiPath, clientApiNamespace } from "@/lib/api-contract";

const MAX_LANGS = 5;
const MIN_LANGS = 1;
const RECENT_LANGUAGE_CODES_STORAGE_KEY =
  "mingle_live_phone_demo_recent_language_selector_codes_v1";

function readRecentLanguageCodes(storageKey: string): string[] {
  if (typeof window === "undefined") return [];

  try {
    const rawValue = window.localStorage.getItem(storageKey);
    if (!rawValue) return [];
    return sanitizeRecentLanguageCodes(JSON.parse(rawValue));
  } catch {
    return [];
  }
}

interface LanguageSelectorProps {
  isOpen: boolean;
  onClose: () => void;
  selectedLanguages: string[];
  onToggleLanguage: (code: string) => void;
  uiLocale?: string;
  copy: LivePhoneDemoRoomManagementCopy;
  disabled?: boolean;
  triggerRef?: RefObject<HTMLElement | null>;
  // Only present for multi-member rooms — drives the small per-row avatar
  // attribution ("who picked this"). Solo rooms pass nothing and no avatar
  // UI renders.
  conversationId?: string;
  selectedLanguagesAttribution?: Record<string, string[]>;
  // The viewer's OWN picks, as opposed to `selectedLanguages` (the room
  // union). Only a language the viewer picked themselves renders as
  // "selected" (amber); a language that's only in the union because another
  // member picked it renders in a distinct, non-amber state instead, so
  // amber always means "I chose this." Solo rooms pass nothing — own and
  // union are the same list there, so it falls back to `selectedLanguages`.
  viewerSelectedLanguages?: string[];
  // Member profiles already present in the conversation-list/room snapshot.
  // These are rendered immediately; the member endpoint remains a background
  // revalidation source for changes made on another device.
  initialMemberProfiles?: readonly ConversationMemberProfile[];
  viewerUserId?: string | null;
  trackingUserId?: string | null;
}

function isConversationMemberRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseLanguageRowAttributionMember(value: unknown): LanguageRowAttributionMember | null {
  if (!isConversationMemberRecord(value) || typeof value.userId !== "string" || !value.userId.trim()) {
    return null;
  }
  const finiteOrNull = (input: unknown) => (typeof input === "number" && Number.isFinite(input) ? input : null);
  return {
    userId: value.userId.trim(),
    image: typeof value.image === "string" && value.image.trim() ? value.image.trim() : null,
    imageCropScale: finiteOrNull(value.imageCropScale),
    imageCropX: finiteOrNull(value.imageCropX),
    imageCropY: finiteOrNull(value.imageCropY),
    name: typeof value.name === "string" && value.name.trim() ? value.name.trim() : null,
  };
}

export default function LanguageSelector({
  isOpen,
  onClose,
  selectedLanguages,
  onToggleLanguage,
  uiLocale,
  copy,
  disabled,
  triggerRef,
  conversationId,
  selectedLanguagesAttribution,
  viewerSelectedLanguages,
  initialMemberProfiles = [],
  viewerUserId,
  trackingUserId,
}: LanguageSelectorProps) {
  const titleId = useId();
  const recentStripRef = useRef<HTMLDivElement | null>(null);
  const recentChipRefs = useRef(new Map<string, HTMLButtonElement>());
  const pendingRecentChipVisibilityCodeRef = useRef<string | null>(null);
  const searchFieldRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const ownSelectedLanguagesRef = useRef<string[]>(
    resolveLanguageSelectorOwnSelectedLanguages(selectedLanguages, viewerSelectedLanguages),
  );
  const memberProfileCacheIdentity = useMemo(() => ({
    apiNamespace: clientApiNamespace,
    conversationId: conversationId ?? "",
    authenticatedUserId: viewerUserId,
    trackingUserId,
  }), [conversationId, trackingUserId, viewerUserId]);
  const initialAttributionMembers = useMemo(() => {
    const cachedMembers = readConversationMemberProfileCache(memberProfileCacheIdentity)?.members ?? [];
    // A durable snapshot is the fastest known identity source on re-entry.
    // The room snapshot fills a cold cache, while the no-store member request
    // below remains the authoritative background revalidation.
    return mergeConversationMemberProfiles(initialMemberProfiles, cachedMembers);
  }, [initialMemberProfiles, memberProfileCacheIdentity]);
  const [attributionMembersById, setAttributionMembersById] = useState<
    Map<string, LanguageRowAttributionMember>
  >(() => new Map(initialAttributionMembers.map((member) => [member.userId, member])));
  const hasAttribution = Boolean(
    selectedLanguagesAttribution && Object.keys(selectedLanguagesAttribution).length > 0,
  );
  const [query, setQuery] = useState("");
  const [recentTranslationLanguageCodes, setRecentTranslationLanguageCodes] = useState<string[]>(() =>
    readRecentLanguageCodes(RECENT_LANGUAGE_CODES_STORAGE_KEY),
  );
  const localeInfo = useMemo(() => resolveLanguageSelectorLocale(uiLocale), [uiLocale]);
  const defaultSortMode = useMemo(
    () => resolveDefaultLanguageSelectorSortMode(localeInfo.source),
    [localeInfo.source],
  );
  const showSortToggle = useMemo(
    () => resolveLanguageSelectorShowsSortToggle(localeInfo.locale),
    [localeInfo.locale],
  );
  const [sortMode, setSortMode] = useState<LanguageSelectorSortMode>(defaultSortMode);
  const languageItems = useMemo(
    () => buildLanguageSelectorItems(localeInfo.locale),
    [localeInfo.locale],
  );
  const featuredLanguageItems = useMemo(
    () => buildLanguageSelectorFeaturedItems(languageItems),
    [languageItems],
  );
  const filteredFeaturedItems = useMemo(() => (
    filterLanguageSelectorItems(featuredLanguageItems, query)
  ), [featuredLanguageItems, query]);
  const filteredLanguageItems = useMemo(() => {
    const visibleItems = filterLanguageSelectorItems(languageItems, query);
    return sortLanguageSelectorItems(visibleItems, sortMode, localeInfo.locale);
  }, [languageItems, localeInfo.locale, query, sortMode]);
  const languageSectionCopy = useMemo(
    () => resolveLanguageSelectorSectionCopy(localeInfo.locale),
    [localeInfo.locale],
  );
  const activeSelectedLanguages = selectedLanguages;
  const activeOwnSelectedLanguages = useMemo(
    () => resolveLanguageSelectorOwnSelectedLanguages(
      selectedLanguages,
      viewerSelectedLanguages,
    ),
    [selectedLanguages, viewerSelectedLanguages],
  );
  const recentLanguageCodes = recentTranslationLanguageCodes;
  const recentLanguageItems = useMemo(() => {
    const itemMap = new Map<string, (typeof languageItems)[number]>(
      languageItems.map((item) => [item.code, item]),
    );
    return buildRecentLanguageChipCodes(activeSelectedLanguages, recentLanguageCodes)
      .map((code) => itemMap.get(code))
      .filter((item): item is (typeof languageItems)[number] => Boolean(item));
  }, [activeSelectedLanguages, languageItems, recentLanguageCodes]);

  const focusTrigger = useCallback(() => {
    window.setTimeout(() => {
      try {
        triggerRef?.current?.focus({ preventScroll: true });
      } catch {
        triggerRef?.current?.focus();
      }
    }, 0);
  }, [triggerRef]);

  const requestClose = useCallback(() => {
    onClose();
    focusTrigger();
  }, [focusTrigger, onClose]);
  const setRecentChipRef = useCallback((code: string, node: HTMLButtonElement | null) => {
    if (!node) {
      recentChipRefs.current.delete(code);
      return;
    }

    recentChipRefs.current.set(code, node);
  }, []);
  const keepRecentChipVisible = useCallback((code: string) => {
    const strip = recentStripRef.current;
    const chip = recentChipRefs.current.get(code);
    if (!strip || !chip) return;

    const stripRect = strip.getBoundingClientRect();
    const chipRect = chip.getBoundingClientRect();
    const edgePadding = 12;

    if (chipRect.left < stripRect.left + edgePadding) {
      strip.scrollLeft -= (stripRect.left + edgePadding) - chipRect.left;
      return;
    }

    if (chipRect.right > stripRect.right - edgePadding) {
      strip.scrollLeft += chipRect.right - (stripRect.right - edgePadding);
    }
  }, []);
  useEffect(() => {
    ownSelectedLanguagesRef.current = activeOwnSelectedLanguages;
  }, [activeOwnSelectedLanguages]);

  useEffect(() => {
    if (initialAttributionMembers.length === 0) return;

    setAttributionMembersById((currentMembers) => {
      const nextMembers = new Map(currentMembers);
      for (const member of initialAttributionMembers) {
        nextMembers.set(member.userId, member);
      }
      return nextMembers;
    });
  }, [initialAttributionMembers]);

  useEffect(() => {
    if (!isOpen) return;

    const previousBodyOverflow = document.body.style.overflow;
    const previousDocumentOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";

    return () => {
      document.body.style.overflow = previousBodyOverflow;
      document.documentElement.style.overflow = previousDocumentOverflow;
    };
  }, [isOpen]);

  useEffect(() => {
    // Deliberately NOT gated on `hasAttribution`: that prop can still be
    // catching up from a stale conversation-list cache/fetch on first open
    // (e.g. a room created seconds ago via "message this person"), and
    // `hasAttribution` flipping true later doesn't retroactively backfill a
    // fetch this effect already decided to skip. Fetching unconditionally
    // whenever the screen is open just means solo rooms do one harmless
    // extra request for a member list nothing ends up rendering (hasAttribution
    // still gates the actual avatar stack in renderLanguageOption).
    if (!isOpen || !conversationId) {
      return;
    }

    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch(
          buildClientApiPath(`/conversations/${conversationId}/members`),
          { cache: "no-store" },
        );
        if (!response.ok) throw new Error("language_selector_members_load_failed");
        const payload: unknown = await response.json();
        const rawMembers = isConversationMemberRecord(payload) && Array.isArray(payload.members)
          ? payload.members
          : [];
        if (cancelled) return;
        const nextMembers: ConversationMemberProfile[] = [];
        for (const rawMember of rawMembers) {
          const member = parseLanguageRowAttributionMember(rawMember);
          if (member) nextMembers.push(member);
        }
        const nextMembersById = new Map<string, LanguageRowAttributionMember>(
          nextMembers.map((member) => [member.userId, member]),
        );
        setAttributionMembersById(nextMembersById);
        writeConversationMemberProfileCache(memberProfileCacheIdentity, nextMembers);
      } catch {
        // Keep the cached/snapshot profiles when the background refresh is
        // unavailable. Local identity should never disappear because a
        // revalidation request failed.
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [conversationId, isOpen, memberProfileCacheIdentity]);

  useEffect(() => {
    setSortMode(defaultSortMode);
  }, [defaultSortMode]);

  useEffect(() => {
    if (!showSortToggle) {
      setSortMode(defaultSortMode);
    }
  }, [defaultSortMode, showSortToggle]);

  useEffect(() => {
    setRecentTranslationLanguageCodes((currentCodes) =>
      syncDeselectedLanguageCodes(selectedLanguages, currentCodes),
    );
  }, [selectedLanguages]);

  useEffect(() => {
    if (typeof window === "undefined") return;

    try {
      window.localStorage.setItem(
        RECENT_LANGUAGE_CODES_STORAGE_KEY,
        JSON.stringify(recentTranslationLanguageCodes),
      );
    } catch {
      // Ignore storage failures for the recent-language chip strip.
    }
  }, [recentTranslationLanguageCodes]);

  useEffect(() => {
    const pendingCode = pendingRecentChipVisibilityCodeRef.current;
    if (!pendingCode || typeof window === "undefined") return;

    const rafId = window.requestAnimationFrame(() => {
      keepRecentChipVisible(pendingCode);
      pendingRecentChipVisibilityCodeRef.current = null;
    });

    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [activeSelectedLanguages, keepRecentChipVisible, recentLanguageItems]);

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      requestClose();
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, requestClose]);

  const handleToggleRequest = useCallback((code: string) => {
    pendingRecentChipVisibilityCodeRef.current = code;
    const currentOwnSelectedLanguages = ownSelectedLanguagesRef.current;
    const isOwnSelected = currentOwnSelectedLanguages.includes(code);
    const isDisabled = shouldDisableLanguageSelectorOption({
      disabled,
      isOwnSelected,
      ownSelectedCount: currentOwnSelectedLanguages.length,
      minLanguages: MIN_LANGS,
      maxLanguages: MAX_LANGS,
    });
    if (isDisabled) return;

    const nextOwnSelectedLanguages = isOwnSelected
      ? currentOwnSelectedLanguages.filter((languageCode) => languageCode !== code)
      : [...currentOwnSelectedLanguages, code];
    ownSelectedLanguagesRef.current = nextOwnSelectedLanguages;

    if (isOwnSelected) {
      setRecentTranslationLanguageCodes((currentCodes) =>
        registerDeselectedLanguageCode(code, currentCodes),
      );
    } else {
      setRecentTranslationLanguageCodes((currentCodes) =>
        syncDeselectedLanguageCodes(nextOwnSelectedLanguages, currentCodes),
      );
    }

    onToggleLanguage(code);
  }, [disabled, onToggleLanguage]);

  const dismissSearchFocus = useCallback((target: EventTarget | null) => {
    const activeElement = document.activeElement;
    if (!searchInputRef.current || activeElement !== searchInputRef.current) return;
    if (target instanceof Node && searchFieldRef.current?.contains(target)) return;
    searchInputRef.current.blur();
  }, []);

  const renderLanguageOption = (lang: (typeof languageItems)[number]) => {
    const isSelected = activeSelectedLanguages.includes(lang.code);
    const isOwnSelected = activeOwnSelectedLanguages.includes(lang.code);
    // Amber means "I picked this." A language only in the union because
    // another member picked it gets a distinct sky-blue state instead, never
    // amber — see the `viewerSelectedLanguages` prop doc.
    const isOthersOnlySelected = isSelected && !isOwnSelected;
    const isDisabled = shouldDisableLanguageSelectorOption({
      disabled,
      isOwnSelected,
      ownSelectedCount: activeOwnSelectedLanguages.length,
      minLanguages: MIN_LANGS,
      maxLanguages: MAX_LANGS,
    });

    return (
      <button
        key={lang.code}
        type="button"
        onClick={() => handleToggleRequest(lang.code)}
        disabled={isDisabled}
        className={`flex w-full items-center gap-4 rounded-[1.6rem] border px-4 py-3 text-start transition ${
          isOwnSelected
            ? "border-amber-400 bg-amber-50/95 shadow-[0_16px_32px_rgba(245,158,11,0.12)]"
            : isOthersOnlySelected
              ? "border-sky-300 bg-sky-50/95 shadow-[0_16px_32px_rgba(14,165,233,0.1)]"
              : "border-[#ece6db] bg-white shadow-[0_12px_30px_rgba(15,23,42,0.05)]"
        } ${
          isDisabled && !isSelected
            ? "cursor-not-allowed opacity-45"
          : isDisabled && isSelected
            ? "cursor-not-allowed opacity-80"
              : isSelected
                ? "hover:-translate-y-[1px] hover:shadow-[0_18px_38px_rgba(245,158,11,0.14)]"
                : "hover:-translate-y-[1px] hover:border-slate-300 hover:shadow-[0_18px_36px_rgba(15,23,42,0.08)]"
        }`}
      >
        <span
          className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-full border shadow-sm ${
            isOwnSelected
              ? "border-amber-300 bg-white shadow-[0_6px_14px_rgba(245,158,11,0.08)]"
              : isOthersOnlySelected
                ? "border-sky-200 bg-white shadow-[0_6px_14px_rgba(14,165,233,0.08)]"
                : "border-[#e5dfd5] bg-[#faf7f1]"
          }`}
        >
          <LanguageFlag language={lang.code} className="text-[2rem] leading-none" />
        </span>
        <span className="min-w-0 flex-1">
          <span suppressHydrationWarning className="block leading-snug [overflow-wrap:anywhere] text-[1rem] font-semibold tracking-[-0.01em] text-slate-950">
            {lang.localizedName}
          </span>
          <span suppressHydrationWarning data-qa-allow-truncate className="mt-0.5 block truncate text-[0.9rem] text-slate-500">
            {lang.secondaryLabel}
          </span>
        </span>
        {hasAttribution ? (
          <LanguageRowAvatarStack
            memberIds={selectedLanguagesAttribution?.[lang.code] ?? []}
            membersById={attributionMembersById}
          />
        ) : null}
        <span
          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border ${
            isOwnSelected
              ? "border-amber-500 bg-amber-500 text-white"
              : isOthersOnlySelected
                ? "border-sky-500 bg-sky-500 text-white"
                : "border-slate-300 text-transparent"
          }`}
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            className={`h-4 w-4 ${isSelected ? "text-white" : "text-transparent"}`}
            fill="none"
          >
            <path
              d="M5.5 12.5L10 17L18.5 8.5"
              stroke="currentColor"
              strokeWidth="3.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </span>
      </button>
    );
  };

  if (!isOpen || typeof document === "undefined") return null;

  // The active room itself is portaled above the conversation list, so this
  // selector must sit above that body-level room overlay as well.
  const overlay = (
    <SlideSurface
      open={isOpen}
      onClose={requestClose}
      ariaLabel={copy.languageSelectorTitle}
      nativeBackPriority={40}
      className="keyboard-safe fixed inset-0 z-[140] flex min-h-0 w-full flex-col bg-[rgba(248,245,239,0.94)] backdrop-blur-sm"
      style={{ touchAction: "pan-y" }}
      stopPropagation
    >
      <div
        className="flex h-full w-full justify-center"
        onPointerDown={(event) => dismissSearchFocus(event.target)}
        onTouchStart={(event) => dismissSearchFocus(event.target)}
        onClick={(event) => {
          if (event.target === event.currentTarget) {
            requestClose();
          }
        }}
      >
        <div
          className="mx-auto flex h-full w-full max-w-[540px] flex-col bg-[#fcfbf8] text-slate-950 shadow-[0_32px_80px_rgba(15,23,42,0.16)]"
          onClick={(event) => event.stopPropagation()}
        >
        <header className="shrink-0 border-b border-gray-100 bg-[#fcfbf8]">
          <div
            aria-hidden="true"
            style={{ height: "env(safe-area-inset-top, 0px)" }}
          />
          <div className="relative flex h-14 items-center justify-between gap-3 px-4">
            <button
              type="button"
              onClick={requestClose}
              className="inline-flex h-[38px] min-w-[40px] shrink-0 items-center justify-center px-1 text-gray-700 transition-colors hover:text-gray-900 active:text-gray-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
              aria-label={copy.backButtonLabel}
            >
              <ChevronLeft className="rtl:-scale-x-100" size={24} strokeWidth={2.4} />
            </button>
            <p
              id={titleId}
              className="pointer-events-none absolute left-1/2 top-1/2 w-[calc(100%-136px)] -translate-x-1/2 -translate-y-1/2 truncate text-center text-[1rem] font-semibold tracking-[-0.02em] text-slate-950"
            >
              {copy.languageSelectorTitle}
            </p>
            <div className="inline-flex h-[38px] min-w-[40px] shrink-0 items-center justify-end text-[0.92rem] font-semibold tracking-[-0.01em] text-slate-500">
              {activeOwnSelectedLanguages.length}/{MAX_LANGS}
            </div>
          </div>

          <div className="space-y-5 px-4 pb-5 pt-1">
            {recentLanguageItems.length > 0 ? (
              <div
                ref={recentStripRef}
                className="-mx-1 overflow-x-auto pb-1 no-scrollbar"
              >
                <div className="flex min-w-max items-center gap-2 px-1">
                  {recentLanguageItems.map((lang) => {
                    const isSelected = activeSelectedLanguages.includes(lang.code);
                    const isOwnSelected = activeOwnSelectedLanguages.includes(lang.code);
                    const isOthersOnlySelected = isSelected && !isOwnSelected;
                    const isDisabled = shouldDisableLanguageSelectorOption({
                      disabled,
                      isOwnSelected,
                      ownSelectedCount: activeOwnSelectedLanguages.length,
                      minLanguages: MIN_LANGS,
                      maxLanguages: MAX_LANGS,
                    });

                    return (
                      <button
                        ref={(node) => {
                          setRecentChipRef(lang.code, node);
                        }}
                        key={lang.code}
                        type="button"
                        onClick={() => handleToggleRequest(lang.code)}
                        disabled={isDisabled}
                        aria-pressed={isOwnSelected}
                        aria-label={`${lang.localizedName} · ${lang.secondaryLabel}`}
                        title={`${lang.localizedName} · ${lang.secondaryLabel}`}
                        className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-full transition ${
                          isOwnSelected
                            ? "border-2 border-amber-400 bg-white shadow-[0_14px_28px_rgba(245,158,11,0.14)]"
                            : isOthersOnlySelected
                              ? "border-2 border-sky-300 bg-white shadow-[0_14px_28px_rgba(14,165,233,0.12)]"
                              : "border border-[#e4ded3] bg-[#f5f2ec] shadow-[inset_0_1px_0_rgba(255,255,255,0.68)]"
                        } ${
                          isDisabled
                            ? "cursor-not-allowed opacity-50"
                            : isSelected
                              ? "hover:-translate-y-[1px] hover:shadow-[0_16px_30px_rgba(245,158,11,0.18)]"
                              : "hover:-translate-y-[1px] hover:border-slate-300 hover:shadow-[0_14px_26px_rgba(15,23,42,0.08)]"
                        }`}
                      >
                        <LanguageFlag
                          language={lang.code}
                          className={`text-[2rem] leading-none ${isSelected ? "" : "opacity-70"}`}
                        />
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}

            <div className="flex items-stretch gap-3">
              <div
                ref={searchFieldRef}
                className="flex h-12 min-w-0 items-center gap-2.5 rounded-[16px] border border-[#e6dfd2] bg-white px-3.5 shadow-[0_8px_24px_rgba(15,23,42,0.05)]"
                style={{ flex: showSortToggle ? "1 1 0" : "1 1 100%" }}
              >
                <Search size={18} className="shrink-0 text-slate-400" />
                <input
                  ref={searchInputRef}
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder={copy.languageSelectorSearchPlaceholder}
                  className="min-w-0 flex-1 bg-transparent text-[14px] outline-none placeholder:text-slate-400"
                  enterKeyHint="search"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                />
              </div>

              {showSortToggle ? (
                <div
                  className="min-w-0 rounded-[16px] border border-[#e6dfd2] bg-[#f3eee4] p-1 shadow-[0_8px_24px_rgba(15,23,42,0.05)]"
                  style={{ flex: "1 1 0" }}
                >
                  <div className="flex h-full items-stretch gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setSortMode("locale");
                      }}
                      className={`flex-1 rounded-[12px] px-2 text-[0.8rem] font-semibold transition sm:text-[0.84rem] ${
                        sortMode === "locale"
                          ? "bg-white text-slate-950 shadow-[0_10px_20px_rgba(15,23,42,0.08)]"
                          : "text-slate-500 hover:text-slate-900"
                      }`}
                      aria-pressed={sortMode === "locale"}
                    >
                      {copy.languageSelectorSortLocaleLabel}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSortMode("alphabetical");
                      }}
                      className={`flex-1 rounded-[12px] px-2 text-[0.8rem] font-semibold transition sm:text-[0.84rem] ${
                        sortMode === "alphabetical"
                          ? "bg-white text-slate-950 shadow-[0_10px_20px_rgba(15,23,42,0.08)]"
                          : "text-slate-500 hover:text-slate-900"
                      }`}
                      aria-pressed={sortMode === "alphabetical"}
                    >
                      {copy.languageSelectorSortAlphabeticalLabel}
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </header>

        <div
          className="flex-1 overflow-y-auto px-4"
          style={{
            paddingBottom: "max(16px, calc(env(safe-area-inset-bottom, 0px) + 12px))",
          }}
        >
          <p className="px-1 pb-1 pt-4 text-[0.78rem] leading-5 text-slate-500">
            {copy.languageSelectorDescription}
          </p>
          {filteredFeaturedItems.length === 0 && filteredLanguageItems.length === 0 ? (
            <div className="flex h-full min-h-[240px] items-center justify-center px-6 text-center text-sm text-slate-500">
              {copy.languageSelectorNoResultsLabel}
            </div>
          ) : (
            <div className="space-y-5 pb-4 pt-3">
              {filteredFeaturedItems.length > 0 ? (
                <section aria-labelledby="conversation-featured-language-heading" className="space-y-2">
                  <h3 id="conversation-featured-language-heading" className="px-1 text-[11px] font-bold uppercase tracking-[0.12em] text-slate-400">
                    {languageSectionCopy.featured}
                  </h3>
                  <div className="space-y-2">
                    {filteredFeaturedItems.map(renderLanguageOption)}
                  </div>
                </section>
              ) : null}

              <section aria-labelledby="conversation-all-language-heading" className="space-y-2">
                <h3 id="conversation-all-language-heading" className="px-1 text-[11px] font-bold uppercase tracking-[0.12em] text-slate-400">
                  {languageSectionCopy.all}
                </h3>
                <div className="space-y-2">
                  {filteredLanguageItems.map(renderLanguageOption)}
                </div>
              </section>
            </div>
          )}
        </div>
        </div>
      </div>
    </SlideSurface>
  );
  return createPortal(overlay, document.body);
}
