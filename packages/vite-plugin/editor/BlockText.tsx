import { useState } from 'react'
import { useEditor } from '@tiptap/react'
import type { EditorView } from '@tiptap/pm/view'
import { Fragment, Slice, type Node } from '@tiptap/pm/model'
import StarterKit from '@tiptap/starter-kit'
import type { Paragraph, PhrasingContent } from 'mdast'
import { fromMarkdown } from 'mdast-util-from-markdown'
import { toMarkdown } from 'mdast-util-to-markdown'
import { Input } from './Input'
import { FocusField } from './FocusField'
import { FormattedText } from './FormattedText'
import { LinkContext } from './LinkContext'
import { paragraphBreak } from '../src/inline'
import { validLink, read, readField } from './prose'
import { reveal } from './blocksInsert'
import type { Row } from './markdownRows'

const extensions = [
  StarterKit.configure({
    heading: false,
    blockquote: false,
    bulletList: false,
    orderedList: false,
    listItem: false,
    listKeymap: false,
    horizontalRule: false,
    hardBreak: false,
    code: false,
    codeBlock: false,
    underline: false,
    strike: false,
    trailingNode: false,
    link: { openOnClick: false, autolink: false, linkOnPaste: false, isAllowedUri: validLink },
  }),
]

// Keep the spelling of untouched paragraphs and their separators, even
// when the paragraph being edited changes length or splits in two.
function write(doc: Node, type: string, before: Node, original: string, fieldParagraphs = false) {
  const paragraphs: Paragraph[] = []
  doc.forEach((paragraph) => {
    const children: PhrasingContent[] = []
    paragraph.forEach((node) => {
      if (node.text === undefined) throw Error('Expected inline text')
      let span: PhrasingContent = { type: 'text', value: node.text }
      const link = node.marks.find((mark) => mark.type.name === 'link')
      for (const mark of node.marks.toReversed()) {
        if (mark !== link)
          span = { type: mark.type.name === 'bold' ? 'strong' : 'emphasis', children: [span] }
      }
      // A change in emphasis splits a text node, not its surrounding link.
      const last = children.at(-1)
      if (!link) children.push(span)
      else if (last?.type === 'link' && last.url === link.attrs.href) last.children.push(span)
      else children.push({ type: 'link', url: link.attrs.href, children: [span] })
    })
    paragraphs.push({ type: 'paragraph', children })
  })
  if (type === 'paragraph' && (fieldParagraphs || before.childCount > 1)) {
    // In a text field every pair of newlines counts, including trailing empty paragraphs.
    const parts = fieldParagraphs ? original.split(paragraphBreak) : original.split(/(\n(?:[ \t]*\n)+)/)
    const delta = doc.childCount - before.childCount
    let prefix = 0
    while (prefix < Math.min(doc.childCount, before.childCount) && doc.child(prefix).eq(before.child(prefix)))
      prefix++
    let suffix = 0
    while (
      suffix < Math.min(doc.childCount, before.childCount) - prefix &&
      doc.child(doc.childCount - suffix - 1).eq(before.child(before.childCount - suffix - 1))
    ) suffix++
    return paragraphs.map((paragraph, i) => {
      const index = i >= doc.childCount - suffix ? i - delta : i
      const keep = i < prefix || i >= doc.childCount - suffix ||
        (!delta && doc.child(i).eq(before.child(i)))
      if (fieldParagraphs) return keep ? parts[index] : toMarkdown(paragraph).slice(0, -1)
      const gap = i === 0 ? '' : (!delta || i <= prefix || i >= doc.childCount - suffix)
        ? parts[2 * index - 1] ?? '\n\n' : '\n\n'
      return gap + (keep ? parts[2 * index] : toMarkdown(paragraph).slice(0, -1))
    }).join(fieldParagraphs ? paragraphBreak : '')
  }
  const blocks = type === 'blockquote' ? [{ type: 'blockquote', children: paragraphs } as const] : paragraphs
  return toMarkdown({ type: 'root', children: blocks }).slice(0, -1)
}

