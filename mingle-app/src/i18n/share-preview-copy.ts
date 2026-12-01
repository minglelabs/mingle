import { resolvePrimaryUiLocaleTag, type PrimaryUiLocale } from "@/i18n/mingle-locales";

// Link previews (title, description, card alt) for the pages people share:
// the app root, invite tickets (/i/), shared conversations (/s/) and profiles
// (/p/). In the page's language: the route's locale where it has one, else the
// visitor's Accept-Language; any other language reads the English.

export type SharePreviewCopy = {
  siteTitle: string;
  siteDescription: string;
  imageAlt: string;
  inviteTitle: (name: string) => string;
  inviteTitleGeneric: string;
  inviteDescription: (name: string) => string;
  inviteDescriptionGeneric: string;
  conversationTitle: string;
  conversationDescription: string;
  invalidConversationTitle: string;
  invalidConversationDescription: string;
  profileTitle: (name: string) => string;
  profileTitleGeneric: string;
  profileDescription: (name: string) => string;
  profileDescriptionGeneric: string;
  invalidProfileTitle: string;
  invalidProfileDescription: string;
};

export const SHARE_PREVIEW_COPY: Record<PrimaryUiLocale, SharePreviewCopy> = {
  ko: {
    siteTitle: "HashChat: 한국인 친구 사귀기",
    siteDescription: "한국어를 잘 못해도 한국인 친구를 사귈 수 있어요. 채팅은 내 언어로 보이고, 보이스톡은 실시간으로 통역돼요.",
    imageAlt: "HashChat: 한국어를 잘 못해도 한국인 친구 사귀기",
    inviteTitle: (name) => `${name}님이 HashChat에 초대했어요`,
    inviteTitleGeneric: "HashChat 초대장",
    inviteDescription: (name) => `HashChat에서 ${name}님과 이야기해 보세요. 채팅과 보이스톡이 실시간으로 통역돼요.`,
    inviteDescriptionGeneric: "HashChat에 초대받았어요. 각자 자기 언어로 이야기해요.",
    conversationTitle: "HashChat에서 공유된 대화",
    conversationDescription: "내 언어로 읽어 보세요. HashChat은 말하는 대로 대화를 통역해서 언어가 달라도 친구가 될 수 있어요.",
    invalidConversationTitle: "올바르지 않은 HashChat 대화 링크",
    invalidConversationDescription: "이 HashChat 대화 링크는 올바르지 않아요.",
    profileTitle: (name) => `HashChat의 ${name}님`,
    profileTitleGeneric: "HashChat에서 프로필 열기",
    profileDescription: (name) => `HashChat에서 ${name}님과 이야기해 보세요. 채팅과 보이스톡이 실시간으로 통역돼요.`,
    profileDescriptionGeneric: "공유된 HashChat 프로필을 열어 보세요. 채팅과 보이스톡이 실시간으로 통역돼요.",
    invalidProfileTitle: "올바르지 않은 HashChat 프로필 링크",
    invalidProfileDescription: "이 HashChat 프로필 링크는 올바르지 않아요.",
  },
  en: {
    siteTitle: "HashChat: make Korean friends",
    siteDescription:
      "Make Korean friends, even before your Korean is good. Chats show in your own language and voice talks are interpreted live.",
    imageAlt: "HashChat: make Korean friends, even before your Korean is good",
    inviteTitle: (name) => `${name} invited you to HashChat`,
    inviteTitleGeneric: "HashChat invite ticket",
    inviteDescription: (name) =>
      `Talk with ${name} on HashChat. Make friends across languages: chats and voice talks are interpreted live.`,
    inviteDescriptionGeneric: "You're invited to talk on HashChat, each in your own language.",
    conversationTitle: "A conversation shared from HashChat",
    conversationDescription:
      "Read it in your own language. HashChat interprets conversations as people talk, so friends can talk across languages.",
    invalidConversationTitle: "Invalid HashChat conversation link",
    invalidConversationDescription: "This HashChat conversation link is not valid.",
    profileTitle: (name) => `${name} on HashChat`,
    profileTitleGeneric: "Open profile in HashChat",
    profileDescription: (name) =>
      `Talk with ${name} on HashChat. Make friends across languages: chats and voice talks are interpreted live.`,
    profileDescriptionGeneric:
      "Open a shared HashChat profile. Make friends across languages: chats and voice talks are interpreted live.",
    invalidProfileTitle: "Invalid HashChat profile link",
    invalidProfileDescription: "This HashChat profile link is not valid.",
  },
  ja: {
    siteTitle: "HashChat：韓国人の友だちを作ろう",
    siteDescription: "韓国語に自信がなくても韓国人の友だちができます。チャットは自分の言語で表示され、ボイストークはリアルタイムで通訳されます。",
    imageAlt: "HashChat：韓国語に自信がなくても韓国人の友だちを作ろう",
    inviteTitle: (name) => `${name}さんからHashChatへの招待`,
    inviteTitleGeneric: "HashChat招待チケット",
    inviteDescription: (name) => `HashChatで${name}さんと話してみましょう。チャットもボイストークもリアルタイムで通訳されます。`,
    inviteDescriptionGeneric: "HashChatに招待されました。それぞれ自分の言語で話せます。",
    conversationTitle: "HashChatで共有された会話",
    conversationDescription: "自分の言語で読めます。HashChatは話した端から会話を通訳するので、言語が違っても友だちになれます。",
    invalidConversationTitle: "無効なHashChat会話リンク",
    invalidConversationDescription: "このHashChat会話リンクは無効です。",
    profileTitle: (name) => `HashChatの${name}さん`,
    profileTitleGeneric: "HashChatでプロフィールを開く",
    profileDescription: (name) => `HashChatで${name}さんと話してみましょう。チャットもボイストークもリアルタイムで通訳されます。`,
    profileDescriptionGeneric: "共有されたHashChatのプロフィールを開きましょう。チャットもボイストークもリアルタイムで通訳されます。",
    invalidProfileTitle: "無効なHashChatプロフィールリンク",
    invalidProfileDescription: "このHashChatプロフィールリンクは無効です。",
  },
  "zh-CN": {
    siteTitle: "HashChat：结交韩国朋友",
    siteDescription: "韩语还不好也能交到韩国朋友。聊天用你的语言显示，语音通话实时翻译。",
    imageAlt: "HashChat：韩语还不好也能交到韩国朋友",
    inviteTitle: (name) => `${name}邀请你加入 HashChat`,
    inviteTitleGeneric: "HashChat 邀请券",
    inviteDescription: (name) => `在 HashChat 上和${name}聊聊吧。聊天和语音通话都会实时翻译。`,
    inviteDescriptionGeneric: "你被邀请到 HashChat 聊天，各自用自己的语言。",
    conversationTitle: "来自 HashChat 的分享对话",
    conversationDescription: "用你的语言阅读。HashChat 边说边翻译，语言不同也能成为朋友。",
    invalidConversationTitle: "无效的 HashChat 对话链接",
    invalidConversationDescription: "这个 HashChat 对话链接无效。",
    profileTitle: (name) => `${name}的 HashChat`,
    profileTitleGeneric: "在 HashChat 中打开主页",
    profileDescription: (name) => `在 HashChat 上和${name}聊聊吧。聊天和语音通话都会实时翻译。`,
    profileDescriptionGeneric: "打开分享的 HashChat 主页。聊天和语音通话都会实时翻译。",
    invalidProfileTitle: "无效的 HashChat 主页链接",
    invalidProfileDescription: "这个 HashChat 主页链接无效。",
  },
  "zh-TW": {
    siteTitle: "HashChat：結交韓國朋友",
    siteDescription: "韓語還不好也能交到韓國朋友。聊天以你的語言顯示，語音通話即時翻譯。",
    imageAlt: "HashChat：韓語還不好也能交到韓國朋友",
    inviteTitle: (name) => `${name}邀請你加入 HashChat`,
    inviteTitleGeneric: "HashChat 邀請券",
    inviteDescription: (name) => `在 HashChat 上和${name}聊聊吧。聊天和語音通話都會即時翻譯。`,
    inviteDescriptionGeneric: "你被邀請到 HashChat 聊天，各自用自己的語言。",
    conversationTitle: "來自 HashChat 的分享對話",
    conversationDescription: "用你的語言閱讀。HashChat 邊說邊翻譯，語言不同也能成為朋友。",
    invalidConversationTitle: "無效的 HashChat 對話連結",
    invalidConversationDescription: "這個 HashChat 對話連結無效。",
    profileTitle: (name) => `${name}的 HashChat`,
    profileTitleGeneric: "在 HashChat 中開啟個人檔案",
    profileDescription: (name) => `在 HashChat 上和${name}聊聊吧。聊天和語音通話都會即時翻譯。`,
    profileDescriptionGeneric: "開啟分享的 HashChat 個人檔案。聊天和語音通話都會即時翻譯。",
    invalidProfileTitle: "無效的 HashChat 個人檔案連結",
    invalidProfileDescription: "這個 HashChat 個人檔案連結無效。",
  },
  fr: {
    siteTitle: "HashChat : se faire des amis coréens",
    siteDescription:
      "Faites-vous des amis coréens, même sans bien parler coréen. Les chats s'affichent dans votre langue et les appels vocaux sont interprétés en direct.",
    imageAlt: "HashChat : des amis coréens, même sans bien parler coréen",
    inviteTitle: (name) => `${name} vous invite sur HashChat`,
    inviteTitleGeneric: "Invitation HashChat",
    inviteDescription: (name) =>
      `Discutez avec ${name} sur HashChat. Chats et appels vocaux sont interprétés en direct.`,
    inviteDescriptionGeneric: "Vous êtes invité à discuter sur HashChat, chacun dans sa langue.",
    conversationTitle: "Une conversation partagée depuis HashChat",
    conversationDescription:
      "Lisez-la dans votre langue. HashChat interprète les conversations en direct, pour parler entre amis de langues différentes.",
    invalidConversationTitle: "Lien de conversation HashChat invalide",
    invalidConversationDescription: "Ce lien de conversation HashChat n'est pas valide.",
    profileTitle: (name) => `${name} sur HashChat`,
    profileTitleGeneric: "Ouvrir le profil dans HashChat",
    profileDescription: (name) =>
      `Discutez avec ${name} sur HashChat. Chats et appels vocaux sont interprétés en direct.`,
    profileDescriptionGeneric:
      "Ouvrez un profil HashChat partagé. Chats et appels vocaux sont interprétés en direct.",
    invalidProfileTitle: "Lien de profil HashChat invalide",
    invalidProfileDescription: "Ce lien de profil HashChat n'est pas valide.",
  },
  de: {
    siteTitle: "HashChat: Koreanische Freunde finden",
    siteDescription:
      "Finde koreanische Freunde, auch wenn dein Koreanisch noch nicht gut ist. Chats erscheinen in deiner Sprache, Sprachanrufe werden live gedolmetscht.",
    imageAlt: "HashChat: Koreanische Freunde finden, auch ohne gutes Koreanisch",
    inviteTitle: (name) => `${name} lädt dich zu HashChat ein`,
    inviteTitleGeneric: "HashChat-Einladung",
    inviteDescription: (name) =>
      `Schreib mit ${name} auf HashChat. Chats und Sprachanrufe werden live gedolmetscht.`,
    inviteDescriptionGeneric: "Du bist zu HashChat eingeladen: Jeder spricht in seiner eigenen Sprache.",
    conversationTitle: "Ein auf HashChat geteiltes Gespräch",
    conversationDescription:
      "Lies es in deiner Sprache. HashChat dolmetscht Gespräche live, damit Freunde über Sprachgrenzen hinweg reden können.",
    invalidConversationTitle: "Ungültiger HashChat-Gesprächslink",
    invalidConversationDescription: "Dieser HashChat-Gesprächslink ist ungültig.",
    profileTitle: (name) => `${name} auf HashChat`,
    profileTitleGeneric: "Profil in HashChat öffnen",
    profileDescription: (name) =>
      `Schreib mit ${name} auf HashChat. Chats und Sprachanrufe werden live gedolmetscht.`,
    profileDescriptionGeneric:
      "Öffne ein geteiltes HashChat-Profil. Chats und Sprachanrufe werden live gedolmetscht.",
    invalidProfileTitle: "Ungültiger HashChat-Profillink",
    invalidProfileDescription: "Dieser HashChat-Profillink ist ungültig.",
  },
  es: {
    siteTitle: "HashChat: haz amigos coreanos",
    siteDescription:
      "Haz amigos coreanos aunque tu coreano aún no sea bueno. Los chats se ven en tu idioma y las llamadas de voz se interpretan en vivo.",
    imageAlt: "HashChat: haz amigos coreanos aunque tu coreano aún no sea bueno",
    inviteTitle: (name) => `${name} te invitó a HashChat`,
    inviteTitleGeneric: "Invitación a HashChat",
    inviteDescription: (name) =>
      `Habla con ${name} en HashChat. Los chats y las llamadas de voz se interpretan en vivo.`,
    inviteDescriptionGeneric: "Te invitaron a hablar en HashChat, cada uno en su idioma.",
    conversationTitle: "Una conversación compartida desde HashChat",
    conversationDescription:
      "Léela en tu idioma. HashChat interpreta las conversaciones en vivo para que amigos de distintos idiomas puedan hablar.",
    invalidConversationTitle: "Enlace de conversación de HashChat no válido",
    invalidConversationDescription: "Este enlace de conversación de HashChat no es válido.",
    profileTitle: (name) => `${name} en HashChat`,
    profileTitleGeneric: "Abrir perfil en HashChat",
    profileDescription: (name) =>
      `Habla con ${name} en HashChat. Los chats y las llamadas de voz se interpretan en vivo.`,
    profileDescriptionGeneric:
      "Abre un perfil compartido de HashChat. Los chats y las llamadas de voz se interpretan en vivo.",
    invalidProfileTitle: "Enlace de perfil de HashChat no válido",
    invalidProfileDescription: "Este enlace de perfil de HashChat no es válido.",
  },
  pt: {
    siteTitle: "HashChat: faça amigos coreanos",
    siteDescription:
      "Faça amigos coreanos mesmo sem falar bem coreano. Os chats aparecem no seu idioma e as chamadas de voz são interpretadas ao vivo.",
    imageAlt: "HashChat: faça amigos coreanos mesmo sem falar bem coreano",
    inviteTitle: (name) => `${name} convidou você para o HashChat`,
    inviteTitleGeneric: "Convite do HashChat",
    inviteDescription: (name) =>
      `Converse com ${name} no HashChat. Chats e chamadas de voz são interpretados ao vivo.`,
    inviteDescriptionGeneric: "Você foi convidado para conversar no HashChat, cada um no seu idioma.",
    conversationTitle: "Uma conversa compartilhada do HashChat",
    conversationDescription:
      "Leia no seu idioma. O HashChat interpreta as conversas ao vivo, para amigos de idiomas diferentes conversarem.",
    invalidConversationTitle: "Link de conversa do HashChat inválido",
    invalidConversationDescription: "Este link de conversa do HashChat não é válido.",
    profileTitle: (name) => `${name} no HashChat`,
    profileTitleGeneric: "Abrir perfil no HashChat",
    profileDescription: (name) =>
      `Converse com ${name} no HashChat. Chats e chamadas de voz são interpretados ao vivo.`,
    profileDescriptionGeneric:
      "Abra um perfil compartilhado do HashChat. Chats e chamadas de voz são interpretados ao vivo.",
    invalidProfileTitle: "Link de perfil do HashChat inválido",
    invalidProfileDescription: "Este link de perfil do HashChat não é válido.",
  },
  it: {
    siteTitle: "HashChat: fatti amici coreani",
    siteDescription:
      "Fatti amici coreani anche se il tuo coreano non è ancora buono. Le chat appaiono nella tua lingua e le chiamate vocali sono interpretate dal vivo.",
    imageAlt: "HashChat: amici coreani anche senza un buon coreano",
    inviteTitle: (name) => `${name} ti ha invitato su HashChat`,
    inviteTitleGeneric: "Invito a HashChat",
    inviteDescription: (name) =>
      `Parla con ${name} su HashChat. Chat e chiamate vocali sono interpretate dal vivo.`,
    inviteDescriptionGeneric: "Sei invitato a parlare su HashChat, ognuno nella propria lingua.",
    conversationTitle: "Una conversazione condivisa da HashChat",
    conversationDescription:
      "Leggila nella tua lingua. HashChat interpreta le conversazioni dal vivo, così amici di lingue diverse possono parlarsi.",
    invalidConversationTitle: "Link di conversazione HashChat non valido",
    invalidConversationDescription: "Questo link di conversazione HashChat non è valido.",
    profileTitle: (name) => `${name} su HashChat`,
    profileTitleGeneric: "Apri il profilo in HashChat",
    profileDescription: (name) =>
      `Parla con ${name} su HashChat. Chat e chiamate vocali sono interpretate dal vivo.`,
    profileDescriptionGeneric:
      "Apri un profilo HashChat condiviso. Chat e chiamate vocali sono interpretate dal vivo.",
    invalidProfileTitle: "Link di profilo HashChat non valido",
    invalidProfileDescription: "Questo link di profilo HashChat non è valido.",
  },
  ru: {
    siteTitle: "HashChat: друзья из Кореи",
    siteDescription:
      "Заводите друзей из Кореи, даже если корейский пока слабый. Чаты на вашем языке, а голосовые звонки переводятся в реальном времени.",
    imageAlt: "HashChat: друзья из Кореи, даже со слабым корейским",
    inviteTitle: (name) => `${name} приглашает вас в HashChat`,
    inviteTitleGeneric: "Приглашение в HashChat",
    inviteDescription: (name) =>
      `Общайтесь с ${name} в HashChat. Чаты и голосовые звонки переводятся в реальном времени.`,
    inviteDescriptionGeneric: "Вас пригласили в HashChat: каждый говорит на своём языке.",
    conversationTitle: "Разговор из HashChat",
    conversationDescription:
      "Читайте на своём языке. HashChat переводит разговор на лету, чтобы друзья понимали друг друга на любом языке.",
    invalidConversationTitle: "Недействительная ссылка на разговор HashChat",
    invalidConversationDescription: "Эта ссылка на разговор HashChat недействительна.",
    profileTitle: (name) => `${name} в HashChat`,
    profileTitleGeneric: "Открыть профиль в HashChat",
    profileDescription: (name) =>
      `Общайтесь с ${name} в HashChat. Чаты и голосовые звонки переводятся в реальном времени.`,
    profileDescriptionGeneric:
      "Откройте профиль HashChat, которым с вами поделились. Чаты и звонки переводятся в реальном времени.",
    invalidProfileTitle: "Недействительная ссылка на профиль HashChat",
    invalidProfileDescription: "Эта ссылка на профиль HashChat недействительна.",
  },
  ar: {
    siteTitle: "HashChat: كوّن صداقات كورية",
    siteDescription:
      "كوّن صداقات مع كوريين حتى لو لم تكن لغتك الكورية جيدة بعد. تظهر الدردشات بلغتك وتُترجم المكالمات الصوتية فوريًا.",
    imageAlt: "HashChat: كوّن صداقات كورية حتى قبل أن تتقن الكورية",
    inviteTitle: (name) => `${name} يدعوك إلى HashChat`,
    inviteTitleGeneric: "دعوة إلى HashChat",
    inviteDescription: (name) => `تحدّث مع ${name} على HashChat. تُترجم الدردشات والمكالمات الصوتية فوريًا.`,
    inviteDescriptionGeneric: "أنت مدعو للتحدث على HashChat، كلٌّ بلغته.",
    conversationTitle: "محادثة مُشارَكة من HashChat",
    conversationDescription:
      "اقرأها بلغتك. يترجم HashChat المحادثات فوريًا، ليتحدث الأصدقاء رغم اختلاف لغاتهم.",
    invalidConversationTitle: "رابط محادثة HashChat غير صالح",
    invalidConversationDescription: "رابط محادثة HashChat هذا غير صالح.",
    profileTitle: (name) => `${name} على HashChat`,
    profileTitleGeneric: "افتح الملف الشخصي في HashChat",
    profileDescription: (name) => `تحدّث مع ${name} على HashChat. تُترجم الدردشات والمكالمات الصوتية فوريًا.`,
    profileDescriptionGeneric: "افتح ملفًا شخصيًا مُشارَكًا على HashChat. تُترجم الدردشات والمكالمات الصوتية فوريًا.",
    invalidProfileTitle: "رابط ملف HashChat الشخصي غير صالح",
    invalidProfileDescription: "رابط الملف الشخصي على HashChat هذا غير صالح.",
  },
  hi: {
    siteTitle: "HashChat: कोरियाई दोस्त बनाएं",
    siteDescription:
      "कोरियन अच्छी न हो तब भी कोरियाई दोस्त बनाएं। चैट आपकी भाषा में दिखती है और वॉइस कॉल का लाइव अनुवाद होता है।",
    imageAlt: "HashChat: कोरियन अच्छी न हो तब भी कोरियाई दोस्त बनाएं",
    inviteTitle: (name) => `${name} ने आपको HashChat पर बुलाया है`,
    inviteTitleGeneric: "HashChat इनवाइट",
    inviteDescription: (name) => `HashChat पर ${name} से बात करें। चैट और वॉइस कॉल का लाइव अनुवाद होता है।`,
    inviteDescriptionGeneric: "आपको HashChat पर बात करने के लिए बुलाया गया है, सब अपनी-अपनी भाषा में।",
    conversationTitle: "HashChat से शेयर की गई बातचीत",
    conversationDescription:
      "इसे अपनी भाषा में पढ़ें। HashChat बातचीत का लाइव अनुवाद करता है, ताकि अलग भाषा वाले दोस्त भी बात कर सकें।",
    invalidConversationTitle: "अमान्य HashChat बातचीत लिंक",
    invalidConversationDescription: "यह HashChat बातचीत लिंक मान्य नहीं है।",
    profileTitle: (name) => `HashChat पर ${name}`,
    profileTitleGeneric: "HashChat में प्रोफ़ाइल खोलें",
    profileDescription: (name) => `HashChat पर ${name} से बात करें। चैट और वॉइस कॉल का लाइव अनुवाद होता है।`,
    profileDescriptionGeneric: "शेयर की गई HashChat प्रोफ़ाइल खोलें। चैट और वॉइस कॉल का लाइव अनुवाद होता है।",
    invalidProfileTitle: "अमान्य HashChat प्रोफ़ाइल लिंक",
    invalidProfileDescription: "यह HashChat प्रोफ़ाइल लिंक मान्य नहीं है।",
  },
  th: {
    siteTitle: "HashChat: หาเพื่อนชาวเกาหลี",
    siteDescription:
      "หาเพื่อนชาวเกาหลีได้ แม้ภาษาเกาหลียังไม่เก่ง แชทแสดงเป็นภาษาของคุณ และการโทรด้วยเสียงแปลแบบเรียลไทม์",
    imageAlt: "HashChat: หาเพื่อนชาวเกาหลี แม้ภาษาเกาหลียังไม่เก่ง",
    inviteTitle: (name) => `${name} ชวนคุณมาที่ HashChat`,
    inviteTitleGeneric: "บัตรเชิญ HashChat",
    inviteDescription: (name) => `คุยกับ ${name} บน HashChat แชทและการโทรด้วยเสียงแปลแบบเรียลไทม์`,
    inviteDescriptionGeneric: "คุณได้รับเชิญให้มาคุยบน HashChat ต่างคนต่างใช้ภาษาของตัวเอง",
    conversationTitle: "บทสนทนาที่แชร์จาก HashChat",
    conversationDescription: "อ่านเป็นภาษาของคุณ HashChat แปลบทสนทนาแบบเรียลไทม์ เพื่อนต่างภาษาก็คุยกันได้",
    invalidConversationTitle: "ลิงก์บทสนทนา HashChat ไม่ถูกต้อง",
    invalidConversationDescription: "ลิงก์บทสนทนา HashChat นี้ไม่ถูกต้อง",
    profileTitle: (name) => `${name} บน HashChat`,
    profileTitleGeneric: "เปิดโปรไฟล์ใน HashChat",
    profileDescription: (name) => `คุยกับ ${name} บน HashChat แชทและการโทรด้วยเสียงแปลแบบเรียลไทม์`,
    profileDescriptionGeneric: "เปิดโปรไฟล์ HashChat ที่แชร์มา แชทและการโทรด้วยเสียงแปลแบบเรียลไทม์",
    invalidProfileTitle: "ลิงก์โปรไฟล์ HashChat ไม่ถูกต้อง",
    invalidProfileDescription: "ลิงก์โปรไฟล์ HashChat นี้ไม่ถูกต้อง",
  },
  vi: {
    siteTitle: "HashChat: kết bạn với người Hàn",
    siteDescription:
      "Kết bạn với người Hàn dù tiếng Hàn chưa giỏi. Tin nhắn hiện bằng ngôn ngữ của bạn, cuộc gọi thoại được phiên dịch trực tiếp.",
    imageAlt: "HashChat: kết bạn với người Hàn dù tiếng Hàn chưa giỏi",
    inviteTitle: (name) => `${name} mời bạn dùng HashChat`,
    inviteTitleGeneric: "Thư mời HashChat",
    inviteDescription: (name) =>
      `Trò chuyện với ${name} trên HashChat. Tin nhắn và cuộc gọi thoại được phiên dịch trực tiếp.`,
    inviteDescriptionGeneric: "Bạn được mời trò chuyện trên HashChat, mỗi người một ngôn ngữ.",
    conversationTitle: "Cuộc trò chuyện được chia sẻ từ HashChat",
    conversationDescription:
      "Đọc bằng ngôn ngữ của bạn. HashChat phiên dịch cuộc trò chuyện trực tiếp, để bạn bè khác ngôn ngữ vẫn nói chuyện được.",
    invalidConversationTitle: "Link trò chuyện HashChat không hợp lệ",
    invalidConversationDescription: "Link trò chuyện HashChat này không hợp lệ.",
    profileTitle: (name) => `${name} trên HashChat`,
    profileTitleGeneric: "Mở hồ sơ trong HashChat",
    profileDescription: (name) =>
      `Trò chuyện với ${name} trên HashChat. Tin nhắn và cuộc gọi thoại được phiên dịch trực tiếp.`,
    profileDescriptionGeneric:
      "Mở hồ sơ HashChat được chia sẻ. Tin nhắn và cuộc gọi thoại được phiên dịch trực tiếp.",
    invalidProfileTitle: "Link hồ sơ HashChat không hợp lệ",
    invalidProfileDescription: "Link hồ sơ HashChat này không hợp lệ.",
  },
};

