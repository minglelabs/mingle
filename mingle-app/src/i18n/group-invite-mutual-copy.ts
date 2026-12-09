import { resolveLegalDocumentLocale, resolveSupportedLocaleTag, type LegalDocumentLocale } from './config'

/**
 * Shown in the invite picker when someone who is not a mutual follow would
 * end up in a room of three or more (server/follows/group-invite-rule).
 */
const copy: Record<LegalDocumentLocale, string> = {
  ko: '단체방에는 서로 팔로우한 친구만 초대할 수 있어요. 그 외에는 1:1 대화만 가능해요.',
  en: 'Only people you follow each other with can join a group. With anyone else, 1:1 chat only.',
  ja: 'グループには相互フォローの友だちだけ招待できます。それ以外は1対1のトークのみです。',
  'zh-CN': '群聊只能邀请互相关注的好友。其他人只能一对一聊天。',
  'zh-TW': '群組只能邀請互相追蹤的好友。其他人只能一對一聊天。',
  fr: 'Seuls les amis qui se suivent mutuellement peuvent rejoindre un groupe. Sinon, discussion à deux uniquement.',
  de: 'In eine Gruppe kannst du nur Leute einladen, denen du folgst und die dir folgen. Sonst nur Einzelchat.',
  es: 'Solo puedes invitar a un grupo a quienes os seguís mutuamente. Con los demás, solo chat individual.',
  pt: 'Só dá para convidar para um grupo quem segue você e você segue de volta. Com os outros, só conversa individual.',
  it: 'In un gruppo puoi invitare solo chi segui e ti segue. Con gli altri, solo chat a due.',
  ru: 'В группу можно пригласить только тех, с кем вы подписаны друг на друга. С остальными — только личный чат.',
  ar: 'يمكن دعوة من يتبادل معك المتابعة فقط إلى المجموعة. مع غيرهم، محادثة فردية فقط.',
  hi: 'ग्रुप में केवल वही जुड़ सकते हैं जो एक-दूसरे को फ़ॉलो करते हैं। बाकी के साथ केवल 1:1 चैट।',
  th: 'เชิญเข้ากลุ่มได้เฉพาะเพื่อนที่ติดตามกันและกัน คนอื่นแชทได้แบบ 1:1 เท่านั้น',
  vi: 'Chỉ có thể mời vào nhóm những người theo dõi lẫn nhau. Với người khác, chỉ trò chuyện 1:1.',
}

export function groupInviteMutualOnlyMessage(locale: string): string {
  return copy[resolveLegalDocumentLocale(resolveSupportedLocaleTag(locale) || 'en')]
}
