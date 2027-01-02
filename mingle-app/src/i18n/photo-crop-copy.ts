import { resolvePrimaryUiLocaleTag, type PrimaryUiLocale } from "@/i18n/mingle-locales";

/** The crop screen of a photo about to be posted (owner, 2027-01-02). */
export type PhotoCropCopy = { crop: string; cancel: string; done: string; free: string; reset: string; failed: string };

const ROWS: Record<PrimaryUiLocale, [crop: string, cancel: string, done: string, free: string, reset: string, failed: string]> = {
  ko: ["자르기", "취소", "완료", "자유", "원래대로", "사진을 자르지 못했어요. 다시 해 주세요."],
  en: ["Crop", "Cancel", "Done", "Free", "Reset", "Could not crop the photo. Please try again."],
  ja: ["切り抜き", "キャンセル", "完了", "自由", "元に戻す", "写真を切り抜けませんでした。もう一度お試しください。"],
  "zh-CN": ["裁剪", "取消", "完成", "自由", "还原", "无法裁剪照片，请重试。"],
  "zh-TW": ["裁切", "取消", "完成", "自由", "還原", "無法裁切照片，請再試一次。"],
  fr: ["Recadrer", "Annuler", "OK", "Libre", "Rétablir", "Impossible de recadrer la photo. Réessayez."],
  de: ["Zuschneiden", "Abbrechen", "Fertig", "Frei", "Zurücksetzen", "Das Foto konnte nicht zugeschnitten werden. Bitte versuche es noch einmal."],
  es: ["Recortar", "Cancelar", "Listo", "Libre", "Restablecer", "No se pudo recortar la foto. Inténtalo de nuevo."],
  pt: ["Cortar", "Cancelar", "Concluir", "Livre", "Redefinir", "Não foi possível cortar a foto. Tente de novo."],
  it: ["Ritaglia", "Annulla", "Fine", "Libero", "Ripristina", "Impossibile ritagliare la foto. Riprova."],
  ru: ["Обрезать", "Отмена", "Готово", "Свободно", "Сбросить", "Не удалось обрезать фото. Попробуйте ещё раз."],
  ar: ["قص", "إلغاء", "تم", "حر", "إعادة ضبط", "تعذّر قص الصورة. حاول مرة أخرى."],
  hi: ["क्रॉप करें", "रद्द करें", "हो गया", "फ़्री", "रीसेट करें", "फ़ोटो क्रॉप नहीं हो सकी। फिर से कोशिश करें।"],
  th: ["ครอบตัด", "ยกเลิก", "เสร็จ", "อิสระ", "รีเซ็ต", "ครอบตัดรูปไม่ได้ ลองอีกครั้ง"],
  vi: ["Cắt ảnh", "Hủy", "Xong", "Tự do", "Đặt lại", "Không cắt được ảnh. Hãy thử lại."],
};

export function photoCropCopy(rawLocale: string): PhotoCropCopy {
  const [crop, cancel, done, free, reset, failed] = ROWS[resolvePrimaryUiLocaleTag(rawLocale) ?? "en"] ?? ROWS.en;
  return { crop, cancel, done, free, reset, failed };
}
