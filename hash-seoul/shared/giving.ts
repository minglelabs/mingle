// Giving on the square. Visitors add a heart (once a Seoul day) to a count
// everybody sees; real donations by card or app-store payment come later.
//
// The berry's name is ours for now. With a charity's permission it can carry
// theirs (사랑의열매 is the Community Chest of Korea's trademark, so not
// before an agreement): change `name` here, nothing else.

export const GIVING = {
  name: { ko: '나눔 열매', en: 'Giving Berry', ja: '分かち合いの実', 'zh-CN': '分享之果', 'zh-TW': '分享之果' } as Record<string, string>,
  /** Real donations (card or in-app payment). Off until the payment is wired. */
  paymentsOpen: false,
};

export function givingName(lang: string): string {
  return GIVING.name[lang] ?? GIVING.name.en;
}
