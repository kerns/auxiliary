import { Dialog } from '../../editor/Dialog'
import { Select } from '../../editor/Options'
import { FolderShelf } from '../../editor/FolderShelf'
import { useRef, useState, type MouseEvent } from 'react'
import { FolderPlus, Info, Undo2, X } from 'lucide-react'
import { BackHeading, Button } from '../../editor/Button'
import { useActiveTrack } from '../../editor/ChipTrack'
import { Input } from '../../editor/Input'
import { useFolderName } from '../../editor/useFolderName'
import { CarriedStack, useCarry } from '../../editor/mediaCarry'
import { MediaFilters, mediaKinds } from '../../editor/MediaBrowser'
import { MediaBadge, MediaControls, mediaTypeLabel } from '../../editor/MediaPreview'
import { PickFile, useLocalMedia } from '../Pictures'
import { audioEntry, coast } from './CoastMedia'
import type { Entry } from '../../editor/MediaCollection'
import '../../editor/style.css'
import './study.css'
import './folder-tiles.css'

// Mount video and live components only on open. The grid uses still posters.
const posters = new Map([
  ['tide', new URL('../samples/tide.svg', import.meta.url).href],
  ['crossing', new URL('../samples/distance.svg', import.meta.url).href],
])
const samples = coast.map((item) => {
  const poster = posters.get(item.id)
  if (poster) return { ...item, preview: <img alt="" draggable={false} src={poster} /> }
  if (item.kind === 'Video')
    return { ...item, preview: coast.find((entry) => entry.id === 'red-island')?.preview }
  return item
})
const kinds = ['All', ...mediaKinds] as const
const rootFolder = ''
const initial: Record<string, string> = {
  'north-head': 'Coast',
  'low-water': 'Coast',
  'night-crossing': 'Islands',
  'red-island': 'Islands',
}
const count = (n: number) => n + (n === 1 ? ' item' : ' items')

function useSamples() {
  const { pictures, add } = useLocalMedia()
  const media: Entry[] = [...samples]
  for (const picture of pictures) {
    const { url, title, kind } = picture
    if (picture.kind === 'Audio') {
      media.push(audioEntry(url, title, url))
      continue
    }
    if (picture.kind === 'Video') {
      media.push({
        id: url,
        label: title,
        kind,
        preview: <img alt="" draggable={false} src={picture.poster} />,
        render: () => <video playsInline controls muted src={url} poster={picture.poster} />,
      })
      continue
    }
    const { width, height } = picture
    const render = () => <img alt="" draggable={false} src={url} />
    media.push({
      id: url,
      label: title,
      kind,
      preview: render(),
      picture: { width, height, render },
    })
  }
  return { media, add }
}

