// Copied into a temporary Soundings site. Only the host knows about Embla.
import { useEffect, useRef, useState } from 'react'
import useEmblaCarousel from 'embla-carousel-react'
import { resolveMedia } from './coast.mjs'
import Picture from './Picture.jsx'
import './collection.css'

const options = {
  align: 'start',
  containScroll: 'trimSnaps',
  duration: 24,
  loop: false,
  watchDrag: (_, event) => !event.target.closest('video, button, input, [data-live]'),
}

function Tide() {
  const [chart, show] = useState(true)
  const ref = useRef(null)
  const [meters, set] = useState(8)
  useEffect(() => {
    if (!chart) return
    const ctx = ref.current.getContext('2d')
    ctx.clearRect(0, 0, 240, 100)
    ctx.fillStyle = '#21565b'
    ctx.fillRect(0, 100 - meters * 5, 240, meters * 5)
  }, [meters, chart])
  return (
    <div data-live="">
      <label>
        Tide · {meters} m{chart && <canvas ref={ref} width="240" height="100" />}
        <input type="range" min="0" max="20" value={meters} onChange={(e) => set(e.target.valueAsNumber)} />
      </label>
      <button onClick={() => show(!chart)}>{chart ? 'Text only' : 'Show chart'}</button>
    </div>
  )
}

function Item({ item, first }) {
  const { source, frame } = item
  if (source.picture) {
    const story = {
      cover: source.picture,
      coverAlt: item.alt,
      decorative: item.decorative || item.alt === '',
      // An explicit frame with automatic focus keeps the full original after a library edit.
      coverCrop: frame ? (frame.crop ?? [0, 0, 1, 1]).join(' ') : undefined,
      coverFocus: frame?.focal?.join(' '),
    }
    const picture = <Picture story={story} priority={first} />
    return source.href ? <a href={source.href}>{picture}</a> : picture
  }
  if (source.video)
    return <video src={source.video} controls muted playsInline preload="none" aria-label="Rising sun" />
  if (source.live) return <Tide />
}

function Slides({ items, selected }) {
  const first = items.findIndex((item) => item.source.picture)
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
    <section className="voyage" aria-label="Coast" aria-roledescription="carousel">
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

export default function Collection({ items: list, layout }) {
  const items = resolveMedia(list)
  if (!items.length) return null
  return layout === 'Carousel' && items.length > 1 ? (
    <Carousel items={items} />
  ) : (
    <section className="voyage" data-layout={layout}>
      <Slides items={items} />
    </section>
  )
}
