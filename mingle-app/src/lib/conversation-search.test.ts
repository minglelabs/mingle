import { describe, expect, it } from "vitest";
import { countCountries, matchesRoom, parseConversationSearchAnswer, roomCountries } from "@/lib/conversation-search";
import { askMessageJump, clearMessageJump, peekMessageJump } from "@/lib/message-jump";
import { conversationSearchCopy } from "@/i18n/conversation-search-copy";

const person = (name: string, nationalityCountry?: string) => ({ userId: name, name, image: null, imageCropScale: null, imageCropX: null, imageCropY: null, ...(nationalityCountry ? { nationalityCountry } : {}) });
const room = (people: ReturnType<typeof person>[], extra = {}) => ({ otherMembers: people, isPublic: false, isBlockedCounterpart: false, ...extra });

describe("chat list search", () => {
  it("counts the flags of private rooms, most rooms first", () => {
    const rooms = [room([person("a", "JP")]), room([person("b", "TW"), person("c", "TW")]), room([person("d", "JP")]), room([person("e", "US")], { isPublic: true }), room([person("f")])];
    expect(countCountries(rooms)).toEqual([{ code: "JP", rooms: 2 }, { code: "TW", rooms: 1 }]);
    expect(roomCountries(rooms[3])).toEqual([]);
  });

  it("finds a room by its title, a person's own name, or their country", () => {
    const yuki = room([person("Yuki", "JP")]);
    expect(matchesRoom(yuki, "유키", "유키", "ko")).toBe(true);
    expect(matchesRoom(yuki, "유키", "yuk", "ko")).toBe(true);
    expect(matchesRoom(yuki, "유키", "일본", "ko")).toBe(true);
    expect(matchesRoom(yuki, "유키", "Japan", "ko")).toBe(true);
    expect(matchesRoom(yuki, "Yuki", "일본", "en")).toBe(true);
    expect(matchesRoom(yuki, "유키", "일", "ko")).toBe(false);
    expect(matchesRoom(yuki, "유키", "대만", "ko")).toBe(false);
  });

  it("does not name somebody behind a block", () => {
    expect(matchesRoom(room([person("Yuki", "JP")], { isBlockedCounterpart: true }), "—", "yuki", "ko")).toBe(false);
  });

  it("reads only whole answers", () => {
    expect(parseConversationSearchAnswer({ people: ["r", 3], hits: [{ conversationId: "r", id: "m", text: "t", sentAtMs: 1 }, { id: "x" }] })).toEqual({ people: ["r"], hits: [{ conversationId: "r", id: "m", text: "t", sentAtMs: 1 }] });
    expect(parseConversationSearchAnswer(null)).toEqual({ people: [], hits: [] });
  });

  it("keeps a found message for its own room only, until it is taken", () => {
    askMessageJump("room", "m1");
    expect(peekMessageJump("other")).toBeNull();
    expect(peekMessageJump("room")).toBe("m1");
    clearMessageJump();
    expect(peekMessageJump("room")).toBeNull();
  });

  it("speaks all languages", () => {
    for (const locale of ["ko", "en", "ja", "zh-CN", "zh-TW", "fr", "de", "es", "pt", "it", "ru", "ar", "hi", "th", "vi"]) {
      expect(Object.values(conversationSearchCopy(locale)).every(Boolean)).toBe(true);
    }
  });
});
