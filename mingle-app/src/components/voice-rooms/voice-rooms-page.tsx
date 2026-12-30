"use client";

import { TAB_BANNER_TOP_BAR_HEIGHT_PX, useTabNativeBanner } from "@/lib/use-tab-native-banner";
import { ChevronRight, Plus } from "lucide-react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import BottomTabBar from "@/components/bottom-tab-bar";
import HashSeoulPicture from "@/components/hash-seoul/hash-seoul-picture";
import OpenRooms from "@/components/search/open-rooms";
import type { AppDictionary, AppLocale } from "@/i18n";
import { voiceRoomsCopy } from "@/i18n/voice-rooms-copy";
import { setHashSeoulOpenedFromVoiceTab } from "@/lib/hash-seoul";
import { pushRoomOverVoiceTab } from "@/lib/direct-conversation-navigation";
import { useLiveRoomBubble } from "@/lib/live-room-bubble";
import { markVoiceRoomEntry } from "@/lib/voice-room-entry";
import { buildNativeAwareTabPath } from "@/lib/tab-navigation";
import { readInvitedVoiceRoomId, VOICE_TAB_ROOM_QUERY_KEY } from "@/lib/voice-room-invite";

type VoiceRoomsPageProps = {
  dictionary: AppDictionary;
  locale: AppLocale;
};

/** Voice rooms opened from this tab: a call in one of them has its row here. */
const openedVoiceRooms = new Set<string>();

/**
 * The voice tab (owner, 2026-11-23): the screen's main thing is always open,
 * so the tab never looks empty. Since 2026-12-15 that is Hash Seoul (owner:
 * "라운지 기능을 hash seoul 으로 바꿔줘"), the walkable Gwanghwamun world: its card
 * opens it full screen. Open rooms with a live voice talk or game are listed
 * under it. Since 2026-12-24 the first of them is @royce's own room, always on,
 * a row like every other: the server puts it in the list.
 */
