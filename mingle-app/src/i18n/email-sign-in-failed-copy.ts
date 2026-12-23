import { resolvePrimaryUiLocaleTag, type PrimaryUiLocale } from "@/i18n/mingle-locales";

export type EmailSignInFailedCopy = {
  /** Does not say whether the address has an account. */
  message: string;
  signUp: string;
};

/** Under the email sign-in form: many who failed there had never made an account (2026-12-24). */
const COPY: Record<PrimaryUiLocale, EmailSignInFailedCopy> = {
  ko: { message: "이메일이나 비밀번호가 맞지 않아요. 아직 가입하지 않았다면 먼저 가입해 주세요.", signUp: "이 이메일로 가입하기" },
  en: { message: "The email or password isn't right. If you haven't signed up yet, create an account first.", signUp: "Sign up with this email" },
  ja: { message: "メールアドレスかパスワードが正しくありません。まだ登録していない場合は、先に登録してください。", signUp: "このメールで登録する" },
  "zh-CN": { message: "邮箱或密码不正确。如果还没有注册，请先注册。", signUp: "用此邮箱注册" },
  "zh-TW": { message: "電子郵件或密碼不正確。如果還沒有註冊，請先註冊。", signUp: "用此電子郵件註冊" },
  fr: { message: "L'e-mail ou le mot de passe est incorrect. Si vous n'avez pas encore de compte, créez-en un d'abord.", signUp: "S'inscrire avec cet e-mail" },
  de: { message: "E-Mail oder Passwort stimmt nicht. Wenn du noch kein Konto hast, erstelle zuerst eins.", signUp: "Mit dieser E-Mail registrieren" },
  es: { message: "El correo o la contraseña no son correctos. Si aún no tienes cuenta, créala primero.", signUp: "Registrarme con este correo" },
  pt: { message: "O e-mail ou a senha não estão corretos. Se você ainda não tem conta, crie uma primeiro.", signUp: "Criar conta com este e-mail" },
  it: { message: "L'e-mail o la password non sono corrette. Se non hai ancora un account, creane prima uno.", signUp: "Registrati con questa e-mail" },
  ru: { message: "Неверная почта или пароль. Если вы ещё не зарегистрированы, сначала создайте аккаунт.", signUp: "Зарегистрироваться с этой почтой" },
  ar: { message: "البريد الإلكتروني أو كلمة المرور غير صحيحة. إذا لم تسجّل بعد، فأنشئ حسابًا أولًا.", signUp: "التسجيل بهذا البريد" },
  hi: { message: "ईमेल या पासवर्ड सही नहीं है। अगर आपने अभी तक साइन अप नहीं किया है, तो पहले अकाउंट बनाएँ।", signUp: "इस ईमेल से साइन अप करें" },
  th: { message: "อีเมลหรือรหัสผ่านไม่ถูกต้อง หากยังไม่ได้สมัคร โปรดสร้างบัญชีก่อน", signUp: "สมัครด้วยอีเมลนี้" },
  vi: { message: "Email hoặc mật khẩu không đúng. Nếu bạn chưa đăng ký, hãy tạo tài khoản trước.", signUp: "Đăng ký bằng email này" },
};

export function resolveEmailSignInFailedCopy(rawLocale: string): EmailSignInFailedCopy {
  return COPY[resolvePrimaryUiLocaleTag(rawLocale) ?? "en"];
}
