import sharp from 'sharp'

/**
 * Last step for every photo the operator tool makes or stores (owner,
 * 2026-12-03, from their strip_meta.py): turned upright from EXIF, then rebuilt
 * from its bare pixels, so no EXIF, IPTC, XMP, ICC or C2PA content credential
 * survives, and saved as JPEG quality 95 without chroma subsampling.
 */
export async function stripImageMetadata(bytes: Buffer): Promise<{ data: Buffer; width: number; height: number }> {
  const pixels = await sharp(bytes, { limitInputPixels: 80_000_000, animated: false })
    .rotate()
    .flatten({ background: '#ffffff' })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  const { width, height, channels } = pixels.info
  const data = await sharp(pixels.data, { raw: { width, height, channels } })
    .jpeg({ quality: 95, chromaSubsampling: '4:4:4' })
    .toBuffer()
  return { data, width, height }
}
