import { resolvePrimaryUiLocaleTag, type PrimaryUiLocale } from "@/i18n/mingle-locales";

/**
 * The photo-first write screen (owner, 2026-11-27): the big photo area on
 * top, the caption under it, and why the post button is not ready yet.
 * {max} is filled in. The gallery* lines are the app's own gallery screen.
 */
export type ComposePhotoCopy = {
  pickTitle: string;
  pickHint: string;
  addMore: string;
  captionPlaceholder: string;
  textOnly: string;
  previewLabel: string;
  needContent: string;
  textTooLong: string;
  /** The app's own gallery (labels sent with the request). */
  galleryNext: string;
  galleryClose: string;
  galleryLimited: string;
  galleryDenied: string;
  galleryOpenSettings: string;
  galleryTextOnly: string;
  galleryRecent: string;
  galleryAlbums: string;
  galleryCamera: string;
  galleryCameraDenied: string;
  /** The gallery's title when it picks a profile photo. */
  profilePhotoTitle: string;
  /** After "Draft saved", when the post has more photos than a draft keeps (one). */
  draftFirstPhotoOnly: string;
  /** Edit post: under a post's 2nd and later photos, which that screen only shows. */
  editOtherPhotos: string;
};

type Row = [pickTitle: string, pickHint: string, addMore: string, captionPlaceholder: string, textOnly: string, previewLabel: string, needContent: string, textTooLong: string,
  galleryNext: string, galleryClose: string, galleryLimited: string, galleryDenied: string, galleryOpenSettings: string,
  galleryTextOnly: string, galleryRecent: string, galleryAlbums: string, galleryCamera: string, galleryCameraDenied: string, profilePhotoTitle: string,
  draftFirstPhotoOnly: string, editOtherPhotos: string];

