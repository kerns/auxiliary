import { IconSelect } from './IconSelect'
import type { Carry } from './mediaCarry'
import { useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { FolderShelf } from './FolderShelf'
import { useActiveTrack } from './ChipTrack'
import { home, type FolderIndex } from '../src/folders'
import type { MediaSource } from '../src/placements'
import { recordingKey } from '../src/image-fields'
import { AudioLines, Check, Film, Info, LayoutGrid, List, Search, Shapes } from 'lucide-react'
import type { AgentContext } from './agentContext'
import { ScopedContext } from './ContextButton'
import { Button } from './Button'
import { Segments } from './Segments'
import { MediaBadge, MediaTypeIcon, mediaTypeLabel, useMediaPreview } from './MediaPreview'
import { Input } from './Input'
import { ChangeDot } from './ChangeDot'
import './media-browser.css'

// The caller supplies permitted entries and still thumbnails. Browsing never mounts a live component.
export type MediaItem = {
  id: string
  label: string
  kind: 'Image' | 'SVG' | MediaSource['kind']
  catalogLabel?: string
  views?: MediaSource['views']
  location?: string
  preview: ReactNode
  alternate?: { theme: import('../src/theme').MediaTheme; preview: ReactNode }
  context?: AgentContext | undefined
  detail?: string | undefined
  /** The site named no kind for it: none is announced. */
  untyped?: boolean | undefined
  disabled?: boolean
  trashed?: boolean
  changed?: boolean
}

export const mediaKinds = ['Image', 'Video', 'Audio', 'SVG', 'Live'] as const
const sourceIcons = { Audio: AudioLines, Video: Film, Live: Shapes }

export function sourceTile(source: MediaSource, trash?: ReadonlyMap<string, string>): MediaItem {
  const Icon = sourceIcons[source.kind]
  const key = recordingKey(source)
  return {
    id: source.id,
    label: source.label,
    catalogLabel: source.label,
    kind: source.kind,
    views: source.views,
    trashed: !!key && trash?.get(source.id) === key,
    ...(source.alternate && { alternate: {
      theme: source.alternate.theme,
      preview: <img draggable={false} alt="" loading="lazy" src={source.alternate.thumbnail} />,
    } }),
    preview: source.thumbnail ? (
      <img draggable={false} alt="" loading="lazy" src={source.thumbnail} />
    ) : (
      <Icon aria-hidden="true" size={20} style={{ placeSelf: 'center' }} />
    ),
  }
}

type Props = {
  uploadTile?: ReactNode
  items: MediaItem[]
  selected?: readonly string[] | undefined
  multiple?: boolean
  onChoose: (id: string, group: MediaItem[], event: MouseEvent, touch: boolean) => void
}

type Organizer = {
  disabled: boolean
  carry: Carry<string> | undefined
  open: (id: string, group: MediaItem[]) => void
}

// Keep pagination separate from the result order used by Info and range selection.
function useMediaBatch(scope: string, returning: number) {
  const size = 24
  const initial = size * (1 + Math.floor(Math.max(0, returning) / size))
  const [batch, set] = useState({ scope, limit: initial })
  if (batch.scope !== scope) set({ scope, limit: initial })
  const limit = batch.scope === scope ? batch.limit : initial
  return { limit, more: () => set({ scope, limit: limit + size }) }
}

export function Tiles({
  preview,
  uploadTile,
  items,
  selected,
  multiple,
  onChoose,
  batch: { limit, more },
  organize,
  entryView,
}: Props & {
  preview: ReturnType<typeof useMediaPreview>
  batch: ReturnType<typeof useMediaBatch>
  organize?: Organizer
  entryView?: 'List' | 'Grid' | undefined
}) {
  const touch = useRef(false)
  const rows = entryView === 'List'
  return (
    <>
      <div className={rows ? 'entry-choices' : 'image-grid'}>
        {uploadTile}
        {items.slice(0, limit).map((item) => {
          const carry = organize?.carry
          const index = selected?.indexOf(item.id) ?? -1
          const tile = (
            <button
              title={item.label}
              type="button"
              key={item.id}
              data-media-id={item.id}
              data-picture={carry && item.id}
              data-carried={carry?.stack?.ids.includes(item.id) || undefined}
              onDragStart={(event) => event.preventDefault()}
              onPointerDown={(event) => {
                touch.current = event.pointerType === 'touch'
                carry?.begin(event, item.id)
              }}
              aria-pressed={selected && index >= 0}
              aria-description={
                [
                  !item.untyped && item.detail !== mediaTypeLabel(item.kind) && mediaTypeLabel(item.kind),
                  item.location,
                  multiple && index >= 0 && 'Selection ' + (index + 1),
                ]
                  .filter(Boolean)
                  .join(', ') || undefined
              }
              disabled={item.disabled || organize?.disabled}
              onClick={(event) => {
                if (!carry?.spent(event)) onChoose(item.id, items, event, touch.current)
              }}
            >
              <span className="media-thumb">
                {preview.thumbnail(item)}
                {!entryView && <MediaBadge kind={item.kind} />}
                {entryView === 'Grid' && !multiple && index >= 0 && <Check className="media-index" aria-hidden="true" />}
                {!rows && multiple && index >= 0 && (
                  <span className="media-index" aria-hidden="true">
                    {index + 1}
                  </span>
                )}
              </span>
              <span className={rows ? 'entry-name' : 'media-name'}>
                <span>{item.label}</span> <ChangeDot changed={item.changed} />
              </span>
              {(item.detail || item.location) && (
                <small title={item.location} aria-hidden={!item.detail}>
                  {item.detail}
                  {item.location && (
                    <span aria-hidden="true">
                      {item.detail ? ' · ' : ''}
                      {item.location}
                    </span>
                  )}
                </small>
              )}
              {rows && index >= 0 && (multiple
                ? <span className="entry-index" aria-hidden="true">{index + 1}</span>
                : <Check aria-hidden="true" size={18} />)}
            </button>
          )
          if (!organize && !item.context && !item.alternate) return tile
          return (
            <div className={organize || item.context ? 'library-item' : 'paired-tile'} key={item.id}>
              {tile}
              {item.alternate && preview.toggle(item.id, item.label)}
              {item.context && <ScopedContext subject={item.label} context={item.context} />}
              {organize && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="item-info touch-target"
                  aria-label={'Info for ' + item.label}
                  title={'Info for ' + item.label}
                  onClick={() => organize.open(item.id, items)}
                >
                  <Info />
                </Button>
              )}
            </div>
          )
        })}
      </div>
      {items.length > limit && (
        <Button variant="outline" onClick={more}>
          Show more
        </Button>
      )}
    </>
  )
}