// A conventional final paragraph, readable by any CommonMark renderer.
// Only recognize the exact single-line form the attribution field produces.
function credit(by: string) {
  if (!by) return ''
  const line = toMarkdown({ type: 'emphasis', children: [{ type: 'text', value: '— ' + by }] })
  return '\n>\n> ' + line.trimEnd()
}

function quoteParts(raw: string) {
  const separator = '\n>\n> '
  const offset = raw.lastIndexOf(separator + '*— ')
  if (offset >= 0) {
    const node = fromMarkdown(raw.slice(offset + separator.length)).children[0]
    const mark = node?.type === 'paragraph' && node.children[0]
    const text = mark && mark.type === 'emphasis' && mark.children[0]
    if (text && text.type === 'text') {
      const by = text.value.slice(2)
      if (credit(by) === raw.slice(offset)) return { body: raw.slice(0, offset), by }
    }
  }
  return { body: raw, by: '' }
}

type Props = {
  row: Row
  label: string
  added: boolean
  change: (raw: string, text: string, safe: boolean) => void
  fallback: React.ReactNode
}

export default function BlockText(props: Props) {
  const { row } = props
  const quote = row.type === 'blockquote'
  const { body, by } = quote ? quoteParts(row.raw) : { body: row.raw, by: '' }
  const [start] = useState(() => read(body, row.type))
  if (!start) return props.fallback
  function edit(raw: string, text: string, safe: boolean) {
    const source = raw + credit(by)
    props.change(source, text, safe && (!quote || quoteParts(source).body === raw))
  }
  return (
    <>
      <Prose {...props} row={{ ...row, raw: body }} start={start} change={edit} />
      {quote && (
        <label className="group">
          Attribution
          <Input
            value={by}
            onValueChange={(next) => {
              const raw = body + credit(next)
              props.change(raw, row.text ?? '', !row.unsafe && quoteParts(raw).by === next)
            }}
          />
        </label>
      )}
    </>
  )
}

type InlineProps = {
  paragraphs: boolean
  label: string
  focusKey?: string | undefined
  value: string
  change: (value: string) => void
  fallback: (change: (value: string) => void, undo?: () => void) => React.ReactNode
}

// Keep the live editor through its own keystrokes, including undo. A discard,
// recovery or changed file must start fresh, with no old selection or history.
export function InlineField({ paragraphs, label, focusKey, value, change, fallback }: InlineProps) {
  function open(value: string, revision: number, previous?: string) {
    return { value, start: readField(value, paragraphs), revision, previous }
  }
  const [field, setField] = useState(() => open(value, 0))
  if (field.value !== value) {
    setField(open(value, field.revision + 1))
    return null
  }
  if (!field.start) {
    // Switching to a textarea replaces the browser's undo stack. Keep the
    // preceding draft available until the first edit in the source field.
    const { previous } = field
    return fallback(raw => {
      setField({ ...field, value: raw, previous: undefined })
      change(raw)
    }, previous === undefined ? undefined : () => change(previous))
  }
  // An empty catalog keeps literal addresses available and rejects reserved references.
  return (
    <LinkContext.Provider value={{}}>
      <Prose
        key={field.revision}
        row={{ key: label, raw: value, type: 'paragraph' }}
        label={label}
        added={false}
        inline
        paragraphs={paragraphs}
        focusKey={focusKey}
        start={field.start}
        change={(raw, _text, safe) => {
          setField(safe ? { ...field, value: raw } : { ...field, value: raw, start: undefined, previous: value })
          change(raw)
        }}
      />
    </LinkContext.Provider>
  )
}

