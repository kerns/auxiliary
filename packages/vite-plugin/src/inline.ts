import { fromMarkdown } from 'mdast-util-from-markdown'
import type { PhrasingContent } from 'mdast'
import { reserved, validLink } from './link-address.js'

export type Inline =
  | { type: 'text'; value: string }
  | { type: 'strong' | 'emphasis'; children: Inline[] }
  | { type: 'link'; url: string; children: Inline[] }

// A single paragraph, shared by the reader and editor. Never project a partial
// parse. A forbidden destination can be read as a label but must stay in source
// when editing, otherwise a later keystroke would silently delete the address.
export function readInline(value: string, editing: boolean): Inline[] | undefined {
  if (!value) return []
  if (/[\r\n\0]/.test(value) || value.trim() !== value) return
  function visit(nodes: PhrasingContent[]): Inline[] | undefined {
    const result: Inline[] = []
    for (const node of nodes) {
      if (node.type === 'text') {
        if (/[\r\n]/.test(node.value)) return
        result.push({ type: 'text', value: node.value })
      } else if (node.type === 'strong' || node.type === 'emphasis' || node.type === 'link') {
        const children = visit(node.children)
        if (!children) return
        if (node.type !== 'link') result.push({ type: node.type, children })
        else if (reserved(node.url) || !validLink(node.url)) {
          if (editing) return
          result.push(...children)
        } else if (node.title != null || !children.length) return
        else result.push({ type: 'link', url: node.url, children })
      } else return
    }
    return result
  }
  const blocks = fromMarkdown(value).children
  const block = blocks[0]
  return blocks.length === 1 && block?.type === 'paragraph' ? visit(block.children) : undefined
}

// A blank line separates paragraphs. Keep empty ones so Enter, undo and a
// reload agree even before the author has typed the next word.
export const paragraphBreak = '\n\n'
export function readParagraphs(value: string, editing: boolean): Inline[][] | undefined {
  const result: Inline[][] = []
  for (const part of value.split(paragraphBreak)) {
    const children = readInline(part, editing)
    if (!children) return
    result.push(children)
  }
  return result
}
