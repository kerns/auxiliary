import { useState, Suspense, type ReactNode } from 'react'
import { ChevronDown, Info, X } from 'lucide-react'
import { ScopedContext } from './ContextButton'
import { ChangeDot } from './ChangeDot'
import { Dialog } from './Dialog'
import { Button } from './Button'
import { Segments } from './Segments'
import { SaveButton } from './SaveButton'
import { StatusNote } from './StatusNote'
import { EntryNotice } from './Shell'

const layouts = ['Unified', 'Patch'] as const

export function ReviewChanges({
  path, fields, queue, onClose, saveEntry, saving, disabled, error, discard, children,
}: {
  path: string
  fields: string[]
  queue: boolean
  onClose: () => void
  saveEntry?: (() => void) | undefined
  saving: boolean
  disabled: boolean
  error: string
  discard: ReactNode
  children: (patch: boolean) => ReactNode
}) {
  const [open, show] = useState(queue)
  const [expanded, expand] = useState(true)
  const [layout, choose] = useState<(typeof layouts)[number]>('Unified')
  const count = fields.length
  const start = path.lastIndexOf('/') + 1
  const close = () => {
    if (saving) return
    show(false)
    onClose()
  }
  return (
    <>
      <EntryNotice>
        <Button variant="ghost" className="touch-target" aria-haspopup="dialog"
          aria-label="Review unsaved changes" title="Review unsaved changes"
          disabled={saving && !open} onClick={() => show(true)}>
          <ChangeDot changed />
          Unsaved
        </Button>
      </EntryNotice>
      <Button variant="ghost" className="review-button" aria-haspopup="dialog"
        aria-label="View changes" title="View changes" disabled={saving && !open}
        onClick={() => show(true)}>
        <Info data-icon="inline-start" />
        <span>Unsaved</span>
        <ChangeDot changed />
      </Button>
      {open && (
        <Dialog className="changes-dialog change-review" width={880} title="Unsaved changes"
          cancel={close} dismissOutside>
          <div className="changes-title">
            <strong tabIndex={-1} data-dialog-focus>Unsaved changes</strong>
            <Segments label="Layout" options={layouts} value={layout} onChange={choose} roving />
            <Button size="icon" variant="ghost" aria-label="Close changes" disabled={saving} onClick={close}>
              <X />
            </Button>
          </div>
          <div className="file-heading button-group">
            <Button className="file-bar" variant="ghost" aria-expanded={expanded}
              title={path} onClick={() => expand(!expanded)}>
              <ChevronDown aria-hidden="true" />
              <span className="file-path"><span>{path.slice(0, start)}</span>{path.slice(start)}</span>
              <ChangeDot changed />
              <span className="file-count">{count} {count === 1 ? 'field' : 'fields'}</span>
            </Button>
            <ScopedContext subject={path.slice(start)} context={{ fields }} />
          </div>
          <Suspense fallback={<p role="status">Comparing…</p>}>
            {expanded && (
              <div className="review-scroll" role="region" aria-label="Changed fields" tabIndex={0} key={layout}>
                {layout === 'Patch' && <small>Line numbers start at 1 in each field</small>}
                <div className="review-fields">{children(layout === 'Patch')}</div>
              </div>
            )}
            <div className="review-save button-group">
              {discard}
              {error && <StatusNote>{error}</StatusNote>}
              <SaveButton saveEntry={saveEntry} saving={saving} saved={false} disabled={disabled}
                action={queue ? 'Save and continue' : 'Save'} />
            </div>
          </Suspense>
        </Dialog>
      )}
    </>
  )
}
