import { isIdentityTransform } from "@/components/LivePhoneDemo/conversation-image-transform";
import { cropPixels, isFullCrop, type PhotoEdit } from "@/lib/photo-crop";

// The server stores every photo as a JPEG of at most 2048px on the long edge
// (white behind transparency), so the edit is baked the same way. Drawing at
// full size would also break on large phone photos: iOS WebKit caps a canvas at
// ~16.7M pixels (a 48MP photo is 48M) and toBlob then fails.
export const PHOTO_EDIT_MAX_EDGE_PX = 2048;

export function isUneditedPhoto(edit: PhotoEdit): boolean {
  return isIdentityTransform(edit.transform) && isFullCrop(edit.rect);
}

/** The framed part in pixels of the turned photo, and the size it is saved at. */
export function editedPhotoSize(naturalWidth: number, naturalHeight: number, edit: PhotoEdit) {
  const sideways = edit.transform.quarterTurns % 2 === 1;
  const photoWidth = sideways ? naturalHeight : naturalWidth;
  const photoHeight = sideways ? naturalWidth : naturalHeight;
  const cut = cropPixels(edit.rect, photoWidth, photoHeight);
  const scale = Math.min(1, PHOTO_EDIT_MAX_EDGE_PX / Math.max(cut.width, cut.height));
  return {
    photoWidth,
    photoHeight,
    cut,
    scale,
    width: Math.max(1, Math.round(cut.width * scale)),
    height: Math.max(1, Math.round(cut.height * scale)),
  };
}

/**
 * The photo turned, mirrored and cropped as shown, in a new JPEG; the file
 * itself when nothing was changed. `image` is the decoded file (browsers apply
 * EXIF orientation when decoding), so the result is upright as previewed.
 */
export async function applyPhotoEdit(file: File, image: HTMLImageElement, edit: PhotoEdit): Promise<{ file: File; width: number; height: number }> {
  const { naturalWidth, naturalHeight } = image;
  if (!naturalWidth || !naturalHeight) throw new Error("image_load_failed");
  if (isUneditedPhoto(edit)) return { file, width: naturalWidth, height: naturalHeight };
  const { photoWidth, photoHeight, cut, scale, width, height } = editedPhotoSize(naturalWidth, naturalHeight, edit);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("canvas_unavailable");
  context.fillStyle = "#fff";
  context.fillRect(0, 0, width, height);
  context.scale(scale, scale);
  context.translate(photoWidth / 2 - cut.x, photoHeight / 2 - cut.y);
  // Mirrored on screen axes, after the turn.
  if (edit.transform.flipped) context.scale(-1, 1);
  context.rotate((edit.transform.quarterTurns * Math.PI) / 2);
  context.drawImage(image, -naturalWidth / 2, -naturalHeight / 2);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.92));
  if (!blob?.size) throw new Error("image_encode_failed");
  const name = `${file.name.replace(/\.[^./]+$/, "") || "photo"}.jpg`;
  return { file: new File([blob], name, { type: "image/jpeg", lastModified: Date.now() }), width, height };
}

export function loadPhoto(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("image_load_failed"));
    image.src = url;
  });
}
