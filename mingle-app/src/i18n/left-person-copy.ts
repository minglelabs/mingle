import { resolvePrimaryUiLocaleTag, type PrimaryUiLocale } from "@/i18n/mingle-locales";

/** The box behind "<name> left" in a room: their profile, and asking them back in. */
export type LeftPersonCopy = { viewProfile: string; inviteAgain: string; invited: string; failed: string };

const COPY: Record<PrimaryUiLocale, LeftPersonCopy> = {
  ko: { viewProfile: "프로필 보기", inviteAgain: "다시 초대하기", invited: "초대했어요", failed: "초대하지 못했어요. 잠시 후 다시 시도해 주세요." },
  en: { viewProfile: "View profile", inviteAgain: "Invite again", invited: "Invited", failed: "Could not invite. Please try again." },
  ja: { viewProfile: "プロフィールを見る", inviteAgain: "もう一度招待", invited: "招待しました", failed: "招待できませんでした。もう一度お試しください。" },
  "zh-CN": { viewProfile: "查看资料", inviteAgain: "再次邀请", invited: "已邀请", failed: "邀请失败，请稍后再试。" },
  "zh-TW": { viewProfile: "查看個人檔案", inviteAgain: "再次邀請", invited: "已邀請", failed: "邀請失敗，請稍後再試。" },
  fr: { viewProfile: "Voir le profil", inviteAgain: "Réinviter", invited: "Invitation envoyée", failed: "L’invitation n’est pas partie. Réessayez." },
  de: { viewProfile: "Profil ansehen", inviteAgain: "Erneut einladen", invited: "Eingeladen", failed: "Einladen hat nicht geklappt. Versuche es noch einmal." },
  es: { viewProfile: "Ver perfil", inviteAgain: "Invitar de nuevo", invited: "Invitación enviada", failed: "No se pudo invitar. Inténtalo de nuevo." },
  pt: { viewProfile: "Ver perfil", inviteAgain: "Convidar de novo", invited: "Convite enviado", failed: "Não foi possível convidar. Tente de novo." },
  it: { viewProfile: "Vedi profilo", inviteAgain: "Invita di nuovo", invited: "Invito inviato", failed: "Invito non riuscito. Riprova." },
  ru: { viewProfile: "Посмотреть профиль", inviteAgain: "Пригласить снова", invited: "Приглашение отправлено", failed: "Не удалось пригласить. Попробуйте ещё раз." },
  ar: { viewProfile: "عرض الملف الشخصي", inviteAgain: "دعوة مجددًا", invited: "تمت الدعوة", failed: "تعذّرت الدعوة. حاول مرة أخرى." },
  hi: { viewProfile: "प्रोफ़ाइल देखें", inviteAgain: "फिर से बुलाएँ", invited: "बुला लिया", failed: "नहीं बुला सके। फिर से कोशिश करें।" },
  th: { viewProfile: "ดูโปรไฟล์", inviteAgain: "เชิญอีกครั้ง", invited: "เชิญแล้ว", failed: "เชิญไม่สำเร็จ ลองอีกครั้ง" },
  vi: { viewProfile: "Xem hồ sơ", inviteAgain: "Mời lại", invited: "Đã mời", failed: "Không mời được. Hãy thử lại." },
};

export function leftPersonCopy(rawLocale: string): LeftPersonCopy {
  return COPY[resolvePrimaryUiLocaleTag(rawLocale) ?? "en"] ?? COPY.en;
}
