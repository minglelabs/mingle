import { formatMemberNumber } from "@/i18n/member-number-copy";

/** "해시챗 1,234번째 가입자" under the name on My page, on other people's profiles and under an enlarged profile photo. */
export default function MemberNumberLine({ memberNumber, locale, className = "mt-1 text-[12px] text-amber-700" }: {
  memberNumber?: number | null;
  locale: string;
  className?: string;
}) {
  if (typeof memberNumber !== "number" || !Number.isFinite(memberNumber) || memberNumber <= 0) return null;
  return (
    <p data-qa="profile-member-number" className={`font-semibold ${className}`}>
      {formatMemberNumber(locale, memberNumber)}
    </p>
  );
}