const ROWS: Record<PrimaryUiLocale, Row> = {
  ko: ["사진 고르기", "여러 장 고를 수 있어요 · 최대 {max}장", "추가", "문구를 입력하세요…", "사진 없이 글만 올려도 돼요", "미리보기", "사진이나 글을 넣어 주세요", "글이 너무 길어요", "다음", "닫기", "사진 더 보기 허용", "사진을 여기서 고르려면 사진 접근을 허용해 주세요.", "설정 열기", "글만 쓰기", "최근 항목", "앨범", "카메라", "사진을 찍으려면 카메라 접근을 허용해 주세요.", "프로필 사진", "사진은 첫 장만 저장돼요", "다른 사진은 여기서 바꿀 수 없어요"],
  en: ["Choose photos", "Pick several · up to {max}", "Add", "Write a caption…", "You can also post text only", "Preview", "Add a photo or some text", "The text is too long", "Next", "Close", "Allow more photos", "Allow access to your photos to pick them here.", "Open Settings", "Text only", "Recents", "Albums", "Camera", "Allow camera access to take a photo.", "Profile photo", "only the first photo is kept", "The other photos can’t be changed here"],
  ja: ["写真を選ぶ", "複数選べます · 最大{max}枚", "追加", "キャプションを入力…", "写真なしで文章だけでも投稿できます", "プレビュー", "写真か文章を入れてください", "文章が長すぎます", "次へ", "閉じる", "ほかの写真も許可", "ここで写真を選ぶには写真へのアクセスを許可してください。", "設定を開く", "文章だけ書く", "最近の項目", "アルバム", "カメラ", "写真を撮るにはカメラへのアクセスを許可してください。", "プロフィール写真", "写真は1枚目だけ保存されます", "ほかの写真はここでは変更できません"],
  "zh-CN": ["选择照片", "可多选 · 最多 {max} 张", "添加", "写点什么…", "不放照片只发文字也可以", "预览", "请添加照片或文字", "文字太长了", "下一步", "关闭", "允许更多照片", "要在这里选照片，请允许访问照片。", "打开设置", "只写文字", "最近项目", "相簿", "相机", "要拍照，请允许访问相机。", "头像", "只保存第一张照片", "其他照片无法在这里更改"],
  "zh-TW": ["選擇照片", "可多選 · 最多 {max} 張", "新增", "寫點什麼…", "不放照片只發文字也可以", "預覽", "請加入照片或文字", "文字太長了", "下一步", "關閉", "允許更多照片", "要在這裡選照片，請允許取用照片。", "開啟設定", "只寫文字", "最近項目", "相簿", "相機", "要拍照，請允許取用相機。", "大頭貼", "只儲存第一張照片", "其他照片無法在這裡更改"],
  fr: ["Choisir des photos", "Plusieurs possibles · jusqu’à {max}", "Ajouter", "Écrivez une légende…", "Vous pouvez aussi publier du texte seul", "Aperçu", "Ajoutez une photo ou du texte", "Le texte est trop long", "Suivant", "Fermer", "Autoriser plus de photos", "Autorisez l’accès à vos photos pour les choisir ici.", "Ouvrir les réglages", "Texte seul", "Récents", "Albums", "Appareil photo", "Autorisez l’accès à l’appareil photo pour prendre une photo.", "Photo de profil", "seule la première photo est gardée", "Les autres photos ne se modifient pas ici"],
  de: ["Fotos auswählen", "Mehrere möglich · bis zu {max}", "Hinzufügen", "Bildunterschrift schreiben…", "Du kannst auch nur Text posten", "Vorschau", "Füge ein Foto oder Text hinzu", "Der Text ist zu lang", "Weiter", "Schließen", "Mehr Fotos erlauben", "Erlaube den Zugriff auf deine Fotos, um sie hier auszuwählen.", "Einstellungen öffnen", "Nur Text", "Zuletzt", "Alben", "Kamera", "Erlaube den Kamerazugriff, um ein Foto aufzunehmen.", "Profilbild", "nur das erste Foto bleibt gespeichert", "Die anderen Fotos lassen sich hier nicht ändern"],
  es: ["Elegir fotos", "Puedes elegir varias · hasta {max}", "Añadir", "Escribe un pie de foto…", "También puedes publicar solo texto", "Vista previa", "Añade una foto o texto", "El texto es demasiado largo", "Siguiente", "Cerrar", "Permitir más fotos", "Permite el acceso a tus fotos para elegirlas aquí.", "Abrir Ajustes", "Solo texto", "Recientes", "Álbumes", "Cámara", "Permite el acceso a la cámara para hacer una foto.", "Foto de perfil", "solo se guarda la primera foto", "Las demás fotos no se pueden cambiar aquí"],
  pt: ["Escolher fotos", "Dá para escolher várias · até {max}", "Adicionar", "Escreva uma legenda…", "Você também pode postar só texto", "Prévia", "Adicione uma foto ou texto", "O texto está longo demais", "Avançar", "Fechar", "Permitir mais fotos", "Permita o acesso às suas fotos para escolhê-las aqui.", "Abrir Ajustes", "Só texto", "Recentes", "Álbuns", "Câmera", "Permita o acesso à câmera para tirar uma foto.", "Foto do perfil", "só a primeira foto fica salva", "As outras fotos não podem ser alteradas aqui"],
  it: ["Scegli le foto", "Puoi sceglierne più di una · fino a {max}", "Aggiungi", "Scrivi una didascalia…", "Puoi anche pubblicare solo testo", "Anteprima", "Aggiungi una foto o del testo", "Il testo è troppo lungo", "Avanti", "Chiudi", "Consenti altre foto", "Consenti l’accesso alle foto per sceglierle qui.", "Apri Impostazioni", "Solo testo", "Recenti", "Album", "Fotocamera", "Consenti l’accesso alla fotocamera per scattare una foto.", "Foto profilo", "resta salvata solo la prima foto", "Le altre foto non si possono cambiare qui"],
  ru: ["Выбрать фото", "Можно несколько · до {max}", "Добавить", "Напишите подпись…", "Можно опубликовать и только текст", "Предпросмотр", "Добавьте фото или текст", "Текст слишком длинный", "Далее", "Закрыть", "Разрешить другие фото", "Разрешите доступ к фото, чтобы выбирать их здесь.", "Открыть настройки", "Только текст", "Недавние", "Альбомы", "Камера", "Разрешите доступ к камере, чтобы сделать фото.", "Фото профиля", "сохраняется только первое фото", "Остальные фото здесь изменить нельзя"],
  ar: ["اختيار الصور", "يمكنك اختيار عدة صور · حتى {max}", "إضافة", "اكتب تعليقًا…", "يمكنك أيضًا نشر نص فقط", "معاينة", "أضف صورة أو نصًا", "النص طويل جدًا", "التالي", "إغلاق", "السماح بمزيد من الصور", "اسمح بالوصول إلى صورك لاختيارها هنا.", "فتح الإعدادات", "نص فقط", "الأحدث", "الألبومات", "الكاميرا", "اسمح بالوصول إلى الكاميرا لالتقاط صورة.", "صورة الملف الشخصي", "تُحفظ الصورة الأولى فقط", "لا يمكن تغيير الصور الأخرى هنا"],
  hi: ["फ़ोटो चुनें", "कई चुन सकते हैं · ज़्यादा से ज़्यादा {max}", "जोड़ें", "कैप्शन लिखें…", "बिना फ़ोटो सिर्फ़ टेक्स्ट भी पोस्ट कर सकते हैं", "प्रीव्यू", "फ़ोटो या टेक्स्ट जोड़ें", "टेक्स्ट बहुत लंबा है", "आगे", "बंद करें", "और फ़ोटो की अनुमति दें", "यहाँ फ़ोटो चुनने के लिए फ़ोटो की अनुमति दें।", "सेटिंग खोलें", "सिर्फ़ टेक्स्ट", "हाल के", "एल्बम", "कैमरा", "फ़ोटो लेने के लिए कैमरे की अनुमति दें।", "प्रोफ़ाइल फ़ोटो", "सिर्फ़ पहली फ़ोटो सहेजी जाती है", "बाकी फ़ोटो यहाँ नहीं बदली जा सकतीं"],
  th: ["เลือกรูป", "เลือกได้หลายรูป · สูงสุด {max} รูป", "เพิ่ม", "เขียนแคปชัน…", "โพสต์แค่ข้อความก็ได้", "ดูตัวอย่าง", "ใส่รูปหรือข้อความก่อน", "ข้อความยาวเกินไป", "ถัดไป", "ปิด", "อนุญาตรูปเพิ่ม", "อนุญาตให้เข้าถึงรูปเพื่อเลือกรูปที่นี่", "เปิดการตั้งค่า", "เขียนอย่างเดียว", "ล่าสุด", "อัลบั้ม", "กล้อง", "อนุญาตให้ใช้กล้องเพื่อถ่ายรูป", "รูปโปรไฟล์", "เก็บเฉพาะรูปแรก", "รูปอื่นเปลี่ยนที่นี่ไม่ได้"],
  vi: ["Chọn ảnh", "Chọn được nhiều ảnh · tối đa {max}", "Thêm", "Viết chú thích…", "Bạn cũng có thể chỉ đăng chữ", "Xem trước", "Hãy thêm ảnh hoặc chữ", "Nội dung quá dài", "Tiếp", "Đóng", "Cho phép thêm ảnh", "Hãy cho phép truy cập ảnh để chọn ảnh tại đây.", "Mở Cài đặt", "Chỉ viết chữ", "Gần đây", "Album", "Máy ảnh", "Hãy cho phép truy cập máy ảnh để chụp ảnh.", "Ảnh hồ sơ", "chỉ giữ ảnh đầu tiên", "Không thể đổi các ảnh khác ở đây"],
};

