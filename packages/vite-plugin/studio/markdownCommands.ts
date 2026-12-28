import { isolateHistory } from '@codemirror/commands'
import { syntaxTree } from '@codemirror/language'
import { EditorSelection, type EditorState, type ChangeSpec } from '@codemirror/state'
import type { EditorView } from '@codemirror/view'

// Ask the Markdown grammar which marks surround the selection. Never serialize
// a parsed document just to change two delimiters.
function enclosing(state: EditorState, name: string) {
  const { from, to } = state.selection.main
  let node = syntaxTree(state).resolveInner(from, 1)
  while (node.parent) {
    if (node.name === name && node.to >= to) return node
    node = node.parent
  }
  return null
}

function apply(view: EditorView, changes: ChangeSpec, from: number, to: number) {
  if (view.composing) return
  view.dispatch({
    changes,
    selection: EditorSelection.single(from, to),
    annotations: isolateHistory.of('full'),
    scrollIntoView: true,
  })
  view.focus()
}

// A partial selection can cross a URL or code span even if neither end is
// inside it. In that case leave the source under the author's control.
const literal = new Set(['URL', 'LinkTitle', 'Image', 'Autolink', 'InlineCode', 'CodeBlock', 'FencedCode'])
export function canMark(state: EditorState) {
  const { from, to } = state.selection.main
  if (from === to || state.doc.lineAt(from).number !== state.doc.lineAt(to).number) return false
  let allowed = true
  syntaxTree(state).iterate({
    from,
    to,
    enter(node) {
      if (node.from < to && node.to > from && literal.has(node.name)) allowed = false
      return allowed
    },
  })
  return allowed
}

export function format(view: EditorView, style: 'bold' | 'italic') {
  const { state } = view
  const { from, to } = state.selection.main
  if (view.composing || !canMark(state)) return false
  const mark = enclosing(state, style === 'bold' ? 'StrongEmphasis' : 'Emphasis')
  if (mark?.firstChild && mark.lastChild) {
    const a = mark.firstChild.to
    const b = mark.lastChild.from
    apply(
      view,
      [
        { from: mark.from, to: a },
        { from: b, to: mark.to },
      ],
      mark.from,
      mark.from + b - a,
    )
  } else {
    const token = style === 'bold' ? '**' : '*'
    const text = state.sliceDoc(from, to)
    const start = from + text.length - text.trimStart().length
    const end = to - (text.length - text.trimEnd().length)
    if (start >= end) return false
    apply(
      view,
      [
        { from: start, insert: token },
        { from: end, insert: token },
      ],
      start + token.length,
      end + token.length,
    )
  }
  return true
}

export function linkTarget(state: EditorState) {
  const { from, to } = state.selection.main
  const node = enclosing(state, 'Link')
  if (node) {
    const url = node.getChild('URL')
    const marks = node.getChildren('LinkMark')
    if (!url || marks.length < 4 || !marks[0] || !marks[1]) return null
    return { from: node.from, to: node.to, start: marks[0].to, end: marks[1].from, url }
  }
  if (!canMark(state)) return null
  return { from, to, start: from, end: to, url: null }
}

export function setLink(view: EditorView, href: string | null) {
  const link = linkTarget(view.state)
  if (!link || view.composing) return
  const { from, to, start, end, url } = link
  if (!href) {
    apply(
      view,
      [
        { from, to: start },
        { from: end, to },
      ],
      from,
      from + end - start,
    )
  } else {
    const destination = encodeURI(href)
      .replaceAll('(', '%28')
      .replaceAll(')', '%29')
      .replace(/%25([\da-f]{2})/gi, '%$1')
    if (url) apply(view, { from: url.from, to: url.to, insert: destination }, start, end)
    else
      apply(
        view,
        [
          { from, insert: '[' },
          { from: to, insert: '](' + destination + ')' },
        ],
        from + 1,
        to + 1,
      )
  }
}

export function list(view: EditorView) {
  const { state } = view
  const { from, to } = state.selection.main
  const first = state.doc.lineAt(from)
  const last = state.doc.lineAt(Math.max(from, to - 1))
  const lines = Array.from({ length: last.number - first.number + 1 }, (_, i) =>
    state.doc.line(first.number + i),
  )
  const remove = lines.every((line) => line.text.startsWith('- '))
  const changes = state.changes(
    lines.map((line) =>
      remove ? { from: line.from, to: line.from + 2 } : { from: line.from, insert: '- ' },
    ),
  )
  apply(view, changes, changes.mapPos(from, 1), changes.mapPos(to, 1))
}
