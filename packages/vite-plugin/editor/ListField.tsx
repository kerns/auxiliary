import { useEffect, useRef, useState } from 'react'
import { Field } from '@base-ui/react/field'
import { ChevronDown, Plus, X } from 'lucide-react'
import { listRows, listValue, shownRows, type Described, type Row } from '../src/describe'
import { Button } from './Button'
import { ChangeDot } from './ChangeDot'
import { Input } from './Input'
import { Toggle } from './Options'
import { LinkControl } from './LinkField'
import { Sortable } from './Sortable'
import './list-field.css'

type Props = {
  name: string
  label: string
  rule: Described & { kind: 'list' }
  value: string
  changed: boolean
  hideLabel?: boolean | undefined
  disabled?: boolean
  onChange: (value: string) => void
}

let serial = 0

const hasText = (rule: Props['rule']) => Object.values(rule.of ?? {}).some((sub) => sub.kind === 'text')

// A row of one or two texts, a link's label and address say, is edited where it stands.
// A longer row, or one with a switch, opens to its fields.
const small = (rule: Props['rule']) =>
  !rule.of || (Object.keys(rule.of).length <= 2 && Object.values(rule.of).every((sub) => sub.kind === 'text'))

function title(row: Row | undefined, rule: Props['rule'], index: number) {
  if (typeof row === 'string') return row.trim() || 'Empty row'
  for (const key of Object.keys(rule.of ?? {})) {
    const value = row?.[key]
    if (typeof value === 'string' && value.trim()) return value.trim()
  }
  // A row of switches has no text to go by.
  return hasText(rule) ? 'Empty row' : 'Row ' + (index + 1)
}

