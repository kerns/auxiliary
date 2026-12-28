import { useEffect, useRef, useState } from 'react'
import { AudioLines, ChartSpline, Play, Waves } from 'lucide-react'
import { Framed, previewFrame, type Picture } from '../../editor/Framing'
import { Print, prints } from '../Print'
import { thumbnail, type Entry, type Placement } from '../../editor/MediaCollection'
import './coast-media.css'

const cape = new URL('../samples/green-cape.png', import.meta.url).href
const night = new URL('../samples/night-crossing.svg', import.meta.url).href
const film = new URL('../samples/rising.mp4', import.meta.url).href

// The host registers the components. Only the visitor view mounts them.
function Tide() {
  const [hour, set] = useState(8)
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const ctx = ref.current?.getContext('2d')
    if (!ctx) return
    ctx.clearRect(0, 0, 480, 132)
    ctx.beginPath()
    const y = (x: number) => 66 + 42 * Math.cos((x * Math.PI) / 120)
    for (let x = 0; x <= 480; x++) ctx.lineTo(x, y(x))
    ctx.strokeStyle = '#bde0d9'
    ctx.lineWidth = 3
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(hour * 20, y(hour * 20), 8, 0, Math.PI * 2)
    ctx.fillStyle = '#ff986b'
    ctx.fill()
  }, [hour])
  return (
    <label className="coast-live">
      Tide at {String(hour).padStart(2, '0')}:00
      <canvas width="480" height="132" ref={ref} />
      <input type="range" min="0" max="23" value={hour} onChange={(e) => set(e.target.valueAsNumber)} />
    </label>
  )
}

function Passage() {
  const [miles, set] = useState(true)
  return (
    <button className="coast-live" onClick={() => set(!miles)}>
      North Head to Green Cape
      <strong>{miles ? '8 nm' : '14.8 km'}</strong>
      Show {miles ? 'kilometers' : 'nautical miles'}
    </button>
  )
}

export const pictureFolders = {
  folders: new Map([['coast', 'Coast'], ['islands', 'Islands']]),
  filed: new Map(prints.map(({ id, group }) => [id, group.toLowerCase()])),
}
export const coastFolders = {
  folders: new Map([...pictureFolders.folders, ['motion', 'Motion'], ['live', 'Live']]),
  filed: new Map([...pictureFolders.filed, ['sunrise', 'motion'], ['tide', 'live'], ['crossing', 'live']]),
}

export const coastPictures = prints.map(({ id, title }, i): Entry => {
  const raster = id === 'green-cape'
  const picture: Picture = raster
    ? { width: 1200, height: 630, render: (alt = '') => <img src={cape} alt={alt} /> }
    : id === 'night-crossing'
      ? { width: 1000, height: 660, render: (alt = '') => <img src={night} alt={alt} /> }
      : { width: 640, height: 386, render: (alt = '') => <Print index={i} alt={alt} /> }
  const entry: Entry = {
    id,
    label: title,
    kind: raster ? 'Image' : 'SVG',
    picture,
    preview: null,
  }
  if (id === 'night-crossing') entry.defaults = { focal: [0.72, 0.26] }
  return { ...entry, preview: thumbnail(entry) }
})

function AudioPlayer({ label, src }: { label: string; src: string }) {
  const [failed, setFailed] = useState(false)
  return failed ? (
    <span role="alert">Couldn’t play {label}</span>
  ) : (
    <audio aria-label={label} controls preload="metadata" src={src} onError={() => setFailed(true)} />
  )
}

export function audioEntry(id: string, label: string, src: string): Entry {
  return {
    id,
    label,
    kind: 'Audio',
    preview: (
      <span className="coast-icon coast-audio" title="Audio">
        <AudioLines aria-hidden="true" size={36} strokeWidth={1.6} />
      </span>
    ),
    render: () => <AudioPlayer key={src} label={label} src={src} />,
  }
}

export const coast: Entry[] = [
  ...coastPictures,
  {
    id: 'sunrise',
    label: 'Sunrise',
    caption: 'First light over the sound',
    kind: 'Video',
    preview: (
      <span className="coast-icon">
        <Play />
      </span>
    ),
    render: () => <video playsInline controls muted preload="metadata" aria-label="Sunrise" src={film} />,
  },
  {
    id: 'tide',
    label: 'Tide table',
    kind: 'Live',
    preview: (
      <span className="coast-icon">
        <ChartSpline />
      </span>
    ),
    render: () => <Tide />,
  },
  {
    id: 'crossing',
    label: 'Distance',
    kind: 'Live',
    preview: (
      <span className="coast-icon">
        <Waves />
      </span>
    ),
    render: () => <Passage />,
  },
  audioEntry('chime', 'Harbor chime', new URL('../samples/chime.wav', import.meta.url).href),
]

export function CoastMedia({ items, grid = true }: { items: Placement[]; grid?: boolean }) {
  return (
    <div className="coast-gallery" data-grid={grid}>
      {items.map((item) => {
        const entry = coast.find((entry) => entry.id === item.ref)
        const picture = entry?.picture
        const frame = item.frame ?? entry?.defaults ?? {}
        return (
          <div key={item.key}>
            {picture ? (
              <Framed
                picture={picture}
                alt={item.decorative ? '' : (item.alt ?? entry?.label)}
                crop={grid ? previewFrame(picture, frame, 4 / 3) : frame.crop}
              />
            ) : (
              (entry?.render?.() ?? <span>Missing media · {item.ref}</span>)
            )}
            {(item.caption ?? entry?.caption) && <small>{item.caption ?? entry?.caption}</small>}
          </div>
        )
      })}
    </div>
  )
}
