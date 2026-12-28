import type { Fill } from './paintValue'

type Area = { width: number; height: number; left: number; top: number; right: number; bottom: number }
type Rgb = [number, number, number]

const STEPS = 8
const WHITE = '#ffffff'
const BLACK = '#000000'

function rgb(hex: string): Rgb {
  const channel = (at: number) => parseInt(hex.slice(at, at + 2), 16) / 255
  return [channel(1), channel(3), channel(5)]
}

function mix(from: Rgb, to: Rgb, amount: number): Rgb {
  const channel = (i: 0 | 1 | 2) => from[i] + (to[i] - from[i]) * amount
  return [channel(0), channel(1), channel(2)]
}

function luminance(color: Rgb) {
  const linear = (c: number) => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  return 0.2126 * linear(color[0]) + 0.7152 * linear(color[1]) + 0.0722 * linear(color[2])
}

function contrast(a: Rgb, b: Rgb) {
  const [x, y] = [luminance(a), luminance(b)]
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}

// How far along the CSS gradient a point falls, before the color hint.
function position({ mode, angle }: Fill, { width, height }: Area, x: number, y: number) {
  const dx = x - width / 2
  const dy = y - height / 2
  if (mode === 'Radial') return Math.hypot(dx, dy) / (Math.hypot(width, height) / 2 || 1)
  const turn = (angle * Math.PI) / 180
  const sin = Math.sin(turn)
  const cos = Math.cos(turn)
  return 0.5 + (dx * sin - dy * cos) / (Math.abs(width * sin) + Math.abs(height * cos) || 1)
}

function samples(fill: Fill, area: Area): Rgb[] {
  const start = rgb(fill.start)
  if (fill.mode === 'Solid') return [start]
  const end = rgb(fill.end)
  // A CSS color hint bends the blend so its halfway color lands on the midpoint.
  const bend = Math.log(0.5) / Math.log(fill.midpoint / 100)
  return Array.from({ length: (STEPS + 1) ** 2 }, (_, i) => {
    const x = area.left + ((area.right - area.left) * (i % (STEPS + 1))) / STEPS
    const y = area.top + ((area.bottom - area.top) * Math.floor(i / (STEPS + 1))) / STEPS
    const along = Math.min(1, Math.max(0, position(fill, area, x, y)))
    return mix(start, end, along ** bend)
  })
}

/** Picks the text color and flags sampled contrast under 4.5:1. An estimate, not a certification. */
export function textContrast(
  fill: Fill,
  area: Area,
  mode: 'Auto' | 'Light' | 'Dark',
  opacity: number,
  title?: string,
): { color: '#ffffff' | '#000000'; low: boolean } {
  const backgrounds = samples(fill, area)
  function worst(hex: string, alpha = 1) {
    const ink = rgb(hex)
    return Math.min(...backgrounds.map((under) => contrast(mix(under, ink, alpha), under)))
  }
  const light = mode === 'Auto' ? worst(WHITE) >= worst(BLACK) : mode === 'Light'
  const color = light ? WHITE : BLACK
  const inks = title ? [color, title] : [color]
  return { color, low: inks.some((ink) => worst(ink, opacity / 100) < 4.5) }
}
