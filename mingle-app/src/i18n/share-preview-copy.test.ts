import { describe, expect, it } from "vitest";
import { PRIMARY_UI_LOCALES } from "@/i18n/mingle-locales";
import { resolveSharePreviewLocale, SHARE_PREVIEW_COPY } from "@/i18n/share-preview-copy";
import { shareLinkPreview, siteLinkPreviewMetadata } from "@/lib/share-og";

describe("share preview copy", () => {
  it("has every line in the 15 primary languages", () => {
    const keys = Object.keys(SHARE_PREVIEW_COPY.en).sort();
    for (const locale of PRIMARY_UI_LOCALES) {
      const copy = SHARE_PREVIEW_COPY[locale];
      expect(Object.keys(copy).sort(), locale).toEqual(keys);
      for (const value of Object.values(copy)) {
        const line = typeof value === "function" ? value("Mina") : value;
        expect(line, locale).toBeTruthy();
        if (typeof value === "function") expect(line, locale).toContain("Mina");
      }
    }
  });

  it("picks the route locale, then Accept-Language by quality, then English", () => {
    expect(resolveSharePreviewLocale({ routeLocale: "ja", acceptLanguage: "ko" })).toBe("ja");
    expect(resolveSharePreviewLocale({ acceptLanguage: "fr-CA,fr;q=0.9,en;q=0.8" })).toBe("fr");
    expect(resolveSharePreviewLocale({ acceptLanguage: "en;q=0.5, ko-KR;q=0.9" })).toBe("ko");
    expect(resolveSharePreviewLocale({ acceptLanguage: "zh-Hant-TW" })).toBe("zh-TW");
    expect(resolveSharePreviewLocale({ acceptLanguage: "xx-YY" })).toBe("en");
    expect(resolveSharePreviewLocale({})).toBe("en");
  });

  it("tags the preview with og:locale and a localized card alt", () => {
    const preview = shareLinkPreview("t", "d", "ar");
    expect(preview.openGraph).toMatchObject({ locale: "ar_AR" });
    expect(JSON.stringify(preview.openGraph)).toContain(SHARE_PREVIEW_COPY.ar.imageAlt);
    expect(siteLinkPreviewMetadata("ko").title).toBe(SHARE_PREVIEW_COPY.ko.siteTitle);
  });
});
