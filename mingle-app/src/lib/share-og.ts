import type { Metadata } from "next";
import type { PrimaryUiLocale } from "@/i18n/mingle-locales";
import { SHARE_PREVIEW_COPY, SHARE_PREVIEW_OG_LOCALE } from "@/i18n/share-preview-copy";

// Link previews (KakaoTalk, LINE, iMessage, Slack, AI assistants) for every page this
// server answers: the app root, shared profiles (/p/), shared conversations (/s/) and
// invite tickets (/i/). Previews are cached by image URL, and /og-image.png showed the
// Mingle card before the rename, so the HashChat card lives at its own URL.
// The words are in the page's language (src/i18n/share-preview-copy.ts).
export const HASHCHAT_OG_IMAGE = {
  // v=20261121: the card's line is now the brand line (it was the old "translated for you" feed line).
  url: "/og-hashchat.png?v=20261121",
  width: 1200,
  height: 630,
  alt: SHARE_PREVIEW_COPY.en.imageAlt,
};

export const HASHCHAT_OG_TITLE = SHARE_PREVIEW_COPY.en.siteTitle;
export const HASHCHAT_OG_DESCRIPTION = SHARE_PREVIEW_COPY.en.siteDescription;

/** openGraph + twitter for one page, always with the HashChat card. */
export function shareLinkPreview(
  title: string,
  description: string,
  locale: PrimaryUiLocale = "en",
): Pick<Metadata, "openGraph" | "twitter"> {
  const image = { ...HASHCHAT_OG_IMAGE, alt: SHARE_PREVIEW_COPY[locale].imageAlt };
  return {
    openGraph: {
      title,
      description,
      images: [image],
      type: "website",
      siteName: "HashChat",
      locale: SHARE_PREVIEW_OG_LOCALE[locale],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [HASHCHAT_OG_IMAGE.url],
    },
  };
}

/** The app root's title, description and preview, in `locale`. */
export function siteLinkPreviewMetadata(locale: PrimaryUiLocale): Pick<Metadata, "title" | "description" | "openGraph" | "twitter"> {
  const copy = SHARE_PREVIEW_COPY[locale];
  return {
    title: copy.siteTitle,
    description: copy.siteDescription,
    ...shareLinkPreview(copy.siteTitle, copy.siteDescription, locale),
  };
}
