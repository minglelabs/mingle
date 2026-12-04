// The walking stick in the bottom-left corner. It writes straight to the
// engine while the thumb moves (no React re-render per frame).

import { useEffect, useRef } from 'react';
import { session } from '../session.ts';

const REACH = 42; // px the knob travels from the center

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
    const down = (event: PointerEvent) => {
      if (pointerId !== null) return;
      pointerId = event.pointerId;
      base.setPointerCapture?.(event.pointerId);
      const bounds = base.getBoundingClientRect();
      centerX = bounds.left + bounds.width / 2;
      centerY = bounds.top + bounds.height / 2;
      base.classList.add('held');
      move(event);
    };
    const up = (event: PointerEvent) => {
      if (event.pointerId !== pointerId) return;
      pointerId = null;
      base.classList.remove('held');
      set(0, 0);
    };
    base.addEventListener('pointerdown', down);
    base.addEventListener('pointermove', move);
    base.addEventListener('pointerup', up);
    base.addEventListener('pointercancel', up);
    return () => {
      base.removeEventListener('pointerdown', down);
      base.removeEventListener('pointermove', move);
      base.removeEventListener('pointerup', up);
      base.removeEventListener('pointercancel', up);
      session.engine?.setStick(0, 0);
    };
  }, []);

  return (
    <div ref={baseRef} className="stick" data-testid="joystick" aria-hidden="true">
      <div ref={knobRef} className="stick-knob" />
    </div>
  );
}
