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

  it("is what every follow button uses: smaller letters first, the check goes only if that is not enough", () => {
    const button = read("src/components/follow-button.tsx");
    expect(button.indexOf("if (fit() || !icon) return;")).toBeGreaterThan(-1);
    expect(button.indexOf("if (fit() || !icon) return;")).toBeLessThan(button.indexOf('icon.style.display = "none";'));
  });
});
