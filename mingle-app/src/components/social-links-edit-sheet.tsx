"use client";

import { useState } from "react";
import { buildClientApiPath } from "@/lib/api-contract";
import { resolveSocialLinksCopy } from "@/i18n/social-links-copy";
import { normalizeSocialHandle, sanitizeSocialLinks, SOCIAL_PLATFORM_LABELS, SOCIAL_PLATFORMS, type SocialLinks, type SocialPlatform } from "@/lib/social-links";

/** My page: edit the profile's own SNS handles; saved on its own with PATCH /profile { socialLinks }. */
export default function SocialLinksEditSheet({
  locale,
  links,
  expectedAccountId,
  onClose,
  onSaved,
}: {
  locale: string;
  links: SocialLinks;
  expectedAccountId: string;
  onClose: () => void;
  onSaved: (links: SocialLinks) => void;
}) {
  const copy = resolveSocialLinksCopy(locale);
  const [values, setValues] = useState<Record<SocialPlatform, string>>(() =>
    Object.fromEntries(SOCIAL_PLATFORMS.map((platform) => [platform, links[platform] ? `@${links[platform]}` : ""])) as Record<SocialPlatform, string>,
  );
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (saving) return;
    const invalid = SOCIAL_PLATFORMS.find((platform) => normalizeSocialHandle(platform, values[platform]) === null);
    if (invalid) {
      setError(copy.invalid.replace("{platform}", SOCIAL_PLATFORM_LABELS[invalid]));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const response = await fetch(buildClientApiPath("/profile"), {
        method: "PATCH",
        headers: { "Content-Type": "application/json", "x-mingle-expected-account-id": expectedAccountId },
        body: JSON.stringify({ socialLinks: values }),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null) as { error?: unknown; platform?: unknown } | null;
        const platform = SOCIAL_PLATFORMS.find((entry) => entry === body?.platform);
        setError(body?.error === "invalid_social_links" && platform ? copy.invalid.replace("{platform}", SOCIAL_PLATFORM_LABELS[platform]) : copy.saveError);
        return;
      }
      const saved = await response.json().catch(() => null) as { socialLinks?: unknown } | null;
      onSaved(sanitizeSocialLinks(saved?.socialLinks));
      onClose();
    } catch {
      setError(copy.saveError);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[150] flex items-end justify-center" role="dialog" aria-modal="true" aria-label={copy.title}>
      <button type="button" className="absolute inset-0 bg-black/45" aria-label={copy.cancel} onClick={onClose} />
      <div
        className="relative w-full max-w-[520px] rounded-t-[1.6rem] bg-white px-5 pt-4 text-slate-950"
        style={{ paddingBottom: "calc(20px + env(safe-area-inset-bottom, 0px))" }}
        data-qa="social-links-sheet"
      >
        <p className="text-[17px] font-bold">{copy.title}</p>
        <p className="mt-1 text-[13px] leading-relaxed text-gray-500">{copy.body}</p>
        <div className="mt-4 space-y-2.5">
          {SOCIAL_PLATFORMS.map((platform) => (
            <label key={platform} className="flex items-center gap-3">
              <span className="w-[76px] shrink-0 text-[14px] font-semibold">{SOCIAL_PLATFORM_LABELS[platform]}</span>
              <input
                className="h-11 min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 text-[15px] outline-none focus:border-slate-400"
                value={values[platform]}
                placeholder={copy.placeholder}
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                inputMode="url"
                maxLength={120}
                data-qa={`social-input-${platform}`}
                onChange={(event) => {
                  const next = event.target.value;
                  setValues((current) => ({ ...current, [platform]: next }));
                  setError(null);
                }}
              />
            </label>
          ))}
        </div>
        {error ? <p className="mt-3 text-[13px] text-rose-600" role="alert">{error}</p> : null}
        <div className="mt-4 flex gap-2">
          <button type="button" className="h-12 flex-1 rounded-2xl bg-slate-100 text-[15px] font-semibold" onClick={onClose}>{copy.cancel}</button>
          <button type="button" className="h-12 flex-1 rounded-2xl bg-slate-900 text-[15px] font-semibold text-white disabled:opacity-60" disabled={saving} onClick={() => void save()} data-qa="social-links-save">
            {copy.save}
          </button>
        </div>
      </div>
    </div>
  );
}
