import { resolvePrimaryUiLocaleTag, type PrimaryUiLocale } from "@/i18n/mingle-locales";

export type ReturnToAppCopy = {
  signedIn: string;
  hint: string;
  open: string;
};

/** The browser page after a Google / Apple sign-in of the app; some Android browsers wait there for a tap. */
const COPY: Record<PrimaryUiLocale, ReturnToAppCopy> = {
  ko: { signedIn: "로그인됐어요", hint: "앱이 저절로 열리지 않으면 아래 버튼을 눌러 주세요.", open: "HashChat 열기" },
  en: { signedIn: "You're signed in", hint: "If the app doesn't open by itself, tap the button below.", open: "Open HashChat" },
  ja: { signedIn: "ログインしました", hint: "アプリが自動で開かない場合は、下のボタンを押してください。", open: "HashChatを開く" },
  "zh-CN": { signedIn: "登录成功", hint: "如果应用没有自动打开，请点击下方按钮。", open: "打开 HashChat" },
  "zh-TW": { signedIn: "登入成功", hint: "如果應用程式沒有自動開啟，請點選下方按鈕。", open: "開啟 HashChat" },
  fr: { signedIn: "Vous êtes connecté(e)", hint: "Si l'application ne s'ouvre pas toute seule, touchez le bouton ci-dessous.", open: "Ouvrir HashChat" },
  de: { signedIn: "Du bist angemeldet", hint: "Falls sich die App nicht von selbst öffnet, tippe auf den Button unten.", open: "HashChat öffnen" },
  es: { signedIn: "Has iniciado sesión", hint: "Si la app no se abre sola, toca el botón de abajo.", open: "Abrir HashChat" },
  pt: { signedIn: "Você entrou", hint: "Se o app não abrir sozinho, toque no botão abaixo.", open: "Abrir o HashChat" },
  it: { signedIn: "Accesso effettuato", hint: "Se l'app non si apre da sola, tocca il pulsante qui sotto.", open: "Apri HashChat" },
  ru: { signedIn: "Вы вошли", hint: "Если приложение не открылось само, нажмите кнопку ниже.", open: "Открыть HashChat" },
  ar: { signedIn: "تم تسجيل الدخول", hint: "إذا لم يُفتح التطبيق تلقائيًا، فاضغط على الزر أدناه.", open: "فتح HashChat" },
  hi: { signedIn: "आप साइन इन हो गए हैं", hint: "अगर ऐप अपने आप न खुले, तो नीचे दिया बटन दबाएँ।", open: "HashChat खोलें" },
  th: { signedIn: "เข้าสู่ระบบแล้ว", hint: "หากแอปไม่เปิดเอง แตะปุ่มด้านล่าง", open: "เปิด HashChat" },
  vi: { signedIn: "Bạn đã đăng nhập", hint: "Nếu ứng dụng không tự mở, hãy nhấn nút bên dưới.", open: "Mở HashChat" },
};

export function resolveReturnToAppCopy(rawLocale: string): ReturnToAppCopy {
  return COPY[resolvePrimaryUiLocaleTag(rawLocale) ?? "en"];
}
