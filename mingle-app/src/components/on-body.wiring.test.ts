import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (file: string) => readFileSync(path.resolve(__dirname, "..", file), "utf8");
const layout = read("app/layout.tsx");

/** The file a component of the layout comes from. */
function sourceOf(name: string): string {
  const line = layout.split("\n").find((text) => new RegExp(`^import (\\{ )?${name}\\b`).test(text));
  const file = line?.match(/from "@\/(.+)";/)?.[1];
  return file ? read(`${file}.tsx`) : "";
}

describe("what comes up over an open chat room", () => {
  const onBody = layout.slice(layout.indexOf("<OnBody>"), layout.indexOf("</OnBody>"));

  it("is drawn on <body>, where the rooms are", () => {
    expect(read("components/conversation-list.tsx")).toMatch(/<\/>,\n\s+document\.body,/);
    expect(read("components/on-body.tsx")).toContain("createPortal(children, document.body)");
    // An incoming call and a profile from a link opened behind the room on a phone narrower than 400pt.
    for (const name of ["PostCallHost", "DeferredNativeProfileLinkOverlay", "DeferredNativeConversationShareOverlay", "PushPermissionPrompt", "FirstMessageGate", "DmOpenCoinsGate", "DormantAccountGate"]) {
      expect(onBody, name).toContain(`<${name} />`);
    }
  });

  it("leaves no screen of the root layout inside the page's scaled frame", () => {
    const shell = layout.slice(layout.indexOf("<MobileCanvasShell>"), layout.indexOf("</MobileCanvasShell>"));
    const inFrame = [...shell.replace(onBody, "").matchAll(/<([A-Z]\w+) \/>/g)].map((match) => match[1]);
    expect(inFrame).toContain("CoinHost");
    // The curtain hides a change of page, the guard is a strip for the page's own swipe: both belong to the page.
    const ofThePage = ["RouteTransitionCurtain", "IosEdgeSwipeGuard"];
    const behindARoom = inFrame.filter((name) => {
      const source = sourceOf(name);
      const draws = /\bfixed\b|SlideSurface|LanguageOnboardingModal/.test(source);
      const goesToBody = /createPortal\(/.test(source) || source.includes("LanguageOnboardingModal");
      return draws && !goesToBody && !ofThePage.includes(name);
    });
    expect(behindARoom).toEqual([]);
  });

  // As a page of its own, going back from it loaded the page before it again (owner's iPhone, 2026-12-24).
  it("shows a new follower's profile over the screen, not as a page", () => {
    expect(read("components/native-push-tap-receiver.tsx"))
      .toContain("openProfileOverCurrentScreen(userId, () => router.push(href));");
    const overlay = read("components/native-profile-link-overlay.tsx");
    expect(overlay).toContain('window.addEventListener("popstate", followHistoryEntry);');
    expect(overlay).toContain("if (isOnAnotherPage) return null;");
    // Loaded again with a profile open (a post opened from it, then back), it is there without waiting for startup.
    expect(read("components/deferred-native-overlays.tsx"))
      .toContain("NATIVE_PROFILE_LINK_EVENT, NATIVE_PROFILE_LINK_WINDOW_KEY, hasNativeProfileHistoryEntry)");
  });

  it("ends the notification sheet above the keyboard: it comes up right after a first message", () => {
    expect(read("components/push-permission-prompt.tsx")).toContain('className="keyboard-safe fixed inset-0 z-[235]');
  });
});
