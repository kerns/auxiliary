export type MediaTheme = 'light' | 'dark'

/** Select a rendition without merging primary-only fields (especially thumbnails).
 * Accept JSON imports, whose string literals TypeScript widens to string. */
export function mediaForTheme<T extends object, A extends { theme: string } = never>(
  item: T & { alternate?: A | undefined },
  theme: MediaTheme,
): T | A {
  return item.alternate?.theme === theme ? item.alternate : item
}

/** Resolve an opaque picker color for display. Keep the original text in the record. */
export function colorHex(value: string | undefined): string | undefined {
  const color = value?.trim().toLowerCase()
  if (!color) return undefined
  if (/^#[\da-f]{6}$/.test(color)) return color
  if (/^#[\da-f]{3}$/.test(color)) return color.replace(/[\da-f]/g, '$&$&')

  // Treat bare saturation and lightness as percentages in the editor.
  // Alpha is accepted only when fully opaque.
  const body = /^hsla?\((.*)\)$/.exec(color)?.[1]?.trim()
  if (!body) return undefined
  const comma = body.includes(',')
  const parts = body.split(comma ? ',' : '/').map(part => part.trim())
  const count = comma ? 3 : 1
  const alpha = parts[count]
  if (parts.length > count + 1 || (alpha !== undefined && !/^(?:1|100%|1\.0+|100\.0+%)$/.test(alpha))) return undefined
  const channels = comma ? parts.slice(0, count) : parts[0]?.split(/\s+/)
  if (channels?.length !== 3) return undefined
  const [hue, saturation, lightness] = channels
  if (!hue || !saturation || !lightness) return undefined
  const numbers = [hue.replace(/deg$/, ''), saturation.replace(/%$/, ''), lightness.replace(/%$/, '')] as const
  if (!numbers.every(n => /^[+-]?(?:\d*\.)?\d+$/.test(n) && Number.isFinite(Number(n)))) return undefined

  const h = ((Number(numbers[0]) % 360) + 360) % 360
  const percent = (n: string) => Math.min(100, Math.max(0, Number(n))) / 100
  const s = percent(numbers[1])
  const l = percent(numbers[2])
  const amplitude = s * Math.min(l, 1 - l)
  function channel(offset: number) {
    const k = (offset + h / 30) % 12
    const c = l - amplitude * Math.max(-1, Math.min(k - 3, 9 - k, 1))
    return Math.round(c * 255).toString(16).padStart(2, '0')
  }
  return '#' + channel(0) + channel(8) + channel(4)
}
