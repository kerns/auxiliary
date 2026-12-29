import { useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Plus, X } from 'lucide-react'
import { Button } from './Button'
import { recordContext } from './agentContext'
import { CopyScope, ContextButton, ScopedContext } from './ContextButton'
import { Picker } from './PickField'
import { AdminSection } from './FieldLayout'
import type { PickItem } from '../src/picks'
import { ChangeDot } from './ChangeDot'
import { Sortable } from './Sortable'
import { useSession } from './session'
import { InlinePicker, uploadedEntry } from './PickerSession'
import { draftRoutes } from './recovery'
import type { LocatedPage } from '../src/protocol'
import { readBuffer } from './placementBuffer'
import './record-order.css'

type Entry = PickItem & { editPage: string }
type Props = {
  label: string
  name: string
  items: PickItem[]
  orderField: string | undefined
  from: string
  entryPages: LocatedPage[] | undefined
  saved: string[]
  curated: boolean
  manual: boolean
  disabled: boolean
  changed: boolean
  onChange: (ids: string[]) => void
  onBusy: (busy: boolean) => void
  render: (session: ReturnType<typeof useSession>) => ReactNode
}

// No second shell or form. Open the same revision and recovery copy as the entry's own page.
function EntryFields({ entry, report, render }: {
  entry: Entry
  report: (dirty: boolean, busy: boolean) => void
  render: Props['render']
}) {
  const session = useSession(entry.editPage)
  useLayoutEffect(() => {
    if (session.ready) report(!!session.draft, session.stayOnPage)
  }, [session.ready, session.draft, session.stayOnPage])
  return render(session)
}

