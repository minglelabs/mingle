import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { PRIMARY_UI_LOCALES } from "@/i18n/mingle-locales";
import { resolveVerificationBadgesCopy } from "@/i18n/verification-badges-copy";
import { VERIFY_INVITE_COPY_LOCALES, resolveVerifyInviteCopy } from "@/i18n/verify-invite-copy";

const page = readFileSync(join(process.cwd(), "src/components/my-page.tsx"), "utf8");

function count(text: string, part: string): number {
  return text.split(part).length - 1;
}

describe("signing out from My page (QA 12-12)", () => {
  it("keeps the box that was tapped, with a spinner, until the page is replaced", () => {
    expect(page).toContain("void onSignOut().catch(() => setIsSigningOut(false));");
    const yes = page.slice(page.indexOf('data-qa="sign-out-confirm-yes"'));
    const button = yes.slice(0, yes.indexOf("</button>"));
    expect(button).toContain("disabled={isSigningOut}");
    expect(button).toContain("onClick={startSignOut}");
    expect(button).toContain('{isSigningOut ? <Loader2 size={16} className="animate-spin" aria-label={copy.logout} /> : copy.logout}');
    // The old handler closed the box first, leaving nothing on screen for a second or two.
    expect(page).not.toContain("setIsSignOutConfirmOpen(false); onSignOut();");
  });

  it("cannot be closed or tapped twice while it is going", () => {
    const box = page.slice(page.indexOf('data-qa="sign-out-confirm"'), page.indexOf('data-qa="sign-out-confirm-yes"'));
    expect(count(box, "disabled={isSigningOut}")).toBe(2);
  });

  it("waits for the sign-out it reports on", () => {
    const handler = page.slice(page.indexOf("const handleSignOut = useCallback(async () => {"));
    const body = handler.slice(0, handler.indexOf("}, [signOutCallbackUrl]);"));
    expect(body).toContain("await unregisterNativePushToken().catch(() => undefined);");
    expect(body).toContain("await signOut({ callbackUrl: signOutCallbackUrl });");
  });
});

describe("the two optional checks on My page", () => {
  const checks = readFileSync(join(process.cwd(), "src/components/my-page-checks.tsx"), "utf8");

  // Owner, 2026-12-29: "번호인증하기, 얼굴인증하기 인증을 하고나면 더 쉽게 친해질 수 있어요!"
  it("sit above the edit buttons, with the reason to do them, in every app language", () => {
    expect(page.indexOf("<MyPageChecks")).toBeGreaterThan(0);
    expect(page.indexOf("<MyPageChecks")).toBeLessThan(page.indexOf("openMyPageSurface({ id: MY_PAGE_PROFILE_EDIT_SURFACE_ID })}"));
    expect(resolveVerifyInviteCopy("ko")).toMatchObject({ title: "인증하면 더 쉽게 친해질 수 있어요!", face: "얼굴 인증하기", phone: "번호 인증하기" });
    expect([...VERIFY_INVITE_COPY_LOCALES].sort()).toEqual([...PRIMARY_UI_LOCALES].sort());
  });

  // QA 12-12: vi and ru were cut.
  it("let a long label take a second line instead of cutting it", () => {
    expect(checks).toContain('const CHECK_BUTTON_LABEL_CLASS = "min-w-0 text-center [overflow-wrap:anywhere] [text-wrap:balance]";');
    expect(checks).toContain("<span className={CHECK_BUTTON_LABEL_CLASS}>");
    expect(checks).not.toContain("truncate");
    for (const locale of PRIMARY_UI_LOCALES) {
      if (["ko", "ja", "zh-CN", "zh-TW", "th"].includes(locale)) continue;
      const invite = resolveVerifyInviteCopy(locale);
      const badges = resolveVerificationBadgesCopy(locale);
      for (const label of [invite.face, invite.phone, badges.face, badges.phone]) {
        if (label.length <= 14) continue;
        expect(label, `${locale}: ${label}`).toMatch(/[\s-]/);
      }
    }
  });
});
