import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  AUTH_GATE_BACKGROUND_STYLE,
  AUTH_GATE_PANEL_CLASSNAME,
  AUTH_GATE_PANEL_STYLE,
  resolveAuthGatePanelMinHeight,
  createProviderResetAuthPanelState,
  createProviderSelectionAuthPanelState,
  resolveAuthGateVisualState,
  slideRowTransform,
} from "@/components/mingle-home.auth-contract";

describe("mingle-home auth contracts", () => {
  it("keeps the login shell colors extended through the safe areas", () => {
    expect(AUTH_GATE_BACKGROUND_STYLE).toBe(
      "linear-gradient(160deg, #FBBC32 0%, #F97316 100%)",
    );
    expect(AUTH_GATE_PANEL_CLASSNAME).toContain(
      "pb-[calc(1.05rem+env(safe-area-inset-bottom))]",
    );
    expect(AUTH_GATE_PANEL_CLASSNAME).toContain("bg-[#1C1C1E]");
    expect(AUTH_GATE_PANEL_STYLE.minHeight).toBe("45vh");
    // Inside the app: 45% of the whole screen (the WebView's vh is shorter than the screen).
    expect(resolveAuthGatePanelMinHeight({ isNativeApp: true, screenHeight: 812 })).toBe(390);
    expect(resolveAuthGatePanelMinHeight({ isNativeApp: false, screenHeight: 812 })).toBe("45vh");
    expect(resolveAuthGatePanelMinHeight({ isNativeApp: true, screenHeight: 0 })).toBe("45vh");
  });

  it("slides provider selection into the terms step with both required agreements prechecked", () => {
    expect(createProviderSelectionAuthPanelState("google")).toEqual({
      authPanelStep: "terms",
      selectedProvider: "google",
      agreedPrivacy: true,
      agreedTerms: true,
      isEmailSheetOpen: false,
      isEmailSheetClosing: false,
      emailSheetMode: "login",
      emailAuthErrorCode: null,
      isEmailSubmitting: false,
    });

    expect(createProviderSelectionAuthPanelState("apple").authPanelStep).toBe(
      "terms",
    );
  });

  it("returns to a clean provider step when the user backs out of the terms slide", () => {
    expect(createProviderResetAuthPanelState()).toEqual({
      authPanelStep: "provider",
      selectedProvider: null,
      agreedPrivacy: false,
      agreedTerms: false,
      isEmailSheetOpen: false,
      isEmailSheetClosing: false,
      emailSheetMode: "login",
      emailAuthErrorCode: null,
      isEmailSubmitting: false,
    });
  });

  it("does not show the auth gate while session resolution is in progress", () => {
    expect(
      resolveAuthGateVisualState({
        requireAuthGate: true,
        status: "loading",
        isSigningIn: false,
        isEmailSubmitting: false,
        selectedProvider: "google",
        agreedPrivacy: true,
        agreedTerms: true,
      }),
    ).toEqual({
      shouldShowAuthGate: false,
      isLoading: true,
      disabled: true,
      emailSheetDisabled: true,
      hasAgreedAllRequiredTerms: true,
      canContinue: false,
    });
  });

  it("enables continue only after provider selection and both required terms are agreed", () => {
    expect(
      resolveAuthGateVisualState({
        requireAuthGate: true,
        status: "unauthenticated",
        isSigningIn: false,
        isEmailSubmitting: false,
        selectedProvider: "email",
        agreedPrivacy: true,
        agreedTerms: true,
      }).canContinue,
    ).toBe(true);

    expect(
      resolveAuthGateVisualState({
        requireAuthGate: true,
        status: "unauthenticated",
        isSigningIn: false,
        isEmailSubmitting: false,
        selectedProvider: "email",
        agreedPrivacy: true,
        agreedTerms: false,
      }).canContinue,
    ).toBe(false);
  });

  it("moves a row of panels the other way in a right-to-left page", () => {
    // Left to right: the second panel stands to the right, so the row moves left.
    expect(slideRowTransform(0, 2, "ltr")).toBe("translateX(0%)");
    expect(slideRowTransform(1, 2, "ltr")).toBe("translateX(-50%)");
    expect(slideRowTransform(2, 3, "ltr")).toMatch(/^translateX\(-66\.6/);
    // Right to left: it stands to the left. The same -50% left Arabic speakers
    // with an empty panel after every sign-in button (2026-12-02 to 12-29).
    expect(slideRowTransform(0, 2, "rtl")).toBe("translateX(0%)");
    expect(slideRowTransform(1, 2, "rtl")).toBe("translateX(50%)");
    expect(slideRowTransform(1, 3, "rtl")).toMatch(/^translateX\(33\.3/);
  });

  it.each(["mingle-home.tsx", "mingle-home-legacy.tsx"])("slides every wide row of %s by the page's direction", (file) => {
    const source = readFileSync(join(process.cwd(), "src/components", file), "utf8");
    const rows = [...source.matchAll(/w-\[[2-9]00%\][^>]*>/g)].map((match) => match[0]);
    expect(rows).toHaveLength(2);
    for (const row of rows) expect(row).toContain("slideRowTransform(");
    expect(source).toContain("const textDirection = getLocaleDirection(props.locale);");
  });
});
