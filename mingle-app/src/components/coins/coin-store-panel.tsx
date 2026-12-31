"use client";

import { Check, ChevronLeft, Loader2 } from "lucide-react";
import HashSeedIcon from "@/components/coins/hash-seed-icon";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import SlideSurface from "@/components/slide-surface";
import type { AppLocale } from "@/i18n";
import { resolveLegalDocumentLocale } from "@/i18n/config";
import { fillCoinCopy, getCoinCopy } from "@/i18n/coin-copy";
import { getFreeUsageCopy } from "@/i18n/free-usage-copy";
import { fillHashPrice, resolveHashPriceCopy } from "@/i18n/hash-price-copy";
import { priceOfCoins, smallestPack } from "@/lib/hash-unit-price";
import {
  clearCoinPurchaseResult,
  loadCoinProducts,
  restoreCoinPurchases,
  startCoinPurchase,
  useCoinStore,
} from "@/lib/coin-purchase-client";
import { dismissSoftKeyboard, isUsageFree, refreshCoinWallet, useCoinWallet } from "@/lib/coin-wallet-client";
import { formatCoinCount, useAnimatedCoinCount, useCoinClock } from "./coin-balance-chip";
import CoinUsageSection from "./coin-usage-section";
import InviteRewardCard from "./invite-reward-card";
import CoinPriceListSection from "./coin-price-list-section";

const DAY_MS = 24 * 60 * 60 * 1000;
// The native restore answers only when it finds something; after this long with
// no restored purchase, the store says there was nothing to restore.
const RESTORE_FEEDBACK_MS = 3_000;
// The packs a new chat needs; the big ones stay behind a tap, so ₩150,000 is not what the page says first.
const FIRST_PACKS = 3;
const PRODUCT_PLACEHOLDER_ROWS = FIRST_PACKS;

function formatRemaining(ms: number, locale: string): string {
  const totalMinutes = Math.max(1, Math.ceil(ms / 60_000));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  const unit = (value: number, name: "hour" | "minute") =>
    new Intl.NumberFormat(locale, { style: "unit", unit: name, unitDisplay: "short" }).format(value);
  if (hours > 0) return minutes > 0 ? `${unit(hours, "hour")} ${unit(minutes, "minute")}` : unit(hours, "hour");
  return unit(minutes, "minute");
}

