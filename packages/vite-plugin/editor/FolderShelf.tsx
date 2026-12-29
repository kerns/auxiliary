import { Folder } from 'lucide-react'
import { lazy, Suspense, type ReactNode, type RefObject } from 'react'
import { ChipTrack } from './ChipTrack'
import { MediaTypeIcon } from './MediaPreview'
import type { MediaItem } from './MediaBrowser'
import { useFolderPan } from './useFolderPan'
import './folder-shelf.css'

// Load the counter only when the shelf is visible.
const NumberFlow = lazy(() => import('@number-flow/react'))

export function FolderShelf({
  edit,
  track,
  folders,
  active,
  totals,
  kind,
  filtered,
  over,
  ineligible,
  toggle,
}: {
  edit?: ReactNode
  track: RefObject<HTMLDivElement | null>
  folders: ReadonlyMap<string, string>
  active: string
  totals: ReadonlyMap<string, number>
  kind: MediaItem['kind'] | 'All'
  filtered: boolean
  over?: string | undefined
  ineligible?: (id: string) => boolean
  toggle: (id: string) => void
}) {
  const pan = useFolderPan(track, folders.size)
  return (
    <div className="folder-shelf" {...pan}>
      <ChipTrack ref={track} label="Folders" spacing="spacious">
        {Array.from(folders, ([id, label]) => {
          const n = totals.get(id) ?? 0
          const unit = filtered ? (n === 1 ? 'match' : 'matches') : n === 1 ? 'item' : 'items'
          return (
            <div key={id} className="folder-chip">
              <button
                type="button"
                title={label}
                aria-pressed={id === active}
                aria-label={label + ', ' + n + ' ' + unit}
                data-drop={id}
                data-ineligible={ineligible?.(id) || undefined}
                data-over={over === id || undefined}
                onClick={() => toggle(id)}
              >
                <Folder aria-hidden="true" />
                <span className="media-text">{label}</span>
                <small data-zero={(filtered && !n) || undefined}>
                  {kind !== 'All' && <MediaTypeIcon kind={kind} />}
                  <Suspense fallback={n}>
                    <NumberFlow value={n} aria-hidden="true" respectMotionPreference />
                  </Suspense>
                </small>
              </button>
              {active === id && edit}
            </div>
          )
        })}
      </ChipTrack>
    </div>
  )
}
