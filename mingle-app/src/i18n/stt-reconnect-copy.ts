import { resolvePrimaryUiLocaleTag, type PrimaryUiLocale } from "@/i18n/mingle-locales";

/**
 * Speech recognition that dropped comes back on its own for up to 30 seconds
 * (stt-auto-reconnect.ts). `reconnecting` is on the screen meanwhile;
 * `paused` is the toast when it did not come back and the room is paused.
 */
export type SttReconnectCopy = {
  reconnecting: string;
  paused: string;
};

const STT_RECONNECT_COPY_BY_LOCALE: Record<PrimaryUiLocale, SttReconnectCopy> = {
  ko: {
    reconnecting: "연결이 끊겨 다시 연결하는 중...",
    paused: "연결이 끊겨 음성 인식을 멈췄어요. 마이크 버튼을 눌러 다시 시작하세요.",
  },
  en: {
    reconnecting: "Connection lost. Reconnecting...",
    paused: "Connection lost, so listening is paused. Tap the mic button to start again.",
  },
  ja: {
    reconnecting: "接続が切れました。再接続中...",
    paused: "接続が切れたため音声認識を停止しました。マイクボタンを押して再開してください。",
  },
  "zh-CN": {
    reconnecting: "连接已断开，正在重新连接...",
    paused: "连接已断开，语音识别已暂停。请点击麦克风按钮重新开始。",
  },
  "zh-TW": {
    reconnecting: "連線已中斷，正在重新連線...",
    paused: "連線已中斷，語音辨識已暫停。請點一下麥克風按鈕重新開始。",
  },
  fr: {
    reconnecting: "Connexion perdue. Reconnexion...",
    paused: "Connexion perdue, l’écoute est en pause. Touchez le bouton micro pour reprendre.",
  },
  de: {
    reconnecting: "Verbindung unterbrochen. Wird neu verbunden...",
    paused: "Verbindung unterbrochen, die Spracherkennung ist pausiert. Tippe auf die Mikrofontaste, um neu zu starten.",
  },
  es: {
    reconnecting: "Se perdió la conexión. Reconectando...",
    paused: "Se perdió la conexión y la escucha está en pausa. Toca el botón del micrófono para volver a empezar.",
  },
  pt: {
    reconnecting: "Conexão perdida. Reconectando...",
    paused: "A conexão caiu e a escuta foi pausada. Toque no botão do microfone para recomeçar.",
  },
  it: {
    reconnecting: "Connessione persa. Riconnessione...",
    paused: "Connessione persa, l’ascolto è in pausa. Tocca il pulsante del microfono per ricominciare.",
  },
  ru: {
    reconnecting: "Соединение прервано. Переподключение...",
    paused: "Соединение прервано, распознавание речи приостановлено. Нажмите кнопку микрофона, чтобы начать снова.",
  },
  ar: {
    reconnecting: "انقطع الاتصال. جارٍ إعادة الاتصال...",
    paused: "انقطع الاتصال فتوقف التعرف على الصوت مؤقتًا. اضغط على زر الميكروفون للبدء من جديد.",
  },
  hi: {
    reconnecting: "कनेक्शन टूट गया। दोबारा जोड़ा जा रहा है...",
    paused: "कनेक्शन टूटने से सुनना रुक गया है। दोबारा शुरू करने के लिए माइक बटन दबाएँ।",
  },
  th: {
    reconnecting: "การเชื่อมต่อหลุด กำลังเชื่อมต่อใหม่...",
    paused: "การเชื่อมต่อหลุด จึงหยุดฟังเสียงไว้ก่อน แตะปุ่มไมค์เพื่อเริ่มใหม่",
  },
  vi: {
    reconnecting: "Mất kết nối. Đang kết nối lại...",
    paused: "Mất kết nối nên đã tạm dừng nghe. Chạm nút micrô để bắt đầu lại.",
  },
};

export function resolveSttReconnectCopy(rawLocale: string): SttReconnectCopy {
  const locale = resolvePrimaryUiLocaleTag(rawLocale) ?? "en";
  return STT_RECONNECT_COPY_BY_LOCALE[locale] ?? STT_RECONNECT_COPY_BY_LOCALE.en;
}
