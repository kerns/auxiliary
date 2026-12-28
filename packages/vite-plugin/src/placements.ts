import { linkIdentity, reserved, resolveReference, type Destinations } from './inline-links.js'
import { validLink } from './link-address.js'
import { parseJson, array } from './json.js'
import { DuplicateKey } from './errors.js'
import { parseTree, type Node, type ParseError } from 'jsonc-parser'
import { focusInCrop, pixels, whole, type Crop, type Focal } from './framing.js'
import type { ImageAsset, mediaSourceKinds } from './image-fields.js'

import type { MediaTheme } from './theme.js'

export type MediaSource = {
  alternate?: { theme: MediaTheme; thumbnail: string }
  id: string
  label: string
  kind: (typeof mediaSourceKinds)[number]
  thumbnail?: string
  views?: { id: string; label: string }[]
}
export type Placement = {
  key: string
  ref: string
  view?: string
  destination?: string
  caption?: string
  alt?: string
  decorative?: boolean
  frame?: { crop?: Crop; focal?: Focal }
  base?: string
}

function object(value: unknown, keys: string[], allowExtra: boolean): value is Record<string, unknown> {
  return (
    !!value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    (allowExtra || Object.keys(value).every((key) => keys.includes(key)))
  )
}

function tuple(value: unknown, length: number) {
  return (
    Array.isArray(value) &&
    value.length === length &&
    value.every((n) => Number.isFinite(n) && n >= 0 && n <= 1)
  )
}

export function rejectDuplicates(node: Node) {
  if (node.type === 'object') {
    const keys = (node.children ?? []).map((pair) => pair.children?.[0]?.value)
    if (new Set(keys).size !== keys.length) throw new DuplicateKey('Duplicate JSON key')
  }
  node.children?.forEach(rejectDuplicates)
}

// Only rewrite placements we fully understand. A future option must survive an older editor.
export function placements(raw: string, mode: 'read' | 'edit' = 'edit'): Placement[] {
  const errors: ParseError[] = []
  const tree = parseTree(raw, errors, { disallowComments: true, allowTrailingComma: false })
  if (errors.length || tree?.type !== 'array') throw Error('Expected a media array')
  rejectDuplicates(tree)
  let items: unknown
  try {
    items = parseJson(raw)
  } catch {
    throw Error('Invalid media JSON')
  }
  validate(items, mode)
  return items
}

function validate(items: unknown, mode: 'read' | 'edit'): asserts items is Placement[] {
  if (!array(items)) throw Error('Expected a media array')
  const seen = new Set<string>()
  for (const item of items) {
    if (
      !object(item, ['key', 'ref', 'view', 'destination', 'caption', 'alt', 'decorative', 'frame', 'base'], mode === 'read') ||
      typeof item.key !== 'string' ||
      !item.key.trim() ||
      seen.has(item.key) ||
      typeof item.ref !== 'string' ||
      !item.ref.trim() ||
      (item.view !== undefined && (typeof item.view !== 'string' || !item.view.trim())) ||
      [item.alt, item.caption].some((v) => v !== undefined && typeof v !== 'string') ||
      (item.decorative !== undefined && typeof item.decorative !== 'boolean')
    )
      throw Error('Check media placement keys, references and options')
    if (item.destination !== undefined) {
      if (typeof item.destination !== 'string' || !validLink(item.destination))
        throw Error('Choose a valid media destination')
      if (reserved(item.destination)) linkIdentity(item.destination)
    }
    seen.add(item.key)
    const { frame, base } = item
    if (
      frame === undefined
        ? base !== undefined
        : !object(frame, ['crop', 'focal'], mode === 'read') ||
          typeof base !== 'string' ||
          (frame.crop !== undefined && !tuple(frame.crop, 4)) ||
          (frame.focal !== undefined && !tuple(frame.focal, 2))
    )
      throw Error('Check the frame for ' + item.ref)
  }
}

export function checkPlacements(rows: Placement[], assets: ImageAsset[], sources: MediaSource[], linked = false) {
  for (const { ref, view, frame, base, alt, decorative, destination } of rows) {
    if (destination && !linked) throw Error('Enable destinations for this media collection')
    const image = assets.find((a) => a.id === ref)
    const source = image ? undefined : sources.find((p) => p.id === ref)
    if (view !== undefined && (source?.kind !== 'Live' || !source.views?.some((v) => v.id === view)))
      throw Error('Choose an available view for ' + ref)
    if (!image) {
      if (!source) throw Error('Missing media: ' + ref)
      if (frame || alt !== undefined || decorative !== undefined) throw Error('Expected a picture: ' + ref)
    } else if (frame) {
      const crop = frame.crop ?? whole
      const region = pixels(crop, image)
      if (
        image.revision !== base ||
        region.width < 1 ||
        region.height < 1 ||
        focusInCrop(crop, frame.focal).outside
      )
        throw Error('Review the crop for ' + ref)
    }
  }
}

export function publicRows(rows: Placement[], linked = false, links?: Destinations) {
  return rows.map(({ key, ref, view, caption, alt, decorative, frame, destination }) => ({
    ...(linked && destination && { destination: reserved(destination) ? resolveReference(destination, links)?.href : destination }),
    key,
    ref,
    ...(view && { view }),
    caption,
    alt,
    decorative,
    frame: frame && { crop: frame.crop, focal: frame.focal },
  }))
}
