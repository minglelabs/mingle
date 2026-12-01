import { describe, expect, it } from "vitest";
import { getLocaleDirection, isRtlLocale } from "@/i18n/text-direction";

describe("text direction", () => {
  it("is rtl for Arabic, Hebrew, Persian and Urdu", () => {
    for (const locale of ["ar", "he", "fa", "ur", "ar-EG"]) {
      expect(getLocaleDirection(locale)).toBe("rtl");
    }
  });

  it("is ltr for everything else", () => {
    for (const locale of ["ko", "en", "ja", "zh-TW", "hi", "th", "", null, undefined]) {
      expect(isRtlLocale(locale)).toBe(false);
    }
  });
});
