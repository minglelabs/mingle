"use client";

import { toast } from "sonner";
import { getCoinDetailCopy, type CoinUsageFeatureKey } from "@/i18n/coin-detail-copy";
import { DEFAULT_LOCALE, resolveSupportedLocaleTag } from "@/i18n";
import { getCoinWalletState, isCoinBillingActive, isUsageFree, refreshCoinWallet, type CoinWallet } from "@/lib/coin-wallet-client";

// One short toast when a paid switch goes on or off: what it is and how fast
// it uses Hash (or that it stopped). Shown only while Hash are charged, and
// each one only once on this device (owner, 2026-12-10: every start and stop
// was too often): once read, "speech uses 3 Hash a minute" has nothing new.
// Translation in a voice talk says so every time it goes on (owner,
// 2026-12-24): it goes on by itself, so whoever pays has to be told.

/** The switches that use Hash while they are on. */
export type CoinRateFeature = Extract<CoinUsageFeatureKey, "speech" | "read_aloud" | "voice_caption" | "voice_listen">;

/** Whole Hash a minute for a switch at the live rates; 0 when the rate is unknown. */
export function coinRatePerMinute(feature: CoinRateFeature, rates: CoinWallet["rates"]): number {
  const perMinute = feature === "speech" || feature === "voice_caption"
    ? rates?.sttCoinsPerMinute
    : rates?.ttsCoinsPerAudioMinute;
  return typeof perMinute === "number" && perMinute > 0 ? Math.ceil(perMinute) : 0;
}

export function buildCoinRateToast(input: {
  feature: CoinRateFeature;
  on: boolean;
  rates: CoinWallet["rates"];
  locale: string | null | undefined;
}): string | null {
  const copy = getCoinDetailCopy(resolveSupportedLocaleTag(input.locale ?? "") ?? DEFAULT_LOCALE);
  const feature = copy.features[input.feature];
  if (!input.on) return copy.rateOff.replace("{feature}", feature);
  const coins = coinRatePerMinute(input.feature, input.rates);
  return coins > 0 ? copy.rateOn.replace("{feature}", feature).replace("{coins}", String(coins)) : null;
}

export const COIN_RATE_TOAST_SEEN_STORAGE_KEY = "mingle:coin-rate-toast-seen:v1";

// Also kept in memory, so a browser without storage still shows each once per page load.
const seenInMemory = new Set<string>();

export function coinRateToastKind(feature: CoinRateFeature, on: boolean): string {
  return `${feature}:${on ? "on" : "off"}`;
}

function readSeenCoinRateToasts(): Set<string> {
  const seen = new Set(seenInMemory);
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(COIN_RATE_TOAST_SEEN_STORAGE_KEY) || "[]");
    if (Array.isArray(parsed)) {
      for (const kind of parsed) if (typeof kind === "string") seen.add(kind);
    }
  } catch {
    // No storage, or something else under the key: memory only.
  }
  return seen;
}

/** True the first time for each switch and direction; later calls answer false. */
export function claimCoinRateToast(feature: CoinRateFeature, on: boolean): boolean {
  const kind = coinRateToastKind(feature, on);
  const seen = readSeenCoinRateToasts();
  if (seen.has(kind)) return false;
  seen.add(kind);
  seenInMemory.add(kind);
  try {
    window.localStorage.setItem(COIN_RATE_TOAST_SEEN_STORAGE_KEY, JSON.stringify([...seen]));
  } catch {
    // Memory only.
  }
  return true;
}

/** Tests only. */
export function resetCoinRateToastsSeenForTest(): void {
  seenInMemory.clear();
}

/** Told every time, not once per device. */
function isToldEveryTime(feature: CoinRateFeature, on: boolean): boolean {
  return on && feature === "voice_caption";
}

export function showCoinRateToast(feature: CoinRateFeature, on: boolean, locale: string | null | undefined): void {
  const wallet = getCoinWalletState().wallet;
  if (!wallet && isToldEveryTime(feature, on)) {
    // The rates are not here yet (a call joined right as the page opened).
    void refreshCoinWallet({ force: true }).then(() => {
      if (getCoinWalletState().wallet) showCoinRateToast(feature, on, locale);
    });
    return;
  }
  if (!isCoinBillingActive(wallet) || isUsageFree(wallet)) return;
  // Cut off for having no Hash: the "out of Hash" sheet says so, and a toast would sit on its buttons.
  if (!on && wallet.exhausted) return;
  const message = buildCoinRateToast({ feature, on, rates: wallet.rates, locale });
  if (!message || (!isToldEveryTime(feature, on) && !claimCoinRateToast(feature, on))) return;
  // One toast per switch: a quick on-off replaces the first instead of stacking.
  toast(message, { id: `coin-rate:${feature}`, duration: 2600 });
}
