import { resolvePrimaryUiLocaleTag, type PrimaryUiLocale } from "@/i18n/mingle-locales";

/** Copy for a profile's own SNS accounts (src/lib/social-links.ts). Platform names stay as they are. */
export type SocialLinksCopy = {
  /** The add button on My page when none is set. */
  add: string;
  /** The edit button next to the icons on My page. */
  edit: string;
  title: string;
  body: string;
  placeholder: string;
  save: string;
  cancel: string;
  /** {platform}: the platform name. */
  invalid: string;
  saveError: string;
  /** Shown after a tap copied the handle (older iOS app, where the link cannot open outside). */
  copied: string;
};

const COPY: Record<PrimaryUiLocale, SocialLinksCopy> = {
  ko: { add: "SNS 추가", edit: "SNS 편집", title: "내 SNS", body: "아이디나 프로필 링크를 넣으면 프로필에 아이콘으로 보여요. 비워 두면 안 보여요.", placeholder: "@아이디", save: "저장", cancel: "취소", invalid: "{platform} 아이디를 다시 확인해 주세요", saveError: "저장하지 못했어요. 다시 시도해 주세요.", copied: "아이디를 복사했어요" },
  en: { add: "Add socials", edit: "Edit socials", title: "My socials", body: "Add a username or profile link and it shows as an icon on your profile. Leave it empty to hide it.", placeholder: "@username", save: "Save", cancel: "Cancel", invalid: "Check your {platform} username", saveError: "Couldn't save. Please try again.", copied: "Username copied" },
  ja: { add: "SNSを追加", edit: "SNSを編集", title: "わたしのSNS", body: "IDかプロフィールのリンクを入れると、プロフィールにアイコンで表示されます。空欄なら表示されません。", placeholder: "@ID", save: "保存", cancel: "キャンセル", invalid: "{platform}のIDを確認してください", saveError: "保存できませんでした。もう一度お試しください。", copied: "IDをコピーしました" },
  "zh-CN": { add: "添加社交账号", edit: "编辑社交账号", title: "我的社交账号", body: "填写用户名或主页链接后，会以图标显示在你的主页上。留空则不显示。", placeholder: "@用户名", save: "保存", cancel: "取消", invalid: "请检查你的 {platform} 用户名", saveError: "保存失败，请重试。", copied: "已复制用户名" },
  "zh-TW": { add: "新增社群帳號", edit: "編輯社群帳號", title: "我的社群帳號", body: "填入使用者名稱或個人頁連結後，會以圖示顯示在你的個人檔案上。留空就不顯示。", placeholder: "@使用者名稱", save: "儲存", cancel: "取消", invalid: "請確認你的 {platform} 使用者名稱", saveError: "無法儲存，請再試一次。", copied: "已複製使用者名稱" },
  fr: { add: "Ajouter mes réseaux", edit: "Modifier mes réseaux", title: "Mes réseaux", body: "Ajoutez un nom d’utilisateur ou un lien de profil : il s’affiche en icône sur votre profil. Laissez vide pour le masquer.", placeholder: "@nom", save: "Enregistrer", cancel: "Annuler", invalid: "Vérifiez votre nom d’utilisateur {platform}", saveError: "Échec de l’enregistrement. Réessayez.", copied: "Nom d’utilisateur copié" },
  de: { add: "Socials hinzufügen", edit: "Socials bearbeiten", title: "Meine Socials", body: "Gib einen Nutzernamen oder Profillink ein, dann erscheint er als Symbol in deinem Profil. Leer lassen, um ihn auszublenden.", placeholder: "@name", save: "Speichern", cancel: "Abbrechen", invalid: "Prüfe deinen {platform}-Nutzernamen", saveError: "Speichern fehlgeschlagen. Bitte erneut versuchen.", copied: "Nutzername kopiert" },
  es: { add: "Añadir redes", edit: "Editar redes", title: "Mis redes", body: "Añade tu usuario o el enlace de tu perfil y aparecerá como icono en tu perfil. Déjalo vacío para ocultarlo.", placeholder: "@usuario", save: "Guardar", cancel: "Cancelar", invalid: "Revisa tu usuario de {platform}", saveError: "No se pudo guardar. Inténtalo de nuevo.", copied: "Usuario copiado" },
  pt: { add: "Adicionar redes", edit: "Editar redes", title: "Minhas redes", body: "Adicione seu usuário ou o link do perfil e ele aparece como ícone no seu perfil. Deixe vazio para esconder.", placeholder: "@usuário", save: "Salvar", cancel: "Cancelar", invalid: "Confira seu usuário do {platform}", saveError: "Não foi possível salvar. Tente de novo.", copied: "Usuário copiado" },
  it: { add: "Aggiungi social", edit: "Modifica social", title: "I miei social", body: "Inserisci un nome utente o il link del profilo: comparirà come icona sul tuo profilo. Lascia vuoto per nasconderlo.", placeholder: "@nome", save: "Salva", cancel: "Annulla", invalid: "Controlla il tuo nome utente {platform}", saveError: "Salvataggio non riuscito. Riprova.", copied: "Nome utente copiato" },
  ru: { add: "Добавить соцсети", edit: "Изменить соцсети", title: "Мои соцсети", body: "Укажите имя пользователя или ссылку на профиль — в профиле появится значок. Оставьте пустым, чтобы скрыть.", placeholder: "@имя", save: "Сохранить", cancel: "Отмена", invalid: "Проверьте имя пользователя {platform}", saveError: "Не удалось сохранить. Попробуйте ещё раз.", copied: "Имя пользователя скопировано" },
  ar: { add: "إضافة حساباتي", edit: "تعديل حساباتي", title: "حساباتي على التواصل", body: "أضف اسم المستخدم أو رابط الملف الشخصي ليظهر كأيقونة في ملفك. اتركه فارغًا لإخفائه.", placeholder: "@اسم_المستخدم", save: "حفظ", cancel: "إلغاء", invalid: "تحقّق من اسم المستخدم في {platform}", saveError: "تعذّر الحفظ. حاول مرة أخرى.", copied: "تم نسخ اسم المستخدم" },
  hi: { add: "सोशल जोड़ें", edit: "सोशल बदलें", title: "मेरे सोशल", body: "यूज़रनेम या प्रोफ़ाइल लिंक डालें, वह आपकी प्रोफ़ाइल पर आइकन की तरह दिखेगा। छिपाने के लिए खाली छोड़ें।", placeholder: "@यूज़रनेम", save: "सेव करें", cancel: "रद्द करें", invalid: "अपना {platform} यूज़रनेम जाँचें", saveError: "सेव नहीं हो सका। फिर से कोशिश करें।", copied: "यूज़रनेम कॉपी हो गया" },
  th: { add: "เพิ่มโซเชียล", edit: "แก้ไขโซเชียล", title: "โซเชียลของฉัน", body: "ใส่ชื่อผู้ใช้หรือลิงก์โปรไฟล์ แล้วจะแสดงเป็นไอคอนบนโปรไฟล์ ปล่อยว่างไว้ถ้าไม่ต้องการแสดง", placeholder: "@ชื่อผู้ใช้", save: "บันทึก", cancel: "ยกเลิก", invalid: "ตรวจสอบชื่อผู้ใช้ {platform} อีกครั้ง", saveError: "บันทึกไม่สำเร็จ ลองอีกครั้ง", copied: "คัดลอกชื่อผู้ใช้แล้ว" },
  vi: { add: "Thêm mạng xã hội", edit: "Sửa mạng xã hội", title: "Mạng xã hội của tôi", body: "Nhập tên người dùng hoặc liên kết hồ sơ, nó sẽ hiện thành biểu tượng trên hồ sơ của bạn. Để trống để ẩn.", placeholder: "@tên", save: "Lưu", cancel: "Hủy", invalid: "Kiểm tra lại tên người dùng {platform}", saveError: "Không lưu được. Vui lòng thử lại.", copied: "Đã sao chép tên người dùng" },
};

export const SOCIAL_LINKS_COPY_LOCALES = Object.keys(COPY);

export function resolveSocialLinksCopy(rawLocale: string): SocialLinksCopy {
  const locale = resolvePrimaryUiLocaleTag(rawLocale) ?? "en";
  return COPY[locale] ?? COPY.en;
}
