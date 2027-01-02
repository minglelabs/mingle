"use client";

import { useLayoutEffect, useRef } from "react";
import { Check, Loader2 } from "lucide-react";
import { followCopy } from "@/i18n/follow-copy";
import { fitLabelFontPx } from "@/components/explore/fit-label";

const SIZES = {
  /** Beside other buttons of the same height on a profile. */
  profile: "h-10 flex-1 rounded-lg px-2 text-[14px]",
  /** At the end of a person's row. */
  row: "h-9 min-w-[5.25rem] max-w-[10rem] shrink-0 rounded-lg px-3 text-[13px]",
  /** On a card of the home grid, half a card wide. */
  card: "h-9 flex-1 rounded-full px-2 text-[13px]",
} as const;

/**
 * The follow button of every screen, as on Instagram (owner, 2027-01-02): dark
 * and full while there is something to do, light grey with a check once
 * followed. "맞팔로우" for somebody who follows the reader.
 */
export default function FollowButton({
  following,
  followsYou = false,
  locale,
  size,
  name,
  pending = false,
  disabled = false,
  onPress,
  dataQa = "follow-button",
  className = "",
}: {
  following: boolean;
  followsYou?: boolean;
  locale: string;
  size: keyof typeof SIZES;
  /** Read out with the label, where the row's name is not part of the button. */
  name?: string;
  pending?: boolean;
  disabled?: boolean;
  onPress: () => void;
  dataQa?: string;
  className?: string;
}) {
  const copy = followCopy(locale);
  const text = following ? copy.following : followsYou ? copy.followBack : copy.follow;
  const iconRef = useRef<SVGSVGElement | null>(null);
  const labelRef = useRef<HTMLSpanElement | null>(null);
  // On one line and whole in every language: smaller letters first, without the check only if that is not enough.
  useLayoutEffect(() => {
    const label = labelRef.current;
    if (!label) return;
    const icon = iconRef.current;
    label.style.fontSize = "";
    if (icon) icon.style.display = "";
    const fit = () => {
      if (label.scrollWidth <= label.clientWidth) return true;
      const fontPx = Number.parseFloat(window.getComputedStyle(label).fontSize);
      label.style.fontSize = `${fitLabelFontPx({ fontPx, boxWidth: label.clientWidth, textWidth: label.scrollWidth })}px`;
      return label.scrollWidth <= label.clientWidth;
    };
    if (fit() || !icon) return;
    icon.style.display = "none";
    label.style.fontSize = "";
    fit();
  }, [text, pending]);

  return (
    <button
      type="button"
      data-qa={dataQa}
      data-following={following ? "true" : "false"}
      onClick={onPress}
      disabled={disabled || pending}
      aria-pressed={following}
      aria-busy={pending}
      aria-label={name ? `${name} ${text}` : undefined}
      className={`relative flex min-w-0 items-center justify-center font-bold transition active:scale-[0.97] disabled:opacity-60 ${SIZES[size]} ${
        following ? "bg-gray-100 text-slate-700 active:bg-gray-200" : "bg-slate-900 text-white active:bg-slate-700"
      } ${className}`}
    >
      <span className={`flex min-w-0 max-w-full items-center justify-center gap-1 ${pending ? "opacity-0" : ""}`}>
        {following ? <Check ref={iconRef} size={15} strokeWidth={3} className="shrink-0" aria-hidden="true" /> : null}
        <span ref={labelRef} className="truncate" data-qa="follow-button-label">{text}</span>
      </span>
      {pending ? <Loader2 size={15} className="absolute animate-spin" aria-hidden="true" /> : null}
    </button>
  );
}
