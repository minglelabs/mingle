"use client";

import { Eye } from "lucide-react";
import { useCallback, useState } from "react";
import { toast } from "sonner";
import { resolveExploreVisibilityCopy } from "@/i18n/explore-visibility-copy";
import { buildClientApiPath } from "@/lib/api-contract";

/**
 * Whether the account is on the explore tab (owner, 2026-12-29). Off: nobody
 * sees it there and it sees nobody there; search stays as it is for both.
 */
const CHANGED_EVENT = "mingle:explore-visibility-changed";

/** Tells an open explore tab, whichever screen the switch was on. */
export function onExploreVisibilityChanged(listener: () => void): () => void {
  window.addEventListener(CHANGED_EVENT, listener);
  return () => window.removeEventListener(CHANGED_EVENT, listener);
}

/** Saves the choice; resolves to whether it was saved (a failure is said in a toast). */
export function useSaveExploreHidden(locale: string) {
  const [saving, setSaving] = useState(false);
  const save = useCallback(async (hidden: boolean): Promise<boolean> => {
    setSaving(true);
    try {
      const response = await fetch(buildClientApiPath("/profile"), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ exploreHidden: hidden }),
      });
      if (!response.ok) throw new Error("save_failed");
      window.dispatchEvent(new Event(CHANGED_EVENT));
      return true;
    } catch {
      toast(resolveExploreVisibilityCopy(locale).failed);
      return false;
    } finally {
      setSaving(false);
    }
  }, [locale]);
  return { saving, save };
}

export function ExploreVisibilitySwitch({ locale, hidden, onChange, className = "" }: {
  locale: string;
  hidden: boolean;
  /** Called at once with the new value, and again with the old one when it could not be saved. */
  onChange: (hidden: boolean) => void;
  className?: string;
}) {
  const copy = resolveExploreVisibilityCopy(locale);
  const { saving, save } = useSaveExploreHidden(locale);
  const toggle = async () => {
    onChange(!hidden);
    if (!(await save(!hidden))) onChange(hidden);
  };
  return (
    <div className={`flex items-center gap-3 ${className}`}>
      <Eye size={20} strokeWidth={2} className="shrink-0 text-gray-600" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="text-[15px] font-semibold text-slate-900">{copy.title}</p>
        <p className="mt-0.5 text-[12px] leading-relaxed text-gray-500">{copy.hint}</p>
      </div>
      <button
        type="button"
        role="switch"
        data-qa="explore-visibility-switch"
        aria-checked={!hidden}
        aria-label={copy.title}
        disabled={saving}
        onClick={() => void toggle()}
        className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors disabled:opacity-60 ${hidden ? "bg-gray-300" : "bg-amber-500"}`}
      >
        <span
          className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${hidden ? "translate-x-1 rtl:-translate-x-1" : "translate-x-6 rtl:-translate-x-6"}`}
          aria-hidden="true"
        />
      </button>
    </div>
  );
}
