"use client";

// The live room bubble: a voice talk call (or, on the Chats tab, live speech
// recognition) keeps running after its room is left, and this small floating
// bubble shows it on every tab. A tap goes back to the room. It can be dragged:
// let go and it rests on the nearer side, clear of the tab bar and the keyboard;
// throw it past an edge and it folds into a thin handle; drop it on the circle at
// the bottom, or press its bottom strip, to leave. Leaving a call asks nothing and
// offers "Undo" for a few seconds. See lib/live-room-bubble.ts for where the state
// comes from. Not system picture-in-picture. A voice room shows everybody on
// its stage, up to four faces.
//
// On the edge of the screen it goes before the iPhone's own back and forward
// swipe (owner, 2026-12-31: pulling the folded handle back in went forward to
// the room one had left): folded on a tab the phone's swipe is off, a touch that
// takes hold of the bubble by the edge is not handed on to it, and the handle
// can be caught a little beside it.

import { Mic, Phone, UserRound, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { registerNativeEdgeSwipeSuppression } from "@/components/slide-surface";
import { RoomMemberFace, RoomMemberPhotoCluster } from "@/components/room-member-photos";
import { liveRoomBubbleCopy } from "@/i18n/live-room-bubble-copy";
import { voiceTalkCopy } from "@/i18n/voice-talk-copy";
import { keepVoiceRoom, leaveVoiceRoomAfter } from "@/lib/leave-voice-room";
import { buildClientApiPath } from "@/lib/api-contract";
import { setLeftEdgeHandle } from "@/lib/left-edge-handle";
import { captureMingleClientEvent } from "@/lib/posthog-client";
import { isVoiceTabPath, pushRoomOverVoiceTab, replaceWithConversationListThenPush } from "@/lib/direct-conversation-navigation";
import {
  BUBBLE_DROP_RADIUS,
  BUBBLE_EDGE_GAP,
  BUBBLE_HANDLE_REACH,
  BUBBLE_HANDLE_WIDTH,
  applyNativeVoiceEvent,
  bubbleDropPoint,
  bubbleLeft,
  clampBubbleY,
  getLiveRoomHandlers,
  getRememberedLiveRoom,
  isOverBubbleDrop,
  restBubble,
  setLiveRoomHostImageLoader,
  isLiveRoomOnScreen,
  isTouchAtScreenEdge,
  useIsLiveRoomOnScreen,
  useLiveRoomBubble,
  type BubbleArea,
  type BubbleRest,
  type LiveRoomBubbleView,
} from "@/lib/live-room-bubble";

// A rounded square (owner, 2026-11-25): the host's photo large, the room's
// name and the number of people small under it, and a leave button tall
// enough to hit. It was a wide, flat strip.
const BOX = { width: 124, height: 150 };
const LEAVE_HEIGHT_PX = 40;
const PHOTO_PX = 72;
const TOP_CLEAR_PX = 64;
/** Tab bar plus the home indicator. */
const BOTTOM_CLEAR_PX = 52 + 34;
const DRAG_START_PX = 6;
const UNDO_MS = 5000;
/** How often the people on a voice room's stage are read again. */
const STAGE_POLL_MS = 10_000;
// Where the bubble was left, kept across tabs (each tab draws its own bubble).
let lastRest: BubbleRest = { side: "right", y: 420, folded: false };

function readArea(): BubbleArea {
  // The visual viewport shrinks with the keyboard, so the bubble stays above it.
  const viewport = window.visualViewport;
  return {
    width: window.innerWidth,
    height: viewport ? viewport.height + viewport.offsetTop : window.innerHeight,
    top: TOP_CLEAR_PX,
    bottom: BOTTOM_CLEAR_PX,
  };
}

function postToApp(command: Record<string, unknown>): void {
  const bridge = (window as unknown as { ReactNativeWebView?: { postMessage?: (data: string) => void } }).ReactNativeWebView;
  bridge?.postMessage?.(JSON.stringify(command));
}

export default function LiveRoomBubble({
  locale,
  conversationListHref,
}: {
  locale: string;
  /** The Chats tab address, for opening the room from another tab. */
  conversationListHref: string;
}) {
  const bubble = useLiveRoomBubble();
  // Owner, 2026-12-02: the bubble came up once, inside a room, the moment its
  // speech recognition was turned on, and not again. `onRoom` tells that case
  // (a bubble for another room while a room is on screen) from the usual one.
  const shownKind = bubble?.kind ?? null;
  const shownRoomId = bubble?.conversationId ?? null;
  useEffect(() => {
    if (!shownKind || !shownRoomId) return;
    captureMingleClientEvent("mingle_live_room_bubble", { step: "shown", kind: shownKind, onRoom: isLiveRoomOnScreen() });
  }, [shownKind, shownRoomId]);
  // The host of a room may not be in its call: the photo comes from the profile.
  useEffect(() => {
    setLiveRoomHostImageLoader(async (userId) => {
      const response = await fetch(buildClientApiPath(`/users/${encodeURIComponent(userId)}`), { cache: "no-store" });
      if (!response.ok) return null;
      const profile = await response.json().catch(() => null) as { image?: unknown } | null;
      return typeof profile?.image === "string" && profile.image ? profile.image : null;
    });
  }, []);
  // The app reports who is on the stage only while the room itself is open:
  // outside it the bubble asks, at once when somebody comes or goes.
  const callRoomId = bubble?.kind === "voice" ? bubble.conversationId : null;
  const isVoiceRoom = bubble?.isVoiceRoom === true;
  const callCount = bubble?.count ?? 0;
  useEffect(() => {
    if (!callRoomId) return;
    let over = false;
    const read = async () => {
      if (document.visibilityState !== "visible") return;
      const response = await fetch(buildClientApiPath(`/conversations/${encodeURIComponent(callRoomId)}/voice`), { cache: "no-store" }).catch(() => null);
      const body = response?.ok ? await response.json().catch(() => null) as { call?: unknown } | null : null;
      if (!over && body?.call) applyNativeVoiceEvent({ type: "status", conversationId: callRoomId, call: body.call });
    };
    void read();
    const timer = isVoiceRoom ? setInterval(() => void read(), STAGE_POLL_MS) : undefined;
    return () => { over = true; clearInterval(timer); };
  }, [callRoomId, isVoiceRoom, callCount]);
  const router = useRouter();
  const copy = liveRoomBubbleCopy(locale);
  const voiceCopy = voiceTalkCopy(locale);
  const [mounted, setMounted] = useState(false);
  const [area, setArea] = useState<BubbleArea>({ width: 375, height: 812, top: TOP_CLEAR_PX, bottom: BOTTOM_CLEAR_PX });
  const [rest, setRestState] = useState<BubbleRest>(lastRest);
  const setRest = useCallback((next: BubbleRest) => {
    lastRest = next;
    setRestState(next);
  }, []);
  const [drag, setDrag] = useState<{ x: number; y: number } | null>(null);
  const [left, setLeft] = useState<{ conversationId: string } | null>(null);
  const pointerRef = useRef<{ id: number; startX: number; startY: number; originX: number; originY: number; moved: boolean } | null>(null);
  const overDropRef = useRef(false);

  useEffect(() => {
    const sync = () => setArea(readArea());
    const first = window.setTimeout(() => {
      setMounted(true);
      sync();
    }, 0);
    window.addEventListener("resize", sync);
    window.visualViewport?.addEventListener("resize", sync);
    return () => {
      window.clearTimeout(first);
      window.removeEventListener("resize", sync);
      window.visualViewport?.removeEventListener("resize", sync);
    };
  }, []);

  useEffect(() => {
    if (!left) return;
    const timer = window.setTimeout(() => setLeft(null), UNDO_MS);
    return () => window.clearTimeout(timer);
  }, [left]);

  const openRoom = useCallback((view: LiveRoomBubbleView) => {
    // On the Chats tab the list opens the room in place; elsewhere, go there.
    if (isVoiceTabPath(window.location.pathname)) pushRoomOverVoiceTab(router, conversationListHref, view.conversationId);
    else replaceWithConversationListThenPush(router, conversationListHref, view.conversationId);
  }, [conversationListHref, router]);

  const leave = useCallback((view: LiveRoomBubbleView) => {
    if (view.kind === "voice") {
      postToApp({ type: "native_voice_close" });
      // The bubble goes at once; the app's own "left" follows.
      applyNativeVoiceEvent({ type: "state", phase: "left", conversationId: view.conversationId });
      setLeft({ conversationId: view.conversationId });
      // Out of a voice room's talk is out of the room, once "undo" is gone.
      if (view.isVoiceRoom) leaveVoiceRoomAfter(view.conversationId, UNDO_MS);
    } else {
      getLiveRoomHandlers().stopStt?.(view.conversationId);
    }
  }, []);

  const undoLeave = useCallback(() => {
    if (!left) return;
    keepVoiceRoom(left.conversationId);
    const room = getRememberedLiveRoom(left.conversationId);
    postToApp({
      type: "native_voice_open",
      payload: { conversationId: left.conversationId, title: room?.title || undefined, lang: room?.lang || undefined, interpret: false },
    });
    setLeft(null);
  }, [left]);

  const roomOnScreen = useIsLiveRoomOnScreen();
  const atRest = Boolean(bubble) && mounted;
  // Inside a room the swipe back stays on: there only the touch on the handle is kept from it.
  const suppressSwipe = atRest && rest.folded && !roomOnScreen;
  useEffect(() => (suppressSwipe ? registerNativeEdgeSwipeSuppression() : undefined), [suppressSwipe]);

  const reach = rest.folded ? BUBBLE_HANDLE_REACH : 0;
  const restTop = clampBubbleY(rest.y, BOX, area);
  const onLeftEdge = atRest && rest.side === "left";
  useEffect(() => {
    setLeftEdgeHandle(onLeftEdge ? { top: restTop - reach, bottom: restTop + BOX.height + reach } : null);
    return () => setLeftEdgeHandle(null);
  }, [onLeftEdge, reach, restTop]);

  // React listens to touches passively, where they cannot be kept from the phone.
  const boxRef = useCallback((node: HTMLDivElement | null) => {
    if (!node) return;
    const keep = (event: TouchEvent) => {
      const touch = event.touches[0];
      if (!touch || (event.target as Element).closest("button")) return;
      if (isTouchAtScreenEdge(touch.clientX, window.innerWidth) && event.cancelable) event.preventDefault();
    };
    node.addEventListener("touchstart", keep, { passive: false });
    return () => node.removeEventListener("touchstart", keep);
  }, []);

  if (!mounted) return null;

  // Of those shown, somebody is speaking.
  const speaking = Boolean(bubble?.isVoiceRoom && bubble.members.length > 0 ? bubble.members.some((member) => member.speaking) : bubble?.face?.speaking);
  const resting = { left: bubbleLeft(rest, BOX, area), top: restTop };
  const position = drag ?? { x: resting.left, y: resting.top };
  const dropPoint = bubbleDropPoint(area);
  const overDrop = drag ? isOverBubbleDrop(drag, BOX, area) : false;

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    pointerRef.current = { id: event.pointerId, startX: event.clientX, startY: event.clientY, originX: position.x, originY: position.y, moved: false };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const pointer = pointerRef.current;
    if (!pointer || pointer.id !== event.pointerId) return;
    const dx = event.clientX - pointer.startX;
    const dy = event.clientY - pointer.startY;
    if (!pointer.moved && Math.hypot(dx, dy) < DRAG_START_PX) return;
    pointer.moved = true;
    const next = { x: pointer.originX + dx, y: pointer.originY + dy };
    const nowOver = isOverBubbleDrop(next, BOX, area);
    if (nowOver && !overDropRef.current) navigator.vibrate?.(12);
    overDropRef.current = nowOver;
    setDrag(next);
  };
  const onPointerUp = (event: React.PointerEvent<HTMLDivElement>, view: LiveRoomBubbleView) => {
    const pointer = pointerRef.current;
    pointerRef.current = null;
    if (!pointer || pointer.id !== event.pointerId) return;
    const dropped = drag;
    setDrag(null);
    overDropRef.current = false;
    if (!pointer.moved || !dropped) {
      if (rest.folded) setRest({ ...rest, folded: false });
      else openRoom(view);
      return;
    }
    if (isOverBubbleDrop(dropped, BOX, area)) {
      leave(view);
      return;
    }
    setRest(restBubble(dropped, BOX, area));
  };

  const folded = Boolean(bubble) && rest.folded && !drag;
  const leaveLabel = bubble?.kind === "stt" ? copy.stop : voiceCopy.leave;

  return createPortal(
    <>
      {bubble && drag ? (
        <div
          aria-hidden="true"
          data-qa="live-room-bubble-drop"
          className={`pointer-events-none fixed z-[139] flex items-center justify-center rounded-full border-2 text-white transition-transform duration-150 ${overDrop ? "scale-110 border-rose-300 bg-rose-600" : "border-white/70 bg-black/55"}`}
          style={{ width: BUBBLE_DROP_RADIUS * 2, height: BUBBLE_DROP_RADIUS * 2, left: dropPoint.x - BUBBLE_DROP_RADIUS, top: dropPoint.y - BUBBLE_DROP_RADIUS }}
        >
          <X size={30} strokeWidth={2.4} />
        </div>
      ) : null}
      {bubble ? (
        <div
          ref={boxRef}
          data-qa="live-room-bubble"
          data-live-room-kind={bubble.kind}
          data-live-room-folded={folded ? "1" : "0"}
          role="button"
          tabIndex={0}
          aria-label={bubble.title || voiceCopy.start}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={(event) => onPointerUp(event, bubble)}
          onPointerCancel={() => {
            pointerRef.current = null;
            setDrag(null);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === " ") openRoom(bubble);
          }}
          className={`fixed z-[140] touch-none select-none ${drag ? "" : "transition-[left,top,width] duration-200"} ${overDrop ? "opacity-70" : ""}`}
          style={{ left: position.x, top: position.y, width: folded ? BUBBLE_HANDLE_WIDTH : BOX.width, height: BOX.height }}
        >
          {/* At rest it can be caught up to the edge of the screen, and the thin handle a little beside it. */}
          {drag ? null : (
            <span
              aria-hidden="true"
              data-qa="live-room-bubble-reach"
              className="absolute"
              style={{
                top: folded ? -BUBBLE_HANDLE_REACH : 0,
                bottom: folded ? -BUBBLE_HANDLE_REACH : 0,
                [rest.side]: folded ? 0 : -BUBBLE_EDGE_GAP,
                [rest.side === "left" ? "right" : "left"]: folded ? -BUBBLE_HANDLE_REACH : 0,
              }}
            />
          )}
          <div className={`relative h-full w-full overflow-hidden bg-slate-950 text-white shadow-[0_10px_28px_rgba(15,23,42,0.35)] ${folded ? (rest.side === "left" ? "rounded-r-xl" : "rounded-l-xl") : "rounded-2xl"}`}>
          {folded ? (
            <span className="flex h-full w-full items-center justify-center" aria-hidden="true">
              <span className={`h-8 w-1 rounded-full ${speaking ? "bg-emerald-400" : "bg-white/60"}`} />
            </span>
          ) : (
            <>
              <div className="flex flex-col items-center px-2 pt-2.5" style={{ height: BOX.height - LEAVE_HEIGHT_PX }}>
                <span className="relative flex shrink-0">
                  {bubble.members.length > 1 ? (
                    <RoomMemberPhotoCluster members={bubble.members} size={PHOTO_PX} />
                  ) : (
                    <span
                      className={`flex h-[72px] w-[72px] shrink-0 items-center justify-center overflow-hidden rounded-full bg-white/15 text-white/80 ring-2 ${speaking ? "ring-emerald-400 shadow-[0_0_12px_rgba(52,211,153,0.9)]" : "ring-white/25"}`}
                      data-live-room-speaking={speaking ? "1" : "0"}
                    >
                      {bubble.members.length === 1 ? (
                        <RoomMemberFace member={bubble.members[0]} size={PHOTO_PX} iconSize={34} />
                      ) : bubble.face?.image ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={bubble.face.image} alt="" className="h-full w-full object-cover" draggable={false} />
                      ) : bubble.kind === "stt" ? (
                        <Mic size={30} strokeWidth={2.2} aria-hidden="true" />
                      ) : bubble.face ? (
                        <UserRound size={34} strokeWidth={2} aria-hidden="true" />
                      ) : (
                        <Phone size={28} strokeWidth={2.2} aria-hidden="true" />
                      )}
                    </span>
                  )}
                  {/* The photo says which room; the microphone says that it is listening. */}
                  {bubble.kind === "stt" && bubble.members.length > 0 ? (
                    <span
                      aria-hidden="true"
                      data-qa="live-room-bubble-mic"
                      className="absolute -bottom-0.5 -right-1 z-10 flex h-6 w-6 items-center justify-center rounded-full bg-rose-600 text-white ring-2 ring-slate-950"
                    >
                      <Mic size={13} strokeWidth={2.6} />
                    </span>
                  ) : null}
                </span>
                {/* One line under the photo, one small size: how many people, then the room's name. */}
                <span className="mt-2 flex w-full items-center justify-center gap-1 text-[11.5px] font-semibold leading-tight text-white/90" data-qa="live-room-bubble-line">
                  {bubble.kind === "voice" ? (
                    <span className="flex shrink-0 items-center gap-0.5" data-qa="live-room-bubble-count">
                      <UserRound size={11} strokeWidth={2.6} aria-hidden="true" />
                      <span className="tabular-nums">{Math.max(1, bubble.count)}</span>
                    </span>
                  ) : null}
                  <span className="min-w-0 truncate" data-qa="live-room-bubble-title">
                    {bubble.title || (bubble.kind === "stt" ? copy.sttLive : voiceCopy.start)}
                  </span>
                </span>
              </div>
              {/* The whole bottom edge leaves. */}
              <button
                type="button"
                data-qa="live-room-bubble-leave"
                onPointerDown={(event) => event.stopPropagation()}
                onClick={() => leave(bubble)}
                className="flex w-full items-center justify-center bg-rose-600 text-[13px] font-bold text-white active:bg-rose-700"
                style={{ height: LEAVE_HEIGHT_PX }}
              >
                {leaveLabel}
              </button>
            </>
          )}
          </div>
        </div>
      ) : null}
      {left ? (
        <div
          role="status"
          data-qa="live-room-bubble-left"
          className="fixed left-1/2 z-[141] flex -translate-x-1/2 items-center gap-3 rounded-full bg-slate-950 px-4 py-2.5 text-[13px] text-white shadow-lg"
          style={{ bottom: `calc(${BOTTOM_CLEAR_PX}px + env(safe-area-inset-bottom, 0px) + 8px)` }}
        >
          <span>{copy.leftNotice}</span>
          <button type="button" data-qa="live-room-bubble-undo" onClick={undoLeave} className="font-semibold text-amber-300">
            {copy.undo}
          </button>
        </div>
      ) : null}
    </>,
    document.body,
  );
}
