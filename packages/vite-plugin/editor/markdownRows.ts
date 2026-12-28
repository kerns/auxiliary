import { project } from './prose'
import { hasDefinition, hiddenBlocks } from '../src/article-blocks'
import type { Heading } from 'mdast'
import { toString } from 'mdast-util-to-string'
import { fromMarkdown } from 'mdast-util-from-markdown'

export type Row = {
  key: string
  type: string
  language?: string | null | undefined
  depth?: Heading['depth'] | undefined
  raw: string
  off?: string | undefined
  text?: string | undefined
  unsafe?: boolean
}
export type Document = { rows: Row[]; gaps: string[] }

// Read positions and display text from the parser. Keep the actual lines, indentation and separators.
export function split(source: string, starts?: Set<number> | false): Document | null {
  if (source.startsWith('\uFEFF') || source.includes('\r')) return null
  const rows: Row[] = []
  const gaps: string[] = []
  let end = 0
  let continuation = false
  try {
    const tree = fromMarkdown(source)
    const hidden = hiddenBlocks(source, tree)
    for (const outer of tree.children) {
      const start = outer.position?.start.offset
      const stop = outer.position?.end.offset
      const off = hidden.get(start ?? -1)
      const node = off?.node ?? outer
      if (start === undefined || stop === undefined || hasDefinition(node)) return null
      const from = source.lastIndexOf('\n', start - 1) + 1
      if (from < end || stop <= from) return null
      // On open, group only consecutive paragraphs the rich editor can read.
      // During editing, respect cards the author explicitly added or moved.
      const prose = starts !== false && !off && node.type === 'paragraph' && !!project([node], 'paragraph')
      const previous = rows.at(-1)
      if (prose && continuation && previous && !starts?.has(from)) {
        previous.raw += source.slice(end, stop)
        end = stop
        continue
      }
      continuation = prose
      gaps.push(source.slice(end, from))
      const raw = off?.raw ?? source.slice(from, stop)
      rows.push({
        key: String(from),
        off: off?.fence,
        type: node.type,
        language: node.type === 'code' ? node.lang : undefined,
        depth:
          node.type === 'heading' &&
          !raw.includes('\n') &&
          node.children.every((child) => child.type === 'text')
            ? node.depth
            : undefined,
        raw,
        text: toString(node.type === 'list' || node.type === 'blockquote' ? node.children[0] : node, {
          includeHtml: false,
        }),
      })
      end = stop
    }
  } catch {
    return null
  }
  gaps.push(source.slice(end))
  if (gaps.some((gap) => /[^ \t\n]/.test(gap))) return null
  return { rows, gaps }
}

function gap(gaps: string[], index: number) {
  const value = gaps[index]
  if (value === undefined) throw Error('Missing block separator')
  return value
}

function wrap(raw: string, fence: string) {
  for (const [run] of raw.matchAll(/^ {0,3}~{3,}[ \t]*$/gm)) {
    const length = run.trim().length
    if (length >= fence.length) fence = '~'.repeat(length + 1)
  }
  return fence + 'aux-off\n' + raw + '\n' + fence
}

function source({ raw, off }: Row) {
  if (!off || !raw) return raw
  // Typing Enter can turn a hidden paragraph into two. Neither may go live,
  // even in the preview between keystrokes or in a recovered draft.
  const parsed = raw.includes('\n') && split(raw, false)
  if (!parsed) return wrap(raw, off)
  return (
    parsed.rows.map((row, i) => gap(parsed.gaps, i) + wrap(row.raw, off)).join('') +
    gap(parsed.gaps, parsed.rows.length)
  )
}

// Record boundaries from this exact serialization. A single edited card
// can produce several Markdown nodes without shifting any later grouping.
export function join({ rows, gaps }: Document, starts?: number[]) {
  let result = ''
  for (const [i, row] of rows.entries()) {
    result += gap(gaps, i)
    starts?.push(result.length)
    result += source(row)
  }
  return result + gap(gaps, rows.length)
}

export function reparse(doc: Document) {
  const starts: number[] = []
  const raw = join(doc, starts)
  return split(raw, new Set(starts))
}

export function sameBlock(a: Row, b: Row | undefined) {
  return a.type === b?.type && a.raw === b.raw && !!a.off === !!b.off
}

// In CommonMark a move can turn two lists into one or swallow text in an open fence.
export function matches(doc: Document, parsed = reparse(doc)) {
  return (
    parsed &&
    parsed.rows.length === doc.rows.length &&
    parsed.rows.every((row, i) => sameBlock(row, doc.rows[i]))
  )
}

export function insertAt(doc: Document, index: number, row: Row): Document {
  const rows = doc.rows.slice(),
    gaps = doc.gaps.slice()
  // Keep the outside whitespace at the outside.
  if (!rows.length) gaps.unshift('')
  else gaps.splice(index || 1, 0, '\n\n')
  if (index && index < doc.rows.length && !/\n[ \t]*\n/.test(gap(gaps, index + 1)))
    gaps[index + 1] = '\n' + gaps[index + 1]
  rows.splice(index, 0, row)
  return { rows, gaps }
}

export function without(doc: Document, index: number): Document {
  const rows = doc.rows.slice(),
    gaps = doc.gaps.slice()
  rows.splice(index, 1)
  if (!rows.length) return { rows, gaps: [gaps.join('')] }
  const between = index > 0 && index < rows.length
  const keepBefore = between && /\n[ \t]*\n/.test(gap(gaps, index))
  gaps.splice(keepBefore ? index + 1 : index || 1, 1)
  return { rows, gaps }
}
