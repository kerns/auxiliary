import { paragraphBreak, readParagraphs, readInline, type Inline } from './inline.js'

export type { Inline }

/** Inline Markdown for a site's own renderer. Unsupported source stays literal. */
export function parseInline(value: string): Inline[] {
  return readInline(value, false) ?? [{ type: 'text', value }]
}

// Fall back for the entire field, just as the editor does.
export function parseParagraphs(value: string): Inline[][] {
  return readParagraphs(value, false) ?? [[{ type: 'text', value }]]
}

/** Visible words, including link labels, for descriptions and other plain text. */
export function plainText(value: string, format: 'inline' | 'paragraphs' = 'inline'): string {
  function words(node: Inline): string {
    return node.type === 'text' ? node.value : node.children.map(words).join('')
  }
  if (format === 'paragraphs') return parseParagraphs(value).map(p => p.map(words).join('')).join(paragraphBreak)
  return parseInline(value).map(words).join('')
}
