"use client";

import { useEffect } from "react";

/**
 * Holds the page at the top while a full-screen layer with a text field is open.
 *
 * iOS pans the whole page up to show a focused field, which put the layer's
 * back and close buttons under the status bar (QA 12-12, iPhone: scrollY 36 on
 * the self-introduction step). The app's screens end above the keyboard by
 * themselves (`keyboard-safe`) and the app never scrolls the page, so while
 * `active` the page is put back at 0 whenever anything moves it.
 */
export function usePageTopPin(active: boolean): void {
  useEffect(() => {
    if (!active) return;
    const pinPage = () => {
      if (window.scrollY !== 0 || window.scrollX !== 0) window.scrollTo(0, 0);
      if (document.documentElement.scrollTop !== 0) document.documentElement.scrollTop = 0;
      if (document.body.scrollTop !== 0) document.body.scrollTop = 0;
    };
    const timers = new Set<number>();
    const pinSoon = () => {
      pinPage();
      // The pan comes a little after the focus, with the keyboard.
      for (const delay of [60, 320]) {
        const timer = window.setTimeout(() => {
          timers.delete(timer);
          pinPage();
        }, delay);
        timers.add(timer);
      }
    };
    const viewport = window.visualViewport;
    pinPage();
    window.addEventListener("scroll", pinPage, { passive: true });
    document.addEventListener("focusin", pinSoon);
    viewport?.addEventListener("resize", pinPage);
    viewport?.addEventListener("scroll", pinPage);
    return () => {
      timers.forEach((timer) => window.clearTimeout(timer));
      window.removeEventListener("scroll", pinPage);
      document.removeEventListener("focusin", pinSoon);
      viewport?.removeEventListener("resize", pinPage);
      viewport?.removeEventListener("scroll", pinPage);
    };
  }, [active]);
}
