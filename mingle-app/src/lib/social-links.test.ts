import { describe, expect, it } from "vitest";
import { normalizeSocialHandle, parseSocialLinksInput, sanitizeSocialLinks, socialProfileUrl } from "./social-links";
import { androidIntentUrl, socialLinkOpenMode } from "@/components/profile-social-links";
import { SOCIAL_LINKS_COPY_LOCALES } from "@/i18n/social-links-copy";
import { isSocialProfileWebUrl, shouldOpenNativeExternalUrl } from "../../rn/src/externalNavigation";

// Owner, 2026-12-08: TikTok, Instagram, X and Threads on My page, shown as icons.
describe("profile SNS links", () => {
  it("takes a handle, @handle or a profile link and keeps only the handle", () => {
    expect(normalizeSocialHandle("instagram", " @hash.chat ")).toBe("hash.chat");
    expect(normalizeSocialHandle("instagram", "https://www.instagram.com/hash.chat/?hl=ko")).toBe("hash.chat");
    expect(normalizeSocialHandle("tiktok", "tiktok.com/@hashchat_app")).toBe("hashchat_app");
    expect(normalizeSocialHandle("x", "https://twitter.com/hashchat_app")).toBe("hashchat_app");
    expect(normalizeSocialHandle("threads", "https://www.threads.net/@hash.chat")).toBe("hash.chat");
    expect(normalizeSocialHandle("x", "")).toBe("");
  });

  it("refuses another site, spaces, scripts and too long names", () => {
    expect(normalizeSocialHandle("instagram", "https://evil.example/hash")).toBeNull();
    expect(normalizeSocialHandle("x", "has.dot")).toBeNull();
    expect(normalizeSocialHandle("tiktok", "two words")).toBeNull();
    expect(normalizeSocialHandle("instagram", "javascript:alert(1)")).toBeNull();
    expect(normalizeSocialHandle("x", "a".repeat(16))).toBeNull();
  });

  it("parses a save: empty fields clear, a bad one names its platform", () => {
    expect(parseSocialLinksInput({ instagram: "@a.b", tiktok: "", x: null })).toEqual({ ok: true, links: { instagram: "a.b" } });
    expect(parseSocialLinksInput({ threads: "bad name" })).toEqual({ ok: false, platform: "threads" });
    expect(parseSocialLinksInput(null)).toEqual({ ok: true, links: {} });
    expect(sanitizeSocialLinks({ x: "ok_name", tiktok: "bad name", other: "x" })).toEqual({ x: "ok_name" });
  });

  it("builds each platform's profile link from the handle", () => {
    expect(socialProfileUrl("instagram", "a.b")).toBe("https://www.instagram.com/a.b/");
    expect(socialProfileUrl("tiktok", "a.b")).toBe("https://www.tiktok.com/@a.b");
    expect(socialProfileUrl("x", "a_b")).toBe("https://x.com/a_b");
    expect(socialProfileUrl("threads", "a.b")).toBe("https://www.threads.net/@a.b");
  });

  it("opens outside the app: plain link where the shell can, intent on old Android, copy on old iOS", () => {
    expect(socialLinkOpenMode("tiktok", { inShell: false, shellOpensSocial: false, android: false })).toBe("link");
    expect(socialLinkOpenMode("tiktok", { inShell: true, shellOpensSocial: true, android: false })).toBe("link");
    expect(socialLinkOpenMode("instagram", { inShell: true, shellOpensSocial: false, android: false })).toBe("link");
    expect(socialLinkOpenMode("x", { inShell: true, shellOpensSocial: false, android: true })).toBe("intent");
    expect(socialLinkOpenMode("threads", { inShell: true, shellOpensSocial: false, android: false })).toBe("copy");
    expect(androidIntentUrl("https://x.com/a_b")).toBe("intent://x.com/a_b#Intent;scheme=https;action=android.intent.action.VIEW;S.browser_fallback_url=https%3A%2F%2Fx.com%2Fa_b;end");
  });

  it("the new app shell sends the SNS sites outside the WebView", () => {
    for (const url of ["https://www.tiktok.com/@a", "https://x.com/a", "https://twitter.com/a", "https://www.threads.net/@a"]) {
      expect(isSocialProfileWebUrl(url)).toBe(true);
      expect(shouldOpenNativeExternalUrl(url)).toBe(true);
    }
    expect(isSocialProfileWebUrl("https://hashchat.minglelabs.app/x.com")).toBe(false);
  });

  it("has copy for all 15 app languages", () => {
    expect(SOCIAL_LINKS_COPY_LOCALES).toHaveLength(15);
  });
});
