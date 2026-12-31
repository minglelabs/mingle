import { resolvePrimaryUiLocaleTag, type PrimaryUiLocale } from "@/i18n/mingle-locales";

/** The search over the chat list: what the box says, and the two headings of its results. */
export type ConversationSearchCopy = { placeholder: string; rooms: string; messages: string; countries: string };

const ROWS: Record<PrimaryUiLocale, [placeholder: string, rooms: string, messages: string, countries: string]> = {
  ko: ["이름, 국적, 메시지 검색", "대화방", "메시지", "국적으로 보기"],
  en: ["Name, country or message", "Chats", "Messages", "Filter by country"],
  ja: ["名前・国籍・メッセージを検索", "トーク", "メッセージ", "国籍で絞り込む"],
  "zh-CN": ["搜索姓名、国籍、消息", "聊天", "消息", "按国籍筛选"],
  "zh-TW": ["搜尋姓名、國籍、訊息", "聊天", "訊息", "依國籍篩選"],
  fr: ["Nom, pays ou message", "Discussions", "Dans les messages", "Filtrer par pays"],
  de: ["Name, Land oder Nachricht", "Unterhaltungen", "Nachrichten", "Nach Land filtern"],
  es: ["Nombre, país o mensaje", "Conversaciones", "Mensajes", "Filtrar por país"],
  pt: ["Nome, país ou mensagem", "Conversas", "Mensagens", "Filtrar por país"],
  it: ["Nome, paese o messaggio", "Chat", "Messaggi", "Filtra per paese"],
  ru: ["Имя, страна или сообщение", "Чаты", "Сообщения", "Фильтр по стране"],
  ar: ["الاسم أو البلد أو الرسالة", "المحادثات", "الرسائل", "تصفية حسب البلد"],
  hi: ["नाम, देश या संदेश", "चैट", "संदेश", "देश के अनुसार देखें"],
  th: ["ชื่อ ประเทศ หรือข้อความ", "แชต", "ข้อความ", "กรองตามประเทศ"],
  vi: ["Tên, quốc gia hoặc tin nhắn", "Trò chuyện", "Tin nhắn", "Lọc theo quốc gia"],
};

export function conversationSearchCopy(rawLocale: string): ConversationSearchCopy {
  const [placeholder, rooms, messages, countries] = ROWS[resolvePrimaryUiLocaleTag(rawLocale) ?? "en"] ?? ROWS.en;
  return { placeholder, rooms, messages, countries };
}
