"use client";

import { Clock, Phone } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { shouldBlockBodyTouchMove } from "@/lib/feed-gesture";
import FlagEmoji from "@/components/flag-emoji";
import PostCallButton from "@/components/feed/post-call-button";
import { resolvePostCategoryCopy } from "@/i18n/post-category-copy";
import { resolvePostIntroExtrasCopy } from "@/i18n/post-intro-extras-copy";
import type { AppLocale } from "@/i18n";
import { formatProfileAge } from "@/i18n/profile-age-copy";
import { countryFlagEmoji, getCountryDisplayName } from "@/lib/nationality";
import { postMinutesLeft, type PostCategory, type PostIntro } from "@/lib/post-category";

const PILL = "inline-flex h-6 shrink-0 items-center gap-1 rounded-full bg-white/90 px-2 text-[12px] font-semibold leading-none text-slate-800 shadow-[0_1px_4px_rgba(15,23,42,0.16)]";

/**
 * What kind of post a card is (owner, 2026-11-25): an hour post shows how long
 * it still has; a self-introduction shows the author's country, age, height
 * and hobbies; a call post shows how long it still takes calls, with the
 * call button for everyone but its author. An ordinary post shows nothing.
 * White pills, so they read on any background or photo.
 */
export default function PostCategoryStrip({
  category,
  expiresAt,
  intro,
  locale,
  postId,
  ownPost,
  demo = false,
  withButton = true,
}: {
  category?: Exclude<PostCategory, "free">;
  expiresAt?: string | null;
  intro?: PostIntro | null;
  locale: string;
  /** For a call post: which post to call, and whether the viewer wrote it (no button then). */
  postId?: string;
  ownPost?: boolean;
  /** The compose preview: the call button as viewers see it, doing nothing. */
  demo?: boolean;
  /** False where the invitation above the author row is the call button. */
  withButton?: boolean;
}) {
  const copy = useMemo(() => resolvePostCategoryCopy(locale), [locale]);
  const extrasCopy = useMemo(() => resolvePostIntroExtrasCopy(locale), [locale]);
  // The minutes run down while the card is on screen.
  const [now, setNow] = useState(() => Date.now());
  const isCall = category === "call" && Boolean(expiresAt);
  const isHour = (category === "hour" || isCall) && Boolean(expiresAt);
  useEffect(() => {
    if (!isHour) return;
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, [isHour]);

  if (isCall) {
    const minutes = postMinutesLeft(expiresAt, now);
    return (
      <div className="mt-1 flex flex-wrap items-center gap-1.5" data-qa="post-category-strip" data-post-category="call">
        <span className={`${PILL} text-emerald-700`}>
          <Phone size={12} strokeWidth={2.6} aria-hidden="true" />
          {copy.categories.call}
          <span className="font-medium text-slate-500">· {copy.minutesLeft.replace("{n}", String(minutes ?? 1))}</span>
        </span>
        {/* The call itself is the invitation above the author row (PostCallInvite); this button only where there is none. */}
        {withButton ? (demo ? <PostCallButton postId="" locale={locale} demo /> : postId && !ownPost ? <PostCallButton postId={postId} locale={locale} /> : null) : null}
      </div>
    );
  }
  if (isHour) {
    const minutes = postMinutesLeft(expiresAt, now);
    return (
      <div className="mt-1 flex" data-qa="post-category-strip" data-post-category="hour">
        <span className={`${PILL} text-rose-600`}>
          <Clock size={12} strokeWidth={2.6} aria-hidden="true" />
          {copy.minutesLeft.replace("{n}", String(minutes ?? 1))}
        </span>
      </div>
    );
  }
  if (category === "intro" && intro) {
    // One row per part, label then values (owner, 2026-12-03: a run of hashtags was hard to read).
    const rows = [
      { key: "hobbies", icon: "🎯", label: copy.hobbiesLabel, values: intro.hobbies.map((hobby) => copy.hobbies[hobby]) },
      { key: "job", icon: "💼", label: extrasCopy.labels.job, values: intro.job ? [extrasCopy.jobs[intro.job]] : [] },
      { key: "personality", icon: "🙂", label: extrasCopy.labels.personality, values: (intro.personality ?? []).map((entry) => extrasCopy.personality[entry]) },
      { key: "foods", icon: "🍽", label: extrasCopy.labels.foods, values: (intro.foods ?? []).map((entry) => extrasCopy.foods[entry]) },
      { key: "animals", icon: "🐾", label: extrasCopy.labels.animals, values: (intro.animals ?? []).map((entry) => extrasCopy.animals[entry]) },
      { key: "drink", icon: "🍷", label: extrasCopy.labels.drink, values: intro.drink ? [extrasCopy.drinks[intro.drink]] : [] },
      { key: "interests", icon: "✨", label: extrasCopy.labels.interests, values: (intro.interests ?? []).map((entry) => extrasCopy.interests[entry]) },
    ].filter((row) => row.values.length > 0);
    return (
      <div className="mt-1 flex flex-col gap-1.5" data-qa="post-category-strip" data-post-category="intro">
        <div className="flex flex-wrap gap-1">
          <span className={PILL.replace("bg-white/90", "bg-amber-400").replace("text-slate-800", "text-white")}>{copy.categories.intro}</span>
          {intro.country ? (
            <span className={PILL}>
              <FlagEmoji emoji={countryFlagEmoji(intro.country)} className="text-[12px] leading-none" />
              {getCountryDisplayName(intro.country, locale as AppLocale)}
            </span>
          ) : null}
          {typeof intro.age === "number" ? <span className={PILL}>{formatProfileAge(intro.age, locale as AppLocale)}</span> : null}
          {typeof intro.heightCm === "number" ? <span className={`${PILL} tabular-nums`}>{intro.heightCm}cm</span> : null}
        </div>
        {rows.length > 0 ? <IntroRows rows={rows} /> : null}
      </div>
    );
  }
  return null;
}

/**
 * The self-introduction as a short list, one part per row. Taller than the box:
 * it scrolls on its own, and a swipe inside it never pages the feed until it
 * has reached its end (the same guard as an expanded post body).
 */
function IntroRows({ rows }: { rows: { key: string; icon: string; label: string; values: string[] }[] }) {
  const boxRef = useRef<HTMLDListElement | null>(null);
  const [scrolls, setScrolls] = useState(false);
  useLayoutEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const measure = () => setScrolls(el.scrollHeight > el.clientHeight + 1);
    measure();
    if (typeof ResizeObserver !== "function") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [rows]);
  useEffect(() => {
    const el = boxRef.current;
    if (!el || !scrolls) return;
    let lastY: number | null = null;
    const onStart = (event: TouchEvent) => { lastY = event.touches[0]?.clientY ?? null; };
    const onMove = (event: TouchEvent) => {
      const touch = event.touches[0];
      if (!touch) return;
      const prevY = lastY ?? touch.clientY;
      lastY = touch.clientY;
      if (shouldBlockBodyTouchMove(prevY, touch.clientY, el) && event.cancelable) event.preventDefault();
    };
    const onEnd = () => { lastY = null; };
    el.addEventListener("touchstart", onStart, { passive: true });
    el.addEventListener("touchmove", onMove, { passive: false });
    el.addEventListener("touchend", onEnd, { passive: true });
    el.addEventListener("touchcancel", onEnd, { passive: true });
    return () => {
      el.removeEventListener("touchstart", onStart);
      el.removeEventListener("touchmove", onMove);
      el.removeEventListener("touchend", onEnd);
      el.removeEventListener("touchcancel", onEnd);
    };
  }, [scrolls]);
  return (
    <dl
      ref={boxRef}
      data-qa="post-intro-rows"
      className={`max-h-[152px] rounded-2xl bg-white/90 px-3 py-1.5 text-[13px] leading-snug text-slate-800 shadow-[0_1px_4px_rgba(15,23,42,0.16)] ${scrolls ? "overflow-y-auto" : "overflow-hidden"}`}
      style={scrolls ? { overscrollBehavior: "contain", touchAction: "pan-y", WebkitOverflowScrolling: "touch" } : undefined}
    >
      {rows.map((row) => (
        <div key={row.key} data-qa={`post-intro-${row.key}`} className="flex gap-2 border-b border-slate-200/70 py-1.5 last:border-b-0">
          <dt className="w-[5.5rem] shrink-0 font-semibold text-slate-500">
            <span aria-hidden="true">{row.icon} </span>{row.label}
          </dt>
          <dd className="min-w-0 flex-1 break-words font-medium">{row.values.join(" · ")}</dd>
        </div>
      ))}
    </dl>
  );
}
