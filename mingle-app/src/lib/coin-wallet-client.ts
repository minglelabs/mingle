"use client";

import { useSyncExternalStore } from "react";
import { buildClientApiPath } from "@/lib/api-contract";
import { readCachedNativeShellCapabilities } from "@/lib/native-device-audio";
import { parseNativeTtsStreamCapability } from "@/components/LivePhoneDemo/tts-stream-clip";

// Client-side coin wallet (docs/coin-iap-spec.md 9). One module-level store so
// the balance chip, the store panel and the conversation screen stay in sync.
// Nothing here is shown unless the server says billing is enforced.

export type CoinWallet = {
  billingMode: "off" | "shadow" | "enforce";
  balance: number;
  freeBalance: number;
  paidBalance: number;
  nextDailyGrantAt: string;
  dailyFreeFull: boolean;
  dailyFreeCap: number;
  lowBalance: boolean;
  exhausted: boolean;
  // Translation, interpreting, reading aloud and photo translation cost nothing
  // up to a day's limit (src/server/coins/free-usage.ts). Absent: they are paid.
  freeUsage?: { usedCoins: number; extended: boolean; over: boolean } | null;
  // Absent while billing is off.
  // Per conversation minute: voice alone, and voice with spoken playback on.
  rates?: { sttCoinsPerMinute: number; voiceWithTtsCoinsPerMinute: number; ttsCoinsPerAudioMinute?: number };
};

export type CoinWalletState = {
  status: "idle" | "loading" | "ready" | "error";
  wallet: CoinWallet | null;
};

export type CoinUiEvent =
  | { type: "open_store" }
  // The balance just hit zero, or a paid feature was tapped with no coins.
  | { type: "exhausted" };

export const COIN_UI_EVENT = "mingle:coin-ui";
export const COIN_LOW_BALANCE_THRESHOLD = 200;
const MIN_REFRESH_INTERVAL_MS = 3_000;

let state: CoinWalletState = { status: "idle", wallet: null };
let sttBillingToken: string | null = null;
let inFlight: Promise<void> | null = null;
let lastLoadedAt = 0;
// Whether the most recent wallet read reached the server.
let lastLoadSucceeded = false;
const listeners = new Set<() => void>();

function setState(next: CoinWalletState) {
  state = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const SERVER_STATE: CoinWalletState = { status: "idle", wallet: null };

export function getCoinWalletState(): CoinWalletState {
  return state;
}

export function useCoinWallet(): CoinWalletState {
  return useSyncExternalStore(subscribe, getCoinWalletState, () => SERVER_STATE);
}

/** Coin UI is only shown, and features only blocked, once billing is enforced. */
export function isCoinBillingActive(wallet: CoinWallet | null = state.wallet): wallet is CoinWallet {
  return wallet?.billingMode === "enforce";
}

/** Using the app costs nothing now, so nothing says what it costs. */
export function isUsageFree(wallet: CoinWallet | null = state.wallet): boolean {
  return Boolean(wallet?.freeUsage && !wallet.freeUsage.over);
}

/** The balance is on screen all the time only for those who bought Hash, or whose use is no longer free. */
export function showsCoinBalance(wallet: CoinWallet | null = state.wallet): wallet is CoinWallet {
  return isCoinBillingActive(wallet) && (!isUsageFree(wallet) || wallet.paidBalance > 0);
}

function dispatchCoinUiEvent(event: CoinUiEvent) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<CoinUiEvent>(COIN_UI_EVENT, { detail: event }));
}

export function subscribeCoinUi(handler: (event: CoinUiEvent) => void): () => void {
  if (typeof window === "undefined") return () => {};
  const listener = (event: Event) => {
    const detail = (event as CustomEvent<CoinUiEvent>).detail;
    if (detail && typeof detail === "object") handler(detail);
  };
  window.addEventListener(COIN_UI_EVENT, listener);
  return () => window.removeEventListener(COIN_UI_EVENT, listener);
}

export function openCoinStore() {
  dispatchCoinUiEvent({ type: "open_store" });
}

/** Loads the wallet (which also pays the daily free refill server-side). Throttled unless forced. */
export function refreshCoinWallet(options: { force?: boolean } = {}): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  if (inFlight) return inFlight;
  if (!options.force && Date.now() - lastLoadedAt < MIN_REFRESH_INTERVAL_MS) return Promise.resolve();
  if (state.status === "idle") setState({ ...state, status: "loading" });
  // An app that plays streamed TTS is quoted at the user's own TTS model.
  const query = parseNativeTtsStreamCapability(readCachedNativeShellCapabilities()) ? "?ttsStream=1" : "";
  inFlight = fetch(`${buildClientApiPath("/coins/wallet")}${query}`, { cache: "no-store" })
    .then(async (response) => {
      if (response.status === 401) {
        // Signed out: the server still hands out a short trial token, so the
        // speak trial before sign-in can reach mingle-stt.
        const data = await response.json().catch(() => null) as { sttBillingToken?: unknown } | null;
        sttBillingToken = typeof data?.sttBillingToken === "string" ? data.sttBillingToken : null;
        setState({ status: "idle", wallet: null });
        return;
      }
      if (!response.ok) throw new Error("coin_wallet_load_failed");
      const data = await response.json() as CoinWallet & { sttBillingToken?: string | null };
      sttBillingToken = typeof data.sttBillingToken === "string" ? data.sttBillingToken : null;
      lastLoadedAt = Date.now();
      lastIdentityCheckAt = lastLoadedAt;
      lastLoadSucceeded = true;
      setState({ status: "ready", wallet: data });
    })
    .catch(() => {
      lastLoadSucceeded = false;
      setState({ status: state.wallet ? "ready" : "error", wallet: state.wallet });
    })
    .finally(() => {
      inFlight = null;
    });
  return inFlight;
}

