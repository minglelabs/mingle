import { describe, expect, it } from "vitest";
import { photoCropCopy } from "@/i18n/photo-crop-copy";
import { cropPixels, FULL_CROP, isFullCrop, mirrorCrop, mirrorEdit, moveCrop, ratioCrop, resizeCrop, turnCropLeft, turnEditLeft, UNEDITED, type CropRect } from "./photo-crop";
import { editedPhotoSize, isUneditedPhoto } from "./photo-edit-file";

const limits = { minWidth: 0.1, minHeight: 0.1, shape: null };
const near = (rect: CropRect, x: number, y: number, width: number, height: number) => {
  expect(rect.x).toBeCloseTo(x);
  expect(rect.y).toBeCloseTo(y);
  expect(rect.width).toBeCloseTo(width);
  expect(rect.height).toBeCloseTo(height);
};

describe("photo crop frame", () => {
  it("takes the largest frame of a shape, in the middle", () => {
    near(ratioCrop(1, 800, 600), 0.125, 0, 0.75, 1);
    near(ratioCrop(16 / 9, 900, 1600), 0, 0.341796875, 1, 0.31640625);
    near(ratioCrop(4 / 5, 800, 1000), 0, 0, 1, 1);
  });

  it("stops at the photo's edges and at the smallest size", () => {
    near(moveCrop({ x: 0.2, y: 0.2, width: 0.5, height: 0.5 }, 9, -9), 0.5, 0, 0.5, 0.5);
    near(resizeCrop(FULL_CROP, { h: -1, v: -1 }, 0.25, 0.5, limits), 0.25, 0.5, 0.75, 0.5);
    near(resizeCrop(FULL_CROP, { h: 1, v: 0 }, -5, -5, limits), 0, 0, 0.1, 1);
    near(resizeCrop({ x: 0.5, y: 0.5, width: 0.2, height: 0.2 }, { h: -1, v: 1 }, -9, 9, limits), 0, 0.5, 0.7, 0.5);
  });

  it("keeps a chosen shape while a corner is pulled, the other corner staying", () => {
    const start = ratioCrop(1, 800, 600);
    const shape = 600 / 800;
    const smaller = resizeCrop(start, { h: 1, v: 1 }, -0.2, -0.2, { ...limits, shape });
    expect(smaller.width / smaller.height).toBeCloseTo(shape);
    expect([smaller.x, smaller.y]).toEqual([start.x, start.y]);
    const larger = resizeCrop(smaller, { h: 1, v: 1 }, 9, 9, { ...limits, shape });
    expect(larger.y + larger.height).toBeLessThanOrEqual(1.0001);
    expect(larger.x + larger.width).toBeLessThanOrEqual(1.0001);
  });

  it("turns and mirrors with the photo", () => {
    const rect = { x: 0.1, y: 0.2, width: 0.3, height: 0.4 };
    near(turnCropLeft(rect), 0.2, 0.6, 0.4, 0.3);
    const round = [1, 2, 3, 4].reduce((current) => turnCropLeft(current), rect);
    near(round, rect.x, rect.y, rect.width, rect.height);
    near(mirrorCrop(rect), 0.6, 0.2, 0.3, 0.4);
  });

  it("gives whole pixels inside the photo", () => {
    expect(cropPixels(ratioCrop(1, 801, 601), 801, 601)).toEqual({ x: 100, y: 0, width: 601, height: 601 });
    expect(cropPixels({ x: 0.9999, y: 0, width: 0.0001, height: 1 }, 100, 50)).toEqual({ x: 99, y: 0, width: 1, height: 50 });
    expect(isFullCrop(FULL_CROP)).toBe(true);
  });

  it("saves the framed part of the turned photo, at most 2048 px long (iOS canvas limit)", () => {
    const turned = turnEditLeft(UNEDITED);
    expect(editedPhotoSize(400, 300, turned)).toMatchObject({ width: 300, height: 400, scale: 1 });
    expect(editedPhotoSize(8064, 6048, turned)).toMatchObject({ width: 1536, height: 2048 });
    const square = { ...UNEDITED, rect: ratioCrop(1, 8064, 6048), ratio: 1 };
    expect(editedPhotoSize(8064, 6048, square)).toMatchObject({ cut: { x: 1008, y: 0, width: 6048, height: 6048 }, width: 2048, height: 2048 });
    expect(turnEditLeft(square).ratio).toBe(1);
    expect(turnEditLeft({ ...square, ratio: 4 / 5 }).ratio).toBeNull();
    expect(isUneditedPhoto(mirrorEdit(mirrorEdit(UNEDITED)))).toBe(true);
    expect(isUneditedPhoto(square)).toBe(false);
  });

  it("has words in every language", () => {
    for (const locale of ["ko", "en", "ja", "zh-CN", "zh-TW", "fr", "de", "es", "pt", "it", "ru", "ar", "hi", "th", "vi"]) {
      expect(Object.values(photoCropCopy(locale)).every(Boolean)).toBe(true);
      if (locale !== "en") expect(photoCropCopy(locale).failed).not.toBe(photoCropCopy("en").failed);
    }
  });
});
