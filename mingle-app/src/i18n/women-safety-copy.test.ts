import { describe, expect, it } from "vitest";
import { PRIMARY_UI_LOCALES } from "@/i18n/mingle-locales";
import { resolveWomenSafetyCopy } from "./women-safety-copy";

describe("what HashChat does for women (onboarding)", () => {
  it("is said in all 15 app languages", () => {
    expect(PRIMARY_UI_LOCALES).toHaveLength(15);
    const titles = new Set<string>();
    for (const locale of PRIMARY_UI_LOCALES) {
      const { title, points, blockMaleDms, blockMaleDmsHint } = resolveWomenSafetyCopy(locale);
      expect(points, locale).toHaveLength(3);
      for (const text of [title, ...points, blockMaleDms, blockMaleDmsHint]) expect(text.trim(), locale).not.toBe("");
      titles.add(title);
    }
    expect(titles.size).toBe(15);
  });

  // The limit is gone (owner, 2026-12-30), so nobody is promised it any more.
  it("does not promise a limit on how many people a man writes to in a day", () => {
    for (const locale of PRIMARY_UI_LOCALES) {
      expect(resolveWomenSafetyCopy(locale).points.join(" "), locale).not.toMatch(/\d/);
    }
    expect(resolveWomenSafetyCopy("ko").points).toEqual([
      "남성은 얼굴이 보이는 프로필 사진이 있어야 먼저 말을 걸 수 있어요",
      "여성만 들어올 수 있는 방을 만들 수 있어요",
      "신고는 한 번에, 비매너·사기 계정은 영구 퇴출해요",
    ]);
  });
});
