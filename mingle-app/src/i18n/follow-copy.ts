import { resolvePrimaryUiLocaleTag, type PrimaryUiLocale } from "@/i18n/mingle-locales";

/**
 * The words on every follow button (owner, 2027-01-02: "팔로우 했을 때 팔로잉이라고
 * 하는 게 좀 헷갈리거든 … 인스타그램이랑 똑같이 … 팔로우 중이라고 해도 되고
 * 명확하게"). One place, so a screen cannot have its own word.
 */
export type FollowCopy = {
  follow: string;
  /** The state after: a check stands in front of it. */
  following: string;
  /** For somebody who follows the reader already. */
  followBack: string;
  unfollow: string;
  cancel: string;
};

const ROWS: Record<PrimaryUiLocale, [follow: string, following: string, followBack: string, unfollow: string, cancel: string]> = {
  ko: ["팔로우", "팔로우 중", "맞팔로우", "팔로우 취소", "닫기"],
  en: ["Follow", "Following", "Follow back", "Unfollow", "Cancel"],
  ja: ["フォロー", "フォロー中", "フォローバック", "フォローをやめる", "キャンセル"],
  "zh-CN": ["关注", "已关注", "回关", "取消关注", "返回"],
  "zh-TW": ["追蹤", "追蹤中", "回追", "取消追蹤", "返回"],
  fr: ["Suivre", "Abonné", "Suivre en retour", "Ne plus suivre", "Annuler"],
  de: ["Folgen", "Gefolgt", "Zurückfolgen", "Nicht mehr folgen", "Abbrechen"],
  es: ["Seguir", "Siguiendo", "Seguir también", "Dejar de seguir", "Cancelar"],
  pt: ["Seguir", "Seguindo", "Seguir de volta", "Deixar de seguir", "Cancelar"],
  it: ["Segui", "Segui già", "Segui anche tu", "Non seguire più", "Annulla"],
  ru: ["Подписаться", "Вы подписаны", "Подписаться в ответ", "Отписаться", "Отмена"],
  ar: ["متابعة", "تتابعه", "رد المتابعة", "إلغاء المتابعة", "رجوع"],
  hi: ["फ़ॉलो करें", "फ़ॉलो किया", "फ़ॉलो बैक करें", "अनफ़ॉलो करें", "रद्द करें"],
  th: ["ติดตาม", "กำลังติดตาม", "ติดตามกลับ", "เลิกติดตาม", "ยกเลิก"],
  vi: ["Theo dõi", "Đang theo dõi", "Theo dõi lại", "Bỏ theo dõi", "Hủy"],
};

export function followCopy(rawLocale: string): FollowCopy {
  const [follow, following, followBack, unfollow, cancel] = ROWS[resolvePrimaryUiLocaleTag(rawLocale) ?? "en"] ?? ROWS.en;
  return { follow, following, followBack, unfollow, cancel };
}
