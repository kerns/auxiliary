import { readInline, type Inline } from './inline.js'

export type { Inline }

/** Inline Markdown for a site's own renderer. Unsupported source stays literal. */
export function parseInline(value: string): Inline[] {
  return readInline(value, false) ?? [{ type: 'text', value }]
}

/** Visible words, including link labels, for descriptions and other plain text. */
export function plainText(value: string): string {
  function words(node: Inline): string {
    return node.type === 'text' ? node.value : node.children.map(words).join('')
  }
  return parseInline(value).map(words).join('')
}
