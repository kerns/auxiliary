import { usePickerSession, type BlockTarget } from './PickerSession'
import { PickerImport } from './PhotoImport'
import type { FolderIndex } from '../src/folders'
import type { Placement } from '../src/placements'
import { ScopedContext } from './ContextButton'
import { AdminContext, AdminLink } from './Admin'
import { useEditorLocation } from './location'
import { ChangeDot } from './ChangeDot'
import { LinkControl } from './LinkField'
import { LinkContext } from './LinkContext'
import { reserved, resolveReference } from '../src/inline-links'
import { readBuffer, storeBuffer } from './placementBuffer'
import { useContext, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Crop, Plus, Replace, X } from 'lucide-react'
import { Input } from './Input'
import { Choice, Toggle } from './Options'
import { Dialog } from './Dialog'
import { Button } from './Button'
import { FrameEditor, Framed, previewFrame, type Framing, type Picture } from './Framing'
import { mediaForTheme, type MediaTheme } from '../src/theme'
import { PreviewTheme } from './useSiteTheme'
import { useMediaPreview } from './MediaPreview'
import { MediaBrowser, useMediaFilter, type MediaItem } from './MediaBrowser'
import { reveal } from './reveal'
import { Sortable } from './Sortable'
import './media-collection.css'

export type Entry = MediaItem & {
  revision?: string
  picture?: Picture
  alternatePicture?: Picture
  defaults?: Framing
  caption?: string
  render?: () => ReactNode
}
export type { Placement } from '../src/placements'

function pictureFor(entry: Entry, theme: MediaTheme) {
  return entry.alternate?.theme === theme ? entry.alternatePicture ?? entry.picture : entry.picture
}

export function thumbnail(entry: Entry, frame = entry.defaults, theme: MediaTheme = 'light') {
  const picture = pictureFor(entry, theme)
  return picture ? (
    <Framed picture={picture} crop={previewFrame(picture, frame ?? {}, 4 / 3)} alt="" />
  ) : (
    mediaForTheme(entry, theme).preview
  )
}

type Action =
  { type: 'add' } | { type: 'replace' | 'crop'; key: string } | { type: 'text'; key: string; ref: string; anchor?: HTMLElement }

