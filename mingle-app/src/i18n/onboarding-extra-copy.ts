import { resolvePrimaryUiLocaleTag, type PrimaryUiLocale } from "@/i18n/mingle-locales";

/**
 * Copy for the one-pass onboarding steps added on 2026-11-24: the profile
 * photo, the nationality and the self-introduction.
 */
export type OnboardingExtraCopy = {
  photoLabel: string;
  photoTitle: string;
  photoDescription: string;
  /** Women: a photo only, no selfie check (owner, 2026-11-25). */
  photoDescriptionNoSelfie: string;
  photoPick: string;
  photoChange: string;
  photoSkip: string;
  photoFailed: string;
  nationalityLabel: string;
  nationalityTitle: string;
  nationalityDescription: string;
  nationalitySearch: string;
  /** Block headers: the five on top, then (nationalityMore) the app-language countries, then all the rest. */
  nationalityMajor: string;
  /** The second block: the countries of the app's languages. */
  nationalityMore: string;
  nationalityAll: string;
  faceCheck: string;
  faceVerified: string;
  /** Men write a short self-introduction before sign-up (owner, 2026-11-25): at least BIO_MIN_LENGTH characters. */
  bioLabel: string;
  bioTitle: string;
  bioDescription: string;
  bioPlaceholder: string;
  /** "{count}/30" under the box (men). */
  bioCount: string;
  /** Women: the step may be skipped (owner, 2026-11-25). */
  bioDescriptionOptional: string;
  /** The translation preview: the first chip, while it runs, and the line under the box. */
  bioOriginal: string;
  bioTranslating: string;
  bioTranslateHint: string;
};

