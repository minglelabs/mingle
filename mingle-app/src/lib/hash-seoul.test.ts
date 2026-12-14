import { describe, expect, it } from "vitest";
import { voiceRoomsCopy } from "@/i18n/voice-rooms-copy";
import { HASH_SEOUL_ORIGIN, buildHashSeoulEmbedUrl, readHashSeoulMessage } from "@/lib/hash-seoul";

describe("Hash Seoul in the voice tab", () => {
  it("opens the page embedded, with the ticket in the hash", () => {
    expect(buildHashSeoulEmbedUrl("a.b+c/=", "https://seoul.example")).toBe("https://seoul.example/?embed=1#ticket=a.b%2Bc%2F%3D");
  });

  it("believes only the page's own messages, from its own origin", () => {
    expect(readHashSeoulMessage(HASH_SEOUL_ORIGIN, { source: "hash-seoul", type: "close" })).toBe("close");
    expect(readHashSeoulMessage(HASH_SEOUL_ORIGIN, { source: "hash-seoul", type: "ready" })).toBe("ready");
    expect(readHashSeoulMessage(HASH_SEOUL_ORIGIN, { source: "hash-seoul", type: "need_login" })).toBe("need_login");
    expect(readHashSeoulMessage("https://evil.example", { source: "hash-seoul", type: "close" })).toBeNull();
    expect(readHashSeoulMessage(HASH_SEOUL_ORIGIN, { source: "other", type: "close" })).toBeNull();
    expect(readHashSeoulMessage(HASH_SEOUL_ORIGIN, { source: "hash-seoul", type: "navigate" })).toBeNull();
    expect(readHashSeoulMessage(HASH_SEOUL_ORIGIN, "close")).toBeNull();
  });

  it("names it and says what it is in every language of the tab", () => {
    for (const locale of ["ko", "en", "ja", "zh-CN", "zh-TW", "fr", "de", "es", "pt", "it", "ru", "ar", "hi", "th", "vi"]) {
      const copy = voiceRoomsCopy(locale);
      expect(copy.seoulName.length, locale).toBeGreaterThan(0);
      expect(copy.seoulDescription.length, locale).toBeGreaterThan(10);
      expect(copy.close.length, locale).toBeGreaterThan(0);
    }
    expect(voiceRoomsCopy("ko").seoulName).toBe("해시서울");
    expect(voiceRoomsCopy("en").seoulName).toBe("Hash Seoul");
  });
});
