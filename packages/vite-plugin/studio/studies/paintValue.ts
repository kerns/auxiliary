export type Mode = 'Solid' | 'Linear' | 'Radial'
export type Fill = { mode: Mode; start: string; end: string; angle: number; midpoint: number }

export const defaults: Fill = { mode: 'Solid', start: '#1d4e89', end: '#e88d67', angle: 135, midpoint: 50 }
const hex = /^#(?:[\da-f]{3}|[\da-f]{6})$/i
const pixel = document.createElement('canvas')
pixel.width = pixel.height = 1
const context = pixel.getContext('2d', { willReadFrequently: true })

// Let the browser evaluate absolute colors. Exclude alpha, nested functions,
// variables and contextual keywords before asking for a native picker value.
export function pickerColor(color: string) {
  if (hex.test(color))
    return color.length === 4 ? '#' + [...color.slice(1)].map((c) => c + c).join('') : color
  if (
    !context ||
    !/^(?:rgb|hsl|oklch)\((?:[\d.%+,\se-]|deg|turn|grad|rad)+\)$/i.test(color) ||
    color.split(',').length > 3 ||
    !CSS.supports('color', color)
  )
    return null
  context.clearRect(0, 0, 1, 1)
  context.fillStyle = 'transparent'
  context.fillStyle = color
  context.fillRect(0, 0, 1, 1)
  const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data
  return a === 255 && r !== undefined && g !== undefined && b !== undefined ? '#' + [r, g, b].map((n) => n.toString(16).padStart(2, '0')).join('') : null
}

// Keep the original solid until the author changes it. Two-stop gradients
// use hex so the preview and contrast sample interpolate in the same space.
export function read(value: string): Fill | null {
  if (!value || pickerColor(value)) return { ...defaults, start: value || defaults.start }
  const match =
    /^(?:linear-gradient\((\d{1,3})deg|radial-gradient\(circle),\s*(#[\da-f]+),\s*(?:(\d{1,2})%,\s*)?(#[\da-f]+)\)$/i.exec(
      value,
    )
  if (!match) return null
  const [, degrees, start, hint, end] = match
  const angle = Number(degrees ?? defaults.angle)
  const midpoint = Number(hint ?? 50)
  if (!start || !end || angle > 360 || midpoint < 5 || midpoint > 95 || !hex.test(start) || !hex.test(end)) return null
  return { mode: degrees ? 'Linear' : 'Radial', start, end, angle, midpoint }
}

export function css({ mode, start, end, angle, midpoint }: Fill) {
  if (mode === 'Solid') return start
  const head = mode === 'Linear' ? 'linear-gradient(' + angle + 'deg' : 'radial-gradient(circle'
  return head + ', ' + start + ', ' + (midpoint === 50 ? '' : midpoint + '%, ') + end + ')'
}

export function swatch(value: string) {
  return read(value) ? { background: value || undefined } : { backgroundColor: value }
}
