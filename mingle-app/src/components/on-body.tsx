"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";

const neverChanges = () => () => {};

/**
 * Draws its children on <body>, beside the chat rooms.
 *
 * A page is drawn inside the mobile canvas frame, and a phone narrower than
 * 400pt scales that frame. To the browser a scaled element is one flat layer:
 * a room lies on <body>, so it covered everything in the frame, whatever its
 * z-index. An incoming call, a profile opened from a link and the "turn on
 * notifications" sheet opened behind the room, and nobody saw them
 * (2026-12-24). What can come up over any screen goes in here.
 */
export default function OnBody({ children }: { children: ReactNode }) {
  const onClient = useSyncExternalStore(neverChanges, () => true, () => false);
  return onClient ? createPortal(children, document.body) : null;
}
