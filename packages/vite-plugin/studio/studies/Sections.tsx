import { element } from '../element'
import { EditAction } from '../../editor/EditAction'
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Field } from '@base-ui/react/field'
import { ChevronDown, ChevronUp, RotateCcw } from 'lucide-react'
import { Button } from '../../editor/Button'
import { ChangeDot } from '../../editor/ChangeDot'
import { ContextButton } from '../../editor/ContextButton'
import { FocusTextArea } from '../../editor/FocusField'
import { Input } from '../../editor/Input'
import { Choice, Toggle } from '../../editor/Options'
import { Shell } from '../../editor/Shell'
import { Print, prints } from '../Print'
import { Sortable } from '../../editor/Sortable'
import { useSectionScroll } from '../useSectionScroll'
import '../../editor/style.css'
import '../grid.css'
import './sections.css'

const seeds: [string, string, string][] = [
  ['Opening', 'The long way north', 'Three islands, two boats and a week on foot.'],
  ['Photograph', 'First light', 'A cold morning at the harbor.'],
  [
    'Text',
    'Beyond the breakwater',
    'We crossed before the first bus, following the white posts past the last house. At the top of the hill the town fell away and we could see the whole bay.',
  ],
  ['Photograph', 'Low tide', 'Red cliffs on the eastern shore.'],
  [
    'Text',
    'The long crossing',
    'For two hours there was nothing but water. Then the lighthouse came into view, and behind it, the roofs of the village.',
  ],
  ['Photograph', 'Last boat', 'The evening ferry, seen from the pier.'],
  ['Closing', 'Field notes', 'September · North Atlantic'],
]
function sample(id: string, kind: string, title: string, body: string, image: number) {
  return { id, kind, title, body, image, visible: true, center: false, layout: 'Column' }
}
const page = seeds.map(([kind, title, body], i) =>
  sample('part-' + i, kind, title, body, [0, 4, 0, 5, 0, 2, 0][i] ?? 0),
)
const collection = prints.map((print, i) => sample('print-' + i, 'Print', print.title, print.group, i))
const records = Object.fromEntries([...page, ...collection].map((item) => [item.id, item]))
const initial = { Page: page.map((item) => item.id), Collection: collection.map((item) => item.id) }
type Group = keyof typeof initial
type Item = ReturnType<typeof sample>
const picture = (item: Item) => item.kind === 'Photograph' || item.kind === 'Print'
const context = (group: Group, id?: string) =>
  ({ source: 'Auxiliary Studio', sketch: 'Sections', group, item: id, mode: 'In memory' })

function Form({ item, base, update }: { item: Item; base: Item; update: (item: Item) => void }) {
  function bind<K extends keyof Item>(key: K) {
    return {
      value: item[key],
      changed: item[key] !== base[key],
      onChange: (value: Item[K]) => update({ ...item, [key]: value }),
    }
  }
  const photo = picture(item)
  return (
    <div className="section-form field-grid">
      <label className="group wide">
        <span>
          Title
          <ChangeDot changed={item.title !== base.title} />
        </span>
        <Input value={item.title} onValueChange={bind('title').onChange} />
      </label>
      {photo && (
        <div className="wide group">
          <span className="field-name">
            Picture
            <ChangeDot changed={item.image !== base.image} />
          </span>
          <div className="print-options" role="group" aria-label="Picture">
            {prints.map((print, i) => (
              <button
                type="button"
                key={i}
                aria-label={print.title}
                aria-pressed={i === item.image}
                onClick={() => update({ ...item, image: i })}
              >
                <Print index={i} />
              </button>
            ))}
          </div>
        </div>
      )}
      {item.kind !== 'Closing' && (
        <Field.Root data-slot="field" className="wide">
          <Field.Label>
            {photo ? 'Caption' : 'Text'}
            <ChangeDot changed={item.body !== base.body} />
          </Field.Label>
          <FocusTextArea
            label={photo ? 'Caption' : 'Text'}
            rows={photo ? 2 : 5}
            value={item.body}
            onValueChange={bind('body').onChange}
          />
        </Field.Root>
      )}
      {item.kind === 'Closing' && (
        <label className="group wide">
          <span>
            Credit
            <ChangeDot changed={item.body !== base.body} />
          </span>
          <Input value={item.body} onValueChange={bind('body').onChange} />
        </label>
      )}
      {item.kind !== 'Closing' && (
        <Choice label="Width" options={['Small', 'Column', 'Full']} {...bind('layout')} />
      )}
      <Toggle label="Center" {...bind('center')} />
      <Toggle label="Visible" {...bind('visible')} />
    </div>
  )
}

