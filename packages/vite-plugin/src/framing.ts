/** A point from the top left of the upright original, 0 to 1. */
export type Focal = readonly [x: number, y: number]
/** Edges measured from the top left of the upright original, 0 to 1. */
export type Crop = readonly [left: number, top: number, right: number, bottom: number]

export const whole: Crop = Object.freeze([0, 0, 1, 1] as const)

// Both the browser and the processor measure from the upright original.
export function focusInCrop([left, top, right, bottom]: Crop, focal?: Focal) {
  const point: Focal = focal ?? [(left + right) / 2, (top + bottom) / 2]
  const [x, y] = point
  return { point, outside: x < left || x > right || y < top || y > bottom }
}

export function pixels(crop: Crop, original: { width: number; height: number }) {
  const left = Math.round(crop[0] * original.width)
  const top = Math.round(crop[1] * original.height)
  const right = Math.round(crop[2] * original.width)
  const bottom = Math.round(crop[3] * original.height)
  return { left, top, width: right - left, height: bottom - top }
}

// Match object-fit: cover with the focal point as object-position inside the approved crop.
export function previewFrame(
  picture: { width: number; height: number },
  { crop = whole, focal }: { crop?: Crop | undefined; focal?: Focal | undefined },
  ratio: number,
): Crop {
  const [l, t, r, b] = crop
  const {
    point: [x, y],
  } = focusInCrop(crop, focal)
  const { width, height } = picture
  const scale = (ratio * height) / width
  const w = Math.min(r - l, (b - t) * scale)
  const h = Math.min(b - t, (r - l) / scale)
  const left = x - ((x - l) * w) / (r - l)
  const top = y - ((y - t) * h) / (b - t)
  return [left, top, left + w, top + h]
}