export default function VoiceRoomsPage({ dictionary, locale }: VoiceRoomsPageProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { status: sessionStatus } = useSession();
  const copy = useMemo(() => voiceRoomsCopy(locale), [locale]);
  const liveRoom = useLiveRoomBubble();
  // Opened from an invitation (`?room=`): the list goes into that room and opens it.
  const invitedRoomId = readInvitedVoiceRoomId(searchParams.toString());
  const forgetInvitedRoom = useCallback(() => {
    const url = new URL(window.location.href);
    url.searchParams.delete(VOICE_TAB_ROOM_QUERY_KEY);
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
  }, []);

  // Back on the tab: a later Hash Seoul screen opened from a link closes to the tab, not "back".
  useEffect(() => {
    setHashSeoulOpenedFromVoiceTab(false);
  }, []);

  const openRoom = useCallback((conversationId: string) => {
    // A voice room is always in a voice talk: the room joins its call as it opens.
    markVoiceRoomEntry(conversationId);
    openedVoiceRooms.add(conversationId);
    const listHref = buildNativeAwareTabPath(`/${locale}/conversations`, searchParams, { skipConversationRestore: true, tabRoot: true });
    // Back from the room is back to this tab, not to the chat list (owner, 2026-12-24).
    pushRoomOverVoiceTab(router, listHref, conversationId);
  }, [locale, router, searchParams]);

  // The voice room this phone is in stands on top of the list, also before the
  // server's list has it (owner, 2026-12-24): a tap goes back in, like the bubble.
  const currentRoom = useMemo(() => (
    liveRoom?.kind === "voice" && liveRoom.isVoiceRoom
      ? { id: liveRoom.conversationId, title: liveRoom.title, count: liveRoom.count, host: liveRoom.face, listAnyway: openedVoiceRooms.has(liveRoom.conversationId) }
      : null
  ), [liveRoom]);
  const seoulHref = buildNativeAwareTabPath(`/${locale}/seoul`, searchParams);
  const bannerHeightPx = useTabNativeBanner(sessionStatus === "authenticated");
  const [createSignal, setCreateSignal] = useState(0);

  return (
    <main className="relative flex h-full min-h-0 w-full flex-col overflow-hidden bg-white" data-qa="voice-tab">
      {/* The top bar is exactly as tall as the app expects, so its ad banner sits right under it. */}
      <header className="relative z-10 shrink-0 bg-white shadow-[inset_0_-1px_0_#e5e7eb]" style={{ paddingTop: "env(safe-area-inset-top, 0px)" }}>
        <div className="flex items-center px-4" style={{ height: TAB_BANNER_TOP_BAR_HEIGHT_PX }}>
          <h1 className="min-w-0 flex-1 truncate text-[22px] font-extrabold tracking-[-0.02em] text-slate-950">{copy.title}</h1>
          {/* Make a voice room: an icon in the top bar, like the feed's write button (owner, 2026-11-25). */}
          {sessionStatus === "authenticated" ? (
            <button
              type="button"
              data-qa="voice-room-create"
              onClick={() => setCreateSignal((value) => value + 1)}
              aria-label={copy.createRoom}
              title={copy.createRoom}
              className="-me-2 flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-slate-950 transition active:bg-black/5"
            >
              <Plus size={24} strokeWidth={2.2} aria-hidden="true" />
            </button>
          ) : null}
        </div>
      </header>
      {/* The ad banner (drawn by the app) is pinned here; the Hash Seoul card and the rooms scroll below it. */}
      <div
        data-qa="tab-banner-slot"
        aria-hidden="true"
        className={`shrink-0 bg-white ${bannerHeightPx > 0 ? "border-b border-gray-200" : ""}`}
        style={{ height: bannerHeightPx }}
      />
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {sessionStatus === "unauthenticated" ? (
          <div className="flex flex-col items-center px-6 pt-20 text-center">
            <p className="text-[15px] leading-relaxed text-slate-700">{copy.signInPrompt}</p>
            <button
              type="button"
              onClick={() => router.replace(`/${locale}/conversations`)}
              className="mt-5 flex h-12 items-center justify-center rounded-2xl bg-slate-950 px-8 text-[15px] font-bold text-white transition active:scale-[0.985]"
            >
              {copy.signIn}
            </button>
          </div>
        ) : (
          <>
            <section className="px-4 pb-5 pt-4" aria-label={copy.seoulName}>
              <HashSeoulCard href={seoulHref} copy={copy} />
            </section>
            {sessionStatus === "authenticated" ? (
              // The voice rooms people made, and the button to make one.
              <OpenRooms
                locale={locale}
                currentRoom={currentRoom}
                voiceRooms={{ createTitle: copy.createRoomTitle, heading: copy.roomsHeading, createSignal }}
                onOpenRoom={openRoom}
                invitedRoomId={invitedRoomId}
                onInvitedRoomTaken={forgetInvitedRoom}
              />
            ) : null}
          </>
        )}
      </div>
      <BottomTabBar activeRoute="voice" dictionary={dictionary} locale={locale} />
    </main>
  );
}

/**
 * Hash Seoul's card (owner, 2026-12-15): its picture (the logo, the Santa
 * hamster, the gate at night) on top and the night-blue of its sky below,
 * with one line on what it is and a gold "enter". The whole card opens it.
 */
export function HashSeoulCard({ href, copy }: { href: string; copy: ReturnType<typeof voiceRoomsCopy> }) {
  return (
    <Link
      href={href}
      // Fetched while the tab is on screen: the tap shows its loading picture at once.
      prefetch
      onClick={() => setHashSeoulOpenedFromVoiceTab(true)}
      data-qa="voice-seoul-card"
      className="block overflow-hidden rounded-[1.6rem] bg-[#0f1d4a] shadow-[0_16px_36px_rgba(15,29,74,0.3)] transition active:scale-[0.99]"
    >
      <span className="relative block aspect-[1200/628] w-full overflow-hidden">
        <HashSeoulPicture alt={copy.seoulName} className="h-full w-full object-cover" />
        <span className="absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-[#0f1d4a] to-transparent" aria-hidden="true" />
      </span>
      <span className="block px-5 pb-5 pt-1">
        <span className="block text-[1.3rem] font-extrabold tracking-[-0.02em] text-white">{copy.seoulName}</span>
        <span className="mt-1.5 block text-[14px] font-medium leading-snug text-white/75">{copy.seoulDescription}</span>
        <span
          data-qa="voice-seoul-enter"
          className="mt-4 flex h-12 w-full items-center justify-center gap-1 rounded-full bg-[#FBBF24] text-[16px] font-extrabold text-[#0f1d4a]"
        >
          {copy.enter}
          <ChevronRight size={18} strokeWidth={2.6} aria-hidden="true" />
        </span>
      </span>
    </Link>
  );
}
