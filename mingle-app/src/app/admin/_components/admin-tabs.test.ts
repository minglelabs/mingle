import { describe, expect, it } from "vitest";
import { ADMIN_TABS, formatAdminTabBadge, normalizeAdminTabBadge, resolveActiveAdminTab } from "./admin-tabs";

describe("admin tabs", () => {
  it("lists 인박스 · 알림 · 검토 · 피드 · 계정 · 대기열 · 레퍼런스 · 신고/이상유저검수 · 피드백 · 대시보드 · 더보기 in order", () => {
    expect(ADMIN_TABS.map((tab) => [tab.label, tab.href])).toEqual([
      ["인박스", "/admin/inbox"],
      ["알림", "/admin/activity"],
      ["검토", "/admin/operators/review"],
      ["피드", "/admin/feed"],
      ["계정", "/admin/operators"],
      ["대기열", "/admin/waitlist"],
      ["레퍼런스", "/admin/operators/references"],
      ["신고/이상유저검수", "/admin/reports"],
      ["피드백", "/admin"],
      ["대시보드", "/admin/dashboard"],
      ["더보기", "/admin/more"],
    ]);
  });

  it.each([
    ["/admin/inbox", "inbox"],
    ["/admin/inbox/conv_1", "inbox"],
    ["/admin/activity", "activity"],
    ["/admin/activity/posts/post_1", "activity"],
    ["/admin/operators/new", "operators"],
    ["/admin/operators/review", "review"],
    ["/admin/operators/reviewers", "operators"],
    ["/admin/operators/references", "references"],
    ["/admin/feed", "feed"],
    ["/admin/waitlist", "waitlist"],
    ["/admin/posts", "more"],
    ["/admin/more", "more"],
    ["/admin", "feedback"],
    ["/admin/reports", "reports"],
    ["/admin/reports/r1", "reports"],
    ["/admin/dashboard", "dashboard"],
    ["/admin/conversations", "more"],
    ["/admin/settings/notifications", "more"],
    ["/admin/inboxes", "more"],
  ] as const)("marks %s as the %s tab", (pathname, tab) => {
    expect(resolveActiveAdminTab(pathname)).toBe(tab);
  });

  it("shows a badge only for a positive count, capped at 999+", () => {
    expect(normalizeAdminTabBadge(undefined)).toBe(0);
    expect(normalizeAdminTabBadge(0)).toBe(0);
    expect(normalizeAdminTabBadge(-3)).toBe(0);
    expect(normalizeAdminTabBadge(Number.NaN)).toBe(0);
    expect(normalizeAdminTabBadge(3.7)).toBe(3);
    expect(formatAdminTabBadge(7)).toBe("7");
    expect(formatAdminTabBadge(99)).toBe("99");
    expect(formatAdminTabBadge(120)).toBe("120");
    expect(formatAdminTabBadge(999)).toBe("999");
    expect(formatAdminTabBadge(1000)).toBe("999+");
  });
});
