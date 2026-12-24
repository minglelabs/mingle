"use client";

import { ChevronRight, Loader2, UserRound } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import LiveBars from "@/components/live-bars";
import { fillVoiceRoomsCount, type VoiceRoomsCopy } from "@/i18n/voice-rooms-copy";
import { buildClientApiPath } from "@/lib/api-contract";
import { parseOpenRooms, type OpenRoomCard } from "@/lib/open-room";

const REFRESH_MS = 20_000;
/** The card as last loaded, kept across tab switches (each tab is its own route). */
let lastRoom: OpenRoomCard | null = null;

function parseRoom(body: unknown): OpenRoomCard | null {
  const room = (body as { lounge?: unknown } | null)?.lounge;
  return room ? parseOpenRooms({ rooms: [room] })[0] ?? null : null;
}

/**
 * The always-open room of @royce, on top of the voice tab (owner, 2026-12-24:
 * "내가 들어가 있는 보이스룸을 항상 켜줘"). Whoever comes in rings Royce's phone
 * (server/voice/lounge-host-ring.ts), and the card says so. The whole card
 * opens the room.
 */
export default function HostRoomCard({ copy, onOpenRoom, onRoomId }: {
  copy: VoiceRoomsCopy;
  onOpenRoom: (conversationId: string) => void;
  /** Which room this is: the list under the card leaves it out. */
  onRoomId: (conversationId: string) => void;
}) {
  const [room, setRoom] = useState<OpenRoomCard | null>(() => lastRoom);
  const [joining, setJoining] = useState(false);
  const [joinFailed, setJoinFailed] = useState(false);
  const aliveRef = useRef(true);

  const load = useCallback(async () => {
    const response = await fetch(buildClientApiPath("/conversations/voice-lounge"), { cache: "no-store" });
    if (!response.ok) return;
    const next = parseRoom(await response.json());
    if (!next) return;
    lastRoom = next;
    if (aliveRef.current) setRoom(next);
  }, []);

  useEffect(() => {
    aliveRef.current = true;
    const refresh = () => {
      if (document.visibilityState === "visible") void load().catch(() => undefined);
    };
    const first = window.setTimeout(refresh, 0);
    const timer = window.setInterval(refresh, REFRESH_MS);
    return () => {
      aliveRef.current = false;
      window.clearTimeout(first);
      window.clearInterval(timer);
    };
  }, [load]);

  const roomId = room?.id ?? null;
  useEffect(() => {
    if (roomId) onRoomId(roomId);
  }, [onRoomId, roomId]);

  const enter = useCallback(async () => {
    if (!room || joining) return;
    setJoinFailed(false);
    if (room.isMember) {
      onOpenRoom(room.id);
      return;
    }
    setJoining(true);
    try {
      const response = await fetch(buildClientApiPath(`/conversations/${encodeURIComponent(room.id)}/public-join`), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{}",
      });
      if (!response.ok) throw new Error("host_room_join_failed");
      if (aliveRef.current) onOpenRoom(room.id);
    } catch {
      if (aliveRef.current) setJoinFailed(true);
    } finally {
      if (aliveRef.current) setJoining(false);
    }
  }, [joining, onOpenRoom, room]);

  const host = room?.owner ?? null;
  const hostHere = !!host && !!room?.members.some((member) => member.userId === host.userId);

  return (
    <>
      <button
        type="button"
        data-qa="voice-host-room-card"
        data-host-here={hostHere ? "true" : "false"}
        onClick={() => void enter()}
        disabled={!room || joining}
        className="block w-full rounded-[1.6rem] px-5 pb-5 pt-5 text-start text-slate-950 shadow-[0_16px_36px_rgba(245,158,11,0.24)] transition active:scale-[0.99]"
        style={{ backgroundImage: "linear-gradient(150deg, #FBBF24 0%, #F59E0B 100%)" }}
      >
        <span className="flex items-center gap-3.5">
          <span className="relative h-[60px] w-[60px] shrink-0">
            <span className="flex h-full w-full items-center justify-center overflow-hidden rounded-full bg-white/70 ring-[3px] ring-white">
              {host?.image ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={host.image} alt="" className="h-full w-full object-cover" />
              ) : (
                <UserRound size={28} className="text-slate-500" aria-hidden="true" />
              )}
            </span>
            {hostHere ? <span className="absolute bottom-0.5 end-0.5 h-3.5 w-3.5 rounded-full bg-emerald-500 ring-2 ring-white" aria-hidden="true" /> : null}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[1.3rem] font-extrabold leading-tight tracking-[-0.02em]">{copy.loungeName}</span>
            <span className="mt-1 block text-[14px] font-medium leading-snug text-slate-900/85 [&:lang(ko)]:break-keep">{copy.loungeDescription}</span>
          </span>
        </span>
        {hostHere || (room && room.memberCount > 0) ? (
          <span className="mt-3 flex items-center gap-1.5 text-[13.5px] font-bold text-slate-900" data-qa="voice-host-room-people">
            <LiveBars size={12} className="text-emerald-700" />
            {hostHere ? copy.hostHere : fillVoiceRoomsCount(copy.peopleHere, room?.memberCount ?? 0)}
          </span>
        ) : null}
        <span
          data-qa="voice-host-room-enter"
          className="mt-4 flex h-12 w-full items-center justify-center gap-1 rounded-full bg-slate-950 text-[16px] font-extrabold text-white"
        >
          {!room || joining ? <Loader2 size={18} className="animate-spin" aria-hidden="true" /> : null}
          {copy.enter}
          <ChevronRight size={18} strokeWidth={2.6} aria-hidden="true" className="rtl:rotate-180" />
        </span>
      </button>
      {joinFailed ? <p className="pt-2 text-[13px] text-red-500" role="alert">{copy.joinFailed}</p> : null}
    </>
  );
}
