import { resolveAppSupportedLocaleTag } from "@/i18n/mingle-locales";

export type TextDirection = "ltr" | "rtl";

/** App-supported locales written right to left. */
export const RTL_LOCALES = ["ar", "he", "fa", "ur"] as const;

const RTL_BASE_LANGUAGES = new Set<string>(RTL_LOCALES);

export function isRtlLocale(locale: string | null | undefined): boolean {
  if (!locale) return false;
  const resolved = resolveAppSupportedLocaleTag(locale) ?? locale;
  const base = resolved.split(/[-_]/)[0]?.toLowerCase() ?? "";
  return RTL_BASE_LANGUAGES.has(base);
}

export function getLocaleDirection(locale: string | null | undefined): TextDirection {
  return isRtlLocale(locale) ? "rtl" : "ltr";
}

/**
 * Where the knob of an on/off switch stands (`start-0.5`, 20 px of travel).
 * It rests at the start of the switch, which is its right end in a
 * right-to-left page, so there it goes left when switched on.
 */
export function switchKnobTransform(on: boolean, locale: string | null | undefined): string {
  if (!on) return "translateX(0px)";
  return isRtlLocale(locale) ? "translateX(-20px)" : "translateX(20px)";
}

/**
 * Request header the proxy sets with the route's locale, so the root layout
 * (which has no route params) can render `<html lang dir>` on the server.
 */
export const LOCALE_REQUEST_HEADER = "x-mingle-locale";
