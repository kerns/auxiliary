import { useEffect, useRef, useState } from 'react'
import useEmblaCarousel from 'embla-carousel-react'
import { assets, sources } from './auxiliary.images.json'
import Picture from './Picture.jsx'
import './voyage.css'

const options = {
  align: 'start',
  containScroll: 'trimSnaps',
  duration: 24,
  loop: false,
  watchDrag: (_, event) => !event.target.closest('video, button, input, [data-live]'),
}

function Tide() {
  const [hour, set] = useState(8)
  const ref = useRef(null)
  useEffect(() => {
    const ctx = ref.current.getContext('2d')
    ctx.clearRect(0, 0, 480, 132)
    ctx.beginPath()
    const y = (x) => 66 + 42 * Math.cos((x * Math.PI) / 120)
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
    <label data-live="">
      Tide at {String(hour).padStart(2, '0')}:00
      <canvas width="480" height="132" ref={ref} />
      <input type="range" min="0" max="23" value={hour} onChange={(e) => set(e.target.valueAsNumber)} />
    </label>
  )
}

function Passage() {
  const [miles, set] = useState(true)
  return (
    <button data-live="" onClick={() => set(!miles)}>
      North Head to Green Cape
      <strong>{miles ? '8 nm' : '14.8 km'}</strong>
      Show {miles ? 'kilometers' : 'nautical miles'}
    </button>
  )
}

function Sunrise() {
  return (
    <video
      src="/rising.mp4"
      controls
      muted
      playsInline
      preload="none"
      poster="/prints/red-island.svg"
      aria-label="Rising sun"
    />
  )
}

function TideMiniature() {
  return (
    <div data-live="" role="img" aria-label="Tide table at a glance, high tides at 06:00 and 18:00">
      <svg viewBox="0 0 240 60" width="72%" aria-hidden="true">
        <path d="M0 50C30 50 30 10 60 10S90 50 120 50S150 10 180 10S210 50 240 50" fill="none" stroke="#bde0d9" strokeWidth="2" />
        <circle cx="60" cy="10" r="5" fill="#ff986b" />
        <circle cx="180" cy="10" r="5" fill="#ff986b" />
      </svg>
      High tides at 06:00 and 18:00
    </div>
  )
}

// Only site code chooses what runs. A new catalog entry can arrive before its view.
const views = new Map([
  ['tide', Tide],
  ['crossing', Passage],
  ['sunrise', Sunrise],
])

const variants = new Map([
  ['tide', new Map([['miniature', TideMiniature], ['interactive', Tide]])],
])

export function checkViews() {
  for (const { id, views: options = [] } of sources) {
    if (!views.has(id)) throw Error('Register a Soundings view for ' + id)
    for (const option of options)
      if (!variants.get(id)?.has(option.id)) throw Error('Missing view ' + id + '/' + option.id)
  }
  for (const [id, bindings] of variants) {
    const options = sources.find((item) => item.id === id)?.views
    for (const key of bindings.keys())
      if (!options?.some((v) => v.id === key)) throw Error('Undeclared view ' + id + '/' + key)
  }
}

function Item({ item, first }) {
  const { ref, frame } = item
  const source = sources.find((item) => item.id === ref)
  if (source) {
    const View = item.view ? variants.get(ref)?.get(item.view) : views.get(ref)
    if (View) return <View />
    return source.thumbnail ? (
      <img src={source.thumbnail} alt={source.label} loading="lazy" />
    ) : (
      <small>{source.label}</small>
    )
  }
  if (!assets.some((a) => a.id === ref)) return <small>Media unavailable</small>
  return (
    <Picture
      slot="gallery"
      priority={first}
      story={{
        cover: ref,
        decorative: item.decorative || item.alt === '',
        coverAlt: item.alt,
        coverCrop: frame ? (frame.crop ?? [0, 0, 1, 1]).join(' ') : undefined,
        coverFocus: frame?.focal?.join(' '),
      }}
    />
  )
}

function Slides({ items, selected }) {
  const first = items.findIndex((item) => assets.some((a) => a.id === item.ref))
  return items.map((item, index) => (
    <div
      key={item.key}
      role="group"
      aria-label={index + 1 + ' of ' + items.length}
      inert={selected !== undefined && selected !== index}
    >
      <Item item={item} first={index === first} />
      {item.caption && <small>{item.caption}</small>}
    </div>
  ))
}

function Carousel({ items }) {
  const [viewport, api] = useEmblaCarousel(options)
  const [selected, select] = useState(0)
  useEffect(() => {
    if (!api) return
    const sync = () => {
      const current = api.selectedScrollSnap()
      select(current)
      api.slideNodes().forEach((node, i) => {
        if (i !== current) node.querySelector('video')?.pause()
      })
    }
    sync()
    api.on('select', sync).on('reInit', sync)
    return () => {
      api.off('select', sync).off('reInit', sync)
    }
  }, [api])
  function move(e) {
    if (e.target !== e.currentTarget || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    e.preventDefault()
    if (e.key === 'ArrowLeft') api.scrollPrev()
    else api.scrollNext()
  }
  return (
    <section className="voyage" aria-label="Along the coast" aria-roledescription="carousel">
      <div className="window" ref={viewport} tabIndex={api ? 0 : undefined} onKeyDown={move}>
        <div className="strip">
          <Slides items={items} selected={api ? selected : undefined} />
        </div>
      </div>
      {api && items.length > 1 && (
        <div className="steps">
          {items.map((item, index) => (
            <button
              type="button"
              key={item.key}
              aria-label={'Slide ' + (index + 1)}
              aria-current={index === selected}
              onClick={() => api.scrollTo(index)}
            />
          ))}
        </div>
      )}
    </section>
  )
}

export default function Voyage({ items, layout = 'Carousel' }) {
  if (!items.length) return null
  return layout === 'Carousel' && items.length > 1 ? (
    <Carousel items={items} />
  ) : (
    <section className="voyage" data-layout={layout}>
      <Slides items={items} />
    </section>
  )
}
