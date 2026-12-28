import { useEffect, useState } from 'react'
import { object, parseJson } from '../../src/json'
import { Crop, Image as ImageIcon } from 'lucide-react'
import { Button } from '../../editor/Button'
import { PickFile, type Picture } from '../Pictures'
import { prints } from '../Print'
import { FrameEditor, Framed, sizes, type Framing } from './Framing'

const spots = ['Cover', 'Inset'] as const
type Spot = (typeof spots)[number]
const sample = 'north-head-v1'
const initial: Record<Spot, Framing> = {
  Cover: { crop: [0.07, 0.1, 0.93, 0.9] },
  Inset: { crop: [0.04, 0.12, 0.43, 0.77] },
}

function isFraming(value: unknown): value is Framing {
  if (!object(value)) return false
  const { crop, focal, lock } = value
  const unit = (n: unknown): n is number => typeof n === 'number' && n >= 0 && n <= 1
  if (lock !== undefined && (typeof lock !== 'string' || !Object.hasOwn(sizes, lock))) return false
  if (focal !== undefined && (!Array.isArray(focal) || focal.length !== 2 || !focal.every(unit))) return false
  if (crop === undefined) return true
  if (!Array.isArray(crop) || crop.length !== 4) return false
  const [left, top, right, bottom] = crop
  return unit(left) && unit(top) && unit(right) && unit(bottom) && right > left && bottom > top
}

function read(key: string, fallback: Framing) {
  try {
    const raw = localStorage.getItem(key)
    if (raw === null) return { value: fallback, raw }
    const value = parseJson(raw)
    if (!isFraming(value)) throw Error()
    return { value, raw }
  } catch {
    return { value: fallback, raw: undefined }
  }
}

function Placements({ picture, id, restore }: { picture: Picture; id: string; restore: () => void }) {
  const key = (spot: Spot) => 'auxiliary:studio:crop:' + id + ':' + spot
  const get = (spot: Spot) => read(key(spot), id === sample ? initial[spot] : {})
  const [saved, setSaved] = useState(() => ({ Cover: get('Cover'), Inset: get('Inset') }))
  const [editing, edit] = useState<Spot | null>(
    spots.every((spot) => saved[spot].raw === null) ? 'Cover' : null,
  )
  const [error, setError] = useState('')
  function save(spot: Spot, value: Framing) {
    const raw = JSON.stringify(value)
    try {
      if (localStorage.getItem(key(spot)) !== saved[spot].raw)
        return setError('This crop changed in another tab. Cancel to see the latest frame')
      localStorage.setItem(key(spot), raw)
    } catch {
      return setError('Couldn’t save the crop in this browser')
    }
    setSaved({ ...saved, [spot]: { value, raw } })
    setError('')
    edit(null)
  }
  return (
    <>
      <header>
        <h1>{editing ?? picture.title}</h1>
        {editing ? (
          <span className="note">{picture.title}</span>
        ) : id !== sample ? (
          <Button variant="ghost" onClick={restore}>
            <ImageIcon data-icon="inline-start" />
            Sample
          </Button>
        ) : (
          <span className="note">In this browser</span>
        )}
      </header>
      {editing ? (
        <FrameEditor
          picture={picture}
          initial={saved[editing].value}
          onSave={(value) => save(editing, value)}
          onCancel={() => {
            setSaved({ Cover: get('Cover'), Inset: get('Inset') })
            edit(null)
            setError('')
          }}
        />
      ) : (
        <div className="placements">
          {spots.map((spot) => (
            <button
              type="button"
              className="placement"
              key={spot}
              aria-label={'Edit ' + spot + ' crop'}
              onClick={() => edit(spot)}
            >
              <Framed picture={picture} crop={saved[spot].value.crop} />
              <span>
                {spot}
                <Crop size={16} />
              </span>
            </button>
          ))}
        </div>
      )}
      {(error || spots.some((spot) => saved[spot].raw === undefined)) && (
        <span role="alert">{error || 'Couldn’t read saved crops in this browser'}</span>
      )}
    </>
  )
}

export default function FramingStudy() {
  const [source, set] = useState<{ picture: Picture; id: string }>({ picture: prints[0], id: sample })
  useEffect(() => {
    const { picture } = source
    if ('url' in picture) return () => URL.revokeObjectURL(picture.url)
    return undefined
  }, [source])
  return (
    <main className="study framing-study">
      <Placements key={source.id} {...source} restore={() => set({ picture: prints[0], id: sample })} />
      <PickFile remember label="Choose or drop a picture" add={(picture, id) => set({ picture, id })} />
    </main>
  )
}