function Prose({
  row,
  label,
  added,
  change,
  start,
  inline = false,
  paragraphs = false,
  focusKey,
}: Omit<Props, 'fallback'> & {
  start: NonNullable<ReturnType<typeof read>>
  inline?: boolean
  paragraphs?: boolean
  focusKey?: string | undefined
}) {
  const [original] = useState(row.raw)
  function insert(view: EditorView, text: string, position?: number) {
    if (!text) return
    const { doc, selection } = view.state
    if (inline && /[\r\n]/.test(text)) {
      const lines = text.replace(/\r\n?/g, '\n').split(paragraphBreak)
      if (paragraphs && lines.every(line => !line.includes('\n'))) {
        // Paste plain words, retaining blank paragraphs and the surrounding marks.
        const { schema, tr } = view.state
        const blocks = lines.map(line => schema.node('paragraph', null, line ? schema.text(line) : undefined))
        view.dispatch(tr.replaceRange(position ?? selection.from, position ?? selection.to,
          new Slice(Fragment.fromArray(blocks), 1, 1)).scrollIntoView())
        return
      }
      // Preserve unsupported line breaks in the source field.
      const source = (part: Node) => part.childCount ? write(part, 'paragraph', doc, row.raw, paragraphs) : ''
      const left = source(doc.cut(0, position ?? selection.from))
      const right = source(doc.cut(position ?? selection.to))
      change(left + text.replace(/\r\n?/g, '\n') + right, '', false)
    } else if (position !== undefined) {
      view.dispatch(view.state.tr.insertText(text, position, position))
    } else view.pasteText(text)
  }
  const editor = useEditor({
    content: start,
    extensions,
    injectCSS: false,
    enableInputRules: false,
    enablePasteRules: false,
    editorProps: {
      attributes: { role: 'textbox', 'aria-label': label, 'aria-multiline': 'true', 'data-slot': 'input' },
      handleKeyDown: (_view, event) => inline && !paragraphs && !event.isComposing && event.key === 'Enter',
      handleDOMEvents: {
        beforeinput(_view, event) {
          if (!inline || paragraphs || !['insertParagraph', 'insertLineBreak'].includes(event.inputType)) return false
          event.preventDefault()
          return true
        },
        paste(view, event) {
          event.preventDefault()
          insert(view, event.clipboardData?.getData('text/plain') ?? '')
          return true
        },
        drop(view, event) {
          if (!inline || view.dragging) return false
          event.preventDefault()
          const target = view.posAtCoords({ left: event.clientX, top: event.clientY })
          insert(view, event.dataTransfer?.getData('text/plain') ?? '', target?.pos ?? view.state.selection.to)
          return true
        },
      },
    },
    onCreate({ editor }) {
      if (inline) return
      const node = editor.view.dom
      if (added) editor.commands.focus('end', { scrollIntoView: false })
      reveal(node.closest('[data-block]') ?? node)
    },
    onUpdate({ editor }) {
      const { doc, schema } = editor.state
      const before = schema.nodeFromJSON(start)
      const raw = doc.eq(before) ? original : write(doc, row.type, before, original, paragraphs)
      const parsed = inline ? readField(raw, paragraphs) : read(raw, row.type)
      const restored = parsed && schema.nodeFromJSON(parsed)
      // CommonMark keeps extra paragraph breaks as spacing in the source.
      // Compare every nonempty paragraph, including its marks, without rewriting raw.
      let safe = !!restored && doc.eq(restored)
      if (!safe && restored && !inline && row.type === 'paragraph' && doc.childCount > restored.childCount) {
        const written = doc.content.content.filter(node => node.content.size > 0)
        safe = written.length === restored.childCount &&
          written.every((node, i) => node.eq(restored.child(i)))
      }
      change(raw, doc.firstChild?.textContent ?? '', safe)
    },
  })
  return (
    <FocusField label={label} focusKey={focusKey} copy={editor.getText()}>
      <div className="block-prose">
        <FormattedText editor={editor} />
      </div>
    </FocusField>
  )
}
