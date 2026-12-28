import { focusInCrop, pixels, whole, type Crop, type Focal } from './framing.js'
import { array, object, text } from './json.js'
import type { Values } from './fields.js'

import type { MediaTheme } from './theme.js'

export type AlternateImage = {
  theme: MediaTheme
  src: string
  thumbnail?: string
  width: number
  height: number
}

export type ImageAsset = {
  alternate?: AlternateImage & { revision: string }
  key: string
  id: string
  src: string
  thumbnail?: string
  width: number
  height: number
  revision: string
}
// The two renditions share all crop and focus coordinates. Only the editor
// response carries a computed revision. Never trust one supplied by a file.
function localPicture(value: unknown): value is string {
  return text(value) && /^\/(?:[a-zA-Z0-9_.-]+\/)*[a-zA-Z0-9_.-]+\.(?:avif|gif|jpe?g|png|svg|webp)$/i.test(value) &&
    !value.split('/').some(part => part === '.' || part === '..')
}

export function validAlternateImage(item: Record<string, unknown>, wire = false) {
  const alt = item.alternate
  if (alt === undefined) return true
  return object(alt) && (alt.theme === 'light' || alt.theme === 'dark') &&
    text(item.src) && localPicture(alt.src) && alt.src !== item.src &&
    pictureKind(alt.src) === pictureKind(item.src) &&
    alt.width === item.width && alt.height === item.height &&
    (alt.thumbnail === undefined || (localPicture(alt.thumbnail) && alt.thumbnail !== item.thumbnail)) &&
    Object.keys(alt).every(k => ['theme', 'src', 'width', 'height', 'thumbnail'].includes(k) || (wire && k === 'revision')) &&
    (!wire || (text(alt.revision) && /^[a-f0-9]{64}$/.test(alt.revision)))
}

export function validAlternatePoster(item: Record<string, unknown>, picture: (value: unknown) => boolean = localPicture) {
  const alt = item.alternate
  return alt === undefined || (object(alt) && (alt.theme === 'light' || alt.theme === 'dark') &&
    picture(item.thumbnail) && picture(alt.thumbnail) && alt.thumbnail !== item.thumbnail &&
    Object.keys(alt).every(k => k === 'theme' || k === 'thumbnail'))
}

export const mediaSourceKinds = ['Video', 'Audio', 'Live'] as const
// IDs can contain punctuation. Keep the whole ID opaque and use a namespace
// that cannot overlap image keys. JSON imports widen the kind to string.
export function mediaSourceFields({ kind, id }: { kind: string; id: string }): [string, string] {
  const prefix = 'media:' + kind + ':' + id + ':'
  return [prefix + 'Title', prefix + 'Credit']
}

export function isSourceMetadata(key: string) {
  return /^media:(Live|Video|Audio):.+:(Title|Credit)$/s.test(key)
}

// Registered recordings have stable IDs but no image key. Keep kinds distinct
// so replacing a video with an audio item doesn't inherit its Trash entry.
export function recordingKey(source: { id: string; kind: (typeof mediaSourceKinds)[number] }) {
  return source.kind === 'Live' ? undefined : source.kind + ':' + source.id
}

export function trashKeys({
  assets,
  sources,
}: {
  assets: Pick<ImageAsset, 'id' | 'key'>[]
  sources?: ImageView['sources']
}) {
  const keys = new Map(assets.map(({ id, key }) => [id, key]))
  for (const source of sources ?? []) {
    const key = recordingKey(source)
    if (key) keys.set(source.id, key)
  }
  return keys
}

export function isMediaSourceKind(kind: unknown): kind is (typeof mediaSourceKinds)[number] {
  return mediaSourceKinds.some((value) => kind === value)
}

// Only the site binds view IDs to code. Labels can change independently.
export function validViews(kind: unknown, views: unknown) {
  if (views === undefined) return true
  if (kind !== 'Live' || !array(views) || !views.length) return false
  const ids = new Set<string>()
  for (const view of views) {
    if (
      !object(view) ||
      Object.keys(view).some((key) => key !== 'id' && key !== 'label') ||
      !text(view.id) ||
      !/^[a-zA-Z0-9_-]+$/.test(view.id) ||
      ids.has(view.id) ||
      !text(view.label) ||
      !view.label.trim() ||
      /[\r\n\0]/.test(view.label)
    )
      return false
    ids.add(view.id)
  }
  return true
}

export type ImageView = {
  importRevision?: string
  collection?: string
  destinations?: Record<string, string>
  sources?: import('./placements.js').MediaSource[]
  key?: string
  optional?: true
  folders?: boolean
  assets: ImageAsset[]
  defaults: Values
  incompleteUses?: boolean
  uses: { id: string; page: string; target?: string; trashed?: boolean; key: string; placement?: string }[]
}

export function pictureKind(src: string) {
  return src.toLowerCase().endsWith('.svg') ? 'SVG' : 'Image'
}

export const frameKeys = (key: string) => [key + 'Crop', key + 'Focus', key + 'Base']

function coordinates(text: string, count: 4): Crop
function coordinates(text: string, count: 2): Focal
function coordinates(text: string, count: 4 | 2): readonly number[] {
  const values = text.trim().split(/\s+/).map(Number)
  if (values.length !== count || !values.every((n) => Number.isFinite(n) && n >= 0 && n <= 1))
    throw Error('Check image coordinates')
  return values
}

// Edges and focus are measured on the entire original. Empty strings mean automatic.
export function readFrame(values: Values, key: string, asset: ImageAsset) {
  const [edges, point, base] = frameKeys(key).map((k) => values[k])
  if (typeof edges !== 'string' || typeof point !== 'string' || typeof base !== 'string')
    throw Error('Missing framing fields for ' + key)
  if (edges || point ? base !== asset.revision : base !== '')
    throw Error('The original changed. Review the crop for ' + key)
  const crop = edges ? coordinates(edges, 4) : undefined
  const focal = point ? coordinates(point, 2) : undefined
  const region = pixels(crop ?? whole, asset)
  if (region.width < 1 || region.height < 1 || focusInCrop(crop ?? whole, focal).outside)
    throw Error('Check crop and focal point for ' + key)
  return { crop, focal }
}

export function frameValues(
  key: string,
  asset: ImageAsset,
  frame: { crop?: Crop | undefined; focal?: Focal | undefined },
): Values {
  const { crop, focal } = frame
  const tuple = (values?: readonly number[]) => values?.map((v) => Number(v.toFixed(8))).join(' ') ?? ''
  return {
    [key + 'Crop']: tuple(crop),
    [key + 'Focus']: tuple(focal),
    [key + 'Base']: crop || focal ? asset.revision : '',
  }
}