type Kind = 'All' | MediaItem['kind']

export function useMediaFilter(returnTo?: string) {
  const [query, search] = useState('')
  const [kind, filter] = useState<Kind>('All')
  return { query, search, kind, filter, returnTo }
}

type Filters = ReturnType<typeof useMediaFilter>

export function useMediaResults(
  items: MediaItem[],
  filters: Filters,
  folders: FolderIndex | undefined,
  folder: string,
) {
  const { query, kind } = filters
  items = items.filter((item) => !item.trashed)
  const present = new Set(items.map((item) => item.kind))
  const kinds: Kind[] = ['All', ...mediaKinds.filter((type) => present.has(type))]
  const active = kinds.includes(kind) ? kind : 'All'
  const term = query.trim().toLowerCase()
  const filtered = !!term || active !== 'All'
  const totals = new Map<string, number>()
  const visible: MediaItem[] = []
  const activeFolder = folders?.folders.has(folder) ? folder : ''
  for (const item of items) {
    if (active !== 'All' && active !== item.kind) continue
    const location = home(folders, item.id)
    if (term && ![item.label, item.id, location, item.catalogLabel].join(' ').toLowerCase().includes(term)) continue
    const id = folders?.filed.get(item.id)
    if (id) totals.set(id, (totals.get(id) ?? 0) + 1)
    if (!activeFolder || id === activeFolder)
      visible.push(!activeFolder && location ? { ...item, location } : item)
  }
  const scope = JSON.stringify([activeFolder, active, term])
  const batch = useMediaBatch(
    scope,
    visible.findIndex((item) => item.id === filters.returnTo),
  )
  return { kinds, active, filtered, totals, visible, scope, batch, activeFolder }
}

export function MediaFilters({
  filters: { query, search, filter },
  results: { kinds, active },
  plain,
}: {
  filters: { query: string; search: (value: string) => void; filter: (kind: Kind) => void }
  results: { kinds: readonly Kind[]; active: Kind }
  plain?: boolean | undefined
}) {
  return (
    <div className="media-filters">
      <Search aria-hidden="true" size={16} />
      <Input
        type="search"
        aria-label={plain ? 'Search' : 'Search media'}
        placeholder="Search"
        value={query}
        onValueChange={search}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.nativeEvent.isComposing) event.preventDefault()
        }}
      />
      {kinds.length > 2 && (
        <IconSelect
          label="Media type"
          value={active}
          onChange={filter}
          items={kinds.map((kind) => ({
            value: kind,
            hideTriggerIcon: kind === 'All',
            label: kind,
            icon:
              kind === 'All' ? <LayoutGrid aria-hidden="true" size={15} /> : <MediaTypeIcon kind={kind} />,
          }))}
        />
      )}
    </div>
  )
}

export function MediaBrowser({
  items,
  filters,
  folders,
  addImage,
  entries,
  ...selection
}: Props & { filters: Filters; folders?: FolderIndex | undefined; addImage?: ReactNode; entries?: 'titles' | 'posters' | undefined }) {
  const [folder, activate] = useState('')
  const [view, setView] = useState<'List' | 'Grid'>('List')
  const entryView = entries === 'posters' ? view : entries ? 'List' : undefined
  const results = useMediaResults(items, filters, folders, folder)
  const { activeFolder, visible, batch } = results
  const preview = useMediaPreview(results.scope)
  const track = useActiveTrack(activeFolder)
  if (folder !== activeFolder) activate('')
  return (
    <div className="media-browser" data-entry-view={entryView}>
      <div className="folder-toolbar">
        <div className="media-tools">
          <MediaFilters filters={filters} results={results} plain={!!entries} />
          {entries === 'posters' && (
            <Segments label="View" options={['List', 'Grid']} roving value={view} onChange={setView}
              icons={{ List: <List />, Grid: <LayoutGrid /> }} />
          )}
          {addImage}
        </div>
        {!!folders?.folders.size && (
          <FolderShelf
            folders={folders.folders}
            track={track}
            active={activeFolder}
            totals={results.totals}
            kind={results.active}
            filtered={results.filtered}
            toggle={(id) => activate(id === activeFolder ? '' : id)}
          />
        )}
      </div>
      {!visible.length && !selection.uploadTile ? (
        <small role="status">
          {results.filtered ? (entries ? 'No matches' : 'No matching media') : activeFolder ? 'Empty folder' : entries ? 'Nothing here yet' : 'No media yet'}
        </small>
      ) : (
        <Tiles preview={preview} items={visible} batch={batch} entryView={entryView} {...selection} />
      )}
    </div>
  )
}
