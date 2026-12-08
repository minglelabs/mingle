import { resolvePrimaryUiLocaleTag, type PrimaryUiLocale } from "@/i18n/mingle-locales";

/**
 * "A friend from your contacts joined" (src/server/contacts/contact-joined.ts).
 * `listMessage` follows the friend's name in the notification list, like the
 * follow line; `pushBody` has {name}.
 */
export type ContactJoinedCopy = { listMessage: string; pushTitle: string; pushBody: string; /** The follow button on the row (not "follow back"). */ followAction: string };

const COPY: Record<PrimaryUiLocale, ContactJoinedCopy> = {
  ko: { listMessage: "님이 해시챗에 가입했어요. 연락처에 있는 친구예요.", pushTitle: "연락처 친구가 가입했어요", pushBody: "{name}님이 해시챗을 시작했어요", followAction: "팔로우" },
  en: { listMessage: "from your contacts joined HashChat.", pushTitle: "A friend joined", pushBody: "{name} from your contacts is on HashChat now", followAction: "Follow" },
  ja: { listMessage: "さんがHashChatに登録しました。連絡先の友だちです。", pushTitle: "連絡先の友だちが登録しました", pushBody: "{name}さんがHashChatを始めました", followAction: "フォロー" },
  "zh-CN": { listMessage: "加入了 HashChat，是你通讯录里的朋友。", pushTitle: "通讯录好友加入了", pushBody: "{name} 开始使用 HashChat 了", followAction: "关注" },
  "zh-TW": { listMessage: "加入了 HashChat，是你通訊錄裡的朋友。", pushTitle: "通訊錄好友加入了", pushBody: "{name} 開始使用 HashChat 了", followAction: "追蹤" },
  fr: { listMessage: "de vos contacts a rejoint HashChat.", pushTitle: "Un ami vous a rejoint", pushBody: "{name}, de vos contacts, est maintenant sur HashChat", followAction: "Suivre" },
  de: { listMessage: "aus deinen Kontakten ist jetzt bei HashChat.", pushTitle: "Ein Kontakt ist dabei", pushBody: "{name} aus deinen Kontakten ist jetzt bei HashChat", followAction: "Folgen" },
  es: { listMessage: "de tus contactos se unió a HashChat.", pushTitle: "Un amigo se unió", pushBody: "{name}, de tus contactos, ya está en HashChat", followAction: "Seguir" },
  pt: { listMessage: "dos seus contatos entrou no HashChat.", pushTitle: "Um amigo entrou", pushBody: "{name}, dos seus contatos, agora está no HashChat", followAction: "Seguir" },
  it: { listMessage: "dei tuoi contatti si è iscritto a HashChat.", pushTitle: "Un amico si è iscritto", pushBody: "{name} dei tuoi contatti ora è su HashChat", followAction: "Segui" },
  ru: { listMessage: "из ваших контактов теперь в HashChat.", pushTitle: "Друг присоединился", pushBody: "{name} из ваших контактов теперь в HashChat", followAction: "Подписаться" },
  ar: { listMessage: "من جهات اتصالك انضم إلى HashChat.", pushTitle: "انضم صديق", pushBody: "{name} من جهات اتصالك أصبح على HashChat", followAction: "متابعة" },
  hi: { listMessage: "आपके कॉन्टैक्ट्स में से HashChat पर आ गए हैं।", pushTitle: "एक दोस्त जुड़ गया", pushBody: "आपके कॉन्टैक्ट्स से {name} अब HashChat पर हैं", followAction: "फ़ॉलो करें" },
  th: { listMessage: "จากรายชื่อติดต่อของคุณเข้าร่วม HashChat แล้ว", pushTitle: "เพื่อนเข้าร่วมแล้ว", pushBody: "{name} จากรายชื่อติดต่อของคุณใช้ HashChat แล้ว", followAction: "ติดตาม" },
  vi: { listMessage: "trong danh bạ của bạn đã tham gia HashChat.", pushTitle: "Một người bạn đã tham gia", pushBody: "{name} trong danh bạ của bạn đã có mặt trên HashChat", followAction: "Theo dõi" },
};

export const CONTACT_JOINED_COPY_LOCALES = Object.keys(COPY);

export function resolveContactJoinedCopy(rawLocale: string): ContactJoinedCopy {
  const locale = resolvePrimaryUiLocaleTag(rawLocale) ?? "en";
  return COPY[locale] ?? COPY.en;
}