/** The coin store (docs/coin-iap-spec.md 9.2): balance, daily free refill, products, usage. */
export default function CoinStorePanel({
  open,
  onClose,
  locale,
}: {
  open: boolean;
  onClose: () => void;
  locale: AppLocale;
}) {
  const copy = getCoinCopy(locale);
  const displayLocale = resolveLegalDocumentLocale(locale);
  const { wallet } = useCoinWallet();
  const store = useCoinStore();
  const usageFree = isUsageFree(wallet);
  const balance = useAnimatedCoinCount(wallet?.balance ?? 0);
  const priceCopy = resolveHashPriceCopy(locale);
  const [allPacks, setAllPacks] = useState(false);
  const [view, setView] = useState<"store" | "usage">("store");
  const now = useCoinClock(open);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [restoring, setRestoring] = useState(false);
  const restoreTimerRef = useRef<number | null>(null);
  // Leaving always returns to the store view, so the next open starts there.
  const close = () => {
    setView("store");
    setAllPacks(false);
    onClose();
  };

  useEffect(() => {
    if (!open) return;
    dismissSoftKeyboard();
    // Each open starts at the balance, not where the last visit scrolled to.
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
    void refreshCoinWallet({ force: true });
    void loadCoinProducts();
  }, [open]);

  // A purchase restored while the button spins already showed its own toast.
  const restoreFoundRef = useRef(false);
  useEffect(() => () => {
    if (restoreTimerRef.current !== null) window.clearTimeout(restoreTimerRef.current);
  }, []);
  const restore = () => {
    if (restoring) return;
    restoreFoundRef.current = false;
    setRestoring(true);
    restoreCoinPurchases();
    restoreTimerRef.current = window.setTimeout(() => {
      restoreTimerRef.current = null;
      setRestoring(false);
      if (!restoreFoundRef.current) toast(copy.restoreNone);
    }, RESTORE_FEEDBACK_MS);
  };

  // The refill became due while the store is open: fetch it.
  const nextGrantAt = wallet ? Date.parse(wallet.nextDailyGrantAt) : 0;
  useEffect(() => {
    if (open && nextGrantAt && nextGrantAt <= now) void refreshCoinWallet({ force: true });
  }, [nextGrantAt, now, open]);

  useEffect(() => {
    const result = store.lastResult;
    if (!result) return;
    if (result.kind === "success") {
      restoreFoundRef.current = true;
      toast.success(fillCoinCopy(copy.purchaseSuccess, { coins: formatCoinCount(result.coins, locale) }));
      if (typeof navigator !== "undefined") navigator.vibrate?.(20);
    } else {
      toast.error(copy.purchaseFailed);
    }
    clearCoinPurchaseResult();
  }, [copy.purchaseFailed, copy.purchaseSuccess, locale, store.lastResult]);

  const remainingMs = Math.max(0, nextGrantAt - now);
  const refillProgress = Math.min(100, Math.max(0, Math.round(((DAY_MS - remainingMs) / DAY_MS) * 100)));
  const newChat = store.newChat;
  const firstPack = smallestPack(store.products);
  const oneChat = store.status === "ready" && newChat && firstPack ? priceOfCoins(firstPack, newChat.coins, displayLocale) : null;
  const packs = allPacks ? store.products : store.products.slice(0, FIRST_PACKS);
  const packNote = (product: (typeof store.products)[number]) => {
    const each = newChat ? priceOfCoins(product, newChat.coins, displayLocale) : null;
    return newChat && each ? fillHashPrice(priceCopy.perChat, { count: Math.floor(product.totalCoins / newChat.coins), price: each }) : null;
  };
  const bestValueId = store.products.find((product) => product.badge === "best_value")?.productId;

  return (
    <SlideSurface
      open={open}
      onClose={close}
      ariaLabel={copy.storeTitle}
      nativeBackPriority={60}
      className="fixed inset-0 z-[120] flex min-h-0 w-full flex-col bg-white text-slate-950"
      style={{ touchAction: "pan-y" }}
    >
      <header
        className="grid shrink-0 grid-cols-[44px_1fr_44px] items-center border-b border-gray-100 px-4"
        style={{ height: "calc(54px + env(safe-area-inset-top, 44px))", paddingTop: "env(safe-area-inset-top, 44px)" }}
      >
        <button
          type="button"
          onClick={view === "usage" ? () => setView("store") : close}
          className="flex h-11 w-11 items-center justify-center rounded-full transition active:bg-gray-100"
          aria-label={copy.close}
        >
          <ChevronLeft className="rtl:-scale-x-100" size={24} strokeWidth={2} />
        </button>
        <h2 className="truncate text-center text-[17px] font-bold">{view === "usage" ? copy.usedCoins : copy.storeTitle}</h2>
        <span />
      </header>

      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-5 pb-10 pt-5">
        {view === "usage" ? <CoinUsageSection locale={locale} /> : (
          <div className="space-y-5">
            <section className="text-center" aria-live="polite">
              <p className="text-[12px] font-semibold text-gray-500">{copy.balanceLabel}</p>
              <p className="mt-1 flex items-center justify-center gap-2 text-[40px] font-bold leading-none tabular-nums">
                <HashSeedIcon size={32} />
                {formatCoinCount(balance, locale)}
              </p>
              {wallet ? (
                <p className="mt-2 text-[13px] text-gray-500">
                  {fillCoinCopy(copy.freePaid, {
                    free: formatCoinCount(wallet.freeBalance, locale),
                    paid: formatCoinCount(wallet.paidBalance, locale),
                  })}
                </p>
              ) : null}
            </section>

            {/* Free Hash, said before anything that costs money (owner, 2026-12-31). */}
            <InviteRewardCard locale={locale} />

            {/* The daily top-up card exists only while a daily cap is configured (off by default). */}
            {wallet && wallet.dailyFreeCap > 0 ? (
              <section className="rounded-2xl border border-amber-100 bg-amber-50 px-4 py-3.5">
                <p className="text-[14px] font-semibold text-amber-900">
                  {wallet.dailyFreeFull
                    ? copy.dailyFull
                    : fillCoinCopy(copy.dailyTitle, { cap: formatCoinCount(wallet.dailyFreeCap, locale) })}
                </p>
                {!wallet.dailyFreeFull ? (
                  <>
                    <p className="mt-0.5 text-[12px] text-amber-800">
                      {fillCoinCopy(copy.dailyNext, { time: formatRemaining(remainingMs, displayLocale) })}
                    </p>
                    <div
                      className="mt-2 h-1.5 overflow-hidden rounded-full bg-amber-200"
                      role="progressbar"
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={refillProgress}
                    >
                      <div className="h-full rounded-full bg-amber-500 transition-[width]" style={{ width: `${refillProgress}%` }} />
                    </div>
                  </>
                ) : null}
              </section>
            ) : null}

            {oneChat && newChat ? (
              <section data-qa="coin-one-chat" className="rounded-2xl bg-orange-50 px-4 py-4 text-center">
                <p className="text-[19px] font-bold leading-snug text-slate-950">{fillHashPrice(priceCopy.oneChat, { price: oneChat })}</p>
                <p className="mt-1.5 flex items-start justify-center gap-1.5 text-[13px] font-semibold leading-snug text-emerald-700">
                  <Check size={16} strokeWidth={2.8} className="mt-px shrink-0" aria-hidden="true" />
                  {fillHashPrice(priceCopy.refund, { hours: newChat.refundHours })}
                </p>
              </section>
            ) : null}

            <section>
              {store.status === "loading" || store.status === "idle" ? (
                // Rows the size of the packs, so the price list below does not jump when they arrive.
                <ul className="space-y-2.5" aria-busy="true">
                  {Array.from({ length: PRODUCT_PLACEHOLDER_ROWS }, (_, index) => (
                    <li key={index} className="flex items-center gap-3 rounded-2xl border border-gray-200 bg-white px-4 py-3.5" aria-hidden="true">
                      <div className="min-w-0 flex-1">
                        <p className="flex h-[25.5px] items-center"><span className="h-4 w-20 animate-pulse rounded bg-gray-100" /></p>
                        <p className="mt-0.5 flex h-[18px] items-center"><span className="h-3 w-24 animate-pulse rounded bg-gray-100" /></p>
                      </div>
                      <span className="min-h-11 min-w-[92px] shrink-0 animate-pulse rounded-full bg-gray-100" />
                    </li>
                  ))}
                </ul>
              ) : store.status === "unavailable" ? (
                <p className="rounded-xl bg-gray-50 px-4 py-5 text-center text-[13px] text-gray-600">
                  {store.channel === "web" ? copy.webUnavailable : copy.updateRequired}
                </p>
              ) : store.status === "error" ? (
                <div className="rounded-xl bg-gray-50 px-4 py-5 text-center">
                  <p className="text-[13px] text-gray-600" role="alert">{copy.productsLoadError}</p>
                  <button
                    type="button"
                    onClick={() => void loadCoinProducts()}
                    className="mt-3 inline-flex min-h-11 items-center rounded-full border border-gray-300 px-5 text-[13px] font-semibold"
                  >
                    {copy.retry}
                  </button>
                </div>
              ) : (
                <>
                <ul className="space-y-2.5">
                  {packs.map((product) => {
                    const purchasing = store.purchasingProductId === product.productId;
                    const pending = store.pendingProductIds.includes(product.productId);
                    const bonusPercent = product.coins > 0 ? Math.round((product.bonusCoins / product.coins) * 100) : 0;
                    const minutes = !usageFree && store.sttCoinsPerMinute > 0 ? Math.floor(product.totalCoins / store.sttCoinsPerMinute) : 0;
                    const recommended = product.productId === bestValueId;
                    return (
                      <li
                        key={product.productId}
                        className={`flex items-center gap-3 rounded-2xl border px-4 py-3.5 ${recommended ? "border-amber-300 bg-amber-50/60" : "border-gray-200 bg-white"}`}
                      >
                        <div className="min-w-0 flex-1">
                          <p className="flex flex-wrap items-center gap-1.5 text-[17px] font-bold tabular-nums">
                            <HashSeedIcon size={18} />
                            {formatCoinCount(product.totalCoins, locale)}
                            {bonusPercent > 0 ? (
                              <span className="rounded-full bg-emerald-100 px-1.5 py-0.5 text-[11px] font-bold text-emerald-700">+{bonusPercent}%</span>
                            ) : null}
                            {recommended ? (
                              <span className="rounded-full bg-amber-500 px-1.5 py-0.5 text-[11px] font-bold text-white">{copy.recommended}</span>
                            ) : null}
                          </p>
                          <p className="mt-0.5 text-[12px] text-gray-500">
                            {pending
                              ? copy.purchasePending
                              : minutes > 0
                                ? fillCoinCopy(copy.minutesHint, { minutes: formatCoinCount(minutes, locale) })
                                : packNote(product) ?? ""}
                          </p>
                        </div>
                        {/* No tap highlight: the StoreKit sheet takes the touch before touchend,
                            so iOS left its gray highlight box over the spinner. */}
                        <button
                          type="button"
                          disabled={Boolean(store.purchasingProductId) || pending}
                          onClick={() => startCoinPurchase(product.productId)}
                          aria-label={`${formatCoinCount(product.totalCoins, locale)} ${copy.coin} ${product.displayPrice ?? ""}`}
                          className="flex min-h-11 min-w-[92px] shrink-0 select-none items-center justify-center rounded-full bg-slate-900 px-4 text-[14px] font-bold text-white transition [-webkit-tap-highlight-color:transparent] active:bg-slate-700 disabled:opacity-50"
                        >
                          {purchasing ? <Loader2 size={17} className="animate-spin" aria-label={copy.purchasing} /> : product.displayPrice}
                        </button>
                      </li>
                    );
                  })}
                </ul>
                {packs.length < store.products.length ? (
                  <button
                    type="button"
                    data-qa="coin-bigger-packs"
                    onClick={() => setAllPacks(true)}
                    className="mt-1 flex min-h-11 w-full items-center justify-center text-[14px] font-semibold text-gray-500 active:text-gray-800"
                  >
                    {priceCopy.biggerPacks}
                  </button>
                ) : null}
                </>
              )}
            </section>

            {/* What Hash is for while use is free; otherwise what each feature costs. */}
            {usageFree ? (
              <section data-qa="coin-usage-free" className="flex items-start gap-3 rounded-2xl border border-emerald-100 bg-emerald-50 px-4 py-3.5">
                <Check size={18} strokeWidth={2.6} className="mt-0.5 shrink-0 text-emerald-600" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="text-[14px] font-bold text-emerald-900">{getFreeUsageCopy(locale).storeTitle}</p>
                  <p className="mt-0.5 text-[13px] leading-relaxed text-emerald-800">{getFreeUsageCopy(locale).storeBody}</p>
                </div>
              </section>
            ) : store.priceList ? <CoinPriceListSection copy={copy} priceList={store.priceList} locale={locale} /> : null}

            <section className="space-y-1 border-t border-gray-100 pt-3">
              <button
                type="button"
                onClick={() => setView("usage")}
                className="flex min-h-11 w-full items-center justify-between text-left text-[14px] font-semibold text-slate-800"
              >
                {copy.viewUsage}
                <ChevronLeft size={18} className="rtl:-scale-x-100 rotate-180 text-gray-400" aria-hidden="true" />
              </button>
              {store.status === "ready" && store.channel === "store" ? (
                <button
                  type="button"
                  onClick={restore}
                  disabled={restoring}
                  aria-busy={restoring}
                  className="flex min-h-11 w-full items-center gap-2 text-left text-[14px] font-semibold text-slate-800 disabled:text-gray-400"
                >
                  {copy.restore}
                  {restoring ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : null}
                </button>
              ) : null}
              <p className="pt-1 text-[12px] leading-relaxed text-gray-500">{copy.terms}</p>
            </section>
          </div>
        )}
      </div>
    </SlideSurface>
  );
}
