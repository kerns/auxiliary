import type { BlockTarget } from './PickerSession'
import { useState } from 'react'
import { setView, useEditorLocation } from './location'
import { sourceTile } from './MediaBrowser'
import { Undo2 } from 'lucide-react'
import { mediaSourceFields, pictureKind, readFrame, type ImageView } from '../src/image-fields'
import { placements, checkPlacements, type Placement } from '../src/placements'
import { imagePreviews, source } from './ImageField'
import { folderKey, readFolders } from '../src/folders'
import { Button } from './Button'
import { MediaCollection, type Entry } from './MediaCollection'

export default function CollectionField({
  view,
  block,
  value,
  onChange,
}: {
  view: ImageView
  block?: BlockTarget
  value: string
  onChange: (value: string) => void
}) {
  const [undo, remember] = useState<{ before: string; after: string }>()
  const { placement, mode } = useEditorLocation()
  const { assets, defaults, sources = [] } = view
  const folders = view.folders ? readFolders(defaults[folderKey]) : undefined
  const entries = assets.map((asset): Entry => {
    const title = String(defaults[asset.key + 'Title'] ?? '').trim()
    const entry: Entry = {
      id: asset.id,
      label: title || asset.id,
      kind: pictureKind(asset.src),
      picture: source(asset),
      revision: asset.revision,
      trashed: folders?.trash.get(asset.id) === asset.key,
      preview: null,
    }
    try {
      entry.defaults = readFrame(defaults, asset.key, asset)
    } catch {
      entry.disabled = true
      entry.detail = 'Review the original in the library'
    }
    if (asset.alternate) entry.alternatePicture = source(asset.alternate)
    return { ...entry, ...imagePreviews(asset, entry.defaults ?? {}) }
  })
  for (const source of sources) {
    const title = defaults[mediaSourceFields(source)[0]]
    entries.push({
      ...sourceTile(source, folders?.trash),
      label: (typeof title === 'string' && title.trim()) || source.label,
    })
  }

  let rows: Placement[]
  try {
    rows = placements(value)
  } catch {
    return <p role="alert">This collection has unsupported data. Review the source file</p>
  }
  const field = view.collection
  const target =
    field && placement?.focus === field
      ? rows.find(({ key, ref }) => key === placement.use && ref === placement.ref)
      : undefined
  let warning
  try {
    checkPlacements(rows, assets, sources, !!view.destinations)
  } catch (error) {
    warning = (error as Error).message
  }

  return (
    <>
      {!block && placement && !target && <p role="status">This use is no longer in the collection</p>}
      {warning && <p role="alert">{warning}</p>}
      <MediaCollection
        block={block}
        folders={folders}
        entries={entries}
        destinations={view.destinations}
        value={rows}
        focusKey={target?.key}
        onChange={(next) => {
          const after = JSON.stringify(next)
          remember({ before: value, after })
          onChange(after)
          if (target && !next.some(({ key, ref }) => key === target.key && ref === target.ref)) setView(mode)
        }}
      />
      {undo?.after === value && (
        <Button
          variant="ghost"
          onClick={() => {
            onChange(undo.before)
            remember(undefined)
          }}
        >
          <Undo2 data-icon="inline-start" /> Undo
        </Button>
      )}
    </>
  )
}
