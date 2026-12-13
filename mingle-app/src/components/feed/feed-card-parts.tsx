"use client";

import AccountBadge from "@/components/posts/account-badge";
import { CompactLanguageLevels } from "@/components/profile-language-levels";
import ProfileNationalityBadge from "@/components/profile-nationality-badge";
import { formatPostTime, type ForegroundTokens } from "@/components/feed/feed-card-format";
import type { AccountBadgeKind } from "@/lib/account-badge";
import { sanitizeInterestLanguages } from "@/lib/interest-languages";
import { resolveNationalityCountry } from "@/lib/nationality";
import type { PostForegroundTone } from "@/lib/post-backgrounds";
import { Heart, MessageCircle, MoreHorizontal } from "lucide-react";
import type { ButtonHTMLAttributes, ReactNode } from "react";

/**
 * The parts of a feed card that the compose preview draws too (QA 12-12: the
 * preview had its own author row, with no flag, languages, time or actions).
 * The card passes `button` and gets controls; the preview passes none and gets
 * the same boxes as a picture, so the two cannot drift apart.
 */

export type FeedCardAuthor = {
  imageUrl: string | null;
  /** 국적 (ISO 3166-1 alpha-2), the flag on the photo. */
  nationality?: string | null;
  languages?: { primary: string[]; interest: Array<{ code: string; level: number }> };
};

// Feed-sized account badge: the shared chip is tuned for dense lists.
const FEED_BADGE_CLASS = "!px-2 !py-1 !text-[13px] [&>svg]:!h-3.5 [&>svg]:!w-3.5";

/**
 * The author row above a post's text: photo with the nationality flag, name
 * (with the official chip), languages, and when the post went up. `children`
 * are laid over the row (the card's follow badge).
 */
export function FeedAuthorRow({
  author,
  displayName,
  publishedAt,
  locale,
  fg,
  tone,
  badge = null,
  eagerImage = false,
  button,
  children,
}: {
  author: FeedCardAuthor;
  displayName: string;
  /** ISO 8601. */
  publishedAt: string;
  locale: string;
  fg: ForegroundTokens;
  tone: PostForegroundTone;
  badge?: AccountBadgeKind | null;
  eagerImage?: boolean;
  /** The card: the identity opens the author's profile. */
  button?: { onClick: () => void; "aria-label": string };
  children?: ReactNode;
}) {
  const identity = (
    <>
      {/* The author's languages as flags at the bottom-left, as on profiles. */}
      <span className="relative shrink-0">
        {author.imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={author.imageUrl}
            alt=""
            className="h-12 w-12 shrink-0 rounded-full object-cover"
            draggable={false}
            loading={eagerImage ? "eager" : "lazy"}
            decoding="async"
          />
        ) : (
          <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-lg font-bold ${fg.chipClass}`}>
            {displayName.charAt(0).toUpperCase()}
          </span>
        )}
        <ProfileNationalityBadge
          country={resolveNationalityCountry(author.nationality, author.languages?.primary)}
          size={48}
          badgeSize={20}
        />
      </span>
      <span className="flex min-w-0 flex-col items-start gap-1">
        <span className="flex min-w-0 items-center gap-2">
          <span className={`max-w-[10rem] truncate text-[17px] font-bold ${fg.textClass}`}>
            {displayName}
          </span>
          {/* The official chip is plain content of the profile button (a tap on
              it opens the profile, as before). */}
          {badge === "official" ? (
            <AccountBadge kind={badge} locale={locale} tone={tone} className={FEED_BADGE_CLASS} />
          ) : null}
        </span>
        {author.languages ? (
          <CompactLanguageLevels
            primaryLanguages={author.languages.primary}
            interestLanguages={sanitizeInterestLanguages(author.languages.interest)}
            locale={locale}
            textClass={fg.textClass}
            mutedClass={fg.mutedTextClass}
          />
        ) : null}
      </span>
    </>
  );
  return (
    <div className="relative mb-3 flex items-center gap-3">
      {button ? (
        <button
          type="button"
          data-feed-action
          onClick={button.onClick}
          className="flex min-w-0 items-center gap-3 rounded-full transition active:opacity-70"
          aria-label={button["aria-label"]}
        >
          {identity}
        </button>
      ) : (
        <span className="flex min-w-0 items-center gap-3">{identity}</span>
      )}

      <time className={`shrink-0 text-sm font-medium ${fg.mutedTextClass}`} dateTime={publishedAt}>
        {formatPostTime(publishedAt, locale)}
      </time>

      {children}
    </div>
  );
}

type FeedCardActionKind = "like" | "comment" | "more";

/**
 * One action of the card's right-hand column: its 44px target and, for like
 * and comment, the count line always reserved under it (so a first like never
 * moves anything).
 */
export function FeedCardAction({
  kind,
  fg,
  liked = false,
  count = 0,
  button,
}: {
  kind: FeedCardActionKind;
  fg: ForegroundTokens;
  liked?: boolean;
  count?: number;
  /** The card's own button attributes (handler, state, name). */
  button?: ButtonHTMLAttributes<HTMLButtonElement>;
}) {
  const iconStyle = fg.iconFilter ? { filter: fg.iconFilter } : undefined;
  const glyph =
    kind === "like" ? (
      <Heart
        size={34}
        fill={liked ? "#ef4444" : "none"}
        stroke={liked ? "#ef4444" : fg.iconColor}
        strokeWidth={1.8}
        style={iconStyle}
        aria-hidden="true"
      />
    ) : kind === "comment" ? (
      <MessageCircle size={34} stroke={fg.iconColor} strokeWidth={1.8} style={iconStyle} aria-hidden="true" />
    ) : (
      <MoreHorizontal size={34} stroke={fg.iconColor} strokeWidth={1.8} style={iconStyle} aria-hidden="true" />
    );
  const boxClass = kind === "more" ? "flex min-h-11 min-w-11 items-center justify-center" : "flex h-11 min-w-11 items-center justify-center";
  const target = button ? (
    <button
      type="button"
      data-feed-action
      {...button}
      className={`${boxClass} transition active:scale-95${kind === "more" ? "" : " disabled:opacity-40"}`}
    >
      {glyph}
    </button>
  ) : (
    <span className={boxClass}>{glyph}</span>
  );
  if (kind === "more") return target;
  return (
    <div className="flex flex-col items-center">
      {target}
      {/* Count sits under the button in its own always-reserved line, so it
          never overlaps the icon and a first like never moves anything. */}
      <span className={`h-5 text-sm font-semibold leading-5 tabular-nums ${fg.textClass}`} aria-hidden="true">
        {count > 0 ? count : ""}
      </span>
    </div>
  );
}
