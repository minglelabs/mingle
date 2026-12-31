/** Why staff ask for another profile photo (owner, 2026-12-31: "교체요청 … 요청 사유 … 골라서 신청하게"). */
export const PHOTO_CHANGE_REASONS = ["no_person", "no_face", "not_you", "unclear", "group", "edited", "inappropriate"] as const;
export type PhotoChangeReason = (typeof PHOTO_CHANGE_REASONS)[number];

export function toPhotoChangeReason(value: unknown): PhotoChangeReason | null {
  return PHOTO_CHANGE_REASONS.find((reason) => reason === value) ?? null;
}