// Only the final choice enters the surrounding field or block draft.
export function MediaCollection({
  entries,
  destinations,
  folders,
  block,
  value,
  focusKey,
  onChange,
}: {
  entries: Entry[]
  destinations?: Record<string, string> | undefined
  folders?: FolderIndex | undefined
  block?: BlockTarget | undefined
  value: Placement[]
  focusKey?: string | undefined
  onChange: (items: Placement[]) => void
}) {
  const picker = usePickerSession()
  const record = useContext(AdminContext)
  const theme = useContext(PreviewTheme)
  const { placement: linkedUse } = useEditorLocation()
  const resume = picker?.resume
  const [action, open] = useState<Action | undefined>(() => {
    const pending = readBuffer(record?.id)
    if (
      pending &&
      pending.field === record?.field &&
      (pending.destination === undefined || !!destinations) &&
      (!linkedUse || (linkedUse.use === pending.key && linkedUse.ref === pending.ref)) &&
      value.some((row) => row.key === pending.key && row.ref === pending.ref)
    )
      return { type: 'text', key: pending.key, ref: pending.ref }
    if (
      !resume ||
      resume.cover ||
      resume.block?.index !== block?.index ||
      resume.block?.outline[resume.block.index] !== block?.outline[block.index]
    )
      return
    if (!entries.some((entry) => entry.id === resume.recent && !entry.trashed && !entry.disabled)) return
    if (!resume.replace) return { type: 'add' }
    if (value.some((row) => row.key === resume.replace)) return { type: 'replace', key: resume.replace }
    return undefined
  })
  useLayoutEffect(() => {
    if (resume && !resume.cover) picker?.finish(!!action)
  }, [resume, action])
  const links = useContext(LinkContext)
  const rows = new Map(value.map((item) => [item.key, item]))
  const sources = new Map(entries.map((entry) => [entry.id, entry]))
  const title = (item: Placement) => sources.get(item.ref)?.label ?? 'Missing media · ' + item.ref
  const editing = action && action.type !== 'add' ? rows.get(action.key) : undefined
  const source = editing && sources.get(editing.ref)
  const missing = action?.type === 'text' && (editing?.ref !== action.ref || !source)
  const add = useRef<HTMLButtonElement>(null)
  const linked = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => {
    if (!linked.current) return
    linked.current.focus({ preventScroll: true })
    reveal(linked.current)
  }, [focusKey])
  if (!destinations) {
    const pending = readBuffer(record?.id)
    if (value.some(row => row.destination) || (pending?.destination !== undefined && pending.field === record?.field))
      return <span role="alert">Enable destinations for this collection before editing its linked cards</span>
  }
  if (rows.size !== value.length || sources.size !== entries.length)
    return <span role="alert">Check duplicate media or placement IDs</span>

  function placement(key: string) {
    const row = rows.get(key)
    if (!row) throw Error('Missing media placement')
    return row
  }

  function choose(ids: string[]) {
    if (ids.some((id) => !sources.has(id) || sources.get(id)?.disabled || sources.get(id)?.trashed)) return
    if (action?.type === 'replace' && !editing) return
    if (editing) {
      const [ref] = ids
      if (ref && editing.ref !== ref) {
        // Keep placement settings. A new source needs its own description and framing.
        const { frame, base, alt, decorative, caption, view, ...rest } = editing
        onChange(value.map((row) => (row === editing ? { ...rest, ref } : row)))
      }
    } else {
      const additions = ids.map(ref => {
        const destination = destinations && Object.hasOwn(destinations, ref) && destinations[ref]
        return { key: crypto.randomUUID(), ref, ...(destination && { destination }) }
      })
      onChange([...value, ...additions])
    }
    open(undefined)
  }

  return (
    <div className="media-collection">
      <Sortable
        items={Array.from(rows.keys())}
        name={(key) => title(placement(key))}
        onChange={(keys) => onChange(keys.map(placement))}
      >
        {(key, grip) => {
          const item = placement(key)
          const entry = sources.get(item.ref)
          const view = entry?.views?.find((option) => option.id === item.view)
          const href = item.destination
          const target = href && (reserved(href) ? resolveReference(href, links)?.href ?? 'Unavailable destination' : href)
          const label = view ? title(item) + ' · ' + view.label : title(item)
          return (
            <div className="placement button-group">
              {grip}
              <button
                type="button"
                ref={focusKey === key ? linked : undefined}
                className="placement-label"
                disabled={!entry}
                aria-label={'Edit ' + title(item)}
                onClick={(event) => {
                  event.currentTarget.focus({ preventScroll: true })
                  open({ type: 'text', key, ref: item.ref, anchor: event.currentTarget })
                }}
              >
                <span className="media-thumb">{entry && thumbnail(entry, item.frame, theme ?? 'light')}</span>
                <span title={label}>{label}{target && <small className="placement-target">{target}</small>}</span>
              </button>
              {entry?.picture && (
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={'Crop ' + title(item)}
                  onClick={() => open({ type: 'crop', key })}
                >
                  <Crop />
                </Button>
              )}
              <Button
                variant="ghost"
                size="icon"
                aria-label={'Replace ' + title(item)}
                onClick={() => open({ type: 'replace', key })}
              >
                <Replace />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                aria-label={'Remove ' + title(item)}
                onClick={() => {
                  onChange(value.filter((row) => row !== item))
                  add.current?.focus({ preventScroll: true })
                }}
              >
                <X />
              </Button>
            </div>
          )
        }}
      </Sortable>
      <Button ref={add} variant="outline" onClick={() => open({ type: 'add' })}>
        <Plus data-icon="inline-start" /> Add media
      </Button>
      {missing && <p role="alert">This use has changed. Check the original before editing</p>}
      {action && !missing && (
        <Chooser
          destinations={destinations}
          block={block}
          folders={folders}
          entries={entries}
          action={action}
          editing={editing}
          repeats={value.filter((row) => row.ref === editing?.ref)}
          close={() => open(undefined)}
          choose={choose}
          source={source}
          update={(next) => {
            onChange(value.map((row) => (row === editing ? next : row)))
            open(undefined)
          }}
        />
      )}
    </div>
  )
}

