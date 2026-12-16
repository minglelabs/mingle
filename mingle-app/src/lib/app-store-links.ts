/** The store pages of the HashChat app (the same links the invite and profile pages use). */
export const IOS_APP_STORE_URL = "https://apps.apple.com/app/id6759795134";
export const ANDROID_PLAY_STORE_URL = "https://play.google.com/store/apps/details?id=com.minglelabs.mingle.rn";

export type MobileOs = "ios" | "android" | null;

export function detectMobileOs(userAgent: string): MobileOs {
  if (/iPhone|iPad|iPod/i.test(userAgent)) return "ios";
  if (/Android/i.test(userAgent)) return "android";
  return null;
}

export function storeUrlFor(os: Exclude<MobileOs, null>): string {
  return os === "ios" ? IOS_APP_STORE_URL : ANDROID_PLAY_STORE_URL;
}