export default function RecordOrder({ label, name, items, entryPages, orderField, from, saved, curated, manual, disabled, changed, onChange, onBusy, render }: Props) {
  const parent = useContext(CopyScope)
  const pages = new Map(entryPages?.map(page => [page.route, page]))
  const [choosing, choose] = useState(false)
  const addButton = useRef<HTMLButtonElement>(null)
  const picker = 'auxiliary:picker:list:' + JSON.stringify([parent?.file, name])
  const [open, expand] = useState<Entry | undefined>(() => {
    const id = uploadedEntry(picker)
    if (!id) return
    const row = items.find(item => item.editPage && pages.get(item.editPage)?.id === id)
    if (row?.editPage && (!curated || saved.includes(row.id))) return { ...row, editPage: row.editPage }
    return undefined
  })
  const [dirty, mark] = useState(new Set<string>())
  const [busy, block] = useState(false)
  const focus = useRef<string | null | undefined>(undefined)
  const root = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (focus.current === undefined) return
    const row = focus.current && root.current?.querySelector<HTMLButtonElement>('[data-entry="' + CSS.escape(focus.current) + '"]')
    if (row && !row.disabled) row.focus({ preventScroll: true })
    else addButton.current?.focus()
    focus.current = undefined
  }, [open, saved, choosing])
  useLayoutEffect(() => {
    if (!busy) return
    onBusy(true)
    return () => onBusy(false)
  }, [busy, onBusy])

  // Inspect closed rows without claiming their drafts. The open session owns its live dot.
  useEffect(() => {
    if (!entryPages) return
    let generation = 0
    async function refresh(pages: LocatedPage[]) {
      const current = ++generation
      const drafts = await draftRoutes(pages, false)
      if (generation !== current) return
      const pending = new Set(drafts.map(draft => draft.route))
      for (const page of pages) if (readBuffer(page.id)) pending.add(page.route)
      mark(previous => open && previous.has(open.editPage) ? new Set(pending).add(open.editPage) : pending)
    }
    const closed = entryPages.filter(page => page.route !== open?.editPage)
    const update = () => void refresh(closed)
    update()
    window.addEventListener('storage', update)
    window.addEventListener('focus', update)
    window.addEventListener('auxiliary:placement', update)
    return () => {
      generation++
      window.removeEventListener('storage', update)
      window.removeEventListener('focus', update)
      window.removeEventListener('auxiliary:placement', update)
    }
  }, [entryPages, open])

  const byId = new Map(items.map(item => [item.id, item]))
  const ids = [...byId.keys()]
  const known = saved.filter(id => byId.has(id))
  const placed = new Set(known)
  const repeated = curated ? new Set(saved).size !== saved.length : placed.size !== known.length
  const sequence = curated
    ? manual ? [...placed] : ids.filter(id => placed.has(id))
    : manual ? [...placed, ...ids.filter(id => !placed.has(id))] : ids
  const editable = curated && !open && !busy && !disabled && !repeated
  const available = editable ? items.filter(item => !placed.has(item.id)) : []
  const canAdd = available.length > 0
  useEffect(() => {
    if (!canAdd) choose(false)
  }, [canAdd])
  function remove(id: string) {
    const index = sequence.indexOf(id)
    focus.current = sequence[index + 1] ?? sequence[index - 1] ?? null
    onChange(saved.filter(other => other !== id))
  }
  // Keep the open editor alive if an external change moves this story to another list.
  const removed = open && !sequence.includes(open.id)
  if (removed) {
    if (!byId.has(open.id)) byId.set(open.id, open)
    sequence.push(open.id)
  }
  const title = (id: string) => byId.get(id)?.label ?? id
  function move(next: string[]) {
    // Preserve references outside the current view, including retired items.
    let index = 0
    const order = saved.map(id => byId.has(id) ? (next[index++] ?? id) : id)
    onChange([...order, ...next.slice(index)])
  }
  function row(id: string, grip?: ReactNode) {
    const item = byId.get(id)
    if (!item) return null
    const active = open?.id === id
    const page = item.editPage && pages.get(item.editPage)
    const changed = !!item.editPage && dirty.has(item.editPage)
    const listing = { file: parent?.file, field: name, from, id }
    return (
      <AdminSection
        entry={item}
        label={title(id)}
        marker={<ChangeDot changed={changed} />}
        tools={
          <span className="entry-tools button-group">
            {!open && grip}
            {editable && (
              <Button size="icon" variant="ghost" aria-label={'Remove ' + title(id) + ' from ' + label}
                onClick={() => remove(id)}>
                <X />
              </Button>
            )}
            {page ? (
              <ContextButton subject={title(id)} context={{ ...recordContext(page.file, page.fields, page.entry, changed), listing }} />
            ) : (
              <ScopedContext subject={title(id)} context={{ listing }} />
            )}
          </span>
        }
        open={active}
        disabled={busy || (!active && !item.editPage)}
        onOpenChange={next => {
          focus.current = id
          expand(next && item.editPage ? { ...item, editPage: item.editPage } : undefined)
        }}
      >
        {active && removed && <small>This entry is no longer in this list</small>}
        {active && open && (
          <EntryFields key={open.editPage} entry={open} render={session => <InlinePicker.Provider value={picker}>{render(session)}</InlinePicker.Provider>}
            report={(edited, unsafe) => {
              block(unsafe)
              mark(previous => {
                if (previous.has(open.editPage) === edited) return previous
                const next = new Set(previous)
                if (edited) next.add(open.editPage)
                else next.delete(open.editPage)
                return next
              })
            }} />
        )}
      </AdminSection>
    )
  }
  return (
    <div className="record-order" data-aux-field={name} ref={root} role="group" aria-label={label}>
      <div className="order-heading">
        <span className="field-label">{label} <ChangeDot changed={changed} /></span>
        <ScopedContext subject={label} context={{ fields: orderField ? [name, orderField] : [name], from, curated, manual }} />
      </div>
      {repeated && <p role="alert">Check duplicate IDs in this list before editing</p>}
      {!sequence.length ? <small className="list-empty">No entries</small> : manual && !disabled && !repeated ? (
        <Sortable items={sequence} name={title} onChange={move}>{row}</Sortable>
      ) : (
        <ul className="sortable">
          {sequence.map(id => <li key={id}>{row(id)}</li>)}
        </ul>
      )}
      {editable && !canAdd && items.length > 0 ? (
        <small role="status">All available entries are already in this list.</small>
      ) : curated && items.length > 0 && (
        <Button ref={addButton} className="pick-add" variant="outline" disabled={!canAdd}
          onClick={() => choose(true)}>
          <Plus data-icon="inline-start" /> Add
        </Button>
      )}
      {choosing && canAdd && (
        <Picker label={label} items={available} multiple current={undefined}
          close={() => {
            focus.current = null
            choose(false)
          }}
          done={ids => {
            choose(false)
            focus.current = ids.length === available.length ? ids[0] ?? null : null
            onChange([...saved, ...ids])
          }} />
      )}
    </div>
  )
}