// A list in a file has no row IDs. Each row gets one here for as long as this value is ours,
// so a drag, an open row and a removal always mean the row the person touched.
export default function ListField({ name, label, rule, value, changed, hideLabel, disabled, onChange }: Props) {
  const strict = listRows(value, rule)
  // Rows this form can't rewrite are still shown, to read. Only rows it understands fully are edited.
  const rows = strict ?? shownRows(value, rule)
  const frozen = disabled || !strict
  const inline = small(rule)
  const [held, hold] = useState(() => ({ value, ids: rows.map(() => ++serial) }))
  const [open, setOpen] = useState<number | null>(null)
  const root = useRef<HTMLDivElement>(null)
  // Closing or removing a row redraws the list. Focus goes back to where the person was.
  const [focus, setFocus] = useState<number | 'add' | null>(null)
  useEffect(() => {
    if (focus === null) return
    const target = root.current?.querySelector(
      focus === 'add' ? '.list-add' : '[data-row="' + focus + '"] :is(input, .list-row-label, .link-edit)',
    )
    if (target instanceof HTMLElement) target.focus()
    setFocus(null)
  }, [focus])
  let ids = held.ids
  if (held.value !== value || ids.length !== rows.length) {
    // Discard, recovery or a newer file replaced the list. Old keys no longer name these rows.
    ids = rows.map(() => ++serial)
    hold({ value, ids })
    if (open !== null) setOpen(null)
  }
  const at = (id: number) => rows[ids.indexOf(id)]
  function change(next: Row[], keys: number[]) {
    const text = listValue(next)
    hold({ value: text, ids: keys })
    onChange(text)
  }
  function set(id: number, row: Row) {
    change(
      rows.map((item, i) => (ids[i] === id ? row : item)),
      ids,
    )
  }
  function remove(id: number) {
    if (open === id) setOpen(null)
    const i = ids.indexOf(id)
    setFocus(ids[i + 1] ?? ids[i - 1] ?? 'add')
    change(
      rows.filter((_, i) => ids[i] !== id),
      ids.filter((key) => key !== id),
    )
  }
  function add() {
    const id = ++serial
    // Off is a value. A row of switches starts with each one off, so it is never an empty row.
    const made = Object.fromEntries(Object.keys(rule.of ?? {}).map((key) => [key, false]))
    change([...rows, !rule.of ? '' : hasText(rule) ? {} : made], [...ids, id])
    if (inline) setFocus(id)
    else setOpen(id)
  }

  function heading(id: number, grip?: React.ReactNode) {
    const row = at(id)
    const text = title(row, rule, ids.indexOf(id))
    return (
      <div className="list-row" data-row={id}>
        {grip}
        <button
          type="button"
          className="list-row-label"
          aria-expanded={open === id}
          aria-label={(open === id ? 'Close ' : frozen ? 'Show ' : 'Edit ') + text}
          onClick={() => {
            if (open === id) setFocus(id)
            setOpen(open === id ? null : id)
          }}
        >
          <span title={text}>{text}</span>
          <ChevronDown aria-hidden="true" data-open={open === id || undefined} />
        </button>
        {!frozen && (
          <Button variant="ghost" size="icon" aria-label={'Remove ' + text} onClick={() => remove(id)}>
            <X />
          </Button>
        )}
      </div>
    )
  }

  // A list that can't be changed may hold text of several lines, which a one-line input would
  // show run together. It is shown as it reads.
  function asRead(value: unknown, name = label + ' row', key?: string) {
    if (!frozen || typeof value !== 'string' || !/[\r\n]/.test(value)) return undefined
    return (
      <textarea
        key={key}
        data-slot="input"
        aria-label={name}
        readOnly
        rows={value.split(/\r\n|\r|\n/).length}
        value={value}
      />
    )
  }

  // The same inputs either way: under an opened row with their labels, or in the row itself.
  function entry(id: number, grip?: React.ReactNode) {
    const row = at(id)
    const text = title(row, rule, ids.indexOf(id))
    if (rule.link && !frozen && row && typeof row !== 'string')
      return (
        <div className="list-row" data-row={id}>
          {rows.length > 1 && grip}
          <LinkControl many link={{ href: String(row.href ?? ''), label: String(row.label ?? '') }}
            remove={() => remove(id)} save={(href, label) => set(id, { ...(label && { label }), href })} />
        </div>
      )
    return (
      <div className="list-row" data-row={id} data-inline="">
        {grip}
        {fields(id, true)}
        {!frozen && (
          <Button variant="ghost" size="icon" aria-label={'Remove ' + text} onClick={() => remove(id)}>
            <X />
          </Button>
        )}
      </div>
    )
  }

  function fields(id: number, bare = false) {
    const row = at(id)
    const group = bare ? 'list-row-inputs' : 'list-row-fields'
    // In the row, the inputs of every row carry the same names. The group says which row they are in.
    const place = bare ? { role: 'group', 'aria-label': label + ' ' + (ids.indexOf(id) + 1) } : {}
    if (typeof row === 'string' || !rule.of)
      return (
        <div className={group} {...place}>
          {asRead(row) ?? (
            <Input
              aria-label={label + ' row'}
              autoComplete="off"
              autoFocus={!frozen && !bare}
              readOnly={frozen}
              value={typeof row === 'string' ? row : ''}
              onValueChange={(text) => set(id, text)}
            />
          )}
        </div>
      )
    const of = rule.of
    // An edited row is written in the order the site describes. A cleared text leaves the row, and so
    // does a switch turned off, as off is how a missing key reads. A row of switches alone keeps them.
    const edit = (key: string, next: string | boolean) => {
      const made: Record<string, string | boolean> = {}
      for (const name of Object.keys(of)) {
        const current = name === key ? next : row?.[name]
        if (current === undefined || (name === key && (current === '' || (current === false && hasText(rule))))) continue
        made[name] = current
      }
      set(id, made)
    }
    return (
      <div className={group} data-pair={(bare && Object.keys(of).length === 2) || undefined} {...place}>
        {Object.entries(of).map(([key, sub], i) => {
          const current = row?.[key]
          const text = sub.label ?? key
          return sub.kind === 'switch' ? (
            <Toggle key={key} label={text} value={current === true} disabled={frozen} onChange={(on) => edit(key, on)} />
          ) : bare ? (
            (asRead(current, text, key) ?? (
              <Input
                key={key}
                aria-label={text}
                placeholder={text}
                autoComplete="off"
                readOnly={frozen}
                aria-required={sub.required || undefined}
                value={typeof current === 'string' ? current : ''}
                onValueChange={(next) => edit(key, next)}
              />
            ))
          ) : (
            <Field.Root key={key} data-slot="field">
              <Field.Label>{text}</Field.Label>
              {asRead(current, text) ?? (
                <Input
                  autoComplete="off"
                  autoFocus={i === 0 && !frozen}
                  readOnly={frozen}
                  aria-required={sub.required || undefined}
                  value={typeof current === 'string' ? current : ''}
                  onValueChange={(next) => edit(key, next)}
                />
              )}
            </Field.Root>
          )
        })}
      </div>
    )
  }

  const addLink = rule.link && !frozen && (
    <LinkControl many save={(href, label) => {
      const id = ++serial
      change([...rows, { ...(label && { label }), href }], [...ids, id])
      setFocus(id)
    }} />
  )
  const caption = (
    <span className="field-label">
      {label} <ChangeDot changed={changed} />
      {changed && <span className="sr-only">Unsaved change</span>}
    </span>
  )
  return (
    <div className="group list-field" data-aux-field={name} ref={root}>
      {!hideLabel && (rows.length && addLink
        ? <div className="link-caption">{caption}{addLink}</div>
        : caption)}
      {(inline || open === null) && !frozen ? (
        <Sortable
          items={ids}
          name={(id) => title(at(id), rule, ids.indexOf(id))}
          onChange={(keys) =>
            change(
              keys.flatMap((id) => {
                const row = at(id)
                return row === undefined ? [] : [row]
              }),
              keys,
            )
          }
        >
          {(id, grip) => (inline ? entry(id, grip) : heading(id, grip))}
        </Sortable>
      ) : (
        // Dragging moves closed rows only. An open row stays put while it is edited.
        // A list that can't be changed has no handles either.
        <ul className="sortable">
          {ids.map((id) => (
            <li key={id}>
              {inline ? entry(id) : heading(id)}
              {!inline && open === id && fields(id)}
            </li>
          ))}
        </ul>
      )}
      {(!rows.length || hideLabel) && addLink}
      {!rule.link && !rows.length && !frozen && <small className="list-empty">None yet</small>}
      {!rule.link && !frozen && (
        <Button variant="outline" className="list-add" onClick={add}>
          <Plus data-icon="inline-start" /> Add row
        </Button>
      )}
    </div>
  )
}
