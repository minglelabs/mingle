/**
 * Photos saved as HEIC ("high efficiency"): every iPhone, and Galaxy phones
 * with that camera setting. Safari shows them, Chrome and the Android WebView
 * do not, so a photo picked there failed ("couldn't open that photo", a woman
 * left the sign-up at it on 2026-12-27). They are turned into a JPEG on the
 * phone; the decoder (2 MB) is loaded only when such a photo is picked.
 */
const HEIC_BRANDS = /^(heic|heix|hevc|hevx|mif1|msf1)$/;
/** A 12-megapixel HEIC has 1-4 MB. Far larger ones would need more memory than a WebView has. */
export const MAX_HEIC_BYTES = 20 * 1024 * 1024;

/** The "ftyp" box at the start names the format; the type and the file name are often missing or wrong. */
export function isHeicHeader(head: Uint8Array): boolean {
  if (head.length < 12) return false;
  const text = (from: number, to: number) => String.fromCharCode(...head.subarray(from, to));
  return text(4, 8) === "ftyp" && HEIC_BRANDS.test(text(8, 12));
}

/** The photo as a JPEG; null when it is no HEIC, is too large, or cannot be read here either. */
export async function jpegFromHeic(file: File): Promise<File | null> {
  try {
    if (file.size > MAX_HEIC_BYTES || !isHeicHeader(new Uint8Array(await file.slice(0, 12).arrayBuffer()))) return null;
    const { default: convert } = await import("heic-convert/browser");
    const bytes = new Uint8Array(await file.arrayBuffer());
    const jpeg = await convert({ buffer: bytes as unknown as ArrayBufferLike, format: "JPEG", quality: 0.9 });
    const name = file.name.replace(/\.[^./\\]+$/, "") || "photo";
    return new File([jpeg], `${name}.jpg`, { type: "image/jpeg" });
  } catch {
    return null;
  }
}
