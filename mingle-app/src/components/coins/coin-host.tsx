"use client";

import { useSession } from "next-auth/react";
import { usePathname } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
// The config module, not the "@/i18n" barrel: the barrel also exports
// getDictionary, which would put every locale's dictionary in the root layout.
import { DEFAULT_LOCALE, resolveSupportedLocaleTag, type AppLocale } from "@/i18n/config";
import { getFreeUsageCopy } from "@/i18n/free-usage-copy";
import {
  restoreCoinPurchases,
  resumeWebCheckoutIfReturned,
  startCoinPurchaseListener,
} from "@/lib/coin-purchase-client";
import {
  getCoinWalletState,
  isCoinBillingActive,
  refreshCoinWallet,
  subscribeCoinUi,
  useCoinWallet,
} from "@/lib/coin-wallet-client";
import { useNativeBannerSuppression } from "@/lib/use-native-banner-suppression";
import CoinExhaustedSheet from "./coin-exhausted-sheet";
import CoinStorePanel from "./coin-store-panel";

const WALLET_POLL_MS = 60_000;
/** When "we added more Hash for you" was last said on this device: once a day is enough. */
const TOPPED_UP_TOLD_KEY = "mingle:free-usage-topped-up:v1";
const TOPPED_UP_EVERY_MS = 24 * 60 * 60 * 1000;
const subscribeNever = () => () => {};

/**
 * Mounted once in the root layout. Owns the store panel and the "out of coins"
 * sheet (opened from anywhere through coin UI events), keeps the wallet fresh,
 * and recovers purchases that were paid but not yet granted.
 */
export default function CoinHost() {
  const { status } = useSession();
  const pathname = usePathname() || "";
  const locale: AppLocale = resolveSupportedLocaleTag(pathname.split("/").filter(Boolean)[0] ?? "") ?? DEFAULT_LOCALE;
  const [storeOpen, setStoreOpen] = useState(false);
  const [exhaustedOpen, setExhaustedOpen] = useState(false);
  const signedIn = status === "authenticated";
  // The portal target only exists in the browser; wait for mount so the
  // server markup and the first client render agree.
  const mounted = useSyncExternalStore(subscribeNever, () => true, () => false);

  useEffect(() => {
    if (!signedIn) return;
    const stopPurchases = startCoinPurchaseListener();
    void refreshCoinWallet({ force: true }).then(() => {
      // Finish any purchase that was paid before the app was closed.
      if (isCoinBillingActive(getCoinWalletState().wallet)) restoreCoinPurchases();
    });
    void resumeWebCheckoutIfReturned();
    const refresh = () => {
      if (!document.hidden) void refreshCoinWallet();
    };
    // Speech recognition is charged by mingle-stt, not by a response this page sees.
    const timer = window.setInterval(refresh, WALLET_POLL_MS);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      stopPurchases();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [signedIn]);

  useEffect(() => subscribeCoinUi((event) => {
    if (event.type === "open_store") {
      setExhaustedOpen(false);
      setStoreOpen(true);
    } else if (!storeOpen) {
      setExhaustedOpen(true);
    }
  }), [storeOpen]);

  // The store and the "out of coins" sheet open over a chat room or the list;
  // the native banner draws above the web view, so hide it while either is up.
  useNativeBannerSuppression(signedIn && (storeOpen || exhaustedOpen));

  // Coins came back (top-up, daily refill, a corrected read): the sheet no
  // longer describes the wallet, so it closes on its own.
  const { wallet } = useCoinWallet();
  const walletHasCoins = wallet !== null && !wallet.exhausted;
  useEffect(() => {
    if (exhaustedOpen && walletHasCoins) setExhaustedOpen(false);
  }, [exhaustedOpen, walletHasCoins]);

  // Free use went past a usual day's worth and was topped up (owner,
  // 2026-12-30: "많이 쓰시면 넣어드립니다"). Not announced beforehand: it would
  // read as a limit.
  const usageToppedUp = wallet?.freeUsage?.extended === true;
  useEffect(() => {
    if (!signedIn || !usageToppedUp) return;
    try {
      if (Date.now() - Number(window.localStorage.getItem(TOPPED_UP_TOLD_KEY) ?? 0) < TOPPED_UP_EVERY_MS) return;
      window.localStorage.setItem(TOPPED_UP_TOLD_KEY, String(Date.now()));
    } catch { return; }
    toast(getFreeUsageCopy(locale).toppedUp, { id: "free-usage-topped-up", duration: 6_000 });
  }, [locale, signedIn, usageToppedUp]);

  if (!signedIn || !mounted) return null;

  // Portaled to <body> like the chat rooms: inside the mobile canvas frame
  // (a transformed stacking context) z-[120] could never rise above a room
  // that lives directly on <body>, so the store opened behind the room.
  return createPortal(
    <>
      <CoinExhaustedSheet
        open={exhaustedOpen}
        onClose={() => setExhaustedOpen(false)}
        onCharge={() => {
          setExhaustedOpen(false);
          setStoreOpen(true);
        }}
        locale={locale}
      />
      <CoinStorePanel open={storeOpen} onClose={() => setStoreOpen(false)} locale={locale} />
    </>,
    document.body,
  );
}
