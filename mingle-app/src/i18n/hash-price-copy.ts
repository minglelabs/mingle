import { resolvePrimaryUiLocaleTag, type PrimaryUiLocale } from "@/i18n/mingle-locales";

/**
 * What a new chat costs, said in money (owner, 2026-12-31: "'싸다'는 느낌이 확
 * 들어야돼"). {price} is worked out from the store's own prices
 * (@/lib/hash-unit-price); {count} {hours} {coins} are filled in.
 */
export type HashPriceCopy = {
  oneChat: string;
  refund: string;
  freeTitle: string;
  freeConfirm: string;
  pack: string;
  perChat: string;
  biggerPacks: string;
};

type Row = [oneChat: string, refund: string, freeTitle: string, freeConfirm: string, pack: string, perChat: string, biggerPacks: string];

const ROWS: Record<PrimaryUiLocale, Row> = {
  ko: ["새 대화 한 번에 약 {price}", "{hours}시간 안에 답장이 없으면 해씨를 전부 돌려드려요", "무료로 받은 해씨로 열 수 있어요", "무료 해씨 {coins}개로 열기", "{price}에 새 대화 {count}번", "새 대화 {count}번 · 한 번에 약 {price}", "더 큰 묶음 보기"],
  en: ["About {price} for a new chat", "No reply within {hours} hours? You get all your Hash back", "Your free Hash covers this", "Start with {coins} free Hash", "{count} new chats for {price}", "{count} new chats · about {price} each", "See bigger packs"],
  ja: ["新しいトーク1回 約{price}", "{hours}時間以内に返信がなければ、ハッシュを全額お返しします", "無料でもらったハッシュで始められます", "無料ハッシュ{coins}で始める", "{price}で新しいトーク{count}回", "新しいトーク{count}回 · 1回 約{price}", "大きいパックを見る"],
  "zh-CN": ["开始一次新聊天约 {price}", "{hours} 小时内没有回复，哈希全部退还", "用免费获得的哈希就能开始", "用 {coins} 免费哈希开始", "{price} 可开始 {count} 次新聊天", "{count} 次新聊天 · 每次约 {price}", "查看更大的套餐"],
  "zh-TW": ["開始一次新聊天約 {price}", "{hours} 小時內沒有回覆，哈希全部退還", "用免費獲得的哈希就能開始", "用 {coins} 免費哈希開始", "{price} 可開始 {count} 次新聊天", "{count} 次新聊天 · 每次約 {price}", "查看更大的方案"],
  fr: ["Environ {price} par nouvelle conversation", "Pas de réponse sous {hours} heures ? Tous vos Hash vous sont rendus", "Vos Hash gratuits suffisent", "Démarrer avec {coins} Hash gratuits", "{count} nouvelles conversations pour {price}", "{count} nouvelles conversations · environ {price} chacune", "Voir les packs plus grands"],
  de: ["Ein neuer Chat für etwa {price}", "Keine Antwort in {hours} Stunden? Du bekommst alle Hash zurück", "Dein kostenloses Hash reicht dafür", "Mit {coins} kostenlosen Hash starten", "{count} neue Chats für {price}", "{count} neue Chats · je etwa {price}", "Größere Pakete ansehen"],
  es: ["Un chat nuevo por unos {price}", "¿Sin respuesta en {hours} horas? Te devolvemos todos los Hash", "Te alcanza con tus Hash gratis", "Iniciar con {coins} Hash gratis", "{count} chats nuevos por {price}", "{count} chats nuevos · unos {price} cada uno", "Ver paquetes más grandes"],
  pt: ["Uma nova conversa por cerca de {price}", "Sem resposta em {hours} horas? Você recebe todos os Hash de volta", "Seus Hash grátis bastam", "Iniciar com {coins} Hash grátis", "{count} novas conversas por {price}", "{count} novas conversas · cerca de {price} cada", "Ver pacotes maiores"],
  it: ["Una nuova chat a circa {price}", "Nessuna risposta entro {hours} ore? Ti restituiamo tutti gli Hash", "Bastano i tuoi Hash gratuiti", "Inizia con {coins} Hash gratuiti", "{count} nuove chat a {price}", "{count} nuove chat · circa {price} l’una", "Vedi i pacchetti più grandi"],
  ru: ["Новый чат — примерно {price}", "Нет ответа за {hours} ч.? Вернём все Хэш", "Хватит ваших бесплатных Хэш", "Начать за {coins} бесплатных Хэш", "Новые чаты: {count} за {price}", "Новых чатов: {count} · примерно {price} за каждый", "Показать большие пакеты"],
  ar: ["محادثة جديدة بحوالي {price}", "لم يصلك رد خلال {hours} ساعة؟ نعيد إليك كل الهاش", "الهاش المجاني لديك يكفي", "ابدأ بـ {coins} هاش مجاني", "محادثات جديدة: {count} مقابل {price}", "محادثات جديدة: {count} · حوالي {price} لكل واحدة", "عرض الباقات الأكبر"],
  hi: ["एक नई चैट लगभग {price} में", "{hours} घंटे में जवाब नहीं आया? पूरे हैश वापस मिलेंगे", "आपके मुफ़्त हैश काफ़ी हैं", "{coins} मुफ़्त हैश से शुरू करें", "{price} में {count} नई चैट", "{count} नई चैट · हर एक लगभग {price}", "बड़े पैक देखें"],
  th: ["แชตใหม่ครั้งละประมาณ {price}", "ไม่ตอบภายใน {hours} ชั่วโมง คืนแฮชให้ทั้งหมด", "ใช้แฮชฟรีที่ได้รับเริ่มได้เลย", "เริ่มด้วยแฮชฟรี {coins}", "{price} เริ่มแชตใหม่ได้ {count} ครั้ง", "แชตใหม่ {count} ครั้ง · ครั้งละประมาณ {price}", "ดูแพ็กที่ใหญ่กว่า"],
  vi: ["Khoảng {price} cho một cuộc trò chuyện mới", "Không có trả lời trong {hours} giờ? Bạn được hoàn lại toàn bộ Hash", "Hash miễn phí của bạn là đủ", "Bắt đầu với {coins} Hash miễn phí", "{count} cuộc trò chuyện mới với {price}", "{count} cuộc trò chuyện mới · khoảng {price} mỗi cuộc", "Xem các gói lớn hơn"],
};

export function resolveHashPriceCopy(rawLocale: string): HashPriceCopy {
  const row = ROWS[resolvePrimaryUiLocaleTag(rawLocale) ?? "en"] ?? ROWS.en;
  return { oneChat: row[0], refund: row[1], freeTitle: row[2], freeConfirm: row[3], pack: row[4], perChat: row[5], biggerPacks: row[6] };
}

export function fillHashPrice(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => (key in values ? String(typeof values[key] === "number" ? values[key].toLocaleString() : values[key]) : match));
}