export default function Sections() {
  const [group, select] = useState<Group>('Page')
  const [orders, reorder] = useState(initial)
  const [saved, save] = useState(records)
  const [items, set] = useState(records)
  const [open, expand] = useState<string | null>(null)
  const [visit, revisit] = useState(0)
  const list = useRef<HTMLDivElement>(null)
  const focus = useRef<string | null>(null)
  const ids = orders[group]
  function get(id: string, rows = items) {
    const item = rows[id]
    if (!item) throw Error('Missing section ' + id)
    return item
  }
  const dirty = (id: string) =>
    (Object.keys(get(id)) as (keyof Item)[]).some((key) => get(id)[key] !== get(id, saved)[key])
  const changed = (g: Group) => orders[g].some(dirty)
  const name = (id: string) => get(id).title || get(id).kind
  useSectionScroll(list, open, visit)
  useLayoutEffect(() => {
    if (!focus.current) return
    list.current
      ?.querySelector<HTMLButtonElement>('[data-toggle="' + focus.current + '"]')
      ?.focus({ preventScroll: true })
    focus.current = null
  }, [open, visit])
  function toggle(id: string) {
    focus.current = id
    expand(open === id ? null : id)
  }
  function editFromPage(id: string, show: () => void) {
    // The selected row may still be open in a hidden panel. Bring it back
    // and align it again without closing it or focusing an input.
    focus.current = id
    expand(id)
    revisit((n) => n + 1)
    show()
  }
  function update(value: Item) {
    set({ ...items, [value.id]: value })
  }
  function commit() {
    if (!open || !dirty(open)) return
    save({ ...saved, [open]: get(open) })
    toggle(open)
  }
  function row(id: string, grip?: ReactNode) {
    const item = get(id)
    const active = open === id
    return (
      <div className="section-row" data-expanded={active || undefined}>
        <div className="section-head button-group">
          <button type="button" data-toggle={id} aria-expanded={active} onClick={() => toggle(id)}>
            {picture(item) && <Print index={item.image} />}
            <span>
              <strong>
                {name(id)}
                <ChangeDot changed={dirty(id)} />
              </strong>
              <small>{item.visible ? item.kind : 'Hidden'}</small>
            </span>
          </button>
          {grip}
          <ContextButton context={context(group, id)} subject={name(id)} />
          {active ? <ChevronUp /> : <ChevronDown />}
        </div>
        {active && (
          <>
            <Form item={item} base={get(id, saved)} update={update} />
            <div className="section-actions button-group">
              <Button variant="ghost" disabled={!dirty(id)} onClick={() => update(get(id, saved))}>
                Discard
              </Button>
              <Button variant="ghost" onClick={() => toggle(id)}>
                Close
              </Button>
              <Button disabled={!dirty(id)} onClick={commit}>
                Save
              </Button>
            </div>
          </>
        )}
      </div>
    )
  }
  return (
    <Shell
      dirty={changed('Page') || changed('Collection')}
      onSave={commit}
      context={context(group, open ?? undefined)}
      apart={<small>Sketch · In memory</small>}
      actions={
        <Button
          variant="ghost"
          disabled={ids.every((id, i) => id === initial[group][i])}
          onClick={() => reorder({ ...orders, [group]: initial[group] })}
        >
          <RotateCcw data-icon="inline-start" />
          Reset order
        </Button>
      }
      editLinks
      preview={(show, links) =>
        createPortal(
          <article className="section-preview">
            <header>
              <span>Soundings</span>
              <EditAction
                label={'Edit ' + group.toLowerCase()}
                dirty={changed(group)}
                context={context(group)}
                onEdit={show}
              />
            </header>
            {ids.map((id) => {
              const item = get(id)
              if (!item.visible) return null
              return (
                <section key={id} data-width={item.layout} data-centered={item.center}>
                  {links && (
                    <div className="section-links" data-entry={id}>
                      <EditAction
                        link
                        subject={name(id)}
                        dirty={dirty(id)}
                        context={context(group, id)}
                        onEdit={() => editFromPage(id, show)}
                      />
                    </div>
                  )}
                  {picture(item) ? (
                    <figure>
                      <Print index={item.image} />
                      <figcaption>
                        {item.title}　{item.body}
                      </figcaption>
                    </figure>
                  ) : item.kind === 'Closing' ? (
                    <footer>
                      {item.title}　{item.body}
                    </footer>
                  ) : (
                    <>
                      {item.kind === 'Opening' ? <h1>{item.title}</h1> : <h2>{item.title}</h2>}
                      <p>{item.body}</p>
                    </>
                  )}
                </section>
              )
            })}
          </article>,
          element('page', window.parent.document),
        )
      }
    >
      <div className="section-switch">
        {(['Page', 'Collection'] as const).map((g) => (
          <Button
            variant="ghost"
            key={g}
            aria-pressed={g === group}
            onClick={() => {
              if (g === group) return
              select(g)
              expand(null)
              list.current?.closest('main')?.scrollTo({ top: 0, behavior: 'instant' })
            }}
          >
            {g}
            <ChangeDot changed={changed(g)} />
          </Button>
        ))}
      </div>
      <div ref={list} className="section-list">
        {open ? (
          <ol>
            {ids.map((id) => (
              <li key={id}>{row(id)}</li>
            ))}
          </ol>
        ) : (
          <Sortable items={ids} name={name} onChange={(next) => reorder({ ...orders, [group]: next })}>
            {row}
          </Sortable>
        )}
      </div>
    </Shell>
  )
}
