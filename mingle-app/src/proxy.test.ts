import { describe, expect, it } from "vitest";
import { pickPreferredLocale, resolveSupportedLocaleTag, shouldBypassLocaleRedirect } from "@/proxy";

describe("proxy locale resolver", () => {
  it("maps zh-Hant variants to zh-TW", () => {
    expect(resolveSupportedLocaleTag("zh-Hant-TW")).toBe("zh-TW");
    expect(resolveSupportedLocaleTag("zh-Hant-HK")).toBe("zh-TW");
  });

  it("maps zh-Hans variants to zh-CN", () => {
    expect(resolveSupportedLocaleTag("zh-Hans-CN")).toBe("zh-CN");
    expect(resolveSupportedLocaleTag("zh-Hans-SG")).toBe("zh-CN");
  });

  it("maps known non-Chinese locale tags", () => {
    expect(resolveSupportedLocaleTag("fr-FR")).toBe("fr");
    expect(resolveSupportedLocaleTag("en-US")).toBe("en");
    expect(resolveSupportedLocaleTag("pl-PL")).toBe("pl");
    expect(resolveSupportedLocaleTag("fil-PH")).toBe("tl");
    expect(resolveSupportedLocaleTag("iw-IL")).toBe("he");
  });
});

describe("proxy locale redirect bypass", () => {
  it("keeps admin routes mounted at /admin", () => {
    expect(shouldBypassLocaleRedirect("/admin")).toBe(true);
    expect(shouldBypassLocaleRedirect("/admin/feedback")).toBe(true);
    expect(shouldBypassLocaleRedirect("/ko/admin")).toBe(false);
  });

  it("keeps shared profile and app-association routes unlocalized", () => {
    expect(shouldBypassLocaleRedirect("/p/cmg123abc")).toBe(true);
    expect(shouldBypassLocaleRedirect("/.well-known/apple-app-site-association")).toBe(true);
    expect(shouldBypassLocaleRedirect("/ko/p/cmg123abc")).toBe(false);
  });

  it("keeps the conversation-spectate share link unlocalized", () => {
    expect(shouldBypassLocaleRedirect("/s/3w5FkhXWQBNZTtOq_GNXJQ")).toBe(true);
    expect(shouldBypassLocaleRedirect("/ko/s/3w5FkhXWQBNZTtOq_GNXJQ")).toBe(false);
  });
});

describe("proxy Accept-Language pick", () => {
  it("uses Korean only for actual Korean and English for missing/unknown", () => {
    expect(pickPreferredLocale("ko-KR,ko;q=0.9")).toBe("ko");
    expect(pickPreferredLocale(null)).toBe("en");
    expect(pickPreferredLocale("xx-YY")).toBe("en");
    expect(pickPreferredLocale("xx,ja;q=0.8")).toBe("ja");
  });
});
