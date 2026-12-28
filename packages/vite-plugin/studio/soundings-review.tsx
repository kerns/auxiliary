import { useState } from 'react'
import { createPortal } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { SlidersHorizontal, X } from 'lucide-react'
import { Button } from '../editor/Button'
import { Dialog } from '../editor/Dialog'
import { Segments } from '../editor/Segments'
import { FileReview, useExample } from './studies/Changes'
import study from './studies/changes.css?inline'
import trial from './soundings-review.css?inline'

const layouts = ['Unified', 'Patch'] as const
function Trial({ editor }: { editor: Document }) {
  const [open, show] = useState(true)
  const [settings, configure] = useState(false)
  const [layout, choose] = useState<(typeof layouts)[number]>('Unified')
  const { preset, count, controls, files } = useExample(10)
  const close = () => show(false)
  return (
    <>
      <Button variant="ghost" aria-haspopup="dialog" onClick={() => show(true)}>Sample diff</Button>
      {open && createPortal(
        <Dialog className="review-trial" title="Unsaved changes" width={880} cancel={close} dismissOutside>
          <div className="change-study change-review">
            <div className="review-heading">
              <h1 tabIndex={-1} data-dialog-focus>Unsaved changes</h1>
              <Button variant="ghost" aria-expanded={settings} onClick={() => configure(!settings)}>
                <SlidersHorizontal />Sample
              </Button>
              <Button variant="ghost" size="icon" aria-label="Close changes" onClick={close}>
                <X />
              </Button>
            </div>
            {settings && controls}
            <div className="trial-layout">
              <span>{files.length} {files.length === 1 ? 'file' : 'files'} · {count} {count === 1 ? 'change' : 'changes'}</span>
              <Segments label="Layout" options={layouts} value={layout} onChange={choose} roving />
            </div>
            <div className="trial-scroll" role="region" aria-label="Changes by file" tabIndex={0}
              key={preset + layout} data-layout={layout}>
              {files.map(file => <FileReview key={file.path} file={file} layout={layout} />)}
            </div>
          </div>
        </Dialog>,
        editor.body,
      )}
    </>
  )
}

// Only the test wrapper reaches into the same-origin editor. Use the real
// footer and dialog viewport without creating a draft or changing a form.
function attach(editor: Document) {
  const style = editor.createElement('style')
  style.textContent = study + trial
  editor.head.append(style)
  const mount = editor.createElement('div')
  const root = createRoot(mount)
  function place() {
    const footer = editor.querySelector('.shell:not([hidden]) .editor-actions > .actions')
    if (footer && mount.parentNode !== footer) footer.prepend(mount)
  }
  const observer = new MutationObserver(place)
  observer.observe(editor.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] })
  place()
  root.render(<Trial editor={editor} />)
}

const host = document.querySelector('iframe')
if (host) {
  host.onload = () => {
    const editor = host.contentDocument?.querySelector<HTMLIFrameElement>('iframe[data-aux-page]')?.contentDocument
    if (editor?.location.pathname === '/__auxiliary/ui/') attach(editor)
  }
  const mode = location.search === '?full' ? 'full' : 'panel'
  host.src = location.search === '?admin'
    ? '/admin?aux_collection=stories&aux_id=Evening+ferry'
    : '/journal/last-boat/?aux_editor=' + mode
}
