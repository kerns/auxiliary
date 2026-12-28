import type { JSONContent } from '@tiptap/core'
import type { PhrasingContent, Root } from 'mdast'
import { fromMarkdown } from 'mdast-util-from-markdown'

import { readInline, readParagraphs } from '../src/inline'
import { validLink } from '../src/link-address'
export { validLink }

export function readField(value: string, paragraphs = false) {
  if (paragraphs) {
    const parts = readParagraphs(value, true)
    return parts && project(parts.map(children => ({ type: 'paragraph', children })), 'paragraph')
  }
  const children = readInline(value, true)
  return children ? project([{ type: 'paragraph', children }], 'paragraph') : undefined
}

// Only project prose we can represent in the selection toolbar. The outer
// card owns the block type, so the editable document contains paragraphs.
export function read(raw: string, type: string) {
  return project(fromMarkdown(raw).children, type)
}

export function project(children: Root['children'], type: string) {
  const first = children[0]
  if (first && first.type !== type) return
  if (type !== 'paragraph' && children.length !== 1) return
  const blocks = first?.type === 'blockquote' ? first.children : children
  const content: JSONContent[] = []
  for (const block of blocks) {
    if (block.type !== 'paragraph') return
    const inline: JSONContent[] = []
    let previousLink: string | undefined
    function visit(nodes: PhrasingContent[], marks: JSONContent['marks'] = []): boolean {
      return nodes.every((node) => {
        if (node.type === 'text') {
          if (node.value.includes('\n')) return false
          previousLink = marks.find((mark) => mark.type === 'link')?.attrs?.href
          inline.push({ type: 'text', text: node.value, marks })
          return true
        }
        if (node.type === 'strong' || node.type === 'emphasis')
          return visit(node.children, [...marks, { type: node.type === 'strong' ? 'bold' : 'italic' }])
        if (node.type === 'link' && node.children.length && node.title == null && validLink(node.url)) {
          // Adjacent links with the same destination lose their boundary in ProseMirror.
          if (previousLink === node.url) return false
          return visit(node.children, [...marks, { type: 'link', attrs: { href: node.url } }])
        }
        return false
      })
    }
    if (!visit(block.children)) return
    content.push({ type: 'paragraph', content: inline })
  }
  if (!content.length) content.push({ type: 'paragraph' })
  return { type: 'doc', content }
}
