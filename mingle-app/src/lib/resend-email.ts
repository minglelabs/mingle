import { resolvePasswordResetEmailCopy, resolvePasswordResetEmailLocale } from "@/i18n/password-reset-email-copy";

const RESEND_API_URL = "https://api.resend.com/emails";

function resolveResendConfig() {
  const apiKey = process.env.RESEND_API_KEY?.trim() || "";
  const fromEmail = process.env.RESEND_FROM_EMAIL?.trim() || "";
  return {
    apiKey,
    fromEmail,
    configured: Boolean(apiKey && fromEmail),
  };
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export function isResendConfigured(): boolean {
  return resolveResendConfig().configured;
}

export async function sendPasswordResetEmail(args: {
  to: string;
  resetUrl: string;
  /** The member's app language; unknown or missing reads English. */
  locale?: string | null;
}): Promise<void> {
  const config = resolveResendConfig();
  if (!config.configured) {
    throw new Error("resend_not_configured");
  }

  const copy = resolvePasswordResetEmailCopy(args.locale);
  const lang = resolvePasswordResetEmailLocale(args.locale);
  const dir = lang === "ar" ? "rtl" : "ltr";

  const text = [
    copy.heading,
    "",
    copy.intro,
    `${copy.linkLabel}: ${args.resetUrl}`,
    "",
    copy.ignoreNote,
  ].join("\n");

  const html = [
    `<div lang="${lang}" dir="${dir}">`,
    `<p><strong>${escapeHtml(copy.heading)}</strong></p>`,
    `<p>${escapeHtml(copy.intro)}</p>`,
    `<p><a href="${args.resetUrl}" target="_blank" rel="noopener noreferrer">${escapeHtml(copy.linkLabel)}</a></p>`,
    `<p>${escapeHtml(copy.ignoreNote)}</p>`,
    "</div>",
  ].join("");

  const response = await fetch(RESEND_API_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: config.fromEmail,
      to: [args.to],
      subject: copy.subject,
      text,
      html,
    }),
    cache: "no-store",
  });

  if (!response.ok) {
    const body = await response.text().catch(() => "");
    const reason = body.slice(0, 240);
    throw new Error(`resend_send_failed_${response.status}${reason ? `:${reason}` : ""}`);
  }
}

