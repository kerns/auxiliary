import { Collapsible } from '@base-ui/react/collapsible'
import { Field } from '@base-ui/react/field'
import { ChevronDown, ChevronLeft, ChevronRight, Crop, X } from 'lucide-react'
import '../../editor/button-pair.css'
import '../../editor/field-layout.css'
import { Segments } from '../../editor/Segments'
import { Button } from '../../editor/Button'
import { Choice } from '../../editor/Options'
import { FieldInput } from '../FieldInput'
import { Art, type Picture } from '../Pictures'
import type { MediaView } from './mediaLocation'
import { useLayoutEffect, useRef, useState } from 'react'
import { Framed, FrameEditor, fitFrame, type Framing } from './Framing'

// A placement points at a picture by its position in the append-only catalog.
// Folders are a separate map, so moving a picture can't touch its placements.
export type Placement = {
  id: string
  asset: number
  page: string
  spot: string
  shape: 'Wide' | 'Square'
  framing?: Framing | undefined
  caption: string
  alt: string
}
export const count = (n: number, one: string) => n + ' ' + one + (n === 1 ? '' : 's')

/** The level before this one, by name. Titles after it can be cut short. */
export function Back({ to, onClick }: { to: string; onClick: () => void }) {
  return (
    <Button variant="ghost" className="back touch-target" aria-label={'Back to ' + to} onClick={onClick}>
      <ChevronLeft data-icon="inline-start" />
      <span>{to}</span>
    </Button>
  )
}

type UseProps = {
  picture: Picture
  view: MediaView
  onView: (next: Pick<MediaView, 'use' | 'crop'>) => void
  onReplace: (id: string) => void
  onWords: (id: string, change: Partial<Pick<Placement, 'caption' | 'alt'>>) => void
  onFrame: (id: string, value: Framing) => void
}

const tabs = ['Metadata', 'Edit'] as const
function PictureUse({
  item,
  picture,
  view,
  onView,
  onReplace,
  onWords,
  onFrame,
}: UseProps & { item: Placement }) {
  const open = view.use === item.id
  // Keep the draft and last tab while folded. Mount the cropper only on first use.
  const [draftTab, setDraftTab] = useState<(typeof tabs)[number]>()
  const tab = open ? (view.crop ? tabs[1] : tabs[0]) : (draftTab ?? tabs[0])
  const editing = !!draftTab || tab === 'Edit'
  const trigger = useRef<HTMLButtonElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const where = item.spot + ' in ' + item.page
  const framing = item.framing ?? { crop: fitFrame(picture, item.shape === 'Wide' ? 2.5 : 1) }

  function show(next: (typeof tabs)[number]) {
    onView({ use: item.id, crop: next === 'Edit' })
  }
  function finish() {
    trigger.current?.focus({ preventScroll: true })
    onView({})
    setDraftTab(undefined)
  }
  function reveal() {
    if (open) body.current?.scrollIntoView({ block: 'nearest' })
  }
  useLayoutEffect(() => {
    if (!open) return
    if (editing) setDraftTab(tab)
    const frame = requestAnimationFrame(reveal)
    return () => cancelAnimationFrame(frame)
  }, [open, tab, editing])

  return (
    <Collapsible.Root
      className="field-section"
      open={open}
      onOpenChange={(next) => {
        if (next) show(tab)
        else onView({})
      }}
    >
      <div className="use">
        <button
          type="button"
          className="thumb"
          aria-label={'Edit crop for ' + where}
          onClick={() => show('Edit')}
        >
          <Framed picture={picture} crop={framing.crop} />
        </button>
        <Collapsible.Trigger ref={trigger} className="field-heading">
          <span className="where">
            <b>{item.spot}</b>
            <small>{item.page}</small>
          </span>
          <ChevronDown size={16} aria-hidden="true" />
        </Collapsible.Trigger>
        <Button
          variant="outline"
          className="touch-target"
          data-replace={item.id}
          aria-label={'Replace ' + where}
          onClick={() => onReplace(item.id)}
        >
          Replace
        </Button>
      </div>
      <Collapsible.Panel
        keepMounted={editing}
        className="field-panel"
        onTransitionEnd={(event) => {
          if (event.target === event.currentTarget && event.propertyName === 'height') reveal()
        }}
      >
        <div className="use-body" ref={body}>
          <Segments label={'Edit ' + where} options={tabs} value={tab} onChange={show} />
          {tab === 'Metadata' &&
            (['caption', 'alt'] as const).map((key) => (
              <Field.Root key={key} data-slot="field">
                <Field.Label>{key === 'alt' ? 'Alt text' : 'Caption'}</Field.Label>
                <FieldInput
                  label={key === 'alt' ? 'alt text' : 'caption'}
                  value={item[key]}
                  onChange={(value) => onWords(item.id, { [key]: value })}
                />
              </Field.Root>
            ))}
          {editing && (
            <div hidden={tab !== 'Edit'}>
              <FrameEditor
                picture={picture}
                initial={framing}
                onSave={(value) => {
                  onFrame(item.id, value)
                  finish()
                }}
                onCancel={finish}
              />
            </div>
          )}
        </div>
      </Collapsible.Panel>
    </Collapsible.Root>
  )
}

