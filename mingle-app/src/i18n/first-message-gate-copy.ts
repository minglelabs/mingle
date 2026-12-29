import { resolvePrimaryUiLocaleTag, type PrimaryUiLocale } from "@/i18n/mingle-locales";

/** Copy for the sheet shown before a first message to someone new (see @/server/first-message-gate). */
export type FirstMessageGateCopy = {
  title: string;
  photoRow: string;
  photoHint: string;
  photoAction: string;
  /** The current photo is being checked on the phone. */
  photoChecking: string;
  /** No face found in the photo just picked (or the current one). */
  photoNoFace: string;
  photoFailed: string;
  done: string;
  continueLabel: string;
  close: string;
};

const COPY: Record<PrimaryUiLocale, FirstMessageGateCopy> = {
  ko: {
    title: "처음 말 걸기 전에 하나만 확인할게요",
    photoRow: "얼굴이 보이는 프로필 사진", photoHint: "내 얼굴이 잘 보이는 사진이면 돼요.", photoAction: "사진 올리기",
    photoChecking: "사진을 확인하고 있어요…",
    photoNoFace: "사진에서 얼굴을 찾지 못했어요. 얼굴이 잘 보이는 사진을 골라 주세요.",
    photoFailed: "사진을 올리지 못했어요. 다시 시도해 주세요.",
    done: "완료",
    continueLabel: "메시지 보내러 가기", close: "닫기",
  },
  en: {
    title: "One quick check before your first message",
    photoRow: "A profile photo that shows your face", photoHint: "Any photo where your face is clearly visible.", photoAction: "Add photo",
    photoChecking: "Checking your photo…",
    photoNoFace: "We couldn't find a face in this photo. Please pick one where your face is clearly visible.",
    photoFailed: "Couldn't upload the photo. Please try again.",
    done: "Done",
    continueLabel: "Go send the message", close: "Close",
  },
  ja: {
    title: "初めて話しかける前に、1つだけ確認します",
    photoRow: "顔が見えるプロフィール写真", photoHint: "自分の顔がはっきり見える写真ならOKです。", photoAction: "写真を追加",
    photoChecking: "写真を確認しています…",
    photoNoFace: "写真から顔が見つかりませんでした。顔がはっきり見える写真を選んでください。",
    photoFailed: "写真をアップロードできませんでした。もう一度お試しください。",
    done: "完了",
    continueLabel: "メッセージを送る", close: "閉じる",
  },
  "zh-CN": {
    title: "第一次打招呼前，只需确认一件事",
    photoRow: "能看到脸的头像", photoHint: "能清楚看到你脸的照片就可以。", photoAction: "上传照片",
    photoChecking: "正在检查照片…",
    photoNoFace: "照片里没有找到人脸。请选择一张能清楚看到脸的照片。",
    photoFailed: "照片上传失败，请重试。",
    done: "完成",
    continueLabel: "去发消息", close: "关闭",
  },
  "zh-TW": {
    title: "第一次打招呼前，只需確認一件事",
    photoRow: "看得到臉的大頭貼", photoHint: "能清楚看到你臉的照片就可以。", photoAction: "上傳照片",
    photoChecking: "正在檢查照片…",
    photoNoFace: "照片裡沒有找到臉。請選一張能清楚看到臉的照片。",
    photoFailed: "照片上傳失敗，請再試一次。",
    done: "完成",
    continueLabel: "去傳訊息", close: "關閉",
  },
  fr: {
    title: "Une vérification rapide avant votre premier message",
    photoRow: "Une photo de profil où l’on voit votre visage", photoHint: "N’importe quelle photo où votre visage se voit bien.", photoAction: "Ajouter une photo",
    photoChecking: "Vérification de la photo…",
    photoNoFace: "Aucun visage trouvé sur cette photo. Choisissez-en une où votre visage se voit bien.",
    photoFailed: "Impossible d’envoyer la photo. Réessayez.",
    done: "Fait",
    continueLabel: "Envoyer le message", close: "Fermer",
  },
  de: {
    title: "Ein kurzer Check vor deiner ersten Nachricht",
    photoRow: "Ein Profilfoto, auf dem man dein Gesicht sieht", photoHint: "Jedes Foto, auf dem dein Gesicht gut zu sehen ist.", photoAction: "Foto hinzufügen",
    photoChecking: "Foto wird geprüft…",
    photoNoFace: "Auf diesem Foto wurde kein Gesicht gefunden. Wähle eins, auf dem dein Gesicht gut zu sehen ist.",
    photoFailed: "Das Foto konnte nicht hochgeladen werden. Bitte versuch es noch einmal.",
    done: "Fertig",
    continueLabel: "Zur Nachricht", close: "Schließen",
  },
  es: {
    title: "Una comprobación rápida antes de tu primer mensaje",
    photoRow: "Una foto de perfil donde se vea tu cara", photoHint: "Cualquier foto en la que se vea bien tu cara.", photoAction: "Añadir foto",
    photoChecking: "Comprobando la foto…",
    photoNoFace: "No encontramos ninguna cara en esta foto. Elige una en la que se vea bien tu cara.",
    photoFailed: "No se pudo subir la foto. Inténtalo de nuevo.",
    done: "Hecho",
    continueLabel: "Ir a enviar el mensaje", close: "Cerrar",
  },
  pt: {
    title: "Uma verificação rápida antes da primeira mensagem",
    photoRow: "Uma foto de perfil que mostre seu rosto", photoHint: "Qualquer foto em que seu rosto apareça bem.", photoAction: "Adicionar foto",
    photoChecking: "Verificando a foto…",
    photoNoFace: "Não encontramos um rosto nesta foto. Escolha uma em que seu rosto apareça bem.",
    photoFailed: "Não foi possível enviar a foto. Tente de novo.",
    done: "Pronto",
    continueLabel: "Ir enviar a mensagem", close: "Fechar",
  },
  it: {
    title: "Un controllo veloce prima del primo messaggio",
    photoRow: "Una foto profilo che mostri il tuo volto", photoHint: "Qualsiasi foto in cui il tuo volto si veda bene.", photoAction: "Aggiungi foto",
    photoChecking: "Controllo della foto…",
    photoNoFace: "Non abbiamo trovato un volto in questa foto. Scegline una in cui il tuo volto si veda bene.",
    photoFailed: "Impossibile caricare la foto. Riprova.",
    done: "Fatto",
    continueLabel: "Vai al messaggio", close: "Chiudi",
  },
  ru: {
    title: "Одна быстрая проверка перед первым сообщением",
    photoRow: "Фото профиля, на котором видно лицо", photoHint: "Подойдёт любое фото, где хорошо видно ваше лицо.", photoAction: "Добавить фото",
    photoChecking: "Проверяем фото…",
    photoNoFace: "На этом фото не нашлось лица. Выберите фото, где хорошо видно ваше лицо.",
    photoFailed: "Не удалось загрузить фото. Попробуйте ещё раз.",
    done: "Готово",
    continueLabel: "Отправить сообщение", close: "Закрыть",
  },
  ar: {
    title: "تحقق سريع قبل رسالتك الأولى",
    photoRow: "صورة شخصية يظهر فيها وجهك", photoHint: "أي صورة يظهر فيها وجهك بوضوح.", photoAction: "إضافة صورة",
    photoChecking: "جارٍ فحص الصورة…",
    photoNoFace: "لم نجد وجهًا في هذه الصورة. اختر صورة يظهر فيها وجهك بوضوح.",
    photoFailed: "تعذّر رفع الصورة. حاول مرة أخرى.",
    done: "تم",
    continueLabel: "الذهاب لإرسال الرسالة", close: "إغلاق",
  },
  hi: {
    title: "पहला मैसेज भेजने से पहले एक छोटी जाँच",
    photoRow: "ऐसी प्रोफ़ाइल फ़ोटो जिसमें आपका चेहरा दिखे", photoHint: "कोई भी फ़ोटो जिसमें आपका चेहरा साफ़ दिखे।", photoAction: "फ़ोटो जोड़ें",
    photoChecking: "फ़ोटो जाँची जा रही है…",
    photoNoFace: "इस फ़ोटो में चेहरा नहीं मिला। ऐसी फ़ोटो चुनें जिसमें आपका चेहरा साफ़ दिखे।",
    photoFailed: "फ़ोटो अपलोड नहीं हो सकी। फिर से कोशिश करें।",
    done: "हो गया",
    continueLabel: "मैसेज भेजने चलें", close: "बंद करें",
  },
  th: {
    title: "ตรวจสอบหนึ่งอย่างก่อนส่งข้อความแรก",
    photoRow: "รูปโปรไฟล์ที่เห็นหน้าคุณ", photoHint: "รูปไหนก็ได้ที่เห็นหน้าคุณชัดเจน", photoAction: "เพิ่มรูป",
    photoChecking: "กำลังตรวจรูป…",
    photoNoFace: "ไม่พบใบหน้าในรูปนี้ กรุณาเลือกรูปที่เห็นหน้าคุณชัดเจน",
    photoFailed: "อัปโหลดรูปไม่สำเร็จ ลองอีกครั้ง",
    done: "เสร็จแล้ว",
    continueLabel: "ไปส่งข้อความ", close: "ปิด",
  },
  vi: {
    title: "Một bước kiểm tra nhanh trước tin nhắn đầu tiên",
    photoRow: "Ảnh đại diện thấy rõ khuôn mặt", photoHint: "Ảnh nào thấy rõ khuôn mặt bạn đều được.", photoAction: "Thêm ảnh",
    photoChecking: "Đang kiểm tra ảnh…",
    photoNoFace: "Không tìm thấy khuôn mặt trong ảnh này. Hãy chọn ảnh thấy rõ khuôn mặt bạn.",
    photoFailed: "Không tải ảnh lên được. Hãy thử lại.",
    done: "Xong",
    continueLabel: "Đi gửi tin nhắn", close: "Đóng",
  },
};

export const FIRST_MESSAGE_GATE_COPY_LOCALES = Object.keys(COPY);

export function resolveFirstMessageGateCopy(rawLocale: string): FirstMessageGateCopy {
  const locale = resolvePrimaryUiLocaleTag(rawLocale) ?? "en";
  return COPY[locale] ?? COPY.en;
}
