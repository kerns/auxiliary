import { useState } from 'react'
import { CodeXml, Undo2 } from 'lucide-react'
import { Button } from '../../editor/Button'
import { Segments } from '../../editor/Segments'
import { MediaCollection, type Placement } from '../../editor/MediaCollection'
import { coast, CoastMedia, coastPictures, coastFolders, pictureFolders } from './CoastMedia'
import './study.css'
import './sequence.css'

const mixed = ['night-crossing', 'tide', 'green-cape', 'north-head'].map((ref) => ({ key: ref, ref }))
const initial = { 'Mixed media': mixed, 'Pictures only': mixed.filter((item) => item.ref !== 'tide') }
type List = keyof typeof initial

export default function Sequence() {
  const [field, select] = useState<List>('Mixed media')
  const [lists, set] = useState<Record<List, Placement[]>>(initial)
  const [previous, remember] = useState<Placement[]>()
  const [data, inspect] = useState(false)
  const items = lists[field]
  function change(next: Placement[]) {
    remember(items)
    set({ ...lists, [field]: next })
  }
  const [layout, show] = useState<'Grid' | 'Stack'>('Grid')
  return (
    <main className="study sequence">
      <header>
        <h1>Media collection</h1>
        <Segments label="Layout" options={['Grid', 'Stack']} value={layout} onChange={show} />
      </header>
      <CoastMedia items={items} grid={layout === 'Grid'} />
      <div className="settings">
        <Segments
          label="Example field"
          options={['Mixed media', 'Pictures only']}
          value={field}
          onChange={(next) => {
            select(next)
            remember(undefined)
          }}
        />
        <MediaCollection
          folders={field === 'Pictures only' ? pictureFolders : coastFolders}
          key={field}
          entries={field === 'Pictures only' ? coastPictures : coast}
          value={items}
          onChange={change}
        />
        <div className="collection-bar button-group">
          <Button
            variant="ghost"
            disabled={!previous}
            onClick={() => {
              if (previous) set({ ...lists, [field]: previous })
              remember(undefined)
            }}
          >
            <Undo2 data-icon="inline-start" /> Undo
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label="View data"
            title="View data"
            aria-pressed={data}
            onClick={() => inspect(!data)}
          >
            <CodeXml />
          </Button>
          <Button
            variant="outline"
            onClick={() => {
              change(initial[field])
              show('Grid')
            }}
          >
            Reset
          </Button>
        </div>
        {data && (
          <div>
            <small className="note">Unsaved data</small>
            <pre tabIndex={0}>{JSON.stringify(items, null, 2)}</pre>
          </div>
        )}
      </div>
    </main>
  )
}