export function MediaDetail({
  picture,
  home,
  neighbors,
  onStep,
  folders,
  used,
  view,
  onView,
  framing,
  onDefault,
  active,
  back,
  onClose,
  onMove,
  onReplace,
  onWords,
  onFrame,
}: UseProps & {
  framing?: Framing | undefined
  onDefault: (value: Framing) => void
  home: string
  neighbors?: { previous: number | undefined; next: number | undefined } | undefined
  onStep: (to: number, direction: 'previous' | 'next') => void
  folders: string[]
  used: Placement[]
  /** The use being replaced or just replaced. */
  active?: string | undefined
  /** Where Back goes. Without it, this sits beside the list and closes. */
  back?: string | undefined
  onClose: () => void
  onMove: (folder: string) => void
}) {
  const cropping = view.crop && !view.use
  const cropButton = useRef<HTMLButtonElement>(null)
  function finish() {
    onView({})
    requestAnimationFrame(() => cropButton.current?.focus({ preventScroll: true }))
  }
  return (
    <section className="detail" aria-label="Picture details">
      <div className="bar" data-centered={back !== undefined || undefined}>
        {back !== undefined && <Back to={back} onClick={onClose} />}
        <h2 tabIndex={-1} title={picture.title}>
          {picture.title}
        </h2>
        {back === undefined && (
          <Button variant="ghost" size="icon" aria-label="Close details" onClick={onClose}>
            <X />
          </Button>
        )}
      </div>
      {cropping && (
        <FrameEditor
          picture={picture}
          initial={framing ?? {}}
          onSave={(value) => {
            onDefault(value)
            finish()
          }}
          onCancel={finish}
        />
      )}
      <div hidden={cropping} className="frame">
        {framing?.crop ? <Framed picture={picture} crop={framing.crop} /> : <Art picture={picture} />}
        <Button ref={cropButton} className="crop-default touch-target" onClick={() => onView({ crop: true })}>
          <Crop data-icon="inline-start" />
          {used.length ? 'Default crop' : 'Edit'}
        </Button>
        {neighbors && (
          <div className="button-pair" role="group" aria-label="Other pictures">
            {(['previous', 'next'] as const).map((direction) => {
              const to = neighbors[direction]
              const previous = direction === 'previous'
              return (
                <Button
                  key={direction}
                  size="icon"
                  variant="ghost"
                  aria-label={previous ? 'Previous picture' : 'Next picture'}
                  data-step={direction}
                  disabled={to === undefined}
                  onClick={() => {
                    if (to !== undefined) onStep(to, direction)
                  }}
                >
                  {previous ? <ChevronLeft /> : <ChevronRight />}
                </Button>
              )
            })}
          </div>
        )}
      </div>
      {!cropping && <Choice label="Folder" options={folders} value={home} onChange={onMove} />}
      {used.length > 0 && (
        <div className="part" hidden={cropping}>
          <h3>Used in {count(used.length, 'place')}</h3>
          <ul className="uses">
            {used.map((item) => (
              <li key={item.id} data-active={item.id === active || undefined}>
                <PictureUse
                  item={item}
                  picture={picture}
                  view={view}
                  onView={onView}
                  onWords={onWords}
                  onReplace={onReplace}
                  onFrame={onFrame}
                />
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}
