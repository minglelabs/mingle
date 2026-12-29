import { resolvePrimaryUiLocaleTag, type PrimaryUiLocale } from "@/i18n/mingle-locales";

/** Copy for the one-field screen that asks an account made with a phone number for its name. */
export type NameStepCopy = { title: string; body: string; placeholder: string };

const COPY: Record<PrimaryUiLocale, NameStepCopy> = {
  ko: { title: "이름을 알려 주세요", body: "다른 사람에게 이 이름으로 보여요. 나중에 바꿀 수 있어요.", placeholder: "이름 또는 닉네임" },
  en: { title: "What's your name?", body: "This is the name other people see. You can change it later.", placeholder: "Name or nickname" },
  ja: { title: "お名前を教えてください", body: "ほかの人にはこの名前で表示されます。あとから変更できます。", placeholder: "名前またはニックネーム" },
  "zh-CN": { title: "你叫什么名字？", body: "其他人会看到这个名字，以后可以修改。", placeholder: "名字或昵称" },
  "zh-TW": { title: "你叫什麼名字？", body: "其他人會看到這個名字，之後可以修改。", placeholder: "名字或暱稱" },
  fr: { title: "Comment vous appelez-vous ?", body: "C’est le nom que les autres verront. Vous pourrez le modifier plus tard.", placeholder: "Nom ou pseudo" },
  de: { title: "Wie heißt du?", body: "Unter diesem Namen sehen dich andere. Du kannst ihn später ändern.", placeholder: "Name oder Spitzname" },
  es: { title: "¿Cómo te llamas?", body: "Es el nombre que verán los demás. Puedes cambiarlo más tarde.", placeholder: "Nombre o apodo" },
  pt: { title: "Qual é o seu nome?", body: "É o nome que as outras pessoas veem. Você pode mudar depois.", placeholder: "Nome ou apelido" },
  it: { title: "Come ti chiami?", body: "È il nome che vedono gli altri. Puoi cambiarlo più tardi.", placeholder: "Nome o soprannome" },
  ru: { title: "Как вас зовут?", body: "Это имя увидят другие. Его можно изменить позже.", placeholder: "Имя или никнейм" },
  ar: { title: "ما اسمك؟", body: "هذا هو الاسم الذي يراه الآخرون. يمكنك تغييره لاحقًا.", placeholder: "الاسم أو اللقب" },
  hi: { title: "आपका नाम क्या है?", body: "दूसरे लोगों को यही नाम दिखेगा। इसे बाद में बदल सकते हैं।", placeholder: "नाम या उपनाम" },
  th: { title: "คุณชื่ออะไร", body: "คนอื่นจะเห็นชื่อนี้ เปลี่ยนภายหลังได้", placeholder: "ชื่อหรือชื่อเล่น" },
  vi: { title: "Bạn tên là gì?", body: "Đây là tên mọi người sẽ thấy. Bạn có thể đổi sau.", placeholder: "Tên hoặc biệt danh" },
};

export const NAME_STEP_COPY_LOCALES = Object.keys(COPY);

export function resolveNameStepCopy(rawLocale: string): NameStepCopy {
  return COPY[resolvePrimaryUiLocaleTag(rawLocale) ?? "en"];
}