// In-memory only. Folder membership is independent of the site's file paths.
export default function FolderTiles() {
  const { media, add } = useSamples()
  const anchor = useRef<string | undefined>(undefined)
  const touch = useRef(false)
  const root = useRef<HTMLElement>(null)
  const [folders, setFolders] = useState(['Coast', 'Islands', 'Archive'])
  const [homes, setHomes] = useState(initial)
  const [folder, setFolder] = useState(rootFolder)
  const [name, rename] = useState<string>()
  const [kind, filter] = useState<(typeof kinds)[number]>('All')
  const [query, search] = useState('')
  const [selection, setSelection] = useState<string[]>([])
  function select(ids: string[]) {
    anchor.current = ids[0]
    setSelection(ids)
  }
  const [detail, open] = useState<Entry>()
  const [last, remember] = useState<{ homes: typeof initial; text: string }>()
  const term = query.trim().toLowerCase()
  const view = useRef({ folder, term, kind })
  view.current = { folder, term, kind }
  const home = (id: string) => homes[id] ?? rootFolder
  const track = useActiveTrack(folder)
  const matchesSearch = (label: string, place: string) =>
    !term || (label + ' ' + place).toLowerCase().includes(term)
  const matching = media.filter(
    ({ id, label, kind: type }) => (kind === 'All' || kind === type) && matchesSearch(label, home(id)),
  )
  // Counts describe what switching folders would show, even for empty destinations.
  const totals = new Map<string, number>()
  for (const { id } of matching) {
    const place = home(id)
    totals.set(place, (totals.get(place) ?? 0) + 1)
  }
  const visible = folder ? matching.filter(({ id }) => home(id) === folder) : matching
  const filtered = !!term || kind !== 'All'

  const current = detail ? visible.findIndex((item) => item.id === detail.id) : -1
  function step(direction: number) {
    const next = visible[current + direction]
    if (next) open(next)
  }
  function choose(event: MouseEvent, id: string) {
    if (carry.spent(event)) return
    const from = visible.findIndex((item) => item.id === anchor.current)
    if (event.shiftKey && from >= 0) {
      const to = visible.findIndex((item) => item.id === id)
      setSelection(visible.slice(Math.min(from, to), Math.max(from, to) + 1).map((item) => item.id))
      return
    }
    const additive = event.metaKey || event.ctrlKey || !event.detail || touch.current
    const next = additive
      ? selection.includes(id)
        ? selection.filter((key) => key !== id)
        : [...selection, id]
      : [id]
    anchor.current = next.includes(id) ? id : next.at(-1)
    setSelection(next)
  }

  function toggleFolder(place: string) {
    setFolder(place === folder ? rootFolder : place)
    select([])
    window.scrollTo(0, 0)
  }
  const canDrop = (ids: string[], to: string) => ids.some((id) => home(id) !== to)
  function move(ids: string[], to: string) {
    const moved = ids.filter((id) => home(id) !== to)
    if (!moved.length) return
    const next = { ...homes }
    for (const id of moved) next[id] = to
    remember({
      homes: Object.fromEntries(moved.map((id) => [id, home(id)])),
      text: count(moved.length) + (to ? ' moved to ' + to : ' removed from folder'),
    })
    setHomes(next)
    select([])
    open(undefined)
  }
  const carry = useCarry<string>(root, {
    parseId: (raw) => raw,
    holdMouse: true,
    dropTrack: track,
    background: (hit) => !!hit.closest('.folder-up .back-button, .folder-root'),
    chosen: selection,
    canDrop,
    onDrop: move,
    onKeep: select,
  })
  const chosen = carry.stack?.ids ?? selection
  const labels = new Set(folders.map((place) => place.toLowerCase()))
  const next = useFolderName(name ?? '', labels, { reserved: ['media library', 'remove from folder'] })
  function moveMenu(ids: string[]) {
    return (
      <Select
        aria-label="Move to"
        disabled={!ids.length}
        value=""
        onChange={(event) => move(ids, event.target.value.slice(1))}
      >
        <option value="" disabled>
          Move to…
        </option>
        {[...folders, rootFolder]
          .filter((place) => canDrop(ids, place))
          .map((place) => (
            <option key={place} value={'/' + place}>
              {place || 'Remove from folder'}
            </option>
          ))}
      </Select>
    )
  }
  return (
    <main
      className="study folder-study"
      ref={root}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || event.nativeEvent.isComposing || detail) return
        if (name !== undefined) rename(undefined)
        else if (selection.length) select([])
        else if (query) search('')
        else if (folder) toggleFolder(folder)
      }}
    >
      <header>
        {folder ? (
          <div className="folder-up" data-over={carry.stack?.over === rootFolder || undefined}>
            <BackHeading
              label="Back to media library"
              destination="Media library"
              onClick={() => {
                track.current
                  ?.querySelector<HTMLButtonElement>('[aria-pressed=true]')
                  ?.focus({ preventScroll: true })
                toggleFolder(folder)
              }}
            >
              {folder}
            </BackHeading>
          </div>
        ) : (
          <h1 className="folder-root" data-over={carry.stack?.over === rootFolder || undefined}>
            Media library
          </h1>
        )}
        <div className="folder-tools">
          <Button variant="ghost" onClick={() => rename('')}>
            <FolderPlus data-icon="inline-start" /> New folder
          </Button>
          <PickFile
            media
            label="Add"
            title={folder ? 'Add to ' + folder : 'Add to media library'}
            add={(picture) => {
              // Keep the destination chosen before decoding, even if the user browses away.
              add(picture)
              setHomes((current) => ({ ...current, [picture.url]: folder }))
              if (view.current.folder !== folder || view.current.term !== term || view.current.kind !== kind)
                return
              const clearKind = kind !== 'All' && kind !== picture.kind
              const clearSearch = !matchesSearch(picture.title, folder)
              if (clearKind) filter('All')
              if (clearSearch) search('')
              if (clearKind || clearSearch) select([])
            }}
          />
        </div>
      </header>
      <div className="media-browser">
        <MediaFilters
          results={{ kinds, active: kind }}
          filters={{
            query,
            search(value) {
              search(value)
              select([])
            },
            filter(value) {
              filter(value)
              select([])
            },
          }}
        />
        {name !== undefined && (
          <form
            className="folder-create"
            onSubmit={(event) => {
              event.preventDefault()
              if (!next.value) return
              setFolders([...folders, next.value])
              rename(undefined)
            }}
          >
            <Input
              autoFocus
              {...next.input}
              aria-label="Folder name"
              maxLength={80}
              value={name}
              onValueChange={rename}
              placeholder="Folder name"
            />
            <Button type="submit" disabled={!next.value}>
              Create
            </Button>
            <Button
              size="icon"
              variant="ghost"
              aria-label="Cancel new folder"
              onClick={() => rename(undefined)}
            >
              <X />
            </Button>
            {next.note}
          </form>
        )}
        <FolderShelf
          track={track}
          folders={new Map(folders.map((name) => [name, name]))}
          active={folder}
          totals={totals}
          kind={kind}
          filtered={filtered}
          over={carry.stack?.over}
          ineligible={(id) => !!carry.stack && !canDrop(carry.stack.ids, id)}
          toggle={toggleFolder}
        />
        {!!visible.length && (
          <div className="image-grid" onDragStart={(event) => event.preventDefault()}>
            {visible.map((item) => {
              const { id, label } = item
              const index = chosen?.indexOf(id) ?? -1
              return (
                <div className="folder-item" key={id}>
                  <button
                    type="button"
                    title={label}
                    aria-label={
                      label + ', ' + mediaTypeLabel(item.kind) + (!folder && home(id) ? ', ' + home(id) : '')
                    }
                    data-picture={id}
                    draggable={false}
                    data-carried={carry.stack?.ids.includes(id) || undefined}
                    aria-pressed={index >= 0}
                    onPointerDown={(event) => {
                      touch.current = event.pointerType !== 'mouse'
                      carry.begin(event, id)
                    }}
                    onClick={(event) => choose(event, id)}
                  >
                    <span className="media-thumb">
                      {item.preview}
                      <MediaBadge kind={item.kind} />
                      {index >= 0 && <span className="media-index">{index + 1}</span>}
                    </span>
                    <span className="item-title">{label}</span>
                  </button>
                  <Button
                    className="item-info"
                    variant="ghost"
                    size="icon"
                    aria-label={'Info for ' + label}
                    title="Info"
                    onClick={() => open(item)}
                  >
                    <Info />
                  </Button>
                  {term && !folder && home(id) && <small className="media-text">{home(id)}</small>}
                </div>
              )
            })}
          </div>
        )}
        {!visible.length && (
          <div className="folder-empty">
            {filtered ? 'No matching media' : folder ? 'Empty folder' : 'No media'}
            {(filtered || folder) && (
              <Button
                variant="outline"
                onClick={() => {
                  search('')
                  filter('All')
                  setFolder(rootFolder)
                }}
              >
                Clear filters
              </Button>
            )}
          </div>
        )}
      </div>
      {(!!selection.length || last) && (
        <div className="folder-dock">
          {selection.length ? (
            <>
              <span role="status">{selection.length} selected</span>
              <Button variant="ghost" onClick={() => select([])}>
                Cancel
              </Button>
              {moveMenu(selection)}
            </>
          ) : (
            last && (
              <>
                <span className="media-text" role="status">
                  {last.text}
                </span>
                <Button
                  variant="outline"
                  onClick={() => {
                    setHomes((current) => ({ ...current, ...last.homes }))
                    remember(undefined)
                  }}
                >
                  <Undo2 data-icon="inline-start" />
                  Undo
                </Button>
                <Button variant="ghost" size="icon" aria-label="Dismiss" onClick={() => remember(undefined)}>
                  <X />
                </Button>
              </>
            )
          )}
        </div>
      )}
      {detail && (
        <Dialog
          className="folder-view"
          width={480}
          title={detail.label}
          cancel={() => open(undefined)}
          onKeyDown={(event) => {
            if (event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return
            if ((event.target as Element).closest('input, select, video, audio')) return
            if (event.key === 'ArrowLeft') step(-1)
            if (event.key === 'ArrowRight') step(1)
          }}
        >
          <header>
            <strong className="media-text">{detail.label}</strong>
            <Button variant="ghost" size="icon" aria-label="Close preview" onClick={() => open(undefined)}>
              <X />
            </Button>
          </header>
          <div className="inspect-stage" data-interactive={!detail.picture || undefined}>
            <div className="inspect-media" key={detail.id}>
              {detail.render?.() ?? detail.picture?.render('')}
            </div>
            <MediaControls
              kind={detail.kind}
              description={
                detail.kind === 'Image' && detail.picture
                  ? 'Image · ' + detail.picture.width + ' × ' + detail.picture.height
                  : mediaTypeLabel(detail.kind)
              }
              previous={current > 0 ? () => step(-1) : undefined}
              next={current >= 0 && current < visible.length - 1 ? () => step(1) : undefined}
            />
          </div>
          <footer>
            <span className="media-text">{home(detail.id) || 'Media library'}</span>
            {moveMenu([detail.id])}
          </footer>
        </Dialog>
      )}
      <CarriedStack carry={carry} render={(id) => media.find((item) => item.id === id)?.preview} />
    </main>
  )
}
