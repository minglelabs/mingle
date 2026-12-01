import { resolveLegalDocumentLocale, resolveSupportedLocaleTag, type LegalDocumentLocale } from "@/i18n/config";

/**
 * Push words used when the usual ones are missing: the name of a sender we
 * can't name, and the generic notification for a type with no copy of its
 * own (titled "HashChat"). Recipient language, unknown -> English (like the rest of the pushes).
 */
export type PushFallbackCopy = {
  someone: string;
  genericBody: string;
};

export const PUSH_FALLBACK_COPY_BY_LOCALE: Record<LegalDocumentLocale, PushFallbackCopy> = {
  ko: { someone: "누군가", genericBody: "새 알림이 있어요." },
  en: { someone: "Someone", genericBody: "You have a new notification." },
  ja: { someone: "誰か", genericBody: "新しいお知らせがあります。" },
  "zh-CN": { someone: "有人", genericBody: "你有一条新通知。" },
  "zh-TW": { someone: "有人", genericBody: "你有一則新通知。" },
  fr: { someone: "Quelqu’un", genericBody: "Vous avez une nouvelle notification." },
  de: { someone: "Jemand", genericBody: "Du hast eine neue Benachrichtigung." },
  es: { someone: "Alguien", genericBody: "Tienes una notificación nueva." },
  pt: { someone: "Alguém", genericBody: "Você tem uma nova notificação." },
  it: { someone: "Qualcuno", genericBody: "Hai una nuova notifica." },
  ru: { someone: "Кто-то", genericBody: "У вас новое уведомление." },
  ar: { someone: "شخص ما", genericBody: "لديك إشعار جديد." },
  hi: { someone: "कोई", genericBody: "आपके लिए एक नई सूचना है।" },
  th: { someone: "มีคน", genericBody: "คุณมีการแจ้งเตือนใหม่" },
  vi: { someone: "Ai đó", genericBody: "Bạn có thông báo mới." },
};

export function resolvePushFallbackCopy(language: string): PushFallbackCopy {
  const supported = resolveSupportedLocaleTag((language ?? "").trim()) ?? "en";
  return PUSH_FALLBACK_COPY_BY_LOCALE[resolveLegalDocumentLocale(supported)] ?? PUSH_FALLBACK_COPY_BY_LOCALE.en;
}
