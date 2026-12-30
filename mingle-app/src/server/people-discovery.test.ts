import { describe, expect, it } from "vitest";
import {
  buildPeopleDiscoverySql,
  decodePeopleDiscoveryCursor,
  encodePeopleDiscoveryCursor,
  bioCardLine,
  resolveDiscoveryBadge,
  resolveIsKoreanSide,
  resolveViewerIsKorean,
} from "./people-discovery";

describe("people-discovery", () => {
  it("treats KR nationality or spoken Korean as the Korean side", () => {
    expect(resolveIsKoreanSide({ nationalityCountry: "kr" })).toBe(true);
    expect(resolveIsKoreanSide({ nationality: "ko" })).toBe(true);
    expect(resolveIsKoreanSide({ nationalityCountry: "US", primaryLanguages: ["en", "ko"] })).toBe(true);
    expect(resolveIsKoreanSide({ nationalityCountry: "JP", primaryLanguages: ["ja"] })).toBe(false);
    expect(resolveIsKoreanSide({ primaryLanguages: [] })).toBeNull();
  });

  it("falls back to the UI locale only when the viewer profile says nothing", () => {
    expect(resolveViewerIsKorean({ primaryLanguages: [] }, "ko")).toBe(true);
    expect(resolveViewerIsKorean(null, "en")).toBe(false);
    expect(resolveViewerIsKorean({ primaryLanguages: ["en"] }, "ko")).toBe(false);
  });

  it("round-trips the cursor and rejects bad ones", () => {
    const cursor = { tier: 2, lastSeenAt: new Date("2026-11-01T00:00:00.000Z"), id: "u1" };
    expect(decodePeopleDiscoveryCursor(encodePeopleDiscoveryCursor(cursor))).toEqual(cursor);
    expect(decodePeopleDiscoveryCursor(null)).toBeNull();
    expect(decodePeopleDiscoveryCursor("nope")).toBe("invalid");
    expect(decodePeopleDiscoveryCursor("x".repeat(600))).toBe("invalid");
    const outOfRange = Buffer.from(JSON.stringify({ tier: 120, lastSeenAt: cursor.lastSeenAt.toISOString(), id: "u1" })).toString("base64url");
    expect(decodePeopleDiscoveryCursor(outOfRange)).toBe("invalid");
  });

  it("excludes the viewer, inactive, deleted, hidden, restricted, anon/reserved and blocked users", () => {
    const sql = buildPeopleDiscoverySql({ viewerId: "viewer", viewerIsKorean: false, cursor: null, take: 21 });
    const text = sql.sql.replace(/\s+/g, " ");
    expect(text).toContain("u.is_active = true");
    expect(text).toContain("u.is_deleted = false");
    expect(text).toContain("u.moderation_hidden_at IS NULL");
    expect(text).toContain("u.moderation_restricted_at IS NULL");
    expect(text).toContain("u.id <> ?");
    expect(text).toContain("b.blocker_id = u.id AND b.blocked_id = ?");
    expect(text).toContain("b.blocker_id = ? AND b.blocked_id = u.id");
    expect(text).toContain("ORDER BY ranked.tier ASC, ranked.last_seen_at DESC, ranked.id DESC LIMIT");
    expect(sql.values).toEqual(expect.arrayContaining(["viewer", "anon_", "admin", 21]));
    expect(text).not.toContain("ranked.tier >");
  });

  it("ranks the other side first: Koreans for a foreigner, foreigners for a Korean", () => {
    const foreign = buildPeopleDiscoverySql({ viewerId: "v", viewerIsKorean: false, cursor: null, take: 5 }).sql;
    const korean = buildPeopleDiscoverySql({ viewerId: "v", viewerIsKorean: true, cursor: null, take: 5 }).sql;
    expect(foreign.replace(/\s+/g, " ")).toMatch(/ko' = ANY\(u\.primary_languages\) \) THEN 0 ELSE 2 END/);
    expect(korean.replace(/\s+/g, " ")).toMatch(/ko' = ANY\(u\.primary_languages\) \) THEN 2 ELSE 0 END/);
  });

  it("continues from a keyset cursor", () => {
    const lastSeenAt = new Date("2026-11-01T00:00:00.000Z");
    const sql = buildPeopleDiscoverySql({ viewerId: "v", viewerIsKorean: false, cursor: { tier: 1, lastSeenAt, id: "u9" }, take: 21 });
    expect(sql.sql).toContain("ranked.tier >");
    expect(sql.values).toEqual(expect.arrayContaining([1, lastSeenAt.toISOString(), "u9"]));
  });

  // Owner, 2026-12-24: the one who was here last stands first among the recently active.
  it("orders the recently active by time alone, members before operator accounts", () => {
    const text = buildPeopleDiscoverySql({ viewerId: "v", viewerIsKorean: true, cursor: null, take: 21 }).sql.replace(/\s+/g, " ");
    const recent = text.slice(text.indexOf("(CASE WHEN u.last_seen_at <"), text.indexOf(")::int"));
    const own = recent.slice(0, recent.lastIndexOf("* 3 ELSE"));
    expect(own).toContain("CASE WHEN u.is_operator THEN 12 ELSE 8 END");
    expect(own).not.toContain("primary_languages");
    expect(own).not.toContain("u.image");
    expect(own).not.toContain("app_user_push_tokens");
  });

  it("puts people who are online now (seen in the last 5 minutes) in the first tiers", () => {
    const now = new Date("2026-11-14T12:00:00.000Z");
    const sql = buildPeopleDiscoverySql({ viewerId: "v", viewerIsKorean: false, cursor: null, take: 5, now });
    const text = sql.sql.replace(/\s+/g, " ");
    // Online, then seen in the last 12 hours, then the rest; a real member before an operator account in the first two.
    expect(text).toContain("THEN (CASE WHEN u.is_operator THEN 4 ELSE 0 END) WHEN u.last_seen_at >= (?::timestamptz AT TIME ZONE 'UTC') THEN (CASE WHEN u.is_operator THEN 12 ELSE 8 END) ELSE 16 END");
    expect(sql.values).toContain(new Date(now.getTime() - 5 * 60_000).toISOString());
    expect(sql.values).toContain(new Date(now.getTime() - 12 * 3_600_000).toISOString());
    const offlineCursor = Buffer.from(JSON.stringify({ tier: 59, lastSeenAt: now.toISOString(), id: "u1" })).toString("base64url");
    expect(decodePeopleDiscoveryCursor(offlineCursor)).toMatchObject({ tier: 59 });
  });

  it("cuts a bio to one card line", () => {
    expect(bioCardLine("  Hi!\n\nI love   Seoul.  ")).toBe("Hi! I love Seoul.");
    expect(bioCardLine("")).toBeNull();
    expect(bioCardLine(null)).toBeNull();
    expect(bioCardLine("a".repeat(100), 10)).toBe(`${"a".repeat(9)}…`);
  });

  it("badges online first, then new users (7 days), then recently active ones (12 hours)", () => {
    const now = new Date("2026-11-14T12:00:00.000Z");
    const hoursAgo = (hours: number) => new Date(now.getTime() - hours * 3_600_000);
    expect(resolveDiscoveryBadge({ createdAt: hoursAgo(24 * 3), lastSeenAt: new Date(now.getTime() - 60_000) }, now)).toBe("online");
    expect(resolveDiscoveryBadge({ createdAt: hoursAgo(24 * 3), lastSeenAt: hoursAgo(1) }, now)).toBe("new");
    expect(resolveDiscoveryBadge({ createdAt: hoursAgo(24 * 30), lastSeenAt: hoursAgo(2) }, now)).toBe("active");
    expect(resolveDiscoveryBadge({ createdAt: hoursAgo(24 * 30), lastSeenAt: hoursAgo(13) }, now)).toBeNull();
  });

  it("puts members a push can reach first inside a group (owner, 2026-12-16)", () => {
    const sql = buildPeopleDiscoverySql({ viewerId: "v", viewerIsKorean: false, cursor: null, take: 21 }).sql.replace(/\s+/g, " ");
    expect(sql).toContain("WHEN u.is_operator THEN 1 WHEN NOT EXISTS (SELECT 1 FROM app.app_user_push_tokens pt WHERE pt.user_id = u.id) THEN 2");
    expect(sql).toContain("SELECT 1 FROM app.app_messages wm WHERE wm.user_id = u.id");
    expect(sql).toMatch(/\) \* 3 \+ CASE/);
  });
});