/** A server response reported the new whole-coin balance (translation, TTS). */
export function applyCoinBalance(balance: number) {
  const wallet = state.wallet;
  if (!wallet || !Number.isFinite(balance) || balance === wallet.balance) return;
  const next = Math.max(0, Math.floor(balance));
  // Free coins are spent first, so a drop comes out of the free part.
  const freeBalance = Math.max(0, Math.min(wallet.freeBalance, wallet.freeBalance - (wallet.balance - next)));
  setState({
    status: "ready",
    wallet: {
      ...wallet,
      balance: next,
      freeBalance: next >= wallet.balance ? wallet.freeBalance : freeBalance,
      paidBalance: next >= wallet.balance ? wallet.paidBalance : next - freeBalance,
      lowBalance: next < COIN_LOW_BALANCE_THRESHOLD && !isUsageFree(wallet),
      // Whole coins can read 0 while a fraction is left; only the server declares exhaustion.
      exhausted: next > 0 ? false : wallet.exhausted,
      dailyFreeFull: wallet.dailyFreeFull && next >= wallet.balance,
    },
  });
}

/** TTS responses carry the balance in headers (the body is audio). */
export function applyCoinBalanceFromHeaders(headers: Headers) {
  const balance = headers.get("x-coin-balance");
  if (balance !== null && balance !== "") applyCoinBalance(Number(balance));
  if (headers.get("x-coin-exhausted") === "1") notifyCoinsExhausted();
}

/**
 * The server cut an AI feature for lack of coins. The sheet is raised when the
 * balance has just hit zero, or when the user tapped a paid feature
 * (userInitiated). A background refusal while already at zero, such as an
 * untranslated text message, only keeps the room banner: sending text with no
 * coins must not pop a sheet on every message.
 *
 * The sheet waits for a fresh wallet read and opens only if that read confirms
 * the balance is gone. A refusal can be stale (a request queued or retried
 * after a top-up, or a session that ended before the daily refill), and the
 * sheet stayed open over a positive balance until the user closed it.
 */
/** Blur a focused text field so the soft keyboard closes before a coin sheet covers the screen. */
export function dismissSoftKeyboard() {
  if (typeof document === "undefined") return;
  const active = document.activeElement;
  if (active instanceof HTMLElement && (active.isContentEditable || active.tagName === "INPUT" || active.tagName === "TEXTAREA")) active.blur();
}

export function notifyCoinsExhausted(options: { userInitiated?: boolean } = {}) {
  const alreadyExhausted = state.wallet?.exhausted === true;
  const shouldRaise = !alreadyExhausted || options.userInitiated === true;
  void refreshCoinWallet({ force: true }).then(() => {
    const wallet = state.wallet;
    // Coin UI exists only while billing is enforced.
    if (!isCoinBillingActive(wallet)) return;
    if (lastLoadSucceeded && !wallet.exhausted) return;
    if (!wallet.exhausted) {
      // The wallet could not be re-read: trust the refusal.
      setState({ status: "ready", wallet: { ...wallet, balance: 0, freeBalance: 0, paidBalance: 0, lowBalance: true, exhausted: true } });
    }
    if (shouldRaise) dispatchCoinUiEvent({ type: "exhausted" });
  });
}

/**
 * Gate for starting the mic, TTS or photo translation. With no coins it raises
 * the "out of coins" sheet and returns false. Unknown balance never blocks:
 * the server is the authority.
 */
export function ensureCoinsForPaidFeature(): boolean {
  const wallet = state.wallet;
  if (!isCoinBillingActive(wallet) || !wallet.exhausted) return true;
  // The daily refill may have become due since the last load.
  if (wallet.dailyFreeCap > 0 && Date.parse(wallet.nextDailyGrantAt) <= Date.now()) {
    void refreshCoinWallet({ force: true });
    return true;
  }
  dispatchCoinUiEvent({ type: "exhausted" });
  return false;
}

const BILLING_IDENTITY_MAX_AGE_MS = 6 * 60 * 60 * 1000;
let lastIdentityCheckAt = 0;

/**
 * Speech recognition is refused without a billing identity once billing is
 * enforced, so the first mic start waits for the wallet (which carries the
 * token) instead of racing it. Also renews a token that is hours old.
 */
export async function ensureCoinBillingIdentity(): Promise<void> {
  // One attempt is enough when it fails or the user is signed out: the mic must not wait on every start.
  const stale = Date.now() - lastIdentityCheckAt > BILLING_IDENTITY_MAX_AGE_MS;
  if (lastIdentityCheckAt > 0 && !stale) return;
  lastIdentityCheckAt = Date.now();
  await refreshCoinWallet({ force: true });
}

/** Adds the billing identity to the STT socket URL (read by mingle-stt). */
export function appendCoinBillingToWsUrl(wsUrl: string, sessionKey: string): string {
  if (!sttBillingToken) return wsUrl;
  try {
    const url = new URL(wsUrl);
    url.searchParams.set("coin_token", sttBillingToken);
    if (sessionKey) url.searchParams.set("coin_session", sessionKey);
    return url.toString();
  } catch {
    return wsUrl;
  }
}
