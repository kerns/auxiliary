import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Popover } from '@base-ui/react/popover'
import { ChevronDown, Plus, X } from 'lucide-react'
import { listRows, listValue, type Described } from '../src/describe'
import type { PickItem } from '../src/picks'
import type { FolderIndex } from '../src/folders'
import { Button } from './Button'
import { ChangeDot } from './ChangeDot'
import { Dialog } from './Dialog'
import { MediaBrowser, useMediaFilter, type MediaItem } from './MediaBrowser'
import { useMediaPreview } from './MediaPreview'
import { Sortable } from './Sortable'
import './media-collection.css'
import './pick-field.css'

type Props = {
  name: string
  label: string
  rule: Described & { kind: 'text' | 'list'; from: string }
  value: string
  /** Absent when the library could not be read. */
  items: readonly PickItem[] | undefined
  changed: boolean
  disabled: boolean
  onChange: (value: string) => void
  /** A control for the chosen item, kept apart from changing or clearing it. */
  action?: ReactNode
}

let serial = 0

// An entry can have a poster without becoming an image in a media grid.
const entriesOnly = (items: readonly PickItem[]) => items.every(item => !item.kind && !item.image)

// The site says what each ID is and where its picture lives. Nothing here runs or loads more than a still.
function still(item: PickItem | undefined, id: string, src = item?.image ?? item?.poster): ReactNode {
  if (src) return <img src={src} alt="" loading="lazy" decoding="async" draggable={false} />
  return (
    <span className="pick-letter" aria-hidden="true">
      {(item?.label ?? id).trim().slice(0, 1).toUpperCase()}
    </span>
  )
}

const choices = (items: readonly PickItem[]): MediaItem[] => items.map(item => ({
  id: item.id,
  label: item.label ?? item.id,
  kind: item.kind ?? 'Image',
  untyped: !item.kind,
  preview: still(item, item.id),
  ...(item.alternate && { alternate: {
    theme: item.alternate.theme,
    preview: still(item, item.id, item.alternate.thumbnail),
  } }),
}))

