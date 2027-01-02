import { flipHorizontal, IDENTITY_IMAGE_TRANSFORM, rotateLeft, type ImageTransform } from "@/components/LivePhoneDemo/conversation-image-transform";

/**
 * The crop frame of a photo about to be posted, in parts of the photo's width
 * and height (0 to 1) as it is shown, that is after turning and mirroring.
 */
export type CropRect = { x: number; y: number; width: number; height: number };

/** What the person set; kept so the crop screen opens as it was left. */
export type PhotoEdit = { transform: ImageTransform; rect: CropRect; ratio: number | null };

/** Which sides a handle moves: -1 left or top, 1 right or bottom, 0 neither. */
export type CropHandle = { h: -1 | 0 | 1; v: -1 | 0 | 1 };

export const FULL_CROP: CropRect = { x: 0, y: 0, width: 1, height: 1 };
export const UNEDITED: PhotoEdit = { transform: IDENTITY_IMAGE_TRANSFORM, rect: FULL_CROP, ratio: null };

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

export function isFullCrop(rect: CropRect): boolean {
  return rect.width > 0.999 && rect.height > 0.999;
}

/** The largest frame of this shape (width / height in pixels), in the middle of the photo. */
export function ratioCrop(ratio: number, photoWidth: number, photoHeight: number): CropRect {
  const shape = (ratio * photoHeight) / photoWidth;
  const width = Math.min(1, shape);
  const height = Math.min(1, 1 / shape);
  return { x: (1 - width) / 2, y: (1 - height) / 2, width, height };
}

export function moveCrop(rect: CropRect, dx: number, dy: number): CropRect {
  return { ...rect, x: clamp(rect.x + dx, 0, 1 - rect.width), y: clamp(rect.y + dy, 0, 1 - rect.height) };
}

/**
 * The frame after a handle moved by dx, dy. `shape` keeps width / height (both
 * in parts of the photo); the corner across from the handle stays where it is.
 */
export function resizeCrop(
  rect: CropRect,
  handle: CropHandle,
  dx: number,
  dy: number,
  limits: { minWidth: number; minHeight: number; shape: number | null },
): CropRect {
  const right = rect.x + rect.width;
  const bottom = rect.y + rect.height;
  const roomX = handle.h < 0 ? right : handle.h > 0 ? 1 - rect.x : rect.width;
  const roomY = handle.v < 0 ? bottom : handle.v > 0 ? 1 - rect.y : rect.height;
  let width = rect.width + handle.h * dx;
  let height = rect.height + handle.v * dy;
  if (limits.shape) {
    const most = Math.min(roomX, roomY * limits.shape);
    const least = Math.min(most, Math.max(limits.minWidth, limits.minHeight * limits.shape));
    width = clamp((width + height * limits.shape) / 2, least, most);
    height = width / limits.shape;
  } else {
    width = clamp(width, Math.min(limits.minWidth, roomX), roomX);
    height = clamp(height, Math.min(limits.minHeight, roomY), roomY);
  }
  return { x: handle.h < 0 ? right - width : rect.x, y: handle.v < 0 ? bottom - height : rect.y, width, height };
}

/** The same part of the photo once the photo is turned a quarter to the left. */
export function turnCropLeft(rect: CropRect): CropRect {
  return { x: rect.y, y: 1 - rect.x - rect.width, width: rect.height, height: rect.width };
}

export function mirrorCrop(rect: CropRect): CropRect {
  return { ...rect, x: 1 - rect.x - rect.width };
}

/** A quarter turn to the left with the part inside the frame kept; a frame that is no longer the chosen shape is free. */
export function turnEditLeft(edit: PhotoEdit): PhotoEdit {
  return { transform: rotateLeft(edit.transform), rect: turnCropLeft(edit.rect), ratio: edit.ratio === 1 ? 1 : null };
}

export function mirrorEdit(edit: PhotoEdit): PhotoEdit {
  return { ...edit, transform: flipHorizontal(edit.transform), rect: mirrorCrop(edit.rect) };
}

/** The frame in whole pixels of a photo this big, never empty and never past its edge. */
export function cropPixels(rect: CropRect, photoWidth: number, photoHeight: number) {
  const x = clamp(Math.round(rect.x * photoWidth), 0, photoWidth - 1);
  const y = clamp(Math.round(rect.y * photoHeight), 0, photoHeight - 1);
  return {
    x,
    y,
    width: clamp(Math.round(rect.width * photoWidth), 1, photoWidth - x),
    height: clamp(Math.round(rect.height * photoHeight), 1, photoHeight - y),
  };
}
