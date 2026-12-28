import { createRequire } from 'node:module'
import { readRows } from '../navigation/rows.mjs'

const require = createRequire(new URL('../../packages/vite-plugin/package.json', import.meta.url))
const { createElement: h } = require('react')
const { renderToStaticMarkup: html } = require('react-dom/server')
const { fromMarkdown } = require('mdast-util-from-markdown')
const { micromark } = require('micromark')
const { parse } = require('yaml')

// Only the fixture's single paragraph, standalone references and strong marks.
function markdown(files) {
  const [, header, body] = files['article.md'].match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/)
  const blocks = readRows(files['blocks.json'], 'blocks')
  const rows = fromMarkdown(body).children.map((node) => {
    const link = node.children?.[0]
    if (
      node.type === 'paragraph' &&
      node.children.length === 1 &&
      link.type === 'link' &&
      link.url.startsWith('block:')
    ) {
      const id = link.url.slice(6)
      const block = blocks.find((item) => item.id === id)
      if (!block) throw Error('Missing block ' + id)
      return block
    }
    return { type: 'prose', markdown: body.slice(node.position.start.offset, node.position.end.offset) }
  })
  return { title: parse(header).title, blocks: rows }
}

function richText(spans, portable) {
  const children = spans.map((span) => {
    if (!span.marks?.length) return span.text
    if (span.marks.length !== 1 || (portable ? span.marks[0] !== 'strong' : span.marks[0].type !== 'bold'))
      throw Error('Unsupported mark')
    return h('strong', null, span.text)
  })
  return html(h('p', null, ...children))
}

function custom(row) {
  if (row.type === 'set') return { ...row.attrs.values, id: row.attrs.id }
  if (row._type) return { ...row, type: row._type, id: row._key, picture: row.picture?._ref }
  return row
}

// The site chooses the markup and the only interactive piece. No imports from content.
export function render(files) {
  const pictures = readRows(files['pictures.json'], 'pictures')
  const article = files['article.md'] ? markdown(files) : JSON.parse(files['article.json'])
  const diagnostics = []
  const parts = article.blocks.map((row) => {
    if (row._type === 'block') return richText(row.children, true)
    if (row.type === 'paragraph') return richText(row.content, false)
    const block = custom(row)
    switch (block.type) {
      case 'prose':
        return micromark(block.markdown)
      case 'columns':
        return html(
          h('section', { className: 'columns' }, h('p', null, block.left), h('p', null, block.right)),
        )
      case 'picture': {
        const picture = pictures.find((p) => p.id === block.picture)
        if (!picture) throw Error('Missing picture ' + block.picture + ' at ' + block.id)
        return html(
          h(
            'a',
            { href: '/pictures/' + picture.slug },
            h('img', { loading: 'lazy', src: '/images/' + picture.id + '.svg', alt: block.alt }),
          ),
        )
      }
      case 'piece':
        if (block.piece !== 'sounding' || !Number.isSafeInteger(block.meters))
          throw Error('Invalid piece at ' + block.id)
        return html(h('details', null, h('summary', null, 'Depth'), block.meters + ' m'))
      default:
        diagnostics.push({ id: block.id, unknown: block.type })
        return ''
    }
  })
  return { html: html(h('h1', null, article.title)) + parts.join(''), diagnostics }
}
