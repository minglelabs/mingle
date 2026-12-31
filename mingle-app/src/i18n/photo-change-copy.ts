import { resolvePrimaryUiLocaleTag, type PrimaryUiLocale } from "@/i18n/mingle-locales";
import { toPhotoChangeReason, type PhotoChangeReason } from "@/lib/photo-change-reason";

/** The screen a member sees whose profile photo staff want changed (owner, 2026-12-30; src/server/photo-change-request.ts). */
export type PhotoChangeCopy = { title: string; body: string; action: string; changed: string };

const COPY: Record<PrimaryUiLocale, PhotoChangeCopy> = {
  ko: { title: "프로필 사진을 바꿔 주세요", body: "HashChat은 서로 얼굴을 보고 친해지는 곳이에요. 내 얼굴이 잘 보이는 사진으로 바꾸면 바로 이어서 쓸 수 있어요.", action: "사진 고르기", changed: "사진을 바꿨어요. 고마워요!" },
  en: { title: "Please change your profile photo", body: "On HashChat, people get to know each other face to face. Switch to a photo that clearly shows your face and you can carry on right away.", action: "Choose a photo", changed: "Photo changed. Thank you!" },
  ja: { title: "プロフィール写真を変更してください", body: "HashChatは、お互いの顔を見て仲良くなる場所です。自分の顔がはっきり写った写真に変えると、すぐに続きを使えます。", action: "写真を選ぶ", changed: "写真を変更しました。ありがとうございます！" },
  "zh-CN": { title: "请更换头像", body: "在 HashChat，大家看着彼此的样子认识新朋友。换成一张能清楚看到你脸的照片，就能马上继续使用。", action: "选择照片", changed: "头像已更换，谢谢！" },
  "zh-TW": { title: "請更換大頭貼", body: "在 HashChat，大家看著彼此的樣子認識新朋友。換成一張能清楚看到你臉的照片，就能馬上繼續使用。", action: "選擇照片", changed: "大頭貼已更換，謝謝！" },
  fr: { title: "Changez votre photo de profil", body: "Sur HashChat, on fait connaissance en voyant le visage des autres. Choisissez une photo où l’on voit bien votre visage et vous pourrez continuer tout de suite.", action: "Choisir une photo", changed: "Photo modifiée. Merci !" },
  de: { title: "Bitte ändere dein Profilbild", body: "Auf HashChat lernt man sich mit Gesicht kennen. Nimm ein Foto, auf dem dein Gesicht gut zu sehen ist, dann geht es sofort weiter.", action: "Foto auswählen", changed: "Foto geändert. Danke!" },
  es: { title: "Cambia tu foto de perfil", body: "En HashChat la gente se conoce viéndose la cara. Pon una foto en la que se vea bien tu cara y podrás seguir enseguida.", action: "Elegir una foto", changed: "Foto cambiada. ¡Gracias!" },
  pt: { title: "Troque sua foto de perfil", body: "No HashChat, as pessoas se conhecem vendo o rosto umas das outras. Use uma foto em que seu rosto apareça bem e continue na hora.", action: "Escolher uma foto", changed: "Foto trocada. Obrigado!" },
  it: { title: "Cambia la tua foto del profilo", body: "Su HashChat ci si conosce vedendosi in faccia. Scegli una foto in cui si veda bene il tuo viso e potrai continuare subito.", action: "Scegli una foto", changed: "Foto cambiata. Grazie!" },
  ru: { title: "Смените фото профиля", body: "В HashChat люди знакомятся, видя лица друг друга. Поставьте фото, где хорошо видно ваше лицо, и сразу продолжайте.", action: "Выбрать фото", changed: "Фото изменено. Спасибо!" },
  ar: { title: "يرجى تغيير صورة ملفك الشخصي", body: "في HashChat يتعارف الناس وهم يرون وجوه بعضهم. اختر صورة يظهر فيها وجهك بوضوح لتتابع فورًا.", action: "اختيار صورة", changed: "تم تغيير الصورة. شكرًا لك!" },
  hi: { title: "कृपया अपनी प्रोफ़ाइल फ़ोटो बदलें", body: "HashChat पर लोग एक-दूसरे का चेहरा देखकर दोस्त बनते हैं। ऐसी फ़ोटो लगाएँ जिसमें आपका चेहरा साफ़ दिखे, फिर आप तुरंत आगे बढ़ सकते हैं।", action: "फ़ोटो चुनें", changed: "फ़ोटो बदल गई। धन्यवाद!" },
  th: { title: "กรุณาเปลี่ยนรูปโปรไฟล์", body: "ที่ HashChat ทุกคนทำความรู้จักกันโดยเห็นหน้ากัน เปลี่ยนเป็นรูปที่เห็นใบหน้าคุณชัดเจน แล้วใช้งานต่อได้ทันที", action: "เลือกรูป", changed: "เปลี่ยนรูปแล้ว ขอบคุณ!" },
  vi: { title: "Hãy đổi ảnh đại diện", body: "Trên HashChat, mọi người làm quen khi nhìn thấy mặt nhau. Hãy đổi sang ảnh thấy rõ khuôn mặt bạn để dùng tiếp ngay.", action: "Chọn ảnh", changed: "Đã đổi ảnh. Cảm ơn bạn!" },
};

