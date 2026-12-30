import { resolvePrimaryUiLocaleTag, type PrimaryUiLocale } from "@/i18n/mingle-locales";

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
