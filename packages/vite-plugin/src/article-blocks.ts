import { fromMarkdown } from 'mdast-util-from-markdown'

type Article = ReturnType<typeof fromMarkdown>
type Block = Article['children'][number]
type Hidden = { from: number; to: number; inner: number; raw: string; node: Block; fence: string }

export function hasDefinition(node: Article | Block): boolean {
  return node.type === 'definition' || ('children' in node && node.children.some(hasDefinition))
}

function hasMarker(node: Block): boolean {
  return node.type === 'code' ? node.lang === 'aux-off' : 'children' in node && node.children.some(hasMarker)
}

// Keep source offsets, including CRLF and indentation. The parser's code value
// is for rendering and need not match the bytes between the fences.
export function hiddenBlocks(body: string, tree?: Article) {
  const hidden = new Map<number, Hidden>()
  if (!body.includes('aux-off')) return hidden
  for (const outer of (tree ?? fromMarkdown(body)).children) {
    if (!hasMarker(outer)) continue
    if (outer.type !== 'code') throw Error('Keep each aux-off fence at the top level')
    const from = outer.position?.start.offset
    const to = outer.position?.end.offset
    if (from === undefined || to === undefined || outer.position?.start.column !== 1)
      throw Error('Use an unindented aux-off fence')
    const source = body.slice(from, to)
    const opening = /^(~{3,})aux-off(\r?\n)/.exec(source)
    const fence = opening?.[1]
    const newline = opening?.[2]
    if (!opening || !fence || !newline || !source.endsWith(newline + fence))
      throw Error('Use matching tilde fences with aux-off on its own line')
    const inner = from + opening[0].length
    const raw = body.slice(inner, to - fence.length - newline.length)
    const { children } = fromMarkdown(raw)
    const node = children[0]
    if (
      children.length !== 1 ||
      !node ||
      node.position?.start.line !== 1 ||
      node.position.end.offset !== raw.length ||
      hasDefinition(node) ||
      hasMarker(node)
    )
      throw Error('Put one block with inline links inside each aux-off fence')
    hidden.set(from, { from, to, inner, raw, node, fence })
  }
  // An earlier unclosed fence or HTML block can swallow an opening marker.
  // Never publish the payload as an ordinary code sample in that case.
  const markers = body.match(/^[ \t]*(?:~{3,}|`{3,})[ \t]*aux-off(?=[ \t]|$)/gm)
  if ((markers?.length ?? 0) !== hidden.size)
    throw Error('Keep each aux-off fence at the top level and outside other blocks')
  return hidden
}

export function visibleBody(body: string) {
  let visible = ''
  let start = 0
  for (const { from, to } of hiddenBlocks(body).values()) {
    visible += body.slice(start, from)
    start = to
  }
  return visible + body.slice(start)
}