export const PHOTO_CHANGE_COPY_LOCALES = Object.keys(COPY);

export function resolvePhotoChangeCopy(rawLocale: string): PhotoChangeCopy {
  return COPY[resolvePrimaryUiLocaleTag(rawLocale) ?? "en"];
}

/** The one line that says why, over the general text. Nothing for a request from before reasons. */
const REASONS: Record<PrimaryUiLocale, Record<PhotoChangeReason, string>> = {
  ko: { no_person: "사람이 안 나와요", no_face: "얼굴이 잘 안 보여요", not_you: "본인 사진이 아닌 것 같아요 (캐릭터·연예인 등)", unclear: "사진이 흐리거나 어두워요", group: "여러 명이 나와 누가 본인인지 알 수 없어요", edited: "필터나 보정이 너무 강해요", inappropriate: "부적절한 사진이에요" },
  en: { no_person: "There is no person in the photo", no_face: "Your face is hard to see", not_you: "This doesn’t look like your own photo (a character, a celebrity…)", unclear: "The photo is blurry or too dark", group: "Several people are in it, so we can’t tell which is you", edited: "The filter or editing is too strong", inappropriate: "The photo is not appropriate" },
  ja: { no_person: "人が写っていません", no_face: "顔がよく見えません", not_you: "ご本人の写真ではないようです（キャラクターや有名人など）", unclear: "写真がぼやけているか、暗すぎます", group: "複数人が写っていて、どれがご本人か分かりません", edited: "フィルターや加工が強すぎます", inappropriate: "不適切な写真です" },
  "zh-CN": { no_person: "照片里没有人", no_face: "看不清你的脸", not_you: "看起来不是你本人的照片（卡通角色、明星等）", unclear: "照片模糊或太暗", group: "照片里有好几个人，看不出哪位是你", edited: "滤镜或修图太重", inappropriate: "照片内容不合适" },
  "zh-TW": { no_person: "照片裡沒有人", no_face: "看不清楚你的臉", not_you: "看起來不是你本人的照片（卡通角色、明星等）", unclear: "照片模糊或太暗", group: "照片裡有好幾個人，看不出哪位是你", edited: "濾鏡或修圖太重", inappropriate: "照片內容不適當" },
  fr: { no_person: "Il n’y a personne sur la photo", no_face: "On voit mal votre visage", not_you: "Ce n’est apparemment pas une photo de vous (personnage, célébrité…)", unclear: "La photo est floue ou trop sombre", group: "Il y a plusieurs personnes, on ne sait pas laquelle est vous", edited: "Le filtre ou la retouche est trop fort", inappropriate: "Cette photo n’est pas appropriée" },
  de: { no_person: "Auf dem Foto ist keine Person zu sehen", no_face: "Dein Gesicht ist schlecht zu erkennen", not_you: "Das scheint kein Foto von dir zu sein (Figur, Promi …)", unclear: "Das Foto ist unscharf oder zu dunkel", group: "Mehrere Personen sind zu sehen, man weiß nicht, wer du bist", edited: "Filter oder Bearbeitung sind zu stark", inappropriate: "Das Foto ist unangebracht" },
  es: { no_person: "No sale ninguna persona en la foto", no_face: "No se ve bien tu cara", not_you: "No parece una foto tuya (un personaje, un famoso…)", unclear: "La foto está borrosa o muy oscura", group: "Salen varias personas y no se sabe cuál eres tú", edited: "El filtro o el retoque es demasiado fuerte", inappropriate: "La foto no es apropiada" },
  pt: { no_person: "Não aparece nenhuma pessoa na foto", no_face: "Não dá para ver bem o seu rosto", not_you: "Não parece ser uma foto sua (personagem, famoso…)", unclear: "A foto está borrada ou escura demais", group: "Há várias pessoas e não dá para saber qual é você", edited: "O filtro ou a edição está forte demais", inappropriate: "A foto não é apropriada" },
  it: { no_person: "Nella foto non c’è nessuna persona", no_face: "Il tuo viso si vede poco", not_you: "Non sembra una tua foto (un personaggio, un famoso…)", unclear: "La foto è sfocata o troppo scura", group: "Ci sono più persone e non si capisce chi sei", edited: "Il filtro o il ritocco è troppo forte", inappropriate: "La foto non è appropriata" },
  ru: { no_person: "На фото нет человека", no_face: "Ваше лицо плохо видно", not_you: "Похоже, это не ваше фото (персонаж, знаменитость…)", unclear: "Фото размытое или слишком тёмное", group: "На фото несколько человек, непонятно, кто из них вы", edited: "Слишком сильный фильтр или обработка", inappropriate: "Это неподходящее фото" },
  ar: { no_person: "لا يوجد أي شخص في الصورة", no_face: "وجهك غير واضح", not_you: "لا تبدو هذه صورتك (شخصية كرتونية أو مشهور…)", unclear: "الصورة ضبابية أو مظلمة", group: "تظهر فيها عدة أشخاص ولا يُعرف أيهم أنت", edited: "الفلتر أو التعديل قوي جدًا", inappropriate: "الصورة غير مناسبة" },
  hi: { no_person: "फ़ोटो में कोई व्यक्ति नहीं है", no_face: "आपका चेहरा साफ़ नहीं दिखता", not_you: "यह आपकी अपनी फ़ोटो नहीं लगती (कार्टून, सेलिब्रिटी आदि)", unclear: "फ़ोटो धुंधली या बहुत अँधेरी है", group: "इसमें कई लोग हैं, पता नहीं चलता कि आप कौन हैं", edited: "फ़िल्टर या एडिटिंग बहुत ज़्यादा है", inappropriate: "यह फ़ोटो उचित नहीं है" },
  th: { no_person: "ในรูปไม่มีคนเลย", no_face: "เห็นใบหน้าคุณไม่ชัด", not_you: "ดูเหมือนไม่ใช่รูปของคุณเอง (ตัวการ์ตูน คนดัง ฯลฯ)", unclear: "รูปเบลอหรือมืดเกินไป", group: "มีหลายคนในรูป ไม่รู้ว่าคนไหนคือคุณ", edited: "ฟิลเตอร์หรือการแต่งรูปแรงเกินไป", inappropriate: "รูปนี้ไม่เหมาะสม" },
  vi: { no_person: "Trong ảnh không có người", no_face: "Khó nhìn rõ khuôn mặt bạn", not_you: "Có vẻ đây không phải ảnh của bạn (nhân vật, người nổi tiếng…)", unclear: "Ảnh bị mờ hoặc quá tối", group: "Trong ảnh có nhiều người nên không biết ai là bạn", edited: "Bộ lọc hoặc chỉnh sửa quá đậm", inappropriate: "Ảnh không phù hợp" },
};

export function resolvePhotoChangeReasonText(rawLocale: string, reason: unknown): string | null {
  const known = toPhotoChangeReason(reason);
  return known ? REASONS[resolvePrimaryUiLocaleTag(rawLocale) ?? "en"][known] : null;
}
