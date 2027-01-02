// Rotate / mirror a picked photo before it is sent. The edit is baked into a
// new file (see @/lib/photo-edit-file) so the server, the bubble and the viewer
// all see the photo exactly as previewed.

export type ImageTransform = { quarterTurns: number; flipped: boolean }

export const IDENTITY_IMAGE_TRANSFORM: ImageTransform = { quarterTurns: 0, flipped: false }

// quarterTurns counts clockwise quarter turns, kept in 0..3.
export function rotateLeft(transform: ImageTransform): ImageTransform {
  return { ...transform, quarterTurns: (transform.quarterTurns + 3) % 4 }
}

// Mirrors the photo as it is shown now (left ↔ right on screen).
export function flipHorizontal(transform: ImageTransform): ImageTransform {
  return { ...transform, flipped: !transform.flipped }
}

export function isIdentityTransform(transform: ImageTransform): boolean {
  return transform.quarterTurns % 4 === 0 && !transform.flipped
}
