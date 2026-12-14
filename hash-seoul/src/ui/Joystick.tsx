// The walking stick in the bottom-left corner. It writes straight to the
// engine while the thumb moves (no React re-render per frame). Two quick taps
// on it hop, like the space bar on a keyboard (a phone has no space bar).

import { useEffect, useRef } from 'react';
import { session } from '../session.ts';

const REACH = 42; // px the knob travels from the center
/** A tap: let go this soon, having moved this little. A second tap this soon after the first one hops. */
const TAP_MS = 250;
const TAP_SLOP = 14;
const DOUBLE_TAP_MS = 320;

export function Joystick() {
  const baseRef = useRef<HTMLDivElement>(null);
  const knobRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const base = baseRef.current;
    const knob = knobRef.current;
    if (!base || !knob) return;
    let pointerId: number | null = null;
    let centerX = 0;
    let centerY = 0;
    let downAt = 0;
    let downX = 0;
    let downY = 0;
    let tapEnd = 0;

    const set = (x: number, y: number) => {
      knob.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      // Screen y grows downward; the engine's stick y is "forward".
      session.engine?.setStick(x / REACH, -y / REACH);
    };
    const move = (event: PointerEvent) => {
      if (event.pointerId !== pointerId) return;
      event.preventDefault();
      let dx = event.clientX - centerX;
      let dy = event.clientY - centerY;
      const length = Math.hypot(dx, dy);
      if (length > REACH) {
        dx = (dx / length) * REACH;
        dy = (dy / length) * REACH;
      }
      set(dx, dy);
    };
    // A new touch on the stick takes it over: if the last finger's lift never arrived (a system gesture, the app
    // going to the background, a web view eating the event), the stick would otherwise keep walking that way for good.
    const down = (event: PointerEvent) => {
      pointerId = event.pointerId;
      const now = performance.now();
      // The second of two quick taps: a hop (and the thumb may stay down and walk on).
      if (now - tapEnd < DOUBLE_TAP_MS) {
        tapEnd = 0;
        session.shortcut('jump');
      }
      downAt = now;
      downX = event.clientX;
      downY = event.clientY;
      try {
        base.setPointerCapture?.(event.pointerId);
      } catch {
        // a pointer the page no longer knows: the page-wide listeners below still see its lift
      }
      const bounds = base.getBoundingClientRect();
      centerX = bounds.left + bounds.width / 2;
      centerY = bounds.top + bounds.height / 2;
      base.classList.add('held');
      move(event);
    };
    // `lift`: the finger's own lift, which may make this a tap (any other release is not one).
    const release = (lift?: PointerEvent) => {
      if (pointerId === null) return;
      pointerId = null;
      const tap = lift?.type === 'pointerup' && performance.now() - downAt < TAP_MS && Math.hypot(lift.clientX - downX, lift.clientY - downY) < TAP_SLOP;
      tapEnd = tap && downAt > tapEnd ? performance.now() : 0;
      base.classList.remove('held');
      set(0, 0);
    };
    const letGo = () => release();
    const up = (event: PointerEvent) => {
      if (event.pointerId === pointerId) release(event);
    };
    // No finger left on the screen at all: nothing can be holding the stick.
    const touchEnd = (event: TouchEvent) => {
      if (event.touches.length === 0) release();
    };
    const hidden = () => {
      if (document.visibilityState === 'hidden') release();
    };
    base.addEventListener('pointerdown', down);
    base.addEventListener('pointermove', move);
    base.addEventListener('pointerup', up);
    base.addEventListener('pointercancel', up);
    base.addEventListener('lostpointercapture', up);
    // The lift may land elsewhere (the capture lost on the way): listened for on the whole page too.
    window.addEventListener('pointerup', up, true);
    window.addEventListener('pointercancel', up, true);
    document.addEventListener('touchend', touchEnd, { capture: true, passive: true });
    document.addEventListener('touchcancel', touchEnd, { capture: true, passive: true });
    window.addEventListener('blur', letGo);
    window.addEventListener('pagehide', letGo);
    document.addEventListener('visibilitychange', hidden);
    return () => {
      base.removeEventListener('pointerdown', down);
      base.removeEventListener('pointermove', move);
      base.removeEventListener('pointerup', up);
      base.removeEventListener('pointercancel', up);
      base.removeEventListener('lostpointercapture', up);
      window.removeEventListener('pointerup', up, true);
      window.removeEventListener('pointercancel', up, true);
      document.removeEventListener('touchend', touchEnd, { capture: true });
      document.removeEventListener('touchcancel', touchEnd, { capture: true });
      window.removeEventListener('blur', letGo);
      window.removeEventListener('pagehide', letGo);
      document.removeEventListener('visibilitychange', hidden);
      session.engine?.setStick(0, 0);
    };
  }, []);

  return (
    <div ref={baseRef} className="stick" data-testid="joystick" aria-hidden="true">
      <div ref={knobRef} className="stick-knob" />
    </div>
  );
}