export function resolveComposePhotoCopy(rawLocale: string): ComposePhotoCopy {
  const locale = resolvePrimaryUiLocaleTag(rawLocale) ?? "en";
  const row = ROWS[locale] ?? ROWS.en;
  return {
    pickTitle: row[0], pickHint: row[1], addMore: row[2], captionPlaceholder: row[3], textOnly: row[4],
    previewLabel: row[5], needContent: row[6], textTooLong: row[7],
    galleryNext: row[8], galleryClose: row[9], galleryLimited: row[10], galleryDenied: row[11], galleryOpenSettings: row[12],
    galleryTextOnly: row[13], galleryRecent: row[14], galleryAlbums: row[15], galleryCamera: row[16], galleryCameraDenied: row[17], profilePhotoTitle: row[18],
    draftFirstPhotoOnly: row[19], editOtherPhotos: row[20],
  };
}

/** The app gallery's words for picking one profile photo (no "text only"). */
export function profilePhotoGalleryLabels(rawLocale: string) {
  const copy = resolveComposePhotoCopy(rawLocale);
  return {
    title: copy.profilePhotoTitle,
    next: copy.galleryNext,
    close: copy.galleryClose,
    limited: copy.galleryLimited,
    denied: copy.galleryDenied,
    openSettings: copy.galleryOpenSettings,
    skip: "",
    recent: copy.galleryRecent,
    albums: copy.galleryAlbums,
    camera: copy.galleryCamera,
    cameraDenied: copy.galleryCameraDenied,
  };
}
