import type { AppLocale } from "@/i18n/config";
import { resolvePrimaryUiLocale, type PrimaryUiLocale } from "@/i18n/mingle-locales";

/**
 * Translation and interpreting are free (owner, 2026-12-30;
 * src/server/coins/free-usage.ts).
 */
export type FreeUsageCopy = {
  /** In the Hash store, where the price list was. */
  storeTitle: string;
  storeBody: string;
  /** Once a day, when someone used more than a usual day's worth and got more. */
  toppedUp: string;
};

const COPY: Record<PrimaryUiLocale, FreeUsageCopy> = {
  ko: { storeTitle: "번역과 통역은 무료예요", storeBody: "해씨는 일부 새 대화 열기, 프로필 방문자 보기, 선물하기에 쓰여요.", toppedUp: "많이 쓰셔서 해씨를 더 넣어 드렸어요. 번역과 통역은 계속 무료예요." },
  en: { storeTitle: "Translation and interpreting are free", storeBody: "Hash is for starting some new chats, seeing who visited your profile and sending gifts.", toppedUp: "You've been using it a lot, so we added more Hash for you. Translation and interpreting are still free." },
  ja: { storeTitle: "翻訳と通訳は無料です", storeBody: "ハッシュは、一部の新しいトークを始めるとき、プロフィールの訪問者を見るとき、ギフトを贈るときに使います。", toppedUp: "たくさん使ってくださったので、ハッシュを追加しました。翻訳と通訳はこれからも無料です。" },
  "zh-CN": { storeTitle: "翻译和口译免费", storeBody: "哈希用于开始部分新聊天、查看主页访客和赠送礼物。", toppedUp: "你用得很多，我们又为你添加了哈希。翻译和口译继续免费。" },
  "zh-TW": { storeTitle: "翻譯和口譯免費", storeBody: "哈希用於開始部分新聊天、查看個人檔案訪客和贈送禮物。", toppedUp: "你用得很多，我們又為你加了哈希。翻譯和口譯繼續免費。" },
  fr: { storeTitle: "La traduction et l’interprétation sont gratuites", storeBody: "Les Hash servent à démarrer certaines nouvelles conversations, à voir qui a visité votre profil et à offrir des cadeaux.", toppedUp: "Vous l’utilisez beaucoup : nous vous avons ajouté des Hash. La traduction et l’interprétation restent gratuites." },
  de: { storeTitle: "Übersetzen und Dolmetschen sind kostenlos", storeBody: "Hash brauchst du, um manche neuen Chats zu starten, Profilbesucher zu sehen und Geschenke zu senden.", toppedUp: "Du nutzt es viel, deshalb haben wir dir mehr Hash gutgeschrieben. Übersetzen und Dolmetschen bleiben kostenlos." },
  es: { storeTitle: "La traducción y la interpretación son gratis", storeBody: "Los Hash sirven para iniciar algunos chats nuevos, ver quién visitó tu perfil y enviar regalos.", toppedUp: "Lo usas mucho, así que te añadimos más Hash. La traducción y la interpretación siguen siendo gratis." },
  pt: { storeTitle: "Tradução e interpretação são grátis", storeBody: "Os Hash servem para iniciar algumas conversas novas, ver quem visitou seu perfil e enviar presentes.", toppedUp: "Você usa bastante, então adicionamos mais Hash. Tradução e interpretação continuam grátis." },
  it: { storeTitle: "Traduzione e interpretariato sono gratuiti", storeBody: "Gli Hash servono per iniziare alcune nuove chat, vedere chi ha visitato il tuo profilo e inviare regali.", toppedUp: "Lo usi molto, quindi ti abbiamo aggiunto altri Hash. Traduzione e interpretariato restano gratuiti." },
  ru: { storeTitle: "Перевод текста и речи бесплатный", storeBody: "Хэш нужен, чтобы начинать некоторые новые чаты, видеть гостей профиля и дарить подарки.", toppedUp: "Вы много пользуетесь приложением, поэтому мы добавили вам Хэш. Перевод остаётся бесплатным." },
  ar: { storeTitle: "الترجمة النصية والفورية مجانية", storeBody: "يُستخدم الهاش لبدء بعض المحادثات الجديدة ورؤية زوار ملفك الشخصي وإرسال الهدايا.", toppedUp: "لأنك تستخدم التطبيق كثيرًا أضفنا لك المزيد من الهاش. الترجمة النصية والفورية ما زالت مجانية." },
  hi: { storeTitle: "अनुवाद और दुभाषिया सेवा मुफ़्त है", storeBody: "हैश कुछ नई चैट शुरू करने, प्रोफ़ाइल देखने वालों को जानने और उपहार भेजने में काम आते हैं।", toppedUp: "आपने काफ़ी इस्तेमाल किया, इसलिए हमने आपको और हैश दे दिए। अनुवाद और दुभाषिया सेवा अब भी मुफ़्त है।" },
  th: { storeTitle: "แปลข้อความและแปลเสียงฟรี", storeBody: "แฮชใช้สำหรับเริ่มแชตใหม่บางรายการ ดูว่าใครเข้าชมโปรไฟล์ และส่งของขวัญ", toppedUp: "คุณใช้งานเยอะ เราจึงเติมแฮชเพิ่มให้ การแปลข้อความและแปลเสียงยังฟรีเหมือนเดิม" },
  vi: { storeTitle: "Dịch văn bản và phiên dịch miễn phí", storeBody: "Hash dùng để bắt đầu một số cuộc trò chuyện mới, xem ai đã ghé hồ sơ của bạn và tặng quà.", toppedUp: "Bạn dùng khá nhiều nên chúng tôi đã thêm Hash cho bạn. Dịch văn bản và phiên dịch vẫn miễn phí." },
};

export function getFreeUsageCopy(locale: AppLocale): FreeUsageCopy {
  return COPY[resolvePrimaryUiLocale(locale)];
}
