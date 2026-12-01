import { resolvePrimaryUiLocaleTag, type PrimaryUiLocale } from "@/i18n/mingle-locales";

// The password reset email, in the language the member asked for it in.
// Any other app language reads the English.

export type PasswordResetEmailCopy = {
  subject: string;
  heading: string;
  intro: string;
  linkLabel: string;
  ignoreNote: string;
};

export const PASSWORD_RESET_EMAIL_COPY: Record<PrimaryUiLocale, PasswordResetEmailCopy> = {
  ko: {
    subject: "HashChat 비밀번호 재설정",
    heading: "HashChat 비밀번호 재설정",
    intro: "계정의 비밀번호 재설정 요청을 받았어요.",
    linkLabel: "비밀번호 재설정하기",
    ignoreNote: "직접 요청하지 않았다면 이 메일은 무시해도 돼요.",
  },
  en: {
    subject: "Reset your HashChat password",
    heading: "HashChat password reset",
    intro: "A password reset request was received for your account.",
    linkLabel: "Reset password",
    ignoreNote: "If you did not request this, you can ignore this email.",
  },
  ja: {
    subject: "HashChatのパスワード再設定",
    heading: "HashChatのパスワード再設定",
    intro: "アカウントのパスワード再設定のリクエストを受け付けました。",
    linkLabel: "パスワードを再設定する",
    ignoreNote: "心当たりがない場合は、このメールを無視してください。",
  },
  "zh-CN": {
    subject: "重置你的 HashChat 密码",
    heading: "HashChat 密码重置",
    intro: "我们收到了重置你账号密码的请求。",
    linkLabel: "重置密码",
    ignoreNote: "如果这不是你本人操作，请忽略这封邮件。",
  },
  "zh-TW": {
    subject: "重設你的 HashChat 密碼",
    heading: "HashChat 密碼重設",
    intro: "我們收到了重設你帳號密碼的請求。",
    linkLabel: "重設密碼",
    ignoreNote: "如果這不是你本人操作，請忽略這封郵件。",
  },
  fr: {
    subject: "Réinitialisez votre mot de passe HashChat",
    heading: "Réinitialisation du mot de passe HashChat",
    intro: "Nous avons reçu une demande de réinitialisation du mot de passe de votre compte.",
    linkLabel: "Réinitialiser le mot de passe",
    ignoreNote: "Si vous n'êtes pas à l'origine de cette demande, ignorez cet e-mail.",
  },
  de: {
    subject: "Setze dein HashChat-Passwort zurück",
    heading: "HashChat-Passwort zurücksetzen",
    intro: "Wir haben eine Anfrage erhalten, das Passwort deines Kontos zurückzusetzen.",
    linkLabel: "Passwort zurücksetzen",
    ignoreNote: "Wenn du das nicht angefordert hast, kannst du diese E-Mail ignorieren.",
  },
  es: {
    subject: "Restablece tu contraseña de HashChat",
    heading: "Restablecer contraseña de HashChat",
    intro: "Recibimos una solicitud para restablecer la contraseña de tu cuenta.",
    linkLabel: "Restablecer contraseña",
    ignoreNote: "Si no lo solicitaste, puedes ignorar este correo.",
  },
  pt: {
    subject: "Redefina sua senha do HashChat",
    heading: "Redefinição de senha do HashChat",
    intro: "Recebemos um pedido para redefinir a senha da sua conta.",
    linkLabel: "Redefinir senha",
    ignoreNote: "Se não foi você, pode ignorar este e-mail.",
  },
  it: {
    subject: "Reimposta la password di HashChat",
    heading: "Reimpostazione password HashChat",
    intro: "Abbiamo ricevuto una richiesta di reimpostare la password del tuo account.",
    linkLabel: "Reimposta password",
    ignoreNote: "Se non l'hai richiesto tu, puoi ignorare questa email.",
  },
  ru: {
    subject: "Сброс пароля HashChat",
    heading: "Сброс пароля HashChat",
    intro: "Мы получили запрос на сброс пароля вашего аккаунта.",
    linkLabel: "Сбросить пароль",
    ignoreNote: "Если вы не отправляли запрос, просто проигнорируйте это письмо.",
  },
  ar: {
    subject: "إعادة تعيين كلمة مرور HashChat",
    heading: "إعادة تعيين كلمة مرور HashChat",
    intro: "تلقّينا طلبًا لإعادة تعيين كلمة مرور حسابك.",
    linkLabel: "إعادة تعيين كلمة المرور",
    ignoreNote: "إذا لم تطلب ذلك، يمكنك تجاهل هذه الرسالة.",
  },
  hi: {
    subject: "अपना HashChat पासवर्ड रीसेट करें",
    heading: "HashChat पासवर्ड रीसेट",
    intro: "आपके अकाउंट का पासवर्ड रीसेट करने का अनुरोध मिला है।",
    linkLabel: "पासवर्ड रीसेट करें",
    ignoreNote: "अगर आपने यह अनुरोध नहीं किया, तो इस ईमेल को अनदेखा करें।",
  },
  th: {
    subject: "รีเซ็ตรหัสผ่าน HashChat ของคุณ",
    heading: "รีเซ็ตรหัสผ่าน HashChat",
    intro: "เราได้รับคำขอรีเซ็ตรหัสผ่านสำหรับบัญชีของคุณ",
    linkLabel: "รีเซ็ตรหัสผ่าน",
    ignoreNote: "หากคุณไม่ได้ขอ ไม่ต้องสนใจอีเมลนี้",
  },
  vi: {
    subject: "Đặt lại mật khẩu HashChat",
    heading: "Đặt lại mật khẩu HashChat",
    intro: "Chúng tôi đã nhận được yêu cầu đặt lại mật khẩu cho tài khoản của bạn.",
    linkLabel: "Đặt lại mật khẩu",
    ignoreNote: "Nếu bạn không yêu cầu, hãy bỏ qua email này.",
  },
};

export function resolvePasswordResetEmailLocale(locale: string | null | undefined): PrimaryUiLocale {
  return (locale && resolvePrimaryUiLocaleTag(locale)) || "en";
}

export function resolvePasswordResetEmailCopy(locale: string | null | undefined): PasswordResetEmailCopy {
  return PASSWORD_RESET_EMAIL_COPY[resolvePasswordResetEmailLocale(locale)];
}
