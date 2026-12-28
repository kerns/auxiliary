import { articleLinks, type Destinations } from './inline-links.js'
import { fromMarkdown } from 'mdast-util-from-markdown'
import { hasDefinition, hiddenBlocks, visibleBody } from './article-blocks.js'
import { placements, publicRows, type Placement } from './placements.js'

export const marker = '```aux-media'
export const mediaFence = (value: string) => marker + '\n' + value + '\n```'

// Only exact, top-level blocks belong to the editor. Code examples inside
// other fences, lists and quotes retain their ordinary CommonMark meaning.
export function mediaValue(raw: string) {
  if (!raw.startsWith(marker + '\n') && !raw.startsWith(marker + '\r\n')) return
  if (!raw.endsWith('\n```')) throw Error('Close the media block with three backticks')
  return raw.slice(raw.indexOf('\n') + 1, -3).trim()
}

export function articleMedia(body: string) {
  const groups: { from: number; to: number; rows: Placement[] }[] = []
  if (!body.includes('aux-media')) return groups
  const doc = fromMarkdown(body)
  const seen = new Set<string>()
  // Saved uses, duplicate checks and editor links include hidden media.
  const hidden = hiddenBlocks(body, doc)
  for (const outer of doc.children) {
    const off = hidden.get(outer.position?.start.offset ?? -1)
    const node = off?.node ?? outer
    if (node.type !== 'code' || node.lang !== 'aux-media') continue
    if (node.position?.start.column !== 1 || node.meta)
      throw Error('Use an unindented aux-media fence without extra options')
    const from = off?.inner ?? node.position.start.offset
    const to = off ? off.inner + off.raw.length : node.position.end.offset
    if (from === undefined || to === undefined) throw Error('Missing media block offsets')
    const value = mediaValue(body.slice(from, to))
    if (value === undefined) throw Error('Use exactly three backticks and aux-media on its own line')
    const rows = placements(value, 'read')
    for (const { key } of rows) {
      if (seen.has(key)) throw Error('Duplicate media placement in this article')
      seen.add(key)
    }
    groups.push({ from, to, rows })
  }
  if (groups.length && hasDefinition(doc)) throw Error('Use inline links in an article with media')
  return groups
}

export function mediaRows(raw: string, markdown: boolean) {
  return markdown ? articleMedia(raw).flatMap((group) => group.rows) : placements(raw, 'read')
}

export function projectMedia(raw: string, markdown: boolean, unregisteredPath?: string, links?: Destinations, linked = false) {
  if (!markdown) return publicRows(placements(raw, 'read'), linked, links)
  // Validate hidden destinations before dropping their blocks from visitor data.
  if (links && raw.includes('aux-off')) articleLinks(raw)
  raw = visibleBody(raw)
  const groups = articleMedia(raw)
  const project = (body: string) => links ? articleLinks(body, links).markdown : body
  if (!groups.length) return project(raw)
  if (unregisteredPath) throw Error('Register the media blocks in ' + unregisteredPath + ' before publishing')
  const parts: ({ markdown: string } | { media: ReturnType<typeof publicRows> })[] = []
  let start = 0
  for (const { from, to, rows } of groups) {
    const markdown = raw.slice(start, from)
    if (markdown.trim()) parts.push({ markdown: project(markdown) })
    parts.push({ media: publicRows(rows) })
    start = to
  }
  if (raw.slice(start).trim()) parts.push({ markdown: project(raw.slice(start)) })
  return parts
}
