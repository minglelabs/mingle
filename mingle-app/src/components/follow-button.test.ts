import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import FollowButton from "./follow-button";
import { followCopy } from "@/i18n/follow-copy";

const draw = (props: object) => renderToStaticMarkup(createElement(FollowButton, { size: "profile", locale: "ko", following: false, onPress: () => {}, ...props }));

describe("follow button", () => {
  it("says what it does before, and the state with a check after", () => {
    expect(draw({})).toContain(">팔로우<");
    expect(draw({})).not.toContain("<svg");
    const after = draw({ following: true, followsYou: true });
    expect(after).toContain(">팔로우 중<");
    expect(after).toContain("lucide-check");
    expect(after).toContain('aria-pressed="true"');
    expect(draw({ followsYou: true })).toContain(">맞팔로우<");
  });

  it("speaks every language, with the two states told apart", () => {
    for (const locale of ["ko", "en", "ja", "zh-CN", "zh-TW", "fr", "de", "es", "pt", "it", "ru", "ar", "hi", "th", "vi"]) {
      const copy = followCopy(locale);
      expect(Object.values(copy).every(Boolean)).toBe(true);
      expect(new Set(Object.values(copy)).size).toBe(5);
    }
  });

  it("is the only place with these words: no screen writes its own", () => {
    const files = (readdirSync(join(process.cwd(), "src/components"), { recursive: true }) as string[]).filter((file) => file.endsWith(".tsx"));
    for (const file of files) expect([file, /connect\.follow(?:ing)?Action|\{[^}]*isFollowing \? [\w.]+\.following : /.test(readFileSync(join(process.cwd(), "src/components", file), "utf8"))]).toEqual([file, false]);
  });
});