const COPY: Record<PrimaryUiLocale, OnboardingExtraCopy> = {
  ko: {
    photoLabel: "프로필 사진", photoTitle: "프로필 사진을 올려 주세요", photoDescription: "얼굴이 잘 보이는 사진을 올리고, 셀카로 본인인지 확인해 주세요. 둘 다 해야 가입할 수 있어요.", photoDescriptionNoSelfie: "얼굴이 잘 보이는 사진을 올려 주세요. 사진이 있어야 가입할 수 있어요.", photoPick: "사진 고르기", photoChange: "다른 사진으로 바꾸기", photoSkip: "나중에 할게요", photoFailed: "사진을 불러오지 못했어요. 다른 사진을 골라 주세요.",
    nationalityLabel: "국적", nationalityTitle: "어느 나라 사람이에요?", nationalityDescription: "프로필 사진에 국기로 보여요. 쓰는 언어와는 따로예요.", nationalitySearch: "나라 검색", nationalityMajor: "한국 방문 제일 많이 하는 나라", nationalityMore: "한국 방문 많이 하는 나라", nationalityAll: "전세계", faceCheck: "얼굴 인증하기", faceVerified: "얼굴 인증 완료", bioLabel: "자기소개", bioTitle: "나를 소개해 주세요", bioDescription: "30자 이상 적어 주세요. 프로필에 보여요.", bioPlaceholder: "예: 서울에서 일하는 직장인이에요. 주말엔 맛집 찾아다니는 걸 좋아해요.", bioCount: "{count}/30자", bioDescriptionOptional: "프로필에 보여요. 나중에 써도 돼요.", bioOriginal: "원문", bioTranslating: "번역 중…", bioTranslateHint: "잠시 멈추면 여러 언어로 번역해서 보여 드려요.",
  },
  en: {
    photoLabel: "Profile photo", photoTitle: "Add a profile photo", photoDescription: "Add a photo where your face is clear, then confirm it's you with a selfie. Both are needed to sign up.", photoDescriptionNoSelfie: "Add a photo where your face is clear. A photo is needed to sign up.", photoPick: "Choose a photo", photoChange: "Choose another photo", photoSkip: "I'll do it later", photoFailed: "Couldn't open that photo. Please choose another.",
    nationalityLabel: "Nationality", nationalityTitle: "Where are you from?", nationalityDescription: "Shown as a flag on your profile photo, apart from the languages you speak.", nationalitySearch: "Search countries", nationalityMajor: "Top visitors to Korea", nationalityMore: "Frequent visitors to Korea", nationalityAll: "Worldwide", faceCheck: "Verify your face", faceVerified: "Face verified", bioLabel: "About me", bioTitle: "Introduce yourself", bioDescription: "Write at least 30 characters. It shows on your profile.", bioPlaceholder: "e.g. I work in Seoul and love finding new places to eat on weekends.", bioCount: "{count}/30", bioDescriptionOptional: "Shown on your profile. You can write it later.", bioOriginal: "Original", bioTranslating: "Translating…", bioTranslateHint: "Pause for a moment and we'll show it in other languages.",
  },
  ja: {
    photoLabel: "プロフィール写真", photoTitle: "プロフィール写真を追加してください", photoDescription: "顔がよく見える写真を選び、セルフィーで本人確認をしてください。どちらも登録に必要です。", photoDescriptionNoSelfie: "顔がよく見える写真を選んでください。登録には写真が必要です。", photoPick: "写真を選ぶ", photoChange: "別の写真にする", photoSkip: "あとでする", photoFailed: "写真を開けませんでした。別の写真を選んでください。",
    nationalityLabel: "国籍", nationalityTitle: "どこの国の方ですか？", nationalityDescription: "プロフィール写真に国旗で表示されます。話す言語とは別です。", nationalitySearch: "国を検索", nationalityMajor: "韓国を訪れる人がいちばん多い国", nationalityMore: "韓国を訪れる人が多い国", nationalityAll: "全世界", faceCheck: "顔認証をする", faceVerified: "顔認証完了", bioLabel: "自己紹介", bioTitle: "自己紹介を書いてください", bioDescription: "30文字以上で書いてください。プロフィールに表示されます。", bioPlaceholder: "例：ソウルで働いています。週末はおいしいお店めぐりが好きです。", bioCount: "{count}/30文字", bioDescriptionOptional: "プロフィールに表示されます。あとで書いてもOKです。", bioOriginal: "原文", bioTranslating: "翻訳中…", bioTranslateHint: "少し手を止めると、ほかの言語に翻訳して見せます。",
  },
  "zh-CN": {
    photoLabel: "头像", photoTitle: "上传一张头像吧", photoDescription: "请上传一张能看清脸的照片，再用自拍确认是你本人。两项都完成才能注册。", photoDescriptionNoSelfie: "请上传一张能看清脸的照片。注册需要照片。", photoPick: "选择照片", photoChange: "换一张照片", photoSkip: "以后再说", photoFailed: "无法打开这张照片，请换一张。",
    nationalityLabel: "国籍", nationalityTitle: "你来自哪个国家？", nationalityDescription: "会以国旗显示在头像上，与你使用的语言无关。", nationalitySearch: "搜索国家", nationalityMajor: "访韩人数最多的国家", nationalityMore: "访韩人数多的国家", nationalityAll: "全世界", faceCheck: "进行人脸验证", faceVerified: "人脸验证完成", bioLabel: "自我介绍", bioTitle: "介绍一下自己", bioDescription: "请写至少 30 个字，会显示在你的资料上。", bioPlaceholder: "例如：我在首尔上班，周末喜欢到处找好吃的。", bioCount: "{count}/30 字", bioDescriptionOptional: "会显示在你的资料上，也可以以后再写。", bioOriginal: "原文", bioTranslating: "翻译中…", bioTranslateHint: "停一下，就会翻译成其他语言给你看。",
  },
  "zh-TW": {
    photoLabel: "大頭貼", photoTitle: "上傳一張大頭貼吧", photoDescription: "請上傳一張看得清楚臉的照片，再用自拍確認是你本人。兩項都完成才能註冊。", photoDescriptionNoSelfie: "請上傳一張能看清臉的照片。註冊需要照片。", photoPick: "選擇照片", photoChange: "換一張照片", photoSkip: "之後再說", photoFailed: "無法開啟這張照片，請換一張。",
    nationalityLabel: "國籍", nationalityTitle: "你來自哪個國家？", nationalityDescription: "會以國旗顯示在大頭貼上，與你使用的語言無關。", nationalitySearch: "搜尋國家", nationalityMajor: "訪韓人數最多的國家", nationalityMore: "訪韓人數多的國家", nationalityAll: "全世界", faceCheck: "進行臉部驗證", faceVerified: "臉部驗證完成", bioLabel: "自我介紹", bioTitle: "介紹一下自己", bioDescription: "請寫至少 30 個字，會顯示在你的個人檔案上。", bioPlaceholder: "例如：我在首爾上班，週末喜歡到處找好吃的。", bioCount: "{count}/30 字", bioDescriptionOptional: "會顯示在你的個人檔案上，也可以之後再寫。", bioOriginal: "原文", bioTranslating: "翻譯中…", bioTranslateHint: "停一下，就會翻譯成其他語言給你看。",
  },
  fr: {
    photoLabel: "Photo de profil", photoTitle: "Ajoutez une photo de profil", photoDescription: "Ajoutez une photo où l’on voit bien votre visage, puis confirmez avec un selfie que c’est vous. Les deux sont nécessaires pour s’inscrire.", photoDescriptionNoSelfie: "Ajoutez une photo où votre visage est bien visible. Une photo est nécessaire pour vous inscrire.", photoPick: "Choisir une photo", photoChange: "Choisir une autre photo", photoSkip: "Plus tard", photoFailed: "Impossible d’ouvrir cette photo. Choisissez-en une autre.",
    nationalityLabel: "Nationalité", nationalityTitle: "D’où venez-vous ?", nationalityDescription: "Affichée en drapeau sur votre photo, indépendamment des langues que vous parlez.", nationalitySearch: "Rechercher un pays", nationalityMajor: "Pays qui visitent le plus la Corée", nationalityMore: "Pays qui visitent souvent la Corée", nationalityAll: "Monde entier", faceCheck: "Vérifier mon visage", faceVerified: "Visage vérifié", bioLabel: "À propos de moi", bioTitle: "Présentez-vous", bioDescription: "Au moins 30 caractères. Visible sur votre profil.", bioPlaceholder: "Ex. : Je travaille à Séoul et j’adore découvrir de bons restos le week-end.", bioCount: "{count}/30", bioDescriptionOptional: "Visible sur votre profil. Vous pouvez l’écrire plus tard.", bioOriginal: "Texte d’origine", bioTranslating: "Traduction…", bioTranslateHint: "Faites une pause et nous l’afficherons dans d’autres langues.",
  },
  de: {
    photoLabel: "Profilfoto", photoTitle: "Füge ein Profilfoto hinzu", photoDescription: "Wähle ein Foto, auf dem dein Gesicht gut zu sehen ist, und bestätige per Selfie, dass du es bist. Beides ist für die Anmeldung nötig.", photoDescriptionNoSelfie: "Füge ein Foto hinzu, auf dem dein Gesicht gut zu sehen ist. Ohne Foto keine Anmeldung.", photoPick: "Foto auswählen", photoChange: "Anderes Foto wählen", photoSkip: "Später", photoFailed: "Das Foto ließ sich nicht öffnen. Bitte wähle ein anderes.",
    nationalityLabel: "Nationalität", nationalityTitle: "Woher kommst du?", nationalityDescription: "Wird als Flagge auf deinem Profilfoto gezeigt, unabhängig von deinen Sprachen.", nationalitySearch: "Land suchen", nationalityMajor: "Länder mit den meisten Korea-Besuchern", nationalityMore: "Länder mit vielen Korea-Besuchern", nationalityAll: "Weltweit", faceCheck: "Gesicht verifizieren", faceVerified: "Gesicht verifiziert", bioLabel: "Über mich", bioTitle: "Stell dich vor", bioDescription: "Mindestens 30 Zeichen. Wird in deinem Profil angezeigt.", bioPlaceholder: "z. B. Ich arbeite in Seoul und entdecke am Wochenende gern neue Restaurants.", bioCount: "{count}/30", bioDescriptionOptional: "Wird in deinem Profil angezeigt. Du kannst es auch später schreiben.", bioOriginal: "Urtext", bioTranslating: "Wird übersetzt…", bioTranslateHint: "Halte kurz inne, dann zeigen wir es in anderen Sprachen.",
  },
  es: {
    photoLabel: "Foto de perfil", photoTitle: "Añade una foto de perfil", photoDescription: "Sube una foto donde se vea bien tu cara y confirma con un selfie que eres tú. Las dos cosas son necesarias para registrarte.", photoDescriptionNoSelfie: "Añade una foto en la que se vea bien tu cara. Necesitas una foto para registrarte.", photoPick: "Elegir foto", photoChange: "Elegir otra foto", photoSkip: "Más tarde", photoFailed: "No se pudo abrir esa foto. Elige otra.",
    nationalityLabel: "Nacionalidad", nationalityTitle: "¿De dónde eres?", nationalityDescription: "Se muestra como bandera en tu foto, aparte de los idiomas que hablas.", nationalitySearch: "Buscar país", nationalityMajor: "Países que más visitan Corea", nationalityMore: "Países que visitan mucho Corea", nationalityAll: "Todo el mundo", faceCheck: "Verificar mi cara", faceVerified: "Cara verificada", bioLabel: "Sobre mí", bioTitle: "Preséntate", bioDescription: "Escribe al menos 30 caracteres. Se verá en tu perfil.", bioPlaceholder: "Ej.: Trabajo en Seúl y los fines de semana me encanta buscar sitios para comer.", bioCount: "{count}/30", bioDescriptionOptional: "Se verá en tu perfil. Puedes escribirlo después.", bioOriginal: "Texto original", bioTranslating: "Traduciendo…", bioTranslateHint: "Haz una pausa y te lo mostramos en otros idiomas.",
  },
  pt: {
    photoLabel: "Foto de perfil", photoTitle: "Adicione uma foto de perfil", photoDescription: "Envie uma foto em que seu rosto apareça bem e confirme com uma selfie que é você. As duas coisas são necessárias para se cadastrar.", photoDescriptionNoSelfie: "Adicione uma foto em que seu rosto apareça bem. A foto é necessária para se cadastrar.", photoPick: "Escolher foto", photoChange: "Escolher outra foto", photoSkip: "Depois", photoFailed: "Não foi possível abrir essa foto. Escolha outra.",
    nationalityLabel: "Nacionalidade", nationalityTitle: "De onde você é?", nationalityDescription: "Aparece como bandeira na sua foto, à parte dos idiomas que você fala.", nationalitySearch: "Buscar país", nationalityMajor: "Países que mais visitam a Coreia", nationalityMore: "Países que visitam muito a Coreia", nationalityAll: "Mundo todo", faceCheck: "Verificar meu rosto", faceVerified: "Rosto verificado", bioLabel: "Sobre mim", bioTitle: "Apresente-se", bioDescription: "Escreva pelo menos 30 caracteres. Aparece no seu perfil.", bioPlaceholder: "Ex.: Trabalho em Seul e adoro descobrir lugares para comer no fim de semana.", bioCount: "{count}/30", bioDescriptionOptional: "Aparece no seu perfil. Você pode escrever depois.", bioOriginal: "Texto original", bioTranslating: "Traduzindo…", bioTranslateHint: "Pare um instante e mostramos em outros idiomas.",
  },
  it: {
    photoLabel: "Foto profilo", photoTitle: "Aggiungi una foto profilo", photoDescription: "Carica una foto in cui si veda bene il tuo volto e conferma con un selfie che sei tu. Servono entrambi per iscriversi.", photoDescriptionNoSelfie: "Aggiungi una foto in cui il tuo volto si veda bene. Serve una foto per registrarti.", photoPick: "Scegli una foto", photoChange: "Scegli un’altra foto", photoSkip: "Più tardi", photoFailed: "Impossibile aprire la foto. Scegline un’altra.",
    nationalityLabel: "Nazionalità", nationalityTitle: "Di dove sei?", nationalityDescription: "Appare come bandiera sulla tua foto, a parte le lingue che parli.", nationalitySearch: "Cerca un paese", nationalityMajor: "Paesi che visitano di più la Corea", nationalityMore: "Paesi che visitano spesso la Corea", nationalityAll: "Tutto il mondo", faceCheck: "Verifica il volto", faceVerified: "Volto verificato", bioLabel: "Su di me", bioTitle: "Presentati", bioDescription: "Scrivi almeno 30 caratteri. Sarà visibile sul tuo profilo.", bioPlaceholder: "Es.: Lavoro a Seul e nel weekend adoro scoprire nuovi posti dove mangiare.", bioCount: "{count}/30", bioDescriptionOptional: "Sarà visibile sul tuo profilo. Puoi scriverlo anche dopo.", bioOriginal: "Originale", bioTranslating: "Traduzione…", bioTranslateHint: "Fermati un attimo e te lo mostriamo in altre lingue.",
  },
  ru: {
    photoLabel: "Фото профиля", photoTitle: "Добавьте фото профиля", photoDescription: "Добавьте фото, где хорошо видно лицо, и подтвердите селфи, что это вы. Без этого зарегистрироваться нельзя.", photoDescriptionNoSelfie: "Добавьте фото, где хорошо видно лицо. Без фото зарегистрироваться нельзя.", photoPick: "Выбрать фото", photoChange: "Выбрать другое фото", photoSkip: "Позже", photoFailed: "Не удалось открыть фото. Выберите другое.",
    nationalityLabel: "Гражданство", nationalityTitle: "Откуда вы?", nationalityDescription: "Показывается флагом на фото профиля, отдельно от языков, на которых вы говорите.", nationalitySearch: "Поиск страны", nationalityMajor: "Чаще всего приезжают в Корею", nationalityMore: "Часто приезжают в Корею", nationalityAll: "Весь мир", faceCheck: "Подтвердить лицо", faceVerified: "Лицо подтверждено", bioLabel: "О себе", bioTitle: "Расскажите о себе", bioDescription: "Не меньше 30 символов. Это будет видно в профиле.", bioPlaceholder: "Например: работаю в Сеуле, по выходным люблю искать новые места, где вкусно кормят.", bioCount: "{count}/30", bioDescriptionOptional: "Будет видно в профиле. Можно написать и позже.", bioOriginal: "Оригинал", bioTranslating: "Перевод…", bioTranslateHint: "Сделайте паузу — и мы покажем текст на других языках.",
  },
  ar: {
    photoLabel: "صورة الملف الشخصي", photoTitle: "أضف صورة للملف الشخصي", photoDescription: "أضف صورة يظهر فيها وجهك بوضوح، ثم أكّد بصورة سيلفي أنه أنت. كلاهما مطلوب للتسجيل.", photoDescriptionNoSelfie: "أضف صورة يظهر فيها وجهك بوضوح. الصورة مطلوبة للتسجيل.", photoPick: "اختر صورة", photoChange: "اختر صورة أخرى", photoSkip: "لاحقًا", photoFailed: "تعذّر فتح هذه الصورة. اختر صورة أخرى.",
    nationalityLabel: "الجنسية", nationalityTitle: "من أين أنت؟", nationalityDescription: "تظهر كعلم على صورتك، بشكل منفصل عن اللغات التي تتحدثها.", nationalitySearch: "ابحث عن دولة", nationalityMajor: "أكثر الدول زيارة لكوريا", nationalityMore: "دول تزور كوريا كثيرًا", nationalityAll: "العالم كله", faceCheck: "تحقق من وجهك", faceVerified: "تم التحقق من الوجه", bioLabel: "نبذة عني", bioTitle: "عرّف بنفسك", bioDescription: "اكتب 30 حرفًا على الأقل. تظهر في ملفك الشخصي.", bioPlaceholder: "مثال: أعمل في سيول وأحب اكتشاف مطاعم جديدة في عطلة نهاية الأسبوع.", bioCount: "{count}/30", bioDescriptionOptional: "تظهر في ملفك الشخصي. يمكنك كتابتها لاحقًا.", bioOriginal: "الأصل", bioTranslating: "جارٍ الترجمة…", bioTranslateHint: "توقّف لحظة وسنعرضها بلغات أخرى.",
  },
  hi: {
    photoLabel: "प्रोफ़ाइल फ़ोटो", photoTitle: "प्रोफ़ाइल फ़ोटो जोड़ें", photoDescription: "ऐसी फ़ोटो जोड़ें जिसमें आपका चेहरा साफ़ दिखे, फिर सेल्फ़ी से पुष्टि करें कि यह आप ही हैं। साइन अप के लिए दोनों ज़रूरी हैं।", photoDescriptionNoSelfie: "ऐसी फ़ोटो जोड़ें जिसमें आपका चेहरा साफ़ दिखे। साइन अप के लिए फ़ोटो ज़रूरी है।", photoPick: "फ़ोटो चुनें", photoChange: "दूसरी फ़ोटो चुनें", photoSkip: "बाद में", photoFailed: "यह फ़ोटो नहीं खुली। कृपया दूसरी चुनें।",
    nationalityLabel: "राष्ट्रीयता", nationalityTitle: "आप कहाँ से हैं?", nationalityDescription: "आपकी प्रोफ़ाइल फ़ोटो पर झंडे के रूप में दिखती है, आपकी भाषाओं से अलग।", nationalitySearch: "देश खोजें", nationalityMajor: "कोरिया सबसे ज़्यादा आने वाले देश", nationalityMore: "कोरिया अक्सर आने वाले देश", nationalityAll: "पूरी दुनिया", faceCheck: "चेहरा सत्यापित करें", faceVerified: "चेहरा सत्यापित", bioLabel: "मेरे बारे में", bioTitle: "अपना परिचय दें", bioDescription: "कम से कम 30 अक्षर लिखें। यह आपकी प्रोफ़ाइल पर दिखेगा।", bioPlaceholder: "जैसे: मैं सोल में काम करता हूँ और वीकेंड पर नई जगहों का खाना ढूँढना पसंद है।", bioCount: "{count}/30", bioDescriptionOptional: "यह आपकी प्रोफ़ाइल पर दिखेगा। बाद में भी लिख सकते हैं।", bioOriginal: "मूल", bioTranslating: "अनुवाद हो रहा है…", bioTranslateHint: "थोड़ा रुकें, हम इसे दूसरी भाषाओं में दिखाएँगे।",
  },
  th: {
    photoLabel: "รูปโปรไฟล์", photoTitle: "เพิ่มรูปโปรไฟล์", photoDescription: "เพิ่มรูปที่เห็นหน้าชัด แล้วเซลฟีเพื่อยืนยันว่าเป็นคุณ ต้องทำทั้งสองอย่างจึงจะสมัครได้", photoDescriptionNoSelfie: "เพิ่มรูปที่เห็นหน้าชัด ต้องมีรูปจึงจะสมัครได้", photoPick: "เลือกรูป", photoChange: "เปลี่ยนรูป", photoSkip: "ไว้ทีหลัง", photoFailed: "เปิดรูปนี้ไม่ได้ กรุณาเลือกรูปอื่น",
    nationalityLabel: "สัญชาติ", nationalityTitle: "คุณมาจากประเทศอะไร?", nationalityDescription: "จะแสดงเป็นธงบนรูปโปรไฟล์ แยกจากภาษาที่คุณพูด", nationalitySearch: "ค้นหาประเทศ", nationalityMajor: "ประเทศที่มาเกาหลีมากที่สุด", nationalityMore: "ประเทศที่มาเกาหลีบ่อย", nationalityAll: "ทั่วโลก", faceCheck: "ยืนยันใบหน้า", faceVerified: "ยืนยันใบหน้าแล้ว", bioLabel: "แนะนำตัว", bioTitle: "แนะนำตัวเองหน่อย", bioDescription: "เขียนอย่างน้อย 30 ตัวอักษร จะแสดงในโปรไฟล์ของคุณ", bioPlaceholder: "เช่น ทำงานอยู่ที่โซล วันหยุดชอบตระเวนหาร้านอร่อย", bioCount: "{count}/30", bioDescriptionOptional: "จะแสดงในโปรไฟล์ของคุณ เขียนทีหลังก็ได้", bioOriginal: "ต้นฉบับ", bioTranslating: "กำลังแปล…", bioTranslateHint: "หยุดพิมพ์สักครู่ แล้วเราจะแปลเป็นภาษาอื่นให้ดู",
  },
  vi: {
    photoLabel: "Ảnh đại diện", photoTitle: "Thêm ảnh đại diện", photoDescription: "Thêm ảnh thấy rõ khuôn mặt, rồi chụp selfie để xác nhận đó là bạn. Cần cả hai mới đăng ký được.", photoDescriptionNoSelfie: "Thêm ảnh thấy rõ khuôn mặt bạn. Cần có ảnh để đăng ký.", photoPick: "Chọn ảnh", photoChange: "Chọn ảnh khác", photoSkip: "Để sau", photoFailed: "Không mở được ảnh này. Hãy chọn ảnh khác.",
    nationalityLabel: "Quốc tịch", nationalityTitle: "Bạn đến từ đâu?", nationalityDescription: "Hiển thị bằng lá cờ trên ảnh đại diện, tách biệt với ngôn ngữ bạn nói.", nationalitySearch: "Tìm quốc gia", nationalityMajor: "Nước đến Hàn Quốc nhiều nhất", nationalityMore: "Nước hay đến Hàn Quốc", nationalityAll: "Toàn thế giới", faceCheck: "Xác minh khuôn mặt", faceVerified: "Đã xác minh khuôn mặt", bioLabel: "Giới thiệu bản thân", bioTitle: "Giới thiệu về bạn", bioDescription: "Viết ít nhất 30 ký tự. Sẽ hiện trên hồ sơ của bạn.", bioPlaceholder: "VD: Mình làm việc ở Seoul, cuối tuần thích đi tìm quán ngon.", bioCount: "{count}/30", bioDescriptionOptional: "Sẽ hiện trên hồ sơ của bạn. Có thể viết sau.", bioOriginal: "Bản gốc", bioTranslating: "Đang dịch…", bioTranslateHint: "Dừng một chút, mình sẽ dịch sang các ngôn ngữ khác cho bạn xem.",
  },
};

export function resolveOnboardingExtraCopy(rawLocale: string): OnboardingExtraCopy {
  const locale = resolvePrimaryUiLocaleTag(rawLocale) ?? "en";
  return COPY[locale] ?? COPY.en;
}
