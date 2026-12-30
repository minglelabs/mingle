import { resolvePrimaryUiLocaleTag, type PrimaryUiLocale } from "@/i18n/mingle-locales";

/**
 * "You got an invitation" to a voice room (src/server/voice/voice-room-invite.ts).
 * `listMessage` follows the inviter's name in the notification list, `pushBody`
 * has {name}; both have {room}. `enter` is the button on the row.
 */
export type VoiceRoomInviteCopy = { listMessage: string; pushTitle: string; pushBody: string; enter: string; sent: string };

const COPY: Record<PrimaryUiLocale, VoiceRoomInviteCopy> = {
  ko: { listMessage: "님이 보이스룸 ‘{room}’에 초대했어요.", pushTitle: "초대장을 받았습니다", pushBody: "{name}님이 보이스룸 ‘{room}’에 초대했어요", enter: "들어가기", sent: "초대장을 보냈어요" },
  en: { listMessage: "invited you to the voice room “{room}”.", pushTitle: "You got an invitation", pushBody: "{name} invited you to the voice room “{room}”", enter: "Enter", sent: "Invitation sent" },
  ja: { listMessage: "さんがボイスルーム「{room}」に招待しました。", pushTitle: "招待状が届きました", pushBody: "{name}さんがボイスルーム「{room}」に招待しました", enter: "入る", sent: "招待状を送りました" },
  "zh-CN": { listMessage: "邀请你加入语音房“{room}”。", pushTitle: "你收到一份邀请", pushBody: "{name}邀请你加入语音房“{room}”", enter: "进入", sent: "邀请已发送" },
  "zh-TW": { listMessage: "邀請你加入語音房「{room}」。", pushTitle: "你收到一份邀請", pushBody: "{name}邀請你加入語音房「{room}」", enter: "進入", sent: "邀請已送出" },
  fr: { listMessage: "vous invite dans le salon vocal « {room} ».", pushTitle: "Vous avez une invitation", pushBody: "{name} vous invite dans le salon vocal « {room} »", enter: "Entrer", sent: "Invitation envoyée" },
  de: { listMessage: "lädt dich in den Sprachraum „{room}“ ein.", pushTitle: "Du hast eine Einladung", pushBody: "{name} lädt dich in den Sprachraum „{room}“ ein", enter: "Beitreten", sent: "Einladung gesendet" },
  es: { listMessage: "te invita a la sala de voz «{room}».", pushTitle: "Tienes una invitación", pushBody: "{name} te invita a la sala de voz «{room}»", enter: "Entrar", sent: "Invitación enviada" },
  pt: { listMessage: "convidou você para a sala de voz “{room}”.", pushTitle: "Você recebeu um convite", pushBody: "{name} convidou você para a sala de voz “{room}”", enter: "Entrar", sent: "Convite enviado" },
  it: { listMessage: "ti invita nella stanza vocale «{room}».", pushTitle: "Hai ricevuto un invito", pushBody: "{name} ti invita nella stanza vocale «{room}»", enter: "Entra", sent: "Invito inviato" },
  ru: { listMessage: "приглашает вас в голосовую комнату «{room}».", pushTitle: "Вы получили приглашение", pushBody: "{name} приглашает вас в голосовую комнату «{room}»", enter: "Войти", sent: "Приглашение отправлено" },
  ar: { listMessage: "يدعوك إلى الغرفة الصوتية «{room}».", pushTitle: "وصلتك دعوة", pushBody: "يدعوك {name} إلى الغرفة الصوتية «{room}»", enter: "دخول", sent: "تم إرسال الدعوة" },
  hi: { listMessage: "ने आपको वॉइस रूम “{room}” में बुलाया है।", pushTitle: "आपको निमंत्रण मिला है", pushBody: "{name} ने आपको वॉइस रूम “{room}” में बुलाया है", enter: "अंदर जाएँ", sent: "निमंत्रण भेज दिया" },
  th: { listMessage: "เชิญคุณเข้าห้องเสียง “{room}”", pushTitle: "คุณได้รับคำเชิญ", pushBody: "{name} เชิญคุณเข้าห้องเสียง “{room}”", enter: "เข้าห้อง", sent: "ส่งคำเชิญแล้ว" },
  vi: { listMessage: "mời bạn vào phòng thoại “{room}”.", pushTitle: "Bạn nhận được lời mời", pushBody: "{name} mời bạn vào phòng thoại “{room}”", enter: "Vào", sent: "Đã gửi lời mời" },
};

export function resolveVoiceRoomInviteCopy(rawLocale: string): VoiceRoomInviteCopy {
  return COPY[resolvePrimaryUiLocaleTag(rawLocale) ?? "en"] ?? COPY.en;
}