function Chooser({
  entries,
  destinations,
  folders,
  block,
  action,
  editing,
  repeats,
  source,
  close,
  choose,
  update,
}: {
  entries: Entry[]
  destinations?: Record<string, string> | undefined
  folders?: FolderIndex | undefined
  block?: BlockTarget | undefined
  action: Action
  repeats: Placement[]
  editing?: Placement | undefined
  source?: Entry | undefined
  close: () => void
  choose: (ids: string[]) => void
  update: (item: Placement) => void
}) {
  const picker = usePickerSession()
  const { admin } = useEditorLocation()
  const record = useContext(AdminContext)
  const [resume] = useState(picker?.resume)
  const [uploading, lock] = useState(false)
  const filters = useMediaFilter()
  const available = new Set(
    entries.filter((entry) => !entry.trashed && !entry.disabled).map((entry) => entry.id),
  )
  const preview = useMediaPreview()
  const [pendingText, noteText] = useState(false)
  const [replacement, confirm] = useState<Entry>()
  function pick(id: string) {
    if (multiple) select(ids.includes(id) ? ids.filter((other) => other !== id) : [...ids, id])
    else if (
      editing &&
      editing.ref !== id &&
      (editing.destination || editing.view ||
        editing.frame ||
        editing.alt !== undefined ||
        editing.decorative ||
        editing.caption !== undefined)
    )
      confirm(entries.find((entry) => entry.id === id))
    else choose([id])
  }
  const [ids, select] = useState<string[]>(() =>
    resume && action.type === 'add'
      ? [...new Set([...(resume.ids ?? []), resume.recent])].filter((id) => available.has(id))
      : [],
  )
  const first = entries.find((entry) => entry.id === resume?.recent)
  const multiple = action.type === 'add'
  const title =
    action.type === 'text'
      ? source?.label
      : multiple
        ? 'Add media'
        : action.type === 'crop'
          ? 'Edit'
          : 'Replace media'
  function cancel() {
    if (uploading) return
    const prior = readBuffer(record?.id)
    if (action.type === 'text' && record && prior?.key === action.key && prior.ref === action.ref)
      storeBuffer(record.id)
    close()
  }
  return (
    <Dialog
      inline={admin && action.type === 'text'}
      anchor={action.type === 'text' ? action.anchor : undefined}
      className={action.type === 'text' ? 'collection-dialog placement-dialog' : 'collection-dialog'}
      width={460}
      title={title ?? 'Media'}
      cancel={cancel}
      onKeyDown={(event) => {
        if (event.key === 'Enter' && event.target instanceof HTMLInputElement) event.preventDefault()
      }}
    >
      <div className="collection-bar button-group">
        {admin && action.type === 'text' && editing && source ? (
          <div className="admin-use">
            <span className="media-thumb">{thumbnail(source, editing.frame, preview.themeFor(source.id))}</span>
            <strong>
              {title}
              {repeats.length > 1 && (
                <small>
                  Use {repeats.indexOf(editing) + 1} of {repeats.length}
                </small>
              )}
            </strong>
          </div>
        ) : (
          <strong className="media-text" title={title}>
            {title}
          </strong>
        )}
        {action.type === 'crop' && source?.alternate && preview.toggle(source.id, source.label)}
        {editing && action.type !== 'replace' && (
          <ScopedContext subject="media placement" context={{
            placement: { key: editing.key, ref: editing.ref },
            ...(pendingText && { unsavedChanges: true }),
          }} />
        )}
        {action.type === 'text' && editing && <AdminLink use={editing} />}
        <Button size="icon" variant="ghost" aria-label="Close" disabled={uploading} onClick={cancel}>
          <X />
        </Button>
      </div>
      {action.type === 'text' && editing && source ? (
        <PlacementText
          key={JSON.stringify([editing.key, editing.ref])}
          entry={source}
          item={editing}
          linked={!!destinations}
          noteText={noteText}
          close={cancel}
          update={(next) => {
            update(next)
            const prior = readBuffer(record?.id)
            if (record?.target && prior?.key === editing.key && prior.ref === editing.ref)
              storeBuffer(record.id)
          }}
        />
      ) : replacement ? (
        <>
          <div className="collection-body" role="alert">
            Replace {source?.label ?? editing?.ref} with {replacement.label}? This clears any custom caption, alt text, crop or view.
            {editing?.destination && ' The destination stays the same.'}
          </div>
          <div className="collection-bar button-group">
            <Button variant="ghost" onClick={() => confirm(undefined)}>
              Cancel
            </Button>
            <Button disabled={!available.has(replacement.id)} onClick={() => choose([replacement.id])}>
              Replace
            </Button>
          </div>
        </>
      ) : action.type === 'crop' ? (
        source?.picture &&
        editing && (
          <div className="collection-body">
            <FrameEditor
              picture={pictureFor(source, preview.themeFor(source.id)) ?? source.picture}
              initial={editing.frame ?? source.defaults ?? {}}
              onSave={({ crop, focal }) =>
                update({
                  ...editing,
                  frame: { ...(crop && { crop }), ...(focal && { focal }) },
                  ...(source.revision && { base: source.revision }),
                })
              }
              onCancel={close}
            />
            {editing.frame && (
              <Button
                variant="outline"
                onClick={() => {
                  const { frame, base, ...rest } = editing
                  update(rest)
                }}
              >
                Use library framing
              </Button>
            )}
          </div>
        )
      ) : (
        <>
          <div className="collection-body">
            <PickerImport target={{ block, replace: editing?.key, ids }} lock={lock}>
              {(addImage, uploadTile) => (
                <MediaBrowser
                  addImage={addImage}
                  uploadTile={uploadTile}
                  folders={folders}
                  filters={filters}
                  items={first ? [first, ...entries.filter((entry) => entry !== first)] : entries}
                  multiple={multiple}
                  selected={editing ? [editing.ref] : ids}
                  onChoose={pick}
                />
              )}
            </PickerImport>
          </div>
          {multiple && (
            <div className="collection-bar button-group">
              <Button variant="ghost" disabled={uploading} onClick={close}>
                Cancel
              </Button>
              <Button
                disabled={uploading || !ids.length || ids.some((id) => !available.has(id))}
                onClick={() => choose(ids)}
              >
                Add{ids.length ? ' ' + ids.length : ''}
              </Button>
            </div>
          )}
        </>
      )}
    </Dialog>
  )
}

