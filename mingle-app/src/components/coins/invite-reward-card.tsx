"use client";

import { ChevronRight, Gift } from "lucide-react";
import type { AppLocale } from "@/i18n";
import { resolveInviteRewardCopy } from "@/i18n/invite-reward-copy";
import { isCoinBillingActive, useCoinWallet } from "@/lib/coin-wallet-client";
import { openInviteScreen } from "@/lib/native-invite";
import { REFERRAL_REWARD_COINS } from "@/lib/referral-code";
import { formatCoinCount } from "./coin-balance-chip";

/**
 * The invite reward, stated wherever Hash is (owner, 2026-12-31). `card` says
 * the whole deal; `row` is the one line for lists and sheets. `onOpen` closes
 * what would cover the invite screen. Nothing while Hash is not charged.
 */
export default function InviteRewardCard({ locale, variant = "card", className = "", onOpen }: {
  locale: AppLocale;
  variant?: "card" | "row";
  className?: string;
  onOpen?: () => void;
}) {
  const { wallet } = useCoinWallet();
  if (!isCoinBillingActive(wallet)) return null;

  const copy = resolveInviteRewardCopy(locale);
  const coins = formatCoinCount(REFERRAL_REWARD_COINS, locale);
  const fill = (text: string) => text.replaceAll("{coins}", coins);
  const card = variant === "card";

  return (
    <button
      type="button"
      data-qa={`invite-reward-${variant}`}
      onClick={() => {
        onOpen?.();
        openInviteScreen();
      }}
      className={`flex w-full shrink-0 items-center gap-3 bg-amber-50 text-start text-amber-950 transition active:bg-amber-100 ${card ? "rounded-2xl border border-amber-300 px-4 py-3.5" : "min-h-11 rounded-xl px-3 py-2"} ${className}`}
    >
      <Gift size={card ? 26 : 18} strokeWidth={2.1} className="shrink-0 text-amber-600" aria-hidden="true" />
      <span className="min-w-0 flex-1">
        <span className={`block break-keep font-bold leading-snug ${card ? "text-[17px]" : "text-[14px]"}`}>{fill(copy.title)}</span>
        {card ? <span className="mt-0.5 block break-keep text-[12px] leading-snug text-amber-800">{fill(copy.body)}</span> : null}
      </span>
      {card
        ? <span className="shrink-0 rounded-full bg-amber-500 px-3 py-1.5 text-[13px] font-bold text-white">{copy.action}</span>
        : <ChevronRight className="shrink-0 text-amber-600 rtl:-scale-x-100" size={18} aria-hidden="true" />}
    </button>
  );
}
