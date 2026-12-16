import { resolvePrimaryUiLocaleTag, type PrimaryUiLocale } from "@/i18n/mingle-locales";

/** The sheet shown before the system notification prompt (see @/lib/push-prompt). */
export type PushPromptCopy = {
  title: string;
  body: string;
  allow: string;
  later: string;
  /** In a phone's browser, where no push can come: install the app instead. */
  webBody: string;
  webAllow: string;
};

const COPY: Record<PrimaryUiLocale, PushPromptCopy> = {
  ko: { title: "답장이 오면 알려 드릴까요?", body: "친구가 답장하거나 말을 걸면 알림으로 알려 드려요.", allow: "알림 받기", later: "나중에", webBody: "앱을 설치하면 친구가 답장하거나 말을 걸 때 바로 알림을 받을 수 있어요.", webAllow: "앱 설치하기" },
  en: { title: "Want to know when a friend replies?", body: "We'll notify you when a friend replies or says hi.", allow: "Turn on notifications", later: "Not now", webBody: "Install the app to get notified when a friend replies or says hi.", webAllow: "Get the app" },
  ja: { title: "返信が来たらお知らせしましょうか？", body: "友達から返信やメッセージが届いたら通知でお知らせします。", allow: "通知を受け取る", later: "あとで", webBody: "アプリを入れると、友達から返信やメッセージが届いたときに通知を受け取れます。", webAllow: "アプリを入れる" },
  "zh-CN": { title: "朋友回复时通知你吗？", body: "朋友回复或找你聊天时，我们会通知你。", allow: "开启通知", later: "以后再说", webBody: "安装应用后，朋友回复或找你聊天时就能收到通知。", webAllow: "下载应用" },
  "zh-TW": { title: "朋友回覆時通知你嗎？", body: "朋友回覆或找你聊天時，我們會通知你。", allow: "開啟通知", later: "之後再說", webBody: "安裝 App 後，朋友回覆或找你聊天時就能收到通知。", webAllow: "下載 App" },
  fr: { title: "Voulez-vous savoir quand un ami répond ?", body: "Nous vous prévenons quand un ami répond ou vous écrit.", allow: "Activer les notifications", later: "Plus tard", webBody: "Installez l'app pour être prévenu quand un ami répond ou vous écrit.", webAllow: "Télécharger l'app" },
  de: { title: "Möchtest du wissen, wenn ein Freund antwortet?", body: "Wir benachrichtigen dich, wenn ein Freund antwortet oder dir schreibt.", allow: "Benachrichtigungen einschalten", later: "Später", webBody: "Installiere die App, um benachrichtigt zu werden, wenn ein Freund antwortet oder dir schreibt.", webAllow: "App holen" },
  es: { title: "¿Quieres saber cuándo responde un amigo?", body: "Te avisamos cuando un amigo responde o te escribe.", allow: "Activar notificaciones", later: "Ahora no", webBody: "Instala la app para recibir avisos cuando un amigo responda o te escriba.", webAllow: "Descargar la app" },
  pt: { title: "Quer saber quando um amigo responder?", body: "Avisamos quando um amigo responder ou falar com você.", allow: "Ativar notificações", later: "Agora não", webBody: "Instale o app para ser avisado quando um amigo responder ou falar com você.", webAllow: "Baixar o app" },
  it: { title: "Vuoi sapere quando un amico risponde?", body: "Ti avvisiamo quando un amico risponde o ti scrive.", allow: "Attiva le notifiche", later: "Non ora", webBody: "Installa l'app per ricevere un avviso quando un amico risponde o ti scrive.", webAllow: "Scarica l'app" },
  ru: { title: "Сообщать, когда друг ответит?", body: "Мы пришлём уведомление, когда друг ответит или напишет вам.", allow: "Включить уведомления", later: "Не сейчас", webBody: "Установите приложение, чтобы получать уведомления, когда друг ответит или напишет вам.", webAllow: "Скачать приложение" },
  ar: { title: "هل تريد أن تعرف عندما يرد صديق؟", body: "سنُعلمك عندما يرد صديق أو يراسلك.", allow: "تفعيل الإشعارات", later: "ليس الآن", webBody: "ثبّت التطبيق لتصلك إشعارات عندما يرد صديق أو يراسلك.", webAllow: "تنزيل التطبيق" },
  hi: { title: "दोस्त का जवाब आने पर बताएं?", body: "जब कोई दोस्त जवाब देगा या बात शुरू करेगा, हम आपको सूचना देंगे।", allow: "सूचनाएं चालू करें", later: "अभी नहीं", webBody: "ऐप इंस्टॉल करें, ताकि दोस्त के जवाब देने या बात शुरू करने पर आपको सूचना मिले।", webAllow: "ऐप डाउनलोड करें" },
  th: { title: "ให้แจ้งเตือนเมื่อเพื่อนตอบกลับไหม?", body: "เราจะแจ้งเตือนเมื่อเพื่อนตอบกลับหรือทักมา", allow: "เปิดการแจ้งเตือน", later: "ไว้ทีหลัง", webBody: "ติดตั้งแอปเพื่อรับการแจ้งเตือนเมื่อเพื่อนตอบกลับหรือทักมา", webAllow: "ดาวน์โหลดแอป" },
  vi: { title: "Báo cho bạn khi bạn bè trả lời nhé?", body: "Chúng tôi sẽ thông báo khi bạn bè trả lời hoặc nhắn cho bạn.", allow: "Bật thông báo", later: "Để sau", webBody: "Cài ứng dụng để nhận thông báo khi bạn bè trả lời hoặc nhắn cho bạn.", webAllow: "Tải ứng dụng" },
};

export const PUSH_PROMPT_COPY_LOCALES = Object.keys(COPY);

export function resolvePushPromptCopy(rawLocale: string): PushPromptCopy {
  const locale = resolvePrimaryUiLocaleTag(rawLocale) ?? "en";
  return COPY[locale] ?? COPY.en;
}
