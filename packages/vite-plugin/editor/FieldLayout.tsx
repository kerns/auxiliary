import { lazy, Suspense, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { Collapsible } from '@base-ui/react/collapsible'
import { ChevronDown, ChevronRight } from 'lucide-react'
import type { EditorGroup, ResolvedField, Values } from '../src/fields'
import type { AgentContext } from './agentContext'
import { ScopedContext } from './ContextButton'
import { Button } from './Button'
import { ChangeDot } from './ChangeDot'
import type { PickItem } from '../src/picks'
import { PreviewTheme } from './useSiteTheme'
import { ColorMode } from './NativePicker'
import { ContrastIcon } from './ContrastIcon'
import { returnPoint, useEditorLocation } from './location'
import type { useSession } from './session'
import './field-layout.css'

type Props = {
  session: ReturnType<typeof useSession>
  controls: ReadonlyMap<string, ReactNode>
}

export function Section({
  label,
  heading,
  changed = false,
  required = false,
  reveal,
  summary,
  context,
  collapsible = true,
  expanded = true,
  lazy = false,
  children,
}: {
  label: string
  heading?: ReactNode
  changed?: boolean
  required?: boolean
  reveal?: URL | undefined
  summary?: string | undefined
  context?: AgentContext
  collapsible?: boolean | undefined
  expanded?: boolean
  lazy?: boolean
  children: ReactNode
}) {
  const [open, setOpen] = useState(expanded || !!reveal)
  // Reveal a linked field before it takes focus. Only a problem keeps the section open.
  const [previous, setPrevious] = useState(reveal)
  if (previous !== reveal) {
    setPrevious(reveal)
    if (reveal) setOpen(true)
  }
  if (required && !open) setOpen(true)
  const marker = changed && (
    <>
      <ChangeDot changed />
      <span className="sr-only">Unsaved changes</span>
    </>
  )
  const copy = context && <ScopedContext subject={label} context={context} />
  if (!collapsible) return (
    <section data-slot="field">
      <div className="field-caption">
        <span role="heading" aria-level={2}>{label}{marker}</span>
        {copy}
      </div>
      <div className="layout-grid">{children}</div>
    </section>
  )
  if (summary !== undefined) return (
    <AdminSection label={label} summary={summary} marker={marker} open={open} onOpenChange={setOpen}
      disabled={required} keepMounted={!lazy} tools={copy}>
      {children}
    </AdminSection>
  )
  return (
    <Collapsible.Root className="field-section" open={open} onOpenChange={setOpen}>
      <header className="section-bar">
        <Collapsible.Trigger className="field-heading" disabled={required}>
          {heading ?? label}
          {marker}
          {!required && <ChevronDown size={16} aria-hidden="true" />}
        </Collapsible.Trigger>
        {copy}
      </header>
      <Collapsible.Panel keepMounted={!lazy} className="field-panel">
        <div className="layout-grid">{children}</div>
      </Collapsible.Panel>
    </Collapsible.Root>
  )
}

// Keep tools beside the disclosure button so dragging never toggles the row.
export function AdminSection({
  label, marker, summary, open, onOpenChange, disabled, keepMounted = false, entry, tools, children,
}: {
  label: string
  marker?: ReactNode
  summary?: string
  open: boolean
  onOpenChange: (open: boolean) => void
  disabled: boolean
  keepMounted?: boolean
  entry?: PickItem
  tools?: ReactNode
  children: ReactNode
}) {
  const theme = useContext(PreviewTheme) ?? 'light'
  const poster = entry?.alternate?.theme === theme ? entry.alternate.thumbnail : entry?.poster
  const panel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const element = panel.current
    if (!open || !element) return
    // Wait until the panel has its final height. The main scroll area reserves
    // space for the sticky heading and Save bar through scroll-padding.
    const observer = new ResizeObserver(() => {
      if (!element.clientHeight || element.clientHeight < element.scrollHeight) return
      observer.disconnect()
      element.scrollIntoView({
        block: 'nearest',
        behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
      })
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [open])
  return (
    <Collapsible.Root className="settings-group" open={open} onOpenChange={onOpenChange}>
      <header>
        <Collapsible.Trigger
          render={<Button className="admin-row" variant="ghost" />}
          data-entry={entry?.id}
          aria-label={entry ? (open ? 'Collapse ' : 'Edit ') + label : undefined}
          disabled={disabled}
        >
          <span className="admin-label">
            {poster && <img src={poster} alt="" draggable={false} loading="lazy" />}
            <span className="admin-title">{label}</span>
            {marker}
          </span>
          <small aria-hidden="true">{summary}</small>
          <ChevronRight aria-hidden="true" />
        </Collapsible.Trigger>
        {tools}
      </header>
      <Collapsible.Panel ref={panel} keepMounted={keepMounted} className="field-panel">
        <div className="layout-grid">{children}</div>
      </Collapsible.Panel>
    </Collapsible.Root>
  )
}

// Only the label combines changes. Saving and validation still use each key.
export function InputChangeDot({ changed }: { changed: boolean }) {
  const mode = useContext(ColorMode)
  return <ChangeDot changed={changed || mode?.changed} />
}

// Keep each field mounted, including its draft, validation and focus target.
function ColorPair({ session, controls, light, dark }: Props & { light: string; dark: string }) {
  const { focus, admin } = useEditorLocation()
  const origin = !admin && returnPoint()
  const theme = useContext(PreviewTheme)
  const field = origin && origin.href === window.parent.location.href ? origin.field : focus
  const target = field === light || field === dark ? field : undefined
  const restoreFocus = useRef(false)
  // Pin a focused input so a theme change cannot hide work in progress.
  const pair = useRef<HTMLDivElement>(null)
  const [choice, choose] = useState<{ target: typeof target; key: string; theme: typeof theme }>()
  const editing = document.hasFocus() && pair.current?.contains(document.activeElement)
  if (choice && (!theme || choice.target !== target || (choice.theme !== theme && !editing))) choose(undefined)
  const active = choice?.key ?? target ?? (theme === 'dark' ? dark : light)
  const { disk, values } = session
  if (!disk) return null
  const both = [light, dark].some(key =>
    session.locked(key) || session.stranded(key) || session.invalid(key) ||
    session.unavailable?.key === key || /[\r\n]/.test(String(values[key])))
  const other = active === dark ? light : dark
  const changed = values[other] !== disk.values[other]
  const next = active === dark ? 'light' : 'dark'
  const action = 'Edit ' + next + ' color' + (changed ? ' (unsaved changes)' : '') + (active === dark ? ' · Showing dark' : ' · Showing light')
  const toggle = (
    <Button size="icon" variant="ghost" title={action} aria-label={action}
      ref={button => {
        if (button && restoreFocus.current) {
          restoreFocus.current = false
          button.focus({ preventScroll: true })
        }
      }}
      onClick={event => {
        restoreFocus.current = event.detail === 0
        choose({ target, key: other, theme })
      }}>
      <ContrastIcon next={next} />
    </Button>
  )
  return (
    <div ref={pair} className="color-pair">
      {[light, dark].map(key => (
        <div key={key} hidden={!both && key === other} onFocus={() => choose({ target, key, theme })}>
          <ColorMode.Provider value={both || key === other ? null : { changed, toggle }}>
            {controls.get(key)}
          </ColorMode.Provider>
        </div>
      ))}
    </div>
  )
}

const CardPreview = lazy(async () => ({ default: (await import('./ImageField')).CardPreview }))

// Keep field order and the original controls. Visibility never changes what Save submits.
export function FieldLayout({ session, controls }: Props) {
  const { admin, record, focus, placement, tab, url } = useEditorLocation()
  const { disk, values, unavailable, mixed, multiline } = session
  if (!disk) return null
  const settings = admin && record && disk.fields.every((field) => field.group)
  const rows: [ResolvedField, ...ResolvedField[]][] = []
  for (const field of disk.fields) {
    const row = rows.at(-1)
    // Each flat pair gets its own container so a picker only stacks its partner.
    // Color variants render together. Explicit sections keep their own grid.
    if (!field.group && (controls.get(field.key) == null || row?.at(-1)?.dark === field.key)) continue
    const sameRun = row && row[0].width === field.width && (field.width !== 'half' || row.length < 2)
    if (row && row[0].group?.index === field.group?.index && (field.group || sameRun)) row.push(field)
    else rows.push([field])
  }
  return rows.map((row) => {
    const { group, key } = row[0]
    const children = row
      .filter(({ key }, i) => controls.get(key) != null && row[i - 1]?.dark !== key)
      .map(({ key, width, dark }) => (
        <div key={key} data-width={disk.newline && key === 'body' ? 'full' : (width ?? 'full')}>
          {dark ? <ColorPair session={session} controls={controls} light={key} dark={dark} /> : controls.get(key)}
        </div>
      ))
    if (!group && !children.length) return null
    if (!group)
      return (
        <div key={'fields-' + key} className="layout-grid">
          {children}
        </div>
      )
    const { card } = group
    const asset = card && disk.images?.assets.find((a) => a.id === values[card.image])
    const label = asset && disk.images?.defaults[asset.key + 'Title']
    const summary = asset ? (typeof label === 'string' && label.trim()) || asset.id : values[key]
    return (
      <Section
        key={group.index}
        label={group.label}
        collapsible={group.collapsible}
        context={{
          group: group.label,
          ...(group.contextFiles && { contextFiles: group.contextFiles }),
          fields: row.map(({ key }) => key),
          ...(disk.newline && row.some(({ key }) => key === 'body') && { format: 'Markdown' }),
        }}
        summary={settings ? (typeof summary === 'string' ? summary : '') : undefined}
        expanded={!settings && !group.preview}
        lazy={!!group.preview}
        changed={row.some(({ key }) => values[key] !== disk.values[key])}
        reveal={row.some(({ key }) => key === focus ||
          (key === disk.images?.collection && key === placement?.focus)) ? url : undefined}
        required={row.some(({ key }) => {
          const prose = key === 'body' && !!disk.newline
          return (
            key === unavailable?.key ||
            multiline(key) ||
            !!session.invalid(key) ||
            session.stranded(key) ||
            (prose && mixed)
          )
        })}
      >
        {group.preview && <GroupPreview preview={group.preview} values={values} />}
        {card ? (
          <div className="card-layout">
            <div className="layout-grid">{children}</div>
            {asset && disk.images && (focus !== card.image || tab === 'edit') && (
              <Suspense fallback={null}>
                <CardPreview session={session} view={disk.images} asset={asset} card={card} />
              </Suspense>
            )}
          </div>
        ) : (
          children
        )}
      </Section>
    )
  })
}

// A host preview is a read. It never writes to the edit session or sends an entire record.
function GroupPreview({ preview, values }: { preview: NonNullable<EditorGroup['preview']>; values: Values }) {
  const body = JSON.stringify(Object.fromEntries(preview.fields.map(key => [key, values[key]])))
  const [image, setImage] = useState<string>()
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    let url: string | undefined
    setImage(undefined)
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(preview.path, {
          method: 'POST', mode: 'same-origin', redirect: 'error', signal, body,
          headers: { 'Content-Type': 'application/json', 'X-Auxiliary': 'editor' },
        })
        if (!response.ok || response.headers.get('Content-Type') !== 'image/png') throw Error()
        const blob = await response.blob()
        if (signal.aborted) return
        url = URL.createObjectURL(blob)
        setImage(url)
      } catch {
        if (!signal.aborted) setImage('')
      }
    }, 200)
    return () => {
      clearTimeout(timer)
      controller.abort()
      if (url) URL.revokeObjectURL(url)
    }
  }, [body, preview.path])
  return image
    ? <img className="group-preview" alt="Preview" src={image} onError={() => setImage('')} />
    : <div className="group-preview" role="status">{image === '' ? 'Preview unavailable' : 'Updating preview…'}</div>
}
