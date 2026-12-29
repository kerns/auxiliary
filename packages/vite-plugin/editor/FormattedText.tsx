import { LinkContext } from './LinkContext'
import { reserved, resolveReference } from '../src/inline-links'
import { useContext, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { EditorContent, useEditorState, type Editor } from '@tiptap/react'
import { BubbleMenu } from '@tiptap/react/menus'
import { Bold, Italic, Link2, List, ListOrdered, Link2Off } from 'lucide-react'
import { Button } from './Button'
import { LinkEditor } from './LinkEditor'

export function FormattedText({
  editor,
  active = true,
  lists = false,
}: {
  editor: Editor
  active?: boolean
  lists?: boolean
}) {
  const [link, setLink] = useState<string | null>(null)
  function editLink(e: Editor) {
    if ((e.state.selection.empty && !e.isActive('link')) || e.view.composing) return false
    setLink(e.getAttributes('link').href ?? '')
    return true
  }
  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive('bold'),
      italic: e.isActive('italic'),
      linked: e.isActive('link'),
      list: e.isActive('bulletList'),
      numbers: e.isActive('orderedList'),
      href: e.getAttributes('link').href as string | undefined,
      empty: e.state.selection.empty,
    }),
  })
  useEffect(() => {
    if (!active) setLink(null)
  }, [active])
  // A URL and the format buttons have different widths. Remeasure after React
  // has changed the menu so the new row stays inside the panel.
  const targets = useContext(LinkContext)
  const destination = state.empty ? state.href : undefined
  const label = destination && targets && reserved(destination)
    ? resolveReference(destination, targets)?.label ?? 'Unavailable destination'
    : destination
  useEffect(() => {
    if (active && editor.isInitialized && !editor.isDestroyed)
      editor.commands.setMeta('writing-menu', 'updatePosition')
  }, [active, editor, label])
  const restore = useRef(false)
  function close() {
    restore.current = true
    setLink(null)
  }
  useLayoutEffect(() => {
    if (link !== null || !restore.current) return
    restore.current = false
    if (active && !editor.isDestroyed) editor.view.focus()
  }, [active, editor, link])

  useEffect(() => {
    const clear = () => setLink(null)
    editor.on('selectionUpdate', clear)
    return () => {
      editor.off('selectionUpdate', clear)
    }
  }, [editor])
  return (
    <div
      hidden={!active}
      className="md-rich"
      onKeyDownCapture={(event) => {
        if (
          link === null &&
          (event.metaKey || event.ctrlKey) &&
          event.key.toLowerCase() === 'k' &&
          editLink(editor)
        ) {
          event.preventDefault()
          event.stopPropagation()
        }
      }}
    >
      {active && link !== null && (
        <LinkEditor
          initial={link}
          close={close}
          apply={(href) => {
            const chain = editor.chain().extendMarkRange('link')
            if (href) chain.setLink({ ...editor.getAttributes('link'), href }).run()
            else chain.unsetLink().run()
          }}
        />
      )}
      <EditorContent editor={editor} />
      {active && link === null && (
        <BubbleMenu
          editor={editor}
          pluginKey="writing-menu"
          className="md-bubble button-group"
          role="group"
          aria-label="Format selection"
          updateDelay={0}
          options={{ placement: 'top', offset: 8, shift: { padding: 8 }, flip: true }}
          shouldShow={({ editor, view, state, element }) =>
            (view.hasFocus() || element.contains(document.activeElement)) &&
            (!state.selection.empty || editor.isActive('link')) &&
            !view.composing
          }
          onMouseDown={(e) => e.preventDefault()}
        >
          {state.linked && state.empty ? (
            <span className="md-destination" title={label}>
              {label}
            </span>
          ) : (
            <>
              <Button
                size="icon"
                variant="ghost"
                aria-label="Bold"
                aria-pressed={state.bold}
                onClick={() => editor.chain().focus().toggleBold().run()}
              >
                <Bold />
              </Button>
              <Button
                size="icon"
                variant="ghost"
                aria-label="Italic"
                aria-pressed={state.italic}
                onClick={() => editor.chain().focus().toggleItalic().run()}
              >
                <Italic />
              </Button>
              {lists && (
                <>
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label="Bulleted list"
                    aria-pressed={state.list}
                    onClick={() => editor.chain().focus().toggleBulletList().run()}
                  >
                    <List />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label="Numbered list"
                    aria-pressed={state.numbers}
                    onClick={() => editor.chain().focus().toggleOrderedList().run()}
                  >
                    <ListOrdered />
                  </Button>
                </>
              )}
            </>
          )}
          <Button
            size="icon"
            variant="ghost"
            aria-label={state.linked ? 'Change link' : 'Link'}
            onClick={() => editLink(editor)}
          >
            <Link2 />
          </Button>
          {state.linked && state.empty && (
            <Button
              size="icon"
              variant="ghost"
              aria-label="Remove link" title="Remove link"
              onClick={() => editor.chain().focus().extendMarkRange('link').unsetLink().run()}
            >
              <Link2Off />
            </Button>
          )}
        </BubbleMenu>
      )}
    </div>
  )
}
