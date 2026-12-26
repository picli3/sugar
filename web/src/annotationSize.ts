// Clamp the scale, rather than the two axes separately, to keep the image proportions.
export function scaleImage(width: number, height: number, requested: number) {
  const scale = Math.max(32 / Math.min(width, height), Math.min(4096 / Math.max(width, height), requested))
  return { width: Math.round(width * scale), height: Math.round(height * scale) }
}
