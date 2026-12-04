import { resolvePrimaryUiLocaleTag, type PrimaryUiLocale } from "@/i18n/mingle-locales";

/** Accessible name of the "Abc" button next to a name (name-pronunciation-button.tsx). */
const COPY: Record<PrimaryUiLocale, string> = {
  ko: "발음",
  en: "Pronunciation",
  ja: "発音",
  "zh-CN": "发音",
  "zh-TW": "發音",
  fr: "Prononciation",
  de: "Aussprache",
  es: "Pronunciación",
  pt: "Pronúncia",
  it: "Pronuncia",
  ru: "Произношение",
  ar: "النطق",
  hi: "उच्चारण",
  th: "การออกเสียง",
  vi: "Phát âm",
};

export const NAME_PRONUNCIATION_COPY_LOCALES = Object.keys(COPY);

export function resolveNamePronunciationLabel(rawLocale: string): string {
  const locale = resolvePrimaryUiLocaleTag(rawLocale) ?? "en";
  return COPY[locale] ?? COPY.en;
}
