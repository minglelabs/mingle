/**
 * A card's follow button is half a card wide, and some languages' words are
 * wider than that at the usual size (Russian "Подписаться", QA 12-12). The
 * label is then drawn smaller, down to `minPx`, instead of being cut.
 */
export const FOLLOW_LABEL_MIN_FONT_PX = 11;

/**
 * The font size at which a label measured `textWidth` wide at `fontPx` fits a
 * box `boxWidth` wide. Unchanged when it already fits; never below `minPx`.
 */
export function fitLabelFontPx(input: { fontPx: number; boxWidth: number; textWidth: number; minPx?: number }): number {
  const { fontPx, boxWidth, textWidth, minPx = FOLLOW_LABEL_MIN_FONT_PX } = input;
  if (!(fontPx > 0) || !(textWidth > boxWidth)) return fontPx;
  // Both widths are whole pixels: one pixel of slack keeps the last letter whole.
  const fitted = Math.floor((fontPx * Math.max(0, boxWidth - 1) / textWidth) * 10) / 10;
  return Math.min(fontPx, Math.max(minPx, fitted));
}
