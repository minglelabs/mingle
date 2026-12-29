import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { getLocaleDirection, isRtlLocale, switchKnobTransform } from "@/i18n/text-direction";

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

  it("moves the knob of a switch away from the side it rests on", () => {
    expect(switchKnobTransform(true, "en")).toBe("translateX(20px)");
    // It rests at the right end here: +20px put it outside the switch (2026-12-29).
    expect(switchKnobTransform(true, "ar")).toBe("translateX(-20px)");
    for (const locale of ["en", "ar"]) expect(switchKnobTransform(false, locale)).toBe("translateX(0px)");
  });

  it("no switch in a room or on My page moves its knob one way for every language", () => {
    const read = (file: string) => readFileSync(join(process.cwd(), "src/components", file), "utf8");
    expect(read("LivePhoneDemo/LivePhoneDemo.tsx")).not.toMatch(/\? 'translateX\(\d+px\)'/);
    for (const [knob] of read("my-page.tsx").matchAll(/"translate-x-\d+[^"]*"/g)) expect(knob).toContain("rtl:-translate-x-");
  });
});
