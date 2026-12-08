import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({ prisma: {} }));

import { newUserFunnel, toNewUserRow, type AdminNewUserRow } from "@/server/admin/new-user-list";
import { funnelPercent, newUserProfileLine, newUserSourceLine } from "./new-user-list-section";

const raw = {
  id: "u1", handle: "phephe", name: " Phephe ", created_at: new Date("2026-12-06T16:57:00Z"), last_seen_at: new Date("2026-12-07T12:25:00Z"),
  gender: "female", age: 18, nationality: "ZA", language: "en-US", platform: "android", app_version: "2.6.2",
  discovery_source: "google_search", referral_source: null, install_store: "play", install_utm: null,
  phone_verified: false, usage_sec: 108, message_count: BigInt(38), voice_seconds: 168.4, post_count: BigInt(1), room_count: BigInt(4), active_after_day: true,
  is_deleted: false, withdrawn: false,
};

// Owner, 2026-12-08: new signups (where they came from, how much they used it) on a dashboard tab next to 대화방.
describe("신규 가입자 tab rows", () => {
  it("turns a query row into a card row", () => {
    const row = toNewUserRow(raw);
    expect(row).toMatchObject({ name: "Phephe", messageCount: 38, voiceSeconds: 168, postCount: 1, roomCount: 4, state: "active" });
    expect(toNewUserRow({ ...raw, withdrawn: true }).state).toBe("withdrawn");
    expect(toNewUserRow({ ...raw, is_deleted: true, withdrawn: true }).state).toBe("deleted");
  });

  // Owner, 2026-12-08: the conversion rates on the dashboard too.
  it("counts the funnel; came back only over accounts a day old", () => {
    const now = new Date("2026-12-08T00:00:00Z");
    const base = toNewUserRow(raw);
    const rows: AdminNewUserRow[] = [
      base,
      { ...base, id: "u2", messageCount: 1, voiceSeconds: 0, postCount: 0, activeAfterDay: false },
      { ...base, id: "u3", messageCount: 0, voiceSeconds: 0, postCount: 0, activeAfterDay: false },
      { ...base, id: "u4", createdAt: "2026-12-07T20:00:00Z", activeAfterDay: false },
    ];
    expect(newUserFunnel(rows, now).map((step) => [step.key, step.count, step.base])).toEqual([
      ["signup", 4, 4], ["acted", 3, 4], ["engaged", 2, 4], ["returned", 1, 3],
    ]);
    expect(funnelPercent({ key: "returned", label: "", count: 1, base: 3 })).toBe("33%");
    expect(funnelPercent({ key: "returned", label: "", count: 0, base: 0 })).toBe("-");
  });

  it("writes who they are and where they came from in one line each", () => {
    const row: AdminNewUserRow = toNewUserRow(raw);
    expect(newUserProfileLine(row)).toBe("여 18 · ZA · en-US · 안드 2.6.2");
    expect(newUserSourceLine(row)).toBe("구글 검색 · Play");
    expect(newUserSourceLine({ ...row, discoverySource: "hellotalk", referralSource: "link", installUtm: "tiktok/video" })).toBe("헬로톡 · 초대 링크 · Play tiktok/video");
  });
});