function PlacementText({
  linked,
  noteText,
  entry,
  item,
  close,
  update,
}: {
  linked: boolean
  noteText: (pending: boolean) => void
  entry: Entry
  item: Placement
  close: () => void
  update: (next: Placement) => void
}) {
  const record = useContext(AdminContext)
  const { admin } = useEditorLocation()
  const input = useRef<HTMLInputElement>(null)
  const [saved] = useState(() => {
    const copy = readBuffer(record?.id)
    return copy && copy.key === item.key && copy.ref === item.ref && copy.field === record?.field
      ? copy
      : undefined
  })
  const initial = saved ?? item
  const [revision, accept] = useState(saved?.revision ?? record?.revision)
  const [alt, describe] = useState(initial.alt)
  const [decorative, hide] = useState(initial.decorative)
  const [caption, write] = useState(initial.caption)
  const [view, setView] = useState(initial.view)
  // An empty string records a deliberate clear. Older buffers have no destination key.
  const [destination, setDestination] = useState(saved?.destination ?? item.destination ?? '')
  const [failed, fail] = useState(false)
  const views = entry.views ?? []
  const unavailable = !!view && !views.some((v) => v.id === view)
  const changed =
    (linked && destination !== (item.destination ?? '')) ||
    item.view !== view || item.alt !== alt || item.decorative !== decorative || item.caption !== caption
  useLayoutEffect(() => noteText(changed), [changed, noteText])
  const stale = record && revision !== record.revision && changed
  const selection = useRef(saved?.selection)
  function persist() {
    if (!record?.target || !record.field || !revision) return
    try {
      const current = readBuffer(record.id)
      if (
        current &&
        (current.key !== item.key || current.ref !== item.ref || current.field !== record.field)
      ) {
        fail(true)
        return
      }
      if (changed || stale)
        storeBuffer(record.id, {
          revision,
          field: record.field,
          key: item.key,
          ref: item.ref,
          alt,
          decorative,
          caption,
          view,
          ...(linked && { destination }),
          ...(selection.current && { selection: selection.current }),
        })
      else if (current) storeBuffer(record.id)
      fail(false)
    } catch {
      fail(true)
    }
  }
  useLayoutEffect(persist, [caption, alt, decorative, view, destination, revision, stale, linked])
  useLayoutEffect(() => {
    if (!failed) return
    const stop = (event: Event) => event.preventDefault()
    window.parent.addEventListener('auxiliary:before-navigate', stop)
    window.parent.addEventListener('beforeunload', stop)
    return () => {
      window.parent.removeEventListener('auxiliary:before-navigate', stop)
      window.parent.removeEventListener('beforeunload', stop)
    }
  }, [failed])
  useLayoutEffect(() => {
    if (!input.current || !selection.current) return
    const restore = requestAnimationFrame(() => {
      if (!input.current || !selection.current) return
      input.current.focus({ preventScroll: true })
      input.current.setSelectionRange(selection.current[0] ?? 0, selection.current[1] ?? 0)
    })
    return () => cancelAnimationFrame(restore)
  }, [admin])
  return (
    <>
      <div className="collection-body placement-text">
        {failed && <p role="alert">Can’t keep these changes. Apply or cancel before leaving</p>}
        {stale && (
          <div className="conflict" role="alert">
            <strong>The file changed outside your edits</strong>
            {linked && <p>Saved destination · {item.destination ?? 'None'}</p>}
            <p>Saved caption · {item.caption ?? entry.caption ?? 'None'}</p>
            <p>Saved alt text · {item.alt ?? 'None'}</p>
            <div className="button-group conflict-actions">
              <Button variant="outline" onClick={() => accept(record.revision)}>
                Keep my edit
              </Button>
              <Button variant="ghost" onClick={close}>
                Use saved version
              </Button>
            </div>
          </div>
        )}
        {linked && (
          <div className="group link-field">
            <span className="field-label">
              Destination <ChangeDot changed={destination !== (item.destination ?? '')} />
            </span>
            <LinkControl destination {...(destination && { link: { href: destination } })}
              remove={() => setDestination('')} save={setDestination} />
          </div>
        )}
        {(views.length > 0 || item.view !== undefined) && (
          <Choice
            label="View"
            value={view ?? ''}
            options={['', ...views.map((v) => v.id)]}
            optionLabel={(id) => views.find((v) => v.id === id)?.label ?? 'Site default'}
            onChange={(id) => setView(id || undefined)}
          />
        )}
        {entry.picture && (
          <>
            <Toggle
              label="Decorative"
              value={decorative || alt === ''}
              onChange={(on) => {
                if (alt === '') describe(undefined)
                hide(on || undefined)
              }}
            />
            <label className="group">
              <span>
                Alt text <ChangeDot changed={item.alt !== alt} />
              </span>
              <Input
                value={alt ?? ''}
                disabled={decorative || alt === ''}
                placeholder={decorative || alt === '' ? '' : entry.label}
                onValueChange={(text) => describe(text.trim() ? text : undefined)}
              />
            </label>
          </>
        )}
        <label className="group">
          <span>
            Caption <ChangeDot changed={item.caption !== caption} />
          </span>
          <Input
            ref={input}
            onSelect={(event) => {
              selection.current = [
                event.currentTarget.selectionStart ?? 0,
                event.currentTarget.selectionEnd ?? 0,
              ]
              persist()
            }}
            value={caption ?? ''}
            placeholder={caption === undefined ? entry.caption : ''}
            onValueChange={write}
          />
        </label>
        {(caption !== undefined || alt !== undefined || decorative) && (
          <Button
            variant="outline"
            onClick={() => {
              describe(undefined)
              hide(undefined)
              write(undefined)
            }}
          >
            Use site text
          </Button>
        )}
      </div>
      <div className="collection-bar button-group">
        <Button variant="ghost" onClick={close}>
          Cancel
        </Button>
        <Button
          disabled={!changed || unavailable || !!stale}
          onClick={() => {
            const {
              alt: oldAlt,
              decorative: oldDecorative,
              caption: oldCaption,
              view: oldView,
              destination: oldDestination,
              ...rest
            } = item
            update({
              ...rest,
              ...(linked && destination && { destination }),
              ...(view && { view }),
              ...(alt !== undefined && { alt }),
              ...(decorative !== undefined && { decorative }),
              ...(caption !== undefined && { caption }),
            })
          }}
        >
          Apply
        </Button>
      </div>
    </>
  )
}
