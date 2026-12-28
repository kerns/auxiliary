import { createElement, Fragment, type ReactElement, type ReactNode } from 'react'
import { parseInline, parseParagraphs, type Inline } from './text.js'

/** Inline words by default. Paragraph fields supply their own p elements. */
export function Text({ value, links = true, format }: { value: string; links?: boolean; format?: 'inline' | 'paragraphs' }): ReactElement {
  function render(node: Inline, key: number): ReactNode {
    if (node.type === 'text') return node.value
    const children = node.children.map(render)
    if (node.type === 'link')
      return links ? createElement('a', { key, href: node.url }, children) : children
    return createElement(node.type === 'strong' ? 'strong' : 'em', { key }, children)
  }
  if (format === 'paragraphs')
    return createElement(Fragment, null, parseParagraphs(value).map((part, key) =>
      createElement('p', { key }, part.length ? part.map(render) : createElement('br'))))
  return createElement(Fragment, null, parseInline(value).map(render))
}
