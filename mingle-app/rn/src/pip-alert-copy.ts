import { resolvePrimaryUiLocaleTag, type PrimaryUiLocale } from "../../src/i18n/mingle-locales";

/**
 * The alert when Picture in Picture cannot start, in the device language
 * (2026-12-02: it was English for everyone, with the native error text).
 */
const COPY: Record<PrimaryUiLocale, { title: string; body: string }> = {
  ko: { title: "PIP 모드를 쓸 수 없어요", body: "잠시 후 다시 시도해 주세요." },
  en: { title: "Picture in Picture unavailable", body: "Please try again in a moment." },
  ja: { title: "ピクチャ・イン・ピクチャを使えません", body: "しばらくしてからもう一度お試しください。" },
  "zh-CN": { title: "无法使用画中画", body: "请稍后再试。" },
  "zh-TW": { title: "無法使用子母畫面", body: "請稍後再試。" },
  fr: { title: "Image dans l'image indisponible", body: "Réessayez dans un instant." },
  de: { title: "Bild-in-Bild nicht verfügbar", body: "Bitte versuch es gleich noch einmal." },
  es: { title: "Imagen en imagen no disponible", body: "Vuelve a intentarlo en un momento." },
  pt: { title: "Picture-in-Picture indisponível", body: "Tente novamente em instantes." },
  it: { title: "Picture in Picture non disponibile", body: "Riprova tra un attimo." },
  ru: { title: "Режим «картинка в картинке» недоступен", body: "Попробуйте ещё раз чуть позже." },
  ar: { title: "صورة داخل صورة غير متاحة", body: "حاول مرة أخرى بعد قليل." },
  hi: { title: "पिक्चर-इन-पिक्चर उपलब्ध नहीं है", body: "कृपया थोड़ी देर बाद फिर कोशिश करें।" },
  th: { title: "ใช้ภาพซ้อนภาพไม่ได้", body: "โปรดลองอีกครั้งในอีกสักครู่" },
  vi: { title: "Không dùng được Hình trong hình", body: "Vui lòng thử lại sau giây lát." },
};

export function getPipAlertCopy(rawLocaleTag: string): { title: string; body: string } {
  return COPY[resolvePrimaryUiLocaleTag(rawLocaleTag) ?? "en"] ?? COPY.en;
}
