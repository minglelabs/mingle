import { describe, expect, it } from "vitest";
import { dropHalfCharacters } from "@/lib/half-characters";

describe("dropHalfCharacters", () => {
  it("drops what a cut left of an emoji, at either end", () => {
    expect(dropHalfCharacters("thanks 🥰".slice(0, -1))).toBe("thanks ");
    expect(dropHalfCharacters("🥰 thanks".slice(1))).toBe(" thanks");
  });

  it("leaves whole text alone", () => {
    for (const text of ["", "안녕 👋🏽", "👩‍👩‍👧 family", "🇰🇷🇯🇵", "𠮷野家", "مرحبا"]) {
      expect(dropHalfCharacters(text)).toBe(text);
    }
  });
});
