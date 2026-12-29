import { resolvePrimaryUiLocaleTag, type PrimaryUiLocale } from "@/i18n/mingle-locales";

/**
 * My page's card for the two optional checks (owner, 2026-12-29: "번호인증하기,
 * 얼굴인증하기 인증을 하고나면 더 쉽게 친해질 수 있어요!").
 */
export type VerifyInviteCopy = { title: string; body: string; face: string; phone: string };

const COPY: Record<PrimaryUiLocale, VerifyInviteCopy> = {
  ko: { title: "인증하면 더 쉽게 친해질 수 있어요!", body: "내 프로필에 인증 표시가 붙어요.", face: "얼굴 인증하기", phone: "번호 인증하기" },
  en: { title: "Get verified and make friends more easily!", body: "Your profile gets a verified mark.", face: "Verify my face", phone: "Verify my number" },
  ja: { title: "認証すると、もっと仲良くなりやすくなります！", body: "プロフィールに認証マークが付きます。", face: "顔を認証する", phone: "番号を認証する" },
  "zh-CN": { title: "完成认证，更容易交到朋友！", body: "你的主页会显示认证标志。", face: "认证人脸", phone: "认证手机号" },
  "zh-TW": { title: "完成認證，更容易交到朋友！", body: "你的個人檔案會顯示認證標誌。", face: "認證臉部", phone: "認證手機號碼" },
  fr: { title: "Faites-vous vérifier et liez-vous plus facilement !", body: "Votre profil affiche un badge vérifié.", face: "Vérifier mon visage", phone: "Vérifier mon numéro" },
  de: { title: "Verifiziere dich und finde leichter Freunde!", body: "Dein Profil bekommt ein Abzeichen.", face: "Gesicht bestätigen", phone: "Nummer bestätigen" },
  es: { title: "¡Verifícate y haz amigos más fácilmente!", body: "Tu perfil mostrará una insignia.", face: "Verificar mi cara", phone: "Verificar mi número" },
  pt: { title: "Verifique-se e faça amigos com mais facilidade!", body: "Seu perfil ganha um selo de verificado.", face: "Verificar meu rosto", phone: "Verificar meu número" },
  it: { title: "Verificati e fai amicizia più facilmente!", body: "Il tuo profilo mostrerà un badge.", face: "Verifica il volto", phone: "Verifica il numero" },
  ru: { title: "С подтверждением подружиться проще!", body: "В профиле появится отметка.", face: "Подтвердить лицо", phone: "Подтвердить номер" },
  ar: { title: "وثّق حسابك لتكوّن صداقات بسهولة أكبر!", body: "ستظهر علامة التوثيق في ملفك الشخصي.", face: "توثيق وجهي", phone: "توثيق رقمي" },
  hi: { title: "वेरिफ़ाई करें और आसानी से दोस्त बनाएँ!", body: "आपकी प्रोफ़ाइल पर वेरिफ़ाइड निशान दिखेगा।", face: "चेहरा वेरिफ़ाई करें", phone: "नंबर वेरिफ़ाई करें" },
  th: { title: "ยืนยันตัวตนแล้วเป็นเพื่อนกันได้ง่ายขึ้น!", body: "โปรไฟล์ของคุณจะมีเครื่องหมายยืนยัน", face: "ยืนยันใบหน้า", phone: "ยืนยันเบอร์โทร" },
  vi: { title: "Xác minh để kết bạn dễ hơn!", body: "Hồ sơ của bạn sẽ có dấu xác minh.", face: "Xác minh khuôn mặt", phone: "Xác minh số điện thoại" },
};

export const VERIFY_INVITE_COPY_LOCALES = Object.keys(COPY);

export function resolveVerifyInviteCopy(rawLocale: string): VerifyInviteCopy {
  return COPY[resolvePrimaryUiLocaleTag(rawLocale) ?? "en"] ?? COPY.en;
}
