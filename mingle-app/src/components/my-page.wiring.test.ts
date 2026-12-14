import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { resolvePhoneGateCopy } from "@/i18n/phone-gate-copy";
import { resolveSelfieVerifyCopy } from "@/i18n/selfie-verify-copy";
import { resolveVerificationBadgesCopy } from "@/i18n/verification-badges-copy";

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

  it("marks the speak trial done on every way out, so Sign in never opens the live microphone again", () => {
    expect(page).toContain('import { markSpeakTrialDone } from "@/lib/speak-trial";');
    const signOuts = page.split("await signOut({ callbackUrl: signOutCallbackUrl });");
    // Sign out, deactivate, withdraw.
    expect(signOuts).toHaveLength(4);
    for (const before of signOuts.slice(0, 3)) {
      expect(before.slice(-400)).toContain("markSpeakTrialDone();");
    }
  });
});

describe("the two check buttons on My page (QA 12-12: vi and ru were cut)", () => {
  it("let a long label take a second line instead of cutting it", () => {
    expect(page).toContain('const CHECK_BUTTON_LABEL_CLASS = "min-w-0 text-center [overflow-wrap:anywhere] [text-wrap:balance]";');
    for (const qa of ['data-qa="my-page-selfie-verify"', 'data-qa="my-page-phone-verify"']) {
      const from = page.indexOf(qa);
      const button = page.slice(from, page.indexOf("</button>", from));
      expect(button, qa).toContain("flex min-h-10 min-w-0 items-center justify-center gap-1.5 rounded-lg px-2 py-1 text-[13px] font-bold leading-[1.15]");
      expect(button, qa).toContain("<span className={CHECK_BUTTON_LABEL_CLASS}>");
      expect(button, qa).not.toContain("truncate");
      expect(button, qa).not.toContain("flex h-10");
    }
  });

  it("have labels with a place to break in the languages that need two lines", () => {
    // About 122 px of text at 13 px bold: longer labels than this many letters wrap.
    for (const locale of ["vi", "ru", "de", "fr", "es", "pt", "it", "hi"]) {
      const labels = [
        resolveVerificationBadgesCopy(locale).phone,
        resolveVerificationBadgesCopy(locale).face,
        resolvePhoneGateCopy(locale).start,
        resolveSelfieVerifyCopy(locale).entry,
      ];
      for (const label of labels) {
        if (label.length <= 14) continue;
        expect(label, `${locale}: ${label}`).toMatch(/[\s-]/);
      }
    }
  });
});
