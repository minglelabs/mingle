"use client";

import type { FeedPostImageDto } from "@/lib/feed-post-dto";
import { generatePreviewText } from "@/lib/post-preview-text";
import { postForegroundTone } from "@/lib/post-backgrounds";
import FeedPostView from "@/components/feed/feed-post-view";
import { FeedAuthorRow, FeedCardAction, type FeedCardAuthor } from "@/components/feed/feed-card-parts";
import { foregroundTokens, imageAspectRatio } from "@/components/feed/feed-card-format";
import { useMemo, useState, type ReactNode } from "react";

/**
 * Non-interactive full-screen rendering of an unpublished post. It draws
 * through the same `FeedPostView` layout and the same author row and action
 * column (`feed-card-parts`) as a real feed card, so the compose preview
 * cannot drift from what actually gets published. What only exists once the
 * post is up is left out: the translation flags and the follow badge.
 */
export type FeedPostPreviewProps = {
  locale: string;
  text: string;
  backgroundKey: string;
  image: FeedPostImageDto | null;
  /** Every photo in order when there are several; the first is `image`. */
  images?: FeedPostImageDto[];
  /** The flag and the languages are drawn when given, as on the card. */
  author: { name: string | null; handle: string } & FeedCardAuthor;
  /** When the post went up (edit); absent: now, as a new post's card will say. */
  publishedAt?: string;
  /** Under the text, as on the card (the kind of post: a call post's title and button). */
  controlSlot?: ReactNode;
  /** Above the author row, as on the card (a call post's invitation). */
  headerSlot?: ReactNode;
};

/** Fills the box it is shown in (the compose screen's full-screen layer). */
const PREVIEW_CARD_HEIGHT = "100%";

export default function FeedPostPreview({ locale, text, backgroundKey, image, images, author, publishedAt, controlSlot, headerSlot }: FeedPostPreviewProps) {
  const preview = useMemo(() => generatePreviewText(text), [text]);
  const tone = postForegroundTone(backgroundKey, Boolean(image));
  const fg = foregroundTokens(tone);
  const displayName = author.name?.trim() || `@${author.handle}`;
  const [openedAt] = useState(() => new Date().toISOString());

  return (
    <FeedPostView
      cardHeight={PREVIEW_CARD_HEIGHT}
      backgroundKey={backgroundKey}
      imageUrl={image?.url ?? null}
      imageAspect={imageAspectRatio(image)}
      images={images && images.length > 1 ? images.map((photo) => ({ url: photo.url, aspect: imageAspectRatio(photo) })) : undefined}
      displayText={text}
      previewText={preview.text}
      expanded={false}
      ariaLabel={`${displayName}: ${preview.text}`}
      controlSlot={controlSlot}
      authorSlot={
        <>
          {headerSlot}
          <FeedAuthorRow
            author={author}
            displayName={displayName}
            publishedAt={publishedAt ?? openedAt}
            locale={locale}
            fg={fg}
            tone={tone}
            eagerImage
          />
        </>
      }
      actionSlot={
        <>
          <FeedCardAction kind="like" fg={fg} />
          <FeedCardAction kind="comment" fg={fg} />
          <FeedCardAction kind="more" fg={fg} />
        </>
      }
    />
  );
}
