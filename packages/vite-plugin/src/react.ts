import { createElement, Fragment, type ReactElement, type ReactNode } from 'react'
import { parseInline, type Inline } from './text.js'

/** One inline field. The site supplies its paragraph, heading or other container. */
export function Text({ value, links = true }: { value: string; links?: boolean }): ReactElement {
  function render(node: Inline, key: number): ReactNode {
    if (node.type === 'text') return node.value
    const children = node.children.map(render)
    if (node.type === 'link')
      return links ? createElement('a', { key, href: node.url }, children) : children
    return createElement(node.type === 'strong' ? 'strong' : 'em', { key }, children)
  }
  return createElement(Fragment, null, parseInline(value).map(render))
}
