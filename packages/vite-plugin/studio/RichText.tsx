import { useEffect, useState } from 'react'
import { getSchema } from '@tiptap/core'
import { useEditor, useEditorState } from '@tiptap/react'
import { MarkdownManager } from '@tiptap/markdown'
import StarterKit from '@tiptap/starter-kit'
import { Redo2, Undo2 } from 'lucide-react'
import { FormattedText } from '../editor/FormattedText'
import { Button } from '../editor/Button'
import { validLink } from '../editor/prose'

const extensions = [
  StarterKit.configure({
    trailingNode: false,
    underline: false,
    strike: false,
    link: { openOnClick: false, autolink: false, linkOnPaste: false, isAllowedUri: validLink },
  }),
]
const markdown = new MarkdownManager({ extensions })
const schema = getSchema(extensions)

// Treat the Markdown bridge as a capability check. Unknown content is never
// imported and rewritten on first edit. Preserve the file's line convention.
export function readRich(value: string) {
  if (value.includes('<') || /\r(?!\n)/.test(value)) return null
  const newline = value.includes('\r\n') ? '\r\n' : '\n'
  const trailing = value.endsWith(newline) ? newline : ''
  const body = value.slice(0, value.length - trailing.length).replaceAll('\r\n', '\n')
  try {
    const doc = body ? schema.nodeFromJSON(markdown.parse(body)) : schema.topNodeType.createAndFill()
    if (!doc) return null
    doc.check()
    let allowed = true
    doc.descendants((node, _position, parent) => {
      // Contenteditable can turn a soft wrap into a hard break on the next key.
      if (node.text?.includes('\n') && !parent?.type.spec.code) allowed = false
      if (node.marks.some((mark) => mark.type.name === 'link' && !validLink(mark.attrs.href))) allowed = false
    })
    const content = doc.toJSON()
    const serialize = (json: typeof content) => markdown.serialize(json).replaceAll('\n', newline) + trailing
    return allowed && serialize(content) === value ? { content, serialize } : null
  } catch {
    return null
  }
}

type Props = {
  copy: React.ReactNode
  trial: NonNullable<ReturnType<typeof readRich>>
  active: boolean
  onEdit: (text: string) => void
}

export function RichText({ trial, active, onEdit, copy }: Props) {
  const [mismatch, report] = useState(false)
  const editor = useEditor({
    content: trial.content,
    extensions,
    injectCSS: false,
    enableInputRules: false,
    editorProps: {
      attributes: {
        role: 'textbox',
        'aria-label': 'Rich text',
        'aria-multiline': 'true',
        class: 'md-preview',
      },
      // Paste as text. Never create remote resources or import arbitrary styles.
      handleDOMEvents: {
        paste(view, event) {
          event.preventDefault()
          const text = event.clipboardData?.getData('text/plain')
          if (text) view.pasteText(text)
          return true
        },
      },
    },
    onUpdate({ editor }) {
      onEdit(trial.serialize(editor.getJSON()))
    },
  })
  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      undo: e.can().undo(),
      redo: e.can().redo(),
    }),
  })
  useEffect(() => {
    // Tiptap can serialize pasted plain text as a Markdown heading or list.
    // Recheck after typing pauses, never replace the live editor's document.
    let pending: number
    function verify() {
      clearTimeout(pending)
      pending = window.setTimeout(() => {
        if (editor.isDestroyed || editor.view.composing) return
        const current = editor.state.doc
        const next = readRich(trial.serialize(current.toJSON()))
        report(!next || !current.eq(editor.schema.nodeFromJSON(next.content)))
      }, 220)
    }
    editor.on('update', verify)
    return () => {
      clearTimeout(pending)
      editor.off('update', verify)
    }
  }, [editor, trial])
  return (
    <>
      {active && (
        <div className="md-history" onMouseDown={(e) => e.preventDefault()}>
          {copy}
          <Button
            size="icon"
            variant="ghost"
            aria-label="Undo"
            disabled={!state.undo}
            onClick={() => editor.chain().focus().undo().run()}
          >
            <Undo2 />
          </Button>
          <Button
            size="icon"
            variant="ghost"
            aria-label="Redo"
            disabled={!state.redo}
            onClick={() => editor.chain().focus().redo().run()}
          >
            <Redo2 />
          </Button>
        </div>
      )}
      {mismatch && (
        <p className="md-warning" role="status">
          The Markdown may render differently. Check the source.
        </p>
      )}
      <FormattedText editor={editor} active={active} lists />
    </>
  )
}
