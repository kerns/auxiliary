import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { EditorView, keymap } from '@codemirror/view'
import { EditorState } from '@codemirror/state'
import { history, defaultKeymap, historyKeymap, undo, redo, undoDepth, redoDepth } from '@codemirror/commands'
import { markdown } from '@codemirror/lang-markdown'
import type { Props } from './MarkdownField'
import { RichText, readRich } from './RichText'
import { CopyButton } from '../editor/ContextButton'
import { Copy, Bold, Italic, Link2, Undo2, Redo2, List } from 'lucide-react'
import { Button } from '../editor/Button'
import { ChangeDot } from '../editor/ChangeDot'
import { LinkEditor } from '../editor/LinkEditor'
import { canMark, format, linkTarget, setLink, list } from './markdownCommands'
import './markdown.css'

export default function WritingArea({ value, change, changed }: Props) {
  const [trial, setTrial] = useState(() => readRich(value))
  const [source, setSource] = useState(!trial)
  const [unsupported, warn] = useState(!trial)
  const [revision, reset] = useState(0)
  const current = useRef(value)
  const rich = !source && !!trial

  function edit(text: string) {
    current.current = text
    change(text)
  }
  function showRich() {
    setPosition(null)
    if (trial) return setSource(false)
    const next = readRich(value)
    warn(!next)
    setTrial(next)
    if (next) setSource(false)
  }
  useLayoutEffect(() => {
    if (current.current === value) return
    // An external reset must also drop both editors' undo stacks.
    dropSource()
    current.current = value
    const next = readRich(value)
    warn(!next)
    setTrial(next)
    setSource(!next)
    reset((n) => n + 1)
  }, [value])
  const [link, setAddress] = useState<string | null>(null)
  const [historyReady, setHistory] = useState({ undo: false, redo: false })
  const [position, setPosition] = useState<CSSProperties | null>(null)
  const mount = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView | null>(null)
  const update = useRef(change)
  update.current = (text) => {
    warn(false)
    setTrial(null)
    edit(text)
  }

  function openLink(editor: EditorView) {
    const target = linkTarget(editor.state)
    if (!target || editor.composing) return false
    setAddress(target.url ? editor.state.sliceDoc(target.url.from, target.url.to) : '')
    return true
  }

  function sourceState(source: string, parent: HTMLDivElement) {
    const separator = source.includes('\r\n') ? '\r\n' : '\n'
    function place(editor: EditorView) {
      const { empty } = editor.state.selection.main
      if (empty) {
        setPosition(null)
        return
      }
      editor.requestMeasure({
        key: parent,
        read: (v) => {
          const selection = v.state.selection.main
          if (selection.empty) return null
          const anchor = v.coordsAtPos(selection.to, -1)
          if (!anchor || (!canMark(v.state) && !linkTarget(v.state))) return null
          const rect = parent.getBoundingClientRect()
          return {
            left: Math.max(4, Math.min(rect.width - 176, anchor.left - rect.left - 82)),
            top: anchor.bottom - rect.top + 5,
          }
        },
        write: (pos) => {
          if (!editor.state.selection.main.empty) setPosition(pos)
        },
      })
    }
    return EditorState.create({
      doc: source,
      extensions: [
        EditorView.lineWrapping,
        history(),
        markdown(),
        EditorState.lineSeparator.of(separator),
        EditorView.clipboardInputFilter.of((text) => text.replace(/\r\n?|\n/g, separator)),
        EditorView.contentAttributes.of({ 'aria-label': 'Markdown source', spellcheck: 'true' }),
        keymap.of([
          { key: 'Mod-b', run: (v) => format(v, 'bold') },
          { key: 'Mod-i', run: (v) => format(v, 'italic') },
          { key: 'Mod-k', run: openLink },
          ...historyKeymap,
          ...defaultKeymap,
        ]),
        EditorView.updateListener.of((u) => {
          if (u.docChanged) {
            update.current(u.state.sliceDoc())
            setHistory({ undo: undoDepth(u.state) > 0, redo: redoDepth(u.state) > 0 })
          }
          if (u.selectionSet || u.geometryChanged || u.docChanged) place(u.view)
          if (u.selectionSet) setAddress(null)
        }),
      ],
    })
  }
  // Keep the source selection and history across a look at Rich text.
  // A new rich edit or reset invalidates that history. Don't parse it in the background.
  function dropSource() {
    if (!view.current) return
    view.current.destroy()
    view.current = null
    setHistory({ undo: false, redo: false })
    setPosition(null)
    setAddress(null)
  }
  useLayoutEffect(() => {
    const parent = mount.current
    if (!rich && !view.current && parent)
      view.current = new EditorView({ parent, state: sourceState(current.current, parent) })
  }, [rich, revision])
  useLayoutEffect(
    () => () => {
      view.current?.destroy()
      view.current = null
    },
    [],
  )

  function close() {
    setAddress(null)
    view.current?.focus()
  }
  function command(
    name: string,
    action: (editor: EditorView) => unknown,
    icon: React.ReactNode,
    disabled = false,
    focus = true,
  ) {
    return (
      <Button
        variant="ghost"
        size="icon"
        aria-label={name}
        title={name}
        disabled={disabled}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          const e = view.current
          if (!e) return
          action(e)
          if (focus) e.focus()
        }}
      >
        {icon}
      </Button>
    )
  }
  const copy = (
    <CopyButton
      text={value}
      icon={Copy}
      label="Copy Markdown"
      success="Markdown copied"
      failure="Couldn’t copy Markdown"
    />
  )
  const markable = !!position && !!view.current && canMark(view.current.state)
  return (
    <div className="md-field">
      <div className="md-modes">
        <Button
          variant="ghost"
          aria-pressed={rich}
          onClick={() => {
            setAddress(null)
            showRich()
          }}
        >
          Rich text
        </Button>
        <Button variant="ghost" aria-pressed={!rich} onClick={() => setSource(true)}>
          Markdown
        </Button>
        <ChangeDot changed={changed} />
      </div>
      {!rich && (
        <div className="md-history">
          {copy}
          {command('Undo', undo, <Undo2 />, !historyReady.undo)}
          {command('Redo', redo, <Redo2 />, !historyReady.redo)}
        </div>
      )}
      {trial && (
        <RichText
          copy={copy}
          key={revision}
          trial={trial}
          active={rich}
          onEdit={(text) => {
            if (text !== current.current) dropSource()
            edit(text)
          }}
        />
      )}
      <div className="md-body" hidden={rich}>
        {unsupported && (
          <p className="md-warning" role="status">
            Use Markdown here. Rich text would change the source.
          </p>
        )}
        <div ref={mount} />
        {position && link === null && (
          <div className="md-bubble button-group" role="group" aria-label="Format selection" style={position}>
            {command('Bold', (e) => format(e, 'bold'), <Bold />, !markable)}
            {command('Italic', (e) => format(e, 'italic'), <Italic />, !markable)}
            {command('List', list, <List />)}
            {command('Link', openLink, <Link2 />, !view.current || !linkTarget(view.current.state), false)}
          </div>
        )}
        {link !== null && (
          <LinkEditor initial={link} close={close} apply={(href) => view.current && setLink(view.current, href)} />
        )}
      </div>
    </div>
  )
}
