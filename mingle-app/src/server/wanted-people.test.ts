import { describe, expect, it } from "vitest";
import { buildPeopleDiscoverySql } from "@/server/people-discovery";
import { isWantedPerson, leadWithWantedPosts, wantedPeopleOf } from "@/server/wanted-people";

const now = new Date("2026-12-31T03:00:00Z");
const viewer = (patch: Record<string, unknown> = {}) => ({
  nationalityCountry: "KR", nationality: null, primaryLanguages: ["ko"], interestLanguages: ["ja"], createdAt: new Date("2026-12-30T03:00:00Z"), ...patch,
});

describe("the people a new Korean member wants to meet", () => {
  it("comes from the language of interest, for a Korean, in the first week", () => {
    expect(wantedPeopleOf(viewer(), now)).toEqual({ languages: ["ja"], countries: ["JP"] });
    expect(wantedPeopleOf(viewer({ interestLanguages: ["zh-TW"] }), now)).toEqual({ languages: ["zh-tw"], countries: ["TW", "HK", "MO"] });
    expect(wantedPeopleOf(viewer({ interestLanguages: ["ko"] }), now)).toBeNull();
    expect(wantedPeopleOf(viewer({ interestLanguages: [] }), now)).toBeNull();
    expect(wantedPeopleOf(viewer({ createdAt: new Date("2026-12-20T03:00:00Z") }), now)).toBeNull();
    expect(wantedPeopleOf(viewer({ nationalityCountry: "JP", primaryLanguages: ["ja"], interestLanguages: ["en"] }), now)).toBeNull();
  });

  it("knows them by nationality or own language, never a Korean", () => {
    const wanted = { languages: ["ja"], countries: ["JP"] };
    expect(isWantedPerson({ nationalityCountry: "JP", primaryLanguages: ["en"] }, wanted)).toBe(true);
    expect(isWantedPerson({ nationalityCountry: null, primaryLanguages: ["ja"] }, wanted)).toBe(true);
    expect(isWantedPerson({ nationalityCountry: "CN", primaryLanguages: ["zh-CN", "ja"] }, wanted)).toBe(false);
    expect(isWantedPerson({ nationalityCountry: "KR", primaryLanguages: ["ja"] }, wanted)).toBe(false);
    expect(isWantedPerson({}, wanted)).toBe(false);
  });

  it("starts the feed with three of their posts for every other one, and loses none", () => {
    const ranked = ["o1", "o2", "w1", "o3", "w2", "seen-w", "w3", "w4", "o4"];
    const order = leadWithWantedPosts(ranked, { isWanted: (id) => id.includes("w"), viewed: new Set(["seen-w"]), space: (ids) => ids });
    expect(order).toEqual(["w1", "w2", "w3", "o1", "w4", "o2", "o3", "seen-w", "o4"]);
    expect(leadWithWantedPosts(ranked, { isWanted: () => false, viewed: new Set(), space: (ids) => ids })).toEqual(ranked);
  });

  it("puts them before everybody else in Explore, and changes nothing without a wish", () => {
    const base = { viewerId: "v", viewerIsKorean: true, cursor: null, take: 21, now };
    const plain = buildPeopleDiscoverySql(base);
    const led = buildPeopleDiscoverySql({ ...base, wanted: { languages: ["ja"], countries: ["JP"] } });
    expect(plain.text).not.toContain("u.primary_languages[1]");
    expect(led.text).toContain("u.primary_languages[1]");
    expect(led.values).toContainEqual(["JP"]);
  });
});
