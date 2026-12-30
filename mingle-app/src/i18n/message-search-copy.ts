import { resolvePrimaryUiLocaleTag, type PrimaryUiLocale } from "@/i18n/mingle-locales";

/** Searching the messages of a room (src/components/LivePhoneDemo/MessageSearchPanel.tsx). */
export type MessageSearchCopy = { title: string; placeholder: string; hint: string; empty: string; failed: string; me: string; clear: string; tooFar: string };

type Row = [title: string, placeholder: string, hint: string, empty: string, failed: string, me: string, clear: string, tooFar: string];

const ROWS: Record<PrimaryUiLocale, Row> = {
  ko: ["메시지 검색", "찾을 말 입력", "원문과 번역문에서 입력한 그대로 찾아요", "찾는 메시지가 없어요", "검색하지 못했어요. 다시 시도해 주세요.", "나", "지우기", "너무 오래된 메시지라 이동하지 못했어요"],
  en: ["Search messages", "Words to find", "Finds exactly what you type, in originals and translations", "No messages found", "Search failed. Please try again.", "Me", "Clear", "That message is too far back to open"],
  ja: ["メッセージ検索", "探す言葉を入力", "原文と翻訳から、入力したとおりに探します", "メッセージが見つかりません", "検索できませんでした。もう一度お試しください。", "自分", "消去", "古すぎるメッセージのため移動できませんでした"],
  "zh-CN": ["搜索消息", "输入要找的内容", "在原文和译文中按输入内容查找", "没有找到消息", "搜索失败，请重试。", "我", "清除", "消息太早，无法跳转"],
  "zh-TW": ["搜尋訊息", "輸入要找的內容", "在原文和譯文中按輸入內容尋找", "找不到訊息", "搜尋失敗，請再試一次。", "我", "清除", "訊息太早，無法跳轉"],
  fr: ["Rechercher des messages", "Mots à trouver", "Cherche exactement ce que vous tapez, dans les originaux et les traductions", "Aucun message trouvé", "La recherche a échoué. Réessayez.", "Moi", "Effacer", "Ce message est trop ancien pour être ouvert"],
  de: ["Nachrichten suchen", "Gesuchte Wörter", "Findet genau, was du tippst, in Originalen und Übersetzungen", "Keine Nachrichten gefunden", "Suche fehlgeschlagen. Bitte erneut versuchen.", "Ich", "Löschen", "Diese Nachricht liegt zu weit zurück"],
  es: ["Buscar mensajes", "Palabras a buscar", "Busca justo lo que escribes, en originales y traducciones", "No se encontraron mensajes", "La búsqueda falló. Inténtalo de nuevo.", "Yo", "Borrar", "Ese mensaje es demasiado antiguo para abrirlo"],
  pt: ["Buscar mensagens", "Palavras a buscar", "Busca exatamente o que você digita, em originais e traduções", "Nenhuma mensagem encontrada", "A busca falhou. Tente de novo.", "Eu", "Limpar", "Essa mensagem é antiga demais para abrir"],
  it: ["Cerca messaggi", "Parole da cercare", "Cerca esattamente ciò che scrivi, in originali e traduzioni", "Nessun messaggio trovato", "Ricerca non riuscita. Riprova.", "Io", "Cancella", "Il messaggio è troppo vecchio per aprirlo"],
  ru: ["Поиск сообщений", "Что найти", "Ищет ровно то, что вы ввели, в оригиналах и переводах", "Сообщения не найдены", "Поиск не удался. Попробуйте ещё раз.", "Я", "Очистить", "Сообщение слишком старое, к нему не перейти"],
  ar: ["البحث في الرسائل", "كلمات للبحث", "يبحث عمّا تكتبه تمامًا في النصوص الأصلية والترجمات", "لم يتم العثور على رسائل", "فشل البحث. حاول مرة أخرى.", "أنا", "مسح", "هذه الرسالة قديمة جدًا ولا يمكن الانتقال إليها"],
  hi: ["संदेश खोजें", "खोजने के शब्द", "मूल और अनुवाद में ठीक वही खोजता है जो आप लिखते हैं", "कोई संदेश नहीं मिला", "खोज नहीं हो सकी। फिर से कोशिश करें।", "मैं", "मिटाएँ", "यह संदेश बहुत पुराना है, वहाँ नहीं जा सके"],
  th: ["ค้นหาข้อความ", "คำที่ต้องการค้นหา", "ค้นหาตรงตามที่พิมพ์ ทั้งต้นฉบับและคำแปล", "ไม่พบข้อความ", "ค้นหาไม่สำเร็จ ลองอีกครั้ง", "ฉัน", "ล้าง", "ข้อความเก่าเกินไป ไปยังข้อความไม่ได้"],
  vi: ["Tìm tin nhắn", "Từ cần tìm", "Tìm đúng những gì bạn gõ, trong bản gốc và bản dịch", "Không tìm thấy tin nhắn", "Tìm kiếm thất bại. Hãy thử lại.", "Tôi", "Xóa", "Tin nhắn này quá cũ nên không mở được"],
};

export function messageSearchCopy(rawLocale: string): MessageSearchCopy {
  const [title, placeholder, hint, empty, failed, me, clear, tooFar] = ROWS[resolvePrimaryUiLocaleTag(rawLocale) ?? "en"] ?? ROWS.en;
  return { title, placeholder, hint, empty, failed, me, clear, tooFar };
}
