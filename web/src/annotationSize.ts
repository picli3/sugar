// Clamp the scale, rather than the two axes separately, to keep the image proportions.
export function scaleImage(width: number, height: number, requested: number) {
  const scale = Math.max(32 / Math.min(width, height), Math.min(4096 / Math.max(width, height), requested))
  return { width: Math.round(width * scale), height: Math.round(height * scale) }
}

// The signature row occupies this height at the top of the same text box.
export const signatureHeight = 26
// A signed text needs room for the photo, part of the name and one line of text.
export const minimumSize = (signed: boolean) => signed ? { width: 96, height: 56 } : { width: 32, height: 32 }

// Grow or shrink the box with the signature so the message keeps the space it had.
export function toggleSignature({ width, height }: { width: number; height: number }, showAuthor: boolean) {
  const minimum = minimumSize(showAuthor)
  return {
    showAuthor,
    width: Math.max(minimum.width, width),
    height: Math.min(4096, Math.max(minimum.height, height + (showAuthor ? signatureHeight : -signatureHeight))),
  }
}
