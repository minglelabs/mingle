import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { feedCopy } from "@/i18n/feed-copy";
import type { FeedPostDto } from "@/lib/feed-post-dto";
import FeedPostCard from "./feed-post-card";
import FeedPostPreview from "./feed-post-preview";

const noop = () => {};
const PUBLISHED_AT = "2026-09-30T00:00:00.000Z";
const author = {
  id: "viewer",
  handle: "mina",
  name: "Mina",
  imageUrl: "/mina.jpg",
  nationality: "KR",
  languages: { primary: ["ko"], interest: [{ code: "en", level: 3 }] },
};

function renderCard(): string {
  const post: FeedPostDto = {
    id: "p1",
    author,
    sourceText: "Hello there",
    sourceLanguage: "en",
    bodyVersion: 1,
    displayText: null,
    displayLanguage: null,
    translationState: "same_language",
    backgroundKey: "warm-cream",
    image: null,
    likeCount: 0,
    commentCount: 0,
    likedByMe: false,
    followingAuthor: null,
    isMine: true,
    publishedAt: PUBLISHED_AT,
    visibility: "public",
    deletedAt: null,
  };
  return renderToStaticMarkup(
    createElement(FeedPostCard, {
      post,
      cardHeight: "640px",
      locale: "en",
      copy: feedCopy("en"),
      viewerId: "viewer",
      viewerLanguage: "en",
      reducedMotion: true,
      eagerImage: true,
      onRequireLogin: noop,
      onOpenComments: noop,
      onOpenActions: noop,
      onOpenAuthor: noop,
      onOpenImage: noop,
      onLikeChange: noop,
      onFollowed: noop,
      onToast: noop,
      onGoNext: noop,
      onGoPrevious: noop,
    }),
  );
}

function renderPreview(): string {
  return renderToStaticMarkup(
    createElement(FeedPostPreview, {
      locale: "en",
      text: "Hello there",
      backgroundKey: "warm-cream",
      image: null,
      author,
      publishedAt: PUBLISHED_AT,
    }),
  );
}

/** The element that starts at `open` (its tag is `tag`), with everything inside it. */
function element(html: string, open: string, tag: string): string {
  const start = html.indexOf(open);
  if (start < 0) return "";
  let depth = 0;
  const pattern = new RegExp(`<(/?)${tag}\\b`, "g");
  pattern.lastIndex = start;
  for (let match = pattern.exec(html); match; match = pattern.exec(html)) {
    depth += match[1] ? -1 : 1;
    if (depth === 0) return html.slice(start, html.indexOf(">", match.index) + 1);
  }
  return "";
}

/** What a tag holds, without the tag itself. */
const inner = (markup: string) => markup.slice(markup.indexOf(">") + 1, markup.lastIndexOf("<"));

describe("compose preview and the feed card (QA 12-12)", () => {
  const card = renderCard();
  const preview = renderPreview();

  it("draws the author as the card does: photo, flag, name, languages", () => {
    const cardIdentity = inner(element(card, '<button type="button" data-feed-action="true" class="flex min-w-0 items-center gap-3', "button"));
    const previewIdentity = inner(element(preview, '<span class="flex min-w-0 items-center gap-3">', "span"));
    expect(cardIdentity).toContain("/mina.jpg");
    expect(cardIdentity).toContain("Mina");
    expect(cardIdentity).toContain('role="img"');
    expect(previewIdentity).toBe(cardIdentity);
  });

  it("says when, in the card's own words", () => {
    const cardTime = element(card, "<time", "time");
    expect(cardTime).toContain(PUBLISHED_AT);
    expect(element(preview, "<time", "time")).toBe(cardTime);
  });

  it("shows like, comment and more where the card has them, as a picture", () => {
    for (const glyph of ["lucide-heart", "lucide-message-circle", "lucide-ellipsis"]) {
      expect(card, glyph).toContain(glyph);
      expect(preview, glyph).toContain(glyph);
    }
    // Nothing to press before the post is up.
    expect(preview).not.toContain("data-feed-action");
  });

  it("both draw through the shared parts, and the preview fills its layer", () => {
    const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");
    for (const path of ["src/components/feed/feed-post-card.tsx", "src/components/feed/feed-post-preview.tsx"]) {
      expect(read(path), path).toContain("<FeedAuthorRow");
      expect(read(path), path).toContain("<FeedCardAction");
    }
    expect(read("src/components/feed/feed-post-preview.tsx")).toContain('const PREVIEW_CARD_HEIGHT = "100%"');
    expect(read("src/components/compose/compose-screen.tsx")).toContain("nationality: callFacts?.nationality ?? null,");
    expect(read("src/components/compose/edit-post-screen.tsx")).toContain("nationality: post.author.nationality,");
  });
});
