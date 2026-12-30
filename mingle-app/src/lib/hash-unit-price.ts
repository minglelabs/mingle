// What a new chat costs in money, worked out from the smallest pack's own
// price in the store ("₩1,500" for 1,000 Hash → about ₩150 for 100 Hash).

/** Reads the amount out of a price the App Store or Google Play wrote ("₩1,500", "1.500,00 €", "٩٩٫٩٩"). */
export function parseStorePrice(text: string, currency: string): number | null {
  const plain = text
    .replace(/[\u0660-\u0669]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[\u06f0-\u06f9]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0))
    .replace(/[\u0966-\u096f]/g, (digit) => String(digit.charCodeAt(0) - 0x0966))
    .replace(/٫/g, ".")
    .replace(/٬/g, ",");
  const number = plain.match(/\d[\d.,'’\s\u00a0\u202f]*/)?.[0].replace(/[\s\u00a0\u202f'’]/g, "").replace(/[.,]+$/, "");
  if (!number) return null;
  const decimals = currencyDigits(currency);
  const last = Math.max(number.lastIndexOf("."), number.lastIndexOf(","));
  const behind = last < 0 ? 0 : number.length - last - 1;
  // A separator starts the decimals only when as many digits follow as the currency has; else it groups thousands.
  const isDecimal = last >= 0 && decimals > 0 && behind <= decimals;
  const digits = number.replace(/[.,]/g, "");
  const value = Number(digits) / (isDecimal ? 10 ** behind : 1);
  return Number.isFinite(value) && value > 0 ? value : null;
}

function currencyDigits(currency: string): number {
  try {
    return new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions().maximumFractionDigits ?? 2;
  } catch {
    return 2;
  }
}

export type PricedPack = { productId: string; totalCoins: number; displayPrice: string | null; currency?: string | null };

/** `coins` Hash bought with this pack, in money, or null when the price cannot be read. */
export function priceOfCoins(pack: PricedPack, coins: number, locale: string): string | null {
  if (!pack.displayPrice || !pack.currency || pack.totalCoins <= 0 || coins <= 0) return null;
  const price = parseStorePrice(pack.displayPrice, pack.currency);
  if (price === null) return null;
  const value = (price * coins) / pack.totalCoins;
  const digits = currencyDigits(pack.currency);
  // Too little for the currency's smallest coin: better nothing than "0".
  if (value < 10 ** -digits) return null;
  try {
    return new Intl.NumberFormat(locale, { style: "currency", currency: pack.currency, currencyDisplay: "narrowSymbol" }).format(value);
  } catch {
    return null;
  }
}

/** The pack with the lowest price: the one a first buyer needs. */
export function smallestPack<T extends PricedPack>(packs: readonly T[]): T | null {
  return packs.reduce<T | null>((least, pack) => (!least || pack.totalCoins < least.totalCoins ? pack : least), null);
}
