import { describe, expect, it } from "vitest";
import { PRIMARY_UI_LOCALES } from "@/i18n/mingle-locales";
import { resolveReturnToAppCopy } from "@/i18n/return-to-app-copy";
import { buildAppAuthRedirectUrl, renderReturnToAppResponse } from "@/lib/native-auth-return";

const page = (callbackUrl: string | undefined, status: "success" | "error" = "success", acceptLanguage?: string) =>
  renderReturnToAppResponse(buildAppAuthRedirectUrl({
    status,
    provider: "google",
    callbackUrl,
    token: status === "success" ? "a.b" : undefined,
    requestId: "rq_1234567890ab",
  }), acceptLanguage).text();

describe("the page that returns the browser to the app", () => {
  it.each(PRIMARY_UI_LOCALES.map((locale) => [locale]))("speaks the app's language: %s", async (locale) => {
    const html = await page(`/${locale}/conversations?nativeUi=1`);
    const copy = resolveReturnToAppCopy(locale);

    expect(html).toContain(`<html lang="${locale}" dir="${locale === "ar" ? "rtl" : "ltr"}">`);
    expect(html).toContain(copy.signedIn);
    expect(html).toContain(copy.hint);
    expect(html).toMatch(/<a href="mingleauth:\/\/auth\?status=success[^"]+requestId=rq_1234567890ab" id="open-app">/);
  });

  it("says so when the sign-in failed", async () => {
    const html = await page("/ko/conversations", "error");

    expect(html).toContain("로그인하지 못했어요");
    expect(html).not.toContain("로그인됐어요");
  });

  it("uses the browser's language when the app's is not known", async () => {
    expect(await page(undefined, "error", "th-TH,th;q=0.9,en;q=0.8")).toContain('<html lang="th"');
  });
});
