import type { AppLocale } from '@/i18n'
import { resolveLegalDocumentLocale } from '@/i18n/config'

/**
 * "Invite a friend, get {coins} Hash", shown wherever Hash is (owner,
 * 2026-12-31). Says Google or Apple: only such an account is paid for
 * accepting an invite (referral.ts).
 */
export type InviteRewardCopy = { title: string; body: string; action: string }

const COPY = {
  ko: { title: '친구 초대하면 {coins}해씨', body: '친구가 내 링크로 Google·Apple 가입하면 둘 다 {coins}해씨 · 횟수 제한 없음', action: '초대하기' },
  en: { title: 'Invite a friend, get {coins} Hash', body: 'When they sign up with Google or Apple from your link, you both get {coins} Hash · no limit', action: 'Invite' },
  ja: { title: '友だちを招待すると{coins}ハッシュ', body: '友だちがあなたのリンクからGoogle・Appleで登録すると、2人とも{coins}ハッシュ・回数制限なし', action: '招待する' },
  'zh-CN': { title: '邀请好友得{coins}哈希', body: '好友通过你的链接用 Google 或 Apple 注册，双方各得{coins}哈希 · 不限次数', action: '邀请' },
  'zh-TW': { title: '邀請好友得{coins}哈希', body: '好友透過你的連結用 Google 或 Apple 註冊，雙方各得{coins}哈希 · 不限次數', action: '邀請' },
  fr: { title: 'Invitez un ami, recevez {coins} Hash', body: 'S’il s’inscrit avec Google ou Apple via votre lien, vous recevez chacun {coins} Hash · sans limite', action: 'Inviter' },
  de: { title: 'Freund einladen, {coins} Hash erhalten', body: 'Meldet er sich über deinen Link mit Google oder Apple an, bekommt ihr beide {coins} Hash · ohne Limit', action: 'Einladen' },
  es: { title: 'Invita a un amigo y recibe {coins} Hash', body: 'Si se registra con Google o Apple desde tu enlace, ambos reciben {coins} Hash · sin límite', action: 'Invitar' },
  pt: { title: 'Convide um amigo e ganhe {coins} Hash', body: 'Se ele se cadastrar com Google ou Apple pelo seu link, os dois ganham {coins} Hash · sem limite', action: 'Convidar' },
  it: { title: 'Invita un amico e ricevi {coins} Hash', body: 'Se si registra con Google o Apple dal tuo link, ricevete entrambi {coins} Hash · senza limiti', action: 'Invita' },
  ru: { title: 'Пригласите друга — {coins} Хэш', body: 'Если друг зарегистрируется по вашей ссылке через Google или Apple, вы оба получите {coins} Хэш · без ограничений', action: 'Пригласить' },
  ar: { title: 'ادعُ صديقًا واحصل على {coins} هاش', body: 'عندما يسجّل عبر رابطك بحساب Google أو Apple يحصل كلاكما على {coins} هاش · بلا حد', action: 'دعوة' },
  hi: { title: 'दोस्त को बुलाएँ, {coins} हैश पाएँ', body: 'आपके लिंक से Google या Apple से साइन अप करने पर दोनों को {coins} हैश · कोई सीमा नहीं', action: 'बुलाएँ' },
  th: { title: 'ชวนเพื่อน รับ {coins} แฮช', body: 'เมื่อเพื่อนสมัครด้วย Google หรือ Apple ผ่านลิงก์ของคุณ รับ {coins} แฮชทั้งคู่ · ไม่จำกัดจำนวน', action: 'ชวน' },
  vi: { title: 'Mời bạn bè, nhận {coins} Hash', body: 'Khi bạn ấy đăng ký bằng Google hoặc Apple qua liên kết của bạn, cả hai nhận {coins} Hash · không giới hạn', action: 'Mời' },
} satisfies Record<string, InviteRewardCopy>

export function resolveInviteRewardCopy(locale: AppLocale | string): InviteRewardCopy {
  const table = COPY as Record<string, InviteRewardCopy>
  return table[locale] ?? table[resolveLegalDocumentLocale(locale as AppLocale)] ?? COPY.en
}
