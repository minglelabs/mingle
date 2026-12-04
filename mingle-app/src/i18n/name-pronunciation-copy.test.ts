import { describe, expect, it } from "vitest";
import { PRIMARY_UI_LOCALES } from "@/i18n/mingle-locales";
import { NAME_PRONUNCIATION_COPY_LOCALES, resolveNamePronunciationLabel } from "@/i18n/name-pronunciation-copy";

describe("name pronunciation button label", () => {
  it("has a label in every primary UI locale", () => {
    expect([...NAME_PRONUNCIATION_COPY_LOCALES].sort()).toEqual([...PRIMARY_UI_LOCALES].sort());
    for (const locale of PRIMARY_UI_LOCALES) {
      expect(resolveNamePronunciationLabel(locale).trim(), locale).not.toBe("");
    }
  });

  it("resolves region tags and falls back to English", () => {
    expect(resolveNamePronunciationLabel("ko-KR")).toBe("발음");
    expect(resolveNamePronunciationLabel("ja")).toBe("発音");
    expect(resolveNamePronunciationLabel("xx")).toBe("Pronunciation");
  });
});
