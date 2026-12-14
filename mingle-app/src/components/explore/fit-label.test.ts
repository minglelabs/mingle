import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FOLLOW_LABEL_MIN_FONT_PX, fitLabelFontPx } from "@/components/explore/fit-label";

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

describe("a card's follow label that is wider than its button", () => {
  it("leaves a label that fits as it is", () => {
    expect(fitLabelFontPx({ fontPx: 13, boxWidth: 88, textWidth: 42 })).toBe(13);
    expect(fitLabelFontPx({ fontPx: 13, boxWidth: 88, textWidth: 88 })).toBe(13);
  });

  it("draws a wider one just small enough to show whole", () => {
    // Russian "Вы подписаны" on an iPhone: about 100 px of text for 88 px of button.
    const fitted = fitLabelFontPx({ fontPx: 13, boxWidth: 88, textWidth: 100 });
    expect(fitted).toBeLessThan(13);
    expect(fitted).toBeGreaterThanOrEqual(FOLLOW_LABEL_MIN_FONT_PX);
    expect((100 * fitted) / 13).toBeLessThanOrEqual(88);
  });

  it("never goes below the smallest readable size", () => {
    expect(fitLabelFontPx({ fontPx: 13, boxWidth: 40, textWidth: 200 })).toBe(FOLLOW_LABEL_MIN_FONT_PX);
    expect(fitLabelFontPx({ fontPx: 13, boxWidth: 0, textWidth: 200, minPx: 10 })).toBe(10);
  });

  it("keeps the size it was given when there is nothing to measure", () => {
    expect(fitLabelFontPx({ fontPx: Number.NaN, boxWidth: 88, textWidth: 100 })).toBeNaN();
    expect(fitLabelFontPx({ fontPx: 13, boxWidth: 0, textWidth: 0 })).toBe(13);
  });

  it("is what the people cards use: the icon goes first, then the size (QA 12-12, ru)", () => {
    const page = read("src/components/explore/explore-people-page.tsx");
    expect(page).toContain("<FollowButtonLabel following={person.isFollowing === true} text={person.isFollowing ? labels.following : labels.follow} />");
    const label = page.slice(page.indexOf("function FollowButtonLabel("), page.indexOf("function PersonCard("));
    // Measured as it is, measured again without the icon, and only then made smaller.
    expect(label.split("if (label.scrollWidth <= label.clientWidth) return;")).toHaveLength(3);
    expect(label.indexOf('icon.style.display = "none";')).toBeGreaterThan(-1);
    expect(label.indexOf('icon.style.display = "none";')).toBeLessThan(label.indexOf("fitLabelFontPx({"));
    expect(label).toContain('data-qa="home-card-follow-label"');
  });
});
