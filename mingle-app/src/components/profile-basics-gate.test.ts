import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");
const pin = read("src/lib/use-page-top-pin.ts");
const modal = read("src/components/LivePhoneDemo/LanguageOnboardingModal.tsx");

describe("profile questions and the keyboard (QA 12-12, iPhone)", () => {
  it("hold the page at the top while they are open, so the keyboard cannot push their header under the status bar", () => {
    expect(pin).toContain("if (!active) return;");
    expect(pin).toContain("if (window.scrollY !== 0 || window.scrollX !== 0) window.scrollTo(0, 0);");
    expect(pin).toContain('window.addEventListener("scroll", pinPage, { passive: true });');
    expect(pin).toContain('document.addEventListener("focusin", pinSoon);');
    expect(pin).toContain('viewport?.addEventListener("resize", pinPage);');
    expect(pin).toContain('viewport?.addEventListener("scroll", pinPage);');
    expect(pin).toContain("}, [active]);");
  });

  it("is in the questions themselves, so the first run, the feed's login sheet and the gate all have it", () => {
    expect(modal).toContain("usePageTopPin(true);");
    for (const host of ["src/components/conversation-list.tsx", "src/components/profile-basics-gate.tsx", "src/components/feed/feed-login-sheet.tsx"]) {
      expect(read(host)).toContain("<LanguageOnboardingModal");
    }
  });
});
