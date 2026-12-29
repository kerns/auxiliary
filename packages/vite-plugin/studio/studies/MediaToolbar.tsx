import { useRef, useState } from 'react'
import { RotateCcw } from 'lucide-react'
import { Button } from '../../editor/Button'
import { useActiveTrack } from '../../editor/ChipTrack'
import { CopyScope } from '../../editor/ContextButton'
import { Dialog } from '../../editor/Dialog'
import { FolderShelf } from '../../editor/FolderShelf'
import { Input } from '../../editor/Input'
import { MediaActions, newFolderDrop, trashDrop } from '../../editor/MediaActions'
import { useMediaPreview } from '../../editor/MediaPreview'
import { Tiles, type MediaItem } from '../../editor/MediaBrowser'
import { CarriedStack, useCarry } from '../../editor/mediaCarry'
import { Segments } from '../../editor/Segments'
import { useFolderName } from '../../editor/useFolderName'
import { coastPictures, pictureFolders } from './CoastMedia'
import '../../editor/style.css'
import './study.css'
import './media-toolbar.css'

const treatments = ['Outline', 'Filled'] as const
// Compare both glyphs on light, busy and mid-gray backgrounds.
const samples: MediaItem[] = [
  ...coastPictures.slice(0, 3),
  ...['Paper', 'Halftone', 'Graphite'].map((label): MediaItem => ({
    id: label, label, kind: 'Image', preview: <span className="proof-print" data-print={label} />,
  })),
  ...coastPictures.slice(3),
]
const initial = {
  folders: new Map([...pictureFolders.folders, ['proofs', 'Proofs']]),
  homes: new Map([...pictureFolders.filed, ...samples.slice(3, 6).map(({ id }) => [id, 'proofs'] as const)]),
}

export default function MediaToolbar() {
  const root = useRef<HTMLElement>(null)
  const [ink, changeInk] = useState<(typeof treatments)[number]>('Outline')
  const [library, update] = useState(initial)
  const [active, filter] = useState('')
  const preview = useMediaPreview(active)
  const [selection, select] = useState(['low-water'])
  const [panel, show] = useState('')
  const [name, rename] = useState('')
  const { folders, homes } = library
  const folder = useFolderName(name, new Set([...folders.values()].map(label => label.toLowerCase())))
  const track = useActiveTrack(active)
  const totals = new Map<string, number>()
  for (const id of homes.values()) totals.set(id, (totals.get(id) ?? 0) + 1)
  const items = samples.filter(({ id }) => homes.has(id) && (!active || active === homes.get(id)))
    .map(item => ({ ...item, location: folders.get(homes.get(item.id) ?? '') ?? 'No folder',
      context: { media: { id: item.id, kind: item.kind } } }))
  function close() {
    show('')
    rename('')
  }
  function apply(ids: string[], to: string) {
    const next = { homes: new Map(homes), folders: new Map(folders) }
    if (to === newFolderDrop) {
      if (!folder.value) return
      to = crypto.randomUUID()
      next.folders.set(to, folder.value)
    }
    for (const id of ids) {
      if (to === trashDrop) next.homes.delete(id)
      else next.homes.set(id, to)
    }
    update(next)
    filter('')
    select([])
    close()
  }
  function act(ids: string[], to: string) {
    if (to === newFolderDrop || to === trashDrop) {
      select(ids)
      show(to)
    } else apply(ids, to)
  }
  const eligible = (ids: string[], to: string) => ids.some(id => homes.get(id) !== to)
  const carry = useCarry(root, {
    parseId: raw => raw, chosen: selection, holdMouse: true, dropTrack: track,
    canDrop: eligible, onDrop: act, onKeep: select,
  })
  const drag = carry.stack
  const chosen = drag?.ids ?? selection
  const detail = items.find(item => item.id === panel)
  const count = selection.length + (selection.length === 1 ? ' item' : ' items')
  const title = detail?.label ?? (panel === trashDrop ? 'Delete ' + count + '?' : 'Move ' + count + ' to a new folder')
  return (
    <main ref={root} className="study toolbar-study" data-ink={ink}
      onKeyDown={e => { if (!panel && e.key === 'Escape' && !drag) select([]) }}>
      <header>
        <h1>Media</h1>
        <Button variant="ghost" onClick={() => { update(initial); filter(''); select(['low-water']) }}>
          <RotateCcw data-icon="inline-start" /> Reset
        </Button>
      </header>
      <div className="ink-options">
        <span>Copy icon</span>
        <Segments label="Copy icon" options={treatments} value={ink} onChange={changeInk} roving />
      </div>
      <div className="media-browser">
        <FolderShelf track={track} folders={folders} active={active} totals={totals} kind="All"
          filtered={false} over={drag?.over} ineligible={id => !!drag && !eligible(chosen, id)}
          toggle={id => { filter(active === id ? '' : id); select([]) }} />
        <CopyScope.Provider value={{ sketch: 'Media toolbar' }}>
          <Tiles preview={preview} items={items} multiple selected={chosen} batch={{ limit: samples.length, more() {} }}
            organize={{ carry, disabled: false, open: show }}
            onChoose={id => select(selection.includes(id) ? selection.filter(key => key !== id) : [...selection, id])} />
        </CopyScope.Provider>
        {!items.length && <p role="status">No items</p>}
      </div>
      {!panel && (
        <MediaActions
          selected={selection}
          drag={drag}
          canUnfile={eligible(chosen, '')}
          clear={() => select([])}
          act={act}
        />
      )}
      {panel && (
        <Dialog className="library-dialog toolbar-prompt" title={title} cancel={close}>
          <strong>{title}</strong>
          {detail ? (
            <><div className="media-thumb">{detail.preview}</div><Button onClick={close}>Done</Button></>
          ) : (
            <form onSubmit={e => { e.preventDefault(); apply(selection, panel) }}>
              {panel === newFolderDrop && <>
                <Input {...folder.input} autoFocus aria-label="Folder name" placeholder="Folder name"
                  value={name} onValueChange={rename} maxLength={80} />
                {folder.note}
              </>}
              <div className="actions button-group">
                <Button variant="outline" onClick={close}>Cancel</Button>
                <Button type="submit" disabled={panel === newFolderDrop && !folder.value}>
                  {panel === newFolderDrop ? 'Create folder' : 'Delete'}
                </Button>
              </div>
            </form>
          )}
        </Dialog>
      )}
      <CarriedStack carry={carry} render={id => items.find(item => item.id === id)?.preview} />
    </main>
  )
}
