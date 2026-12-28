import { ContrastIcon } from './ContrastIcon'
import { useContext, useState } from 'react'
import { mediaForTheme, type MediaTheme } from '../src/theme'
import { PreviewTheme } from './useSiteTheme'
import { AudioLines, ChevronLeft, ChevronRight, Image, Play, createLucideIcon } from 'lucide-react'
import type { MediaItem } from './MediaBrowser'
import { Button } from './Button'
import './media-preview.css'

const CircleSpeedLines = createLucideIcon('CircleSpeedLines', [
  ['circle', { cx: '15', cy: '12', r: '7', key: 'circle' }],
  ['path', { d: 'M4 8h1M1 12h3M4 16h1', key: 'speed' }],
])
const BezierCurve = createLucideIcon('BezierCurve', [
  ['path', { d: 'M3 17C3 11 7 6 12 6S21 11 21 17', key: 'curve' }],
  ['path', { d: 'M3 6h18', strokeWidth: '1.5', key: 'handles' }],
  ['circle', { cx: '3', cy: '6', r: '1', fill: 'currentColor', key: 'left' }],
  ['circle', { cx: '21', cy: '6', r: '1', fill: 'currentColor', key: 'right' }],
  [
    'path',
    { d: 'M10 4h4v4h-4zM1 17h4v4H1zM19 17h4v4h-4z', fill: 'currentColor', strokeWidth: '1', key: 'nodes' },
  ],
])
const typeIcons = { Image, Audio: AudioLines, Video: Play, SVG: BezierCurve, Live: CircleSpeedLines }

export function mediaTypeLabel(kind: MediaItem['kind']) {
  return kind === 'Live' ? 'Live component' : kind
}

export function MediaTypeIcon({ kind }: { kind: MediaItem['kind'] }) {
  const Icon = typeIcons[kind]
  return <Icon aria-hidden="true" size={15} fill={kind === 'Video' ? 'currentColor' : 'none'} />
}

// A preview belongs to this view only. It never selects an item or edits its placement.
export function useMediaPreview(scope?: string, preferred?: MediaTheme) {
  const theme = useContext(PreviewTheme)
  const [choice, show] = useState<{ scope: typeof scope; id: string; theme: MediaTheme }>()
  if (choice && (!theme || choice.scope !== scope)) show(undefined)
  function themeFor(id: string) {
    return choice?.id === id ? choice.theme : preferred ?? theme ?? 'light'
  }
  function thumbnail(item: MediaItem) {
    return mediaForTheme(item, themeFor(item.id)).preview
  }
  function toggle(id: string, label: string) {
    const next = themeFor(id) === 'dark' ? 'light' : 'dark'
    const action = 'Preview ' + next + ' version of ' + label
    return (
      <Button
        variant="ghost"
        size="icon"
        className="theme-preview touch-target"
        aria-label={action}
        title={action}
        onClick={() => show({ scope, id, theme: next })}
      >
        <ContrastIcon next={next} />
      </Button>
    )
  }
  return { themeFor, thumbnail, toggle }
}

export function MediaBadge({ kind, description }: { kind: MediaItem['kind']; description?: string }) {
  const label = description ?? mediaTypeLabel(kind)
  return (
    <span className="item-kind" role="img" aria-hidden={!description} aria-label={label} title={label}>
      <MediaTypeIcon kind={kind} />
    </span>
  )
}

export function MediaControls({
  kind,
  description,
  previous,
  next,
}: {
  kind: MediaItem['kind']
  description?: string
  previous: (() => void) | undefined
  next: (() => void) | undefined
}) {
  return (
    <div className="media-controls">
      {(previous || next) && (
        <div
          className="button-pair"
          role="group"
          aria-label="Browse media"
          onKeyDown={(event) => {
            if (event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return
            if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
            event.preventDefault()
            event.stopPropagation()
            if (event.key === 'ArrowLeft') previous?.()
            else next?.()
          }}
        >
          <Button
            size="icon"
            variant="ghost"
            aria-label="Previous item"
            disabled={!previous}
            onClick={previous}
          >
            <ChevronLeft />
          </Button>
          <Button size="icon" variant="ghost" aria-label="Next item" disabled={!next} onClick={next}>
            <ChevronRight />
          </Button>
        </div>
      )}
      <MediaBadge kind={kind} description={description ?? mediaTypeLabel(kind)} />
    </div>
  )
}