/** og:locale for each language. */
export const SHARE_PREVIEW_OG_LOCALE: Record<PrimaryUiLocale, string> = {
  ko: "ko_KR",
  en: "en_US",
  ja: "ja_JP",
  "zh-CN": "zh_CN",
  "zh-TW": "zh_TW",
  fr: "fr_FR",
  de: "de_DE",
  es: "es_ES",
  pt: "pt_BR",
  it: "it_IT",
  ru: "ru_RU",
  ar: "ar_AR",
  hi: "hi_IN",
  th: "th_TH",
  vi: "vi_VN",
};

/**
 * The preview's language: the route's locale when the page has one, else the
 * first language of Accept-Language (by q) that the app speaks, else English.
 */
export function resolveSharePreviewLocale(input: {
  routeLocale?: string | null;
  acceptLanguage?: string | null;
}): PrimaryUiLocale {
  const fromRoute = input.routeLocale ? resolvePrimaryUiLocaleTag(input.routeLocale) : null;
  if (fromRoute) return fromRoute;
  const tags = (input.acceptLanguage ?? "")
    .split(",")
    .map((part, index) => {
      const [tag, ...params] = part.trim().split(";");
      const quality = Number(params.find((param) => param.trim().startsWith("q="))?.trim().slice(2) ?? "1");
      return { tag: tag.trim(), quality: Number.isFinite(quality) ? quality : 0, index };
    })
    .filter((entry) => entry.tag && entry.tag !== "*" && entry.quality > 0)
    .sort((left, right) => right.quality - left.quality || left.index - right.index);
  for (const { tag } of tags) {
    const locale = resolvePrimaryUiLocaleTag(tag);
    if (locale) return locale;
  }
  return "en";
}

export function resolveSharePreviewCopy(locale: string | null | undefined): SharePreviewCopy {
  return SHARE_PREVIEW_COPY[resolveSharePreviewLocale({ routeLocale: locale })];
}