// A single entry has no staging step. Keep the search anchored to its field.
function EntryPick({ label, rule, value, items, disabled, onChange, action }: Props & { items: readonly PickItem[] }) {
  const anchor = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const container = useRef<HTMLElement | null>(null)
  const [opening, setOpening] = useState<string>()
  // A refresh can replace the selected ID while results are open.
  if (opening !== undefined && (value !== opening || disabled)) setOpening(undefined)
  const item = items.find(row => row.id === value)
  const preview = useMediaPreview(value)
  const poster = item?.alternate?.theme === preview.themeFor(value) ? item.alternate.thumbnail : item?.poster
  const title = item?.label ?? value
  const gone = value && !item
  const clearable = value && !rule.required && !disabled
  return (
    <Popover.Root open={opening !== undefined} onOpenChange={open => setOpening(open ? value : undefined)}>
      <div className="entry-control button-group" ref={anchor}>
        <Popover.Trigger
          className="entry-trigger"
          ref={(node: HTMLButtonElement | null) => {
            trigger.current = node
            if (node) container.current = node.closest('dialog') ?? node.ownerDocument.body
          }}
          disabled={disabled}
          aria-label={value ? 'Change ' + title + (gone ? ', not in the library' : '') : 'Choose ' + label}
        >
          {!value ? <span className="field-chip" data-empty aria-hidden="true" /> :
            poster && <img className="field-chip" src={poster} alt="" draggable={false} />}
          {value && <span>{title}{gone && <small> Not in the library</small>}</span>}
          {!clearable && !disabled && <ChevronDown size={16} aria-hidden="true" />}
        </Popover.Trigger>
        {action}
        {item?.alternate && preview.toggle(value, title)}
        {clearable && (
          <Button size="icon" variant="ghost" className="touch-target" aria-label={'Remove ' + title} onClick={() => {
            setOpening(undefined)
            onChange('')
            trigger.current?.focus({ preventScroll: true })
          }}><X /></Button>
        )}
      </div>
      <Popover.Portal container={container}>
        <Popover.Positioner anchor={anchor} positionMethod="fixed" align="start" sideOffset={5}
          collisionPadding={8} className="entry-position">
          <Popover.Popup className="entry-popup" aria-label={label}
            onKeyDown={event => {
              if (event.key === 'Escape') event.stopPropagation()
            }}>
            <EntryResults items={items} value={value} pick={id => {
              setOpening(undefined)
              onChange(id)
            }} />
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}

function EntryResults({ items, value, pick }: {
  items: readonly PickItem[]
  value: string
  pick: (id: string) => void
}) {
  const filters = useMediaFilter()
  return <MediaBrowser filters={filters} items={choices(items)} selected={value ? [value] : []}
    entries={items.some(item => item.poster) ? 'posters' : 'titles'} onChoose={pick} />
}

export default function PickField(props: Props) {
  const { name, label, changed, items, rule } = props
  return (
    <div className="group pick-field" role="group" aria-label={label} data-aux-field={name}>
      <span className="field-label">
        {label} <ChangeDot changed={changed} />
        {changed && <span className="sr-only">Unsaved change</span>}
      </span>
      {rule.kind === 'text' && items && entriesOnly(items) && !items.some(item => item.folder)
        ? <EntryPick {...props} items={items} />
        : <LibraryPick {...props} />}
    </div>
  )
}

function LibraryPick({ label, rule, value, items, disabled, onChange, action }: Props) {
  const many = rule.kind === 'list'
  const strict = many ? listRows(value, rule) : undefined
  const refs = many ? (strict ?? []).filter((row) => typeof row === 'string') : value ? [value] : []
  const frozen = disabled || (many && !strict)
  const byId = new Map((items ?? []).map((item) => [item.id, item]))
  const preview = useMediaPreview(value)
  // The same ID can be picked twice. Each row gets a key for as long as this value is ours.
  const [held, hold] = useState(() => ({ value, keys: refs.map(() => ++serial) }))
  const [choosing, choose] = useState<'add' | number | undefined>()
  const root = useRef<HTMLDivElement>(null)
  const [focus, setFocus] = useState<number | 'add' | null>(null)
  useEffect(() => {
    if (focus === null) return
    const target = root.current?.querySelector(focus === 'add' ? '.pick-add' : '[data-pick="' + focus + '"] .placement-label')
    if (target instanceof HTMLElement) target.focus({ preventScroll: true })
    setFocus(null)
  }, [focus])
  let keys = held.keys
  if (held.value !== value || keys.length !== refs.length) {
    keys = refs.map(() => ++serial)
    hold({ value, keys })
    if (choosing !== undefined) choose(undefined)
  }
  const name = (id: string) => byId.get(id)?.label ?? id
  const at = (key: number) => refs[keys.indexOf(key)] ?? ''
  function change(next: string[], order: number[]) {
    const made = many ? listValue(next) : (next[0] ?? '')
    hold({ value: made, keys: order })
    onChange(made)
  }
  function picked(ids: string[]) {
    const target = choosing
    choose(undefined)
    if (target === undefined || !ids.length) return
    if (target === 'add') {
      const added = ids.map(() => ++serial)
      change(many ? [...refs, ...ids] : ids.slice(0, 1), many ? [...keys, ...added] : added.slice(0, 1))
      setFocus(many ? 'add' : (added[0] ?? 'add'))
    } else {
      const [id] = ids
      if (id === undefined) return
      change(
        refs.map((ref, i) => (keys[i] === target ? id : ref)),
        keys,
      )
      setFocus(target)
    }
  }
  function remove(key: number) {
    const i = keys.indexOf(key)
    setFocus(keys[i + 1] ?? keys[i - 1] ?? 'add')
    change(
      refs.filter((_, at) => at !== i),
      keys.filter((other) => other !== key),
    )
  }

  function row(key: number, grip?: ReactNode) {
    const id = at(key)
    const item = byId.get(id)
    const title = name(id)
    // Only a library that was read can say an ID is not in it.
    const gone = !item && items !== undefined
    return (
      <div className="placement button-group" data-pick={key}>
        {grip}
        <button
          type="button"
          className="placement-label"
          disabled={frozen}
          aria-label={'Replace ' + title + (gone ? ', not in the library' : '')}
          onClick={() => choose(key)}
        >
          <span className="media-thumb">{still(item, id, item?.alternate?.theme === preview.themeFor(id) ? item.alternate.thumbnail : undefined)}</span>
          <span title={gone ? id + ' is not in the library' : title}>
            {title}
            {gone && <small> Not in the library</small>}
          </span>
        </button>
        {!many && action}
        {item?.alternate && preview.toggle(id, title)}
        {!frozen && (many || !rule.required) && (
          <Button variant="ghost" size="icon" aria-label={'Remove ' + title} onClick={() => remove(key)}>
            <X />
          </Button>
        )}
      </div>
    )
  }

  return (
    <>
      <div className="media-collection" ref={root}>
        {many && !frozen ? (
          <Sortable
            items={keys}
            name={(key) => name(at(key))}
            onChange={(order) =>
              change(
                order.map((key) => at(key)),
                order,
              )
            }
          >
            {(key, grip) => row(key, grip)}
          </Sortable>
        ) : (
          !!keys.length && (
            <ul className="sortable">
              {keys.map((key) => (
                <li key={key}>{row(key)}</li>
              ))}
            </ul>
          )
        )}
        {!refs.length && frozen && <small className="list-empty">None</small>}
        {!frozen && (many || !refs.length) && (
          <Button className="pick-add" variant="outline" onClick={() => choose('add')}>
            <Plus data-icon="inline-start" /> {many ? 'Add' : 'Choose'}
          </Button>
        )}
      </div>
      {choosing !== undefined && (
        <Picker
          label={label}
          items={items ?? []}
          multiple={many && choosing === 'add'}
          current={choosing === 'add' ? undefined : at(choosing)}
          close={() => {
            const target = choosing
            choose(undefined)
            setFocus(target)
          }}
          done={picked}
        />
      )}
    </>
  )
}

export function Picker({
  label,
  items,
  multiple,
  current,
  close,
  done,
}: {
  label: string
  items: readonly PickItem[]
  multiple: boolean
  current: string | undefined
  close: () => void
  done: (ids: string[]) => void
}) {
  const filters = useMediaFilter()
  const [selection, select] = useState<string[]>([])
  const available = new Set(items.map(item => item.id))
  const ids = selection.filter(id => available.has(id))
  const presentation = entriesOnly(items) ? (items.some(item => item.poster) ? 'posters' : 'titles') : undefined
  // A source's folders are names, and a name is its own ID here.
  const names = [...new Set(items.flatMap((item) => (item.folder ? [item.folder] : [])))]
  const folders: FolderIndex | undefined = names.length
    ? {
        folders: new Map(names.map((folder) => [folder, folder])),
        filed: new Map(items.flatMap((item) => (item.folder ? [[item.id, item.folder]] : []))),
      }
    : undefined
  return (
    <Dialog
      className="collection-dialog"
      width={460}
      title={label}
      cancel={close}
      onKeyDown={(event) => {
        if (event.key === 'Enter' && event.target instanceof HTMLInputElement) event.preventDefault()
      }}
    >
      <div className="collection-bar button-group">
        <strong className="media-text" title={label}>
          {label}
        </strong>
        <Button size="icon" variant="ghost" aria-label="Close" onClick={close}>
          <X />
        </Button>
      </div>
      <div className="collection-body">
        <MediaBrowser
          folders={folders}
          filters={filters}
          entries={presentation}
          items={choices(items)}
          multiple={multiple}
          selected={multiple ? ids : current === undefined ? [] : [current]}
          onChoose={(id) => {
            if (multiple) select(ids.includes(id) ? ids.filter((other) => other !== id) : [...ids, id])
            else done([id])
          }}
        />
      </div>
      {multiple && (
        <div className="collection-bar button-group">
          <Button variant="ghost" onClick={close}>
            Cancel
          </Button>
          <Button disabled={!ids.length} onClick={() => done(ids)}>
            Add{ids.length ? ' ' + ids.length : ''}
          </Button>
        </div>
      )}
    </Dialog>
  )
}
