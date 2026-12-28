import { prints } from '../Print'
import type { Placement } from './mediaDetail'

export type MediaView = { selected?: number | undefined; use?: string | undefined; crop?: boolean }
const keys = ['aux_media', 'aux_use', 'aux_media_panel'] as const

export function readMediaView(placements: Placement[]): MediaView {
  const params = new URLSearchParams(location.search)
  if (keys.some((key) => params.getAll(key).length > 1)) return {}
  const selected = prints.findIndex((picture) => picture.id === params.get('aux_media'))
  if (selected < 0) return {}
  const use = params.get('aux_use')
  const panel = params.get('aux_media_panel')
  // A stale placement must never open the original's default crop instead.
  if (use !== null && !placements.some((item) => item.asset === selected && item.id === use))
    return { selected }
  return { selected, use: use ?? undefined, crop: panel === 'crop' }
}

export function writeMediaView({ selected, use, crop }: MediaView) {
  const url = new URL(location.href)
  for (const key of keys) url.searchParams.delete(key)
  // Local files exist only in this tab. Never put a filename or blob URL in a link.
  const id = selected === undefined ? undefined : prints[selected]?.id
  if (id) {
    url.searchParams.set('aux_media', id)
    if (use) url.searchParams.set('aux_use', use)
    if (crop) url.searchParams.set('aux_media_panel', 'crop')
  }
  history.replaceState(history.state, '', url)
}
