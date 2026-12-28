// Temporary editor harness. Neither the plugin nor the site imports this module.
import React from 'react'
import { createRoot } from 'react-dom/client'
import { defineSchema, EditorProvider, PortableTextEditable, useEditor } from '@portabletext/editor'
import { EventListenerPlugin } from '@portabletext/editor/plugins'
import { Editor, Mark } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'

function Read() {
  const editor = useEditor()
  window.read = () => editor.getSnapshot().context.value
  return null
}

window.mount = (source, mode) => {
  const element = document.querySelector('main')
  window.invalid = false
  if (Array.isArray(source)) {
    const schemaDefinition = defineSchema({
      styles: [{ name: 'normal' }],
      decorators: [{ name: 'strong' }],
      annotations: mode === 'declared' ? [{ name: 'link' }, { name: 'harbor' }] : [{ name: 'link' }],
    })
    createRoot(element).render(
      <EditorProvider initialConfig={{ schemaDefinition, initialValue: source }}>
        <Read />
        <EventListenerPlugin
          on={(event) => {
            if (event.type === 'invalid value') window.invalid = true
            if (event.type === 'ready') window.ready = true
          }}
        />
        <PortableTextEditable />
      </EditorProvider>,
    )
    return
  }
  const harbor = Mark.create({
    name: 'harbor',
    addAttributes: () => ({
      id: { default: null },
      ...(mode === 'complete' ? { extra: { default: null } } : {}),
    }),
    renderHTML: () => ['span', {}, 0],
  })
  const editor = new Editor({
    element,
    extensions: [
      StarterKit.configure({ link: { autolink: false, openOnClick: false } }),
      ...(['complete', 'declared'].includes(mode) ? [harbor] : []),
    ],
    content: source,
    enableContentCheck: mode !== 'missing',
    onContentError: () => {
      window.invalid = true
    },
  })
  window.read = () => editor.getJSON()
  window.ready = true
}
