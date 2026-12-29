import { useEffect, useRef, useState, type PointerEvent, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { ChipTrack } from './ChipTrack'
import { Button } from './Button'
import { useDragGuard } from './useDragGuard'
import { reveal } from './reveal'
import './block-controls.css'

export { reveal }

const slop = 6 // Movement before a press becomes a drag
const reach = 48 // How far outside the list still counts as inside
const edge = 36 // Scroll only near the visible edges of the article
const lift = 36 // Keeps the ghost clear of a finger

type Kind = { label: string; icon: ReactNode; hidden?: boolean }
type Held<K> = { kind: K; keyboard: boolean } | { key: string; label: string; keyboard: false }
type Press = {
  id: number
  release: () => void
  x: number
  y: number
  dx: number
  dy: number
  left: number
  mode: 'press' | 'pan' | 'lift'
}

function articleView(list: HTMLElement, main: HTMLElement) {
  const view = main.getBoundingClientRect()
  const heading = list.closest('.field-section')?.querySelector(':scope > .section-bar')
  const strip = list.parentElement?.querySelector('.block-strip')
  return {
    top: Math.max(view.top, heading?.getBoundingClientRect().bottom ?? view.top),
    bottom: Math.min(view.bottom, strip?.getBoundingClientRect().top ?? view.bottom),
  }
}

// A gap's index is the number of blocks whose middle is above the pointer.
function gapAt(list: HTMLElement | null, x: number, y: number) {
  if (!list) return null
  const main = list.closest('main')
  if (!main) return null
  const view = articleView(list, main)
  if (y < view.top || y > view.bottom) return null
  const area = list.getBoundingClientRect()
  if (x < area.left - reach || x > area.right + reach || y < area.top - reach || y > area.bottom + reach)
    return null
  let index = 0
  for (const block of list.querySelectorAll('[data-block]')) {
    const { top, height } = block.getBoundingClientRect()
    if (top + height / 2 < y) index++
  }
  return index
}

export function useInsert<K extends string>({
  list,
  count,
  add,
  move,
  place,
}: {
  list: RefObject<HTMLElement | null>
  count: number
  add: (kind: K, index: number) => void
  move: (key: string, index: number) => void
  place: (index: number) => void
}) {
  const [carried, carry] = useState<Held<K> | null>(null)
  const [hot, setHot] = useState<number | null>(null)
  const press = useRef<Press | null>(null)
  const moved = useRef(false)
  const pointer = useRef({ x: 0, y: 0 })
  const strip = useRef<HTMLDivElement>(null)
  const ghost = useRef<HTMLDivElement>(null)
  const transform = useRef('')
  const protect = useDragGuard()

  function end() {
    press.current?.release()
    press.current = null
    carry(null)
    setHot(null)
  }

  // iOS can scroll the panel despite touch-action. Claim vertical movement
  // from the first event and leave horizontal movement to the strip.
  useEffect(() => {
    const element = strip.current
    if (!element) return
    function move(event: TouchEvent) {
      const held = press.current
      const touch = event.touches[0]
      if (!held || !touch || !event.cancelable) return
      if (held.mode === 'lift' || Math.abs(touch.clientY - held.y) > Math.abs(touch.clientX - held.x))
        event.preventDefault()
    }
    element.addEventListener('touchmove', move, { passive: false })
    return () => element.removeEventListener('touchmove', move)
  }, [])

  useEffect(() => {
    if (!carried) return
    function key(event: KeyboardEvent) {
      if (event.key !== 'Escape') return
      // Cancel this insertion without closing the panel.
      event.preventDefault()
      event.stopPropagation()
      end()
    }
    window.addEventListener('keydown', key, true)
    const startWidth = innerWidth
    const hostWidth = window.parent.innerWidth
    function resize() {
      if (innerWidth !== startWidth || window.parent.innerWidth !== hostWidth) end()
    }
    window.addEventListener('resize', resize)
    window.parent.addEventListener('resize', resize)
    window.addEventListener('blur', end)
    document.addEventListener('visibilitychange', end)
    let frame = 0
    if (!carried.keyboard) {
      const blocks = list.current
      const main = blocks?.closest('main')
      // A new block starts below the list. Only a return trip to the lower
      // edge should scroll down. A reorder starts inside the list already.
      let canScrollDown = 'key' in carried
      let last = performance.now()
      frame = requestAnimationFrame(function scroll(now) {
        const ticks = Math.min(3, (now - last) / 16.7)
        last = now
        if (main && blocks && press.current) {
          const view = articleView(blocks, main)
          const area = blocks.getBoundingClientRect()
          const at = pointer.current
          const zone = Math.min(edge, (view.bottom - view.top) / 3)
          if (zone > 0 && at.x >= area.left - reach && at.x <= area.right + reach) {
            if (at.y <= view.bottom - zone) canScrollDown = true
            const up = view.top + zone - at.y
            const down = at.y - (view.bottom - zone)
            // Stop as soon as the first or last insertion gap is in view.
            let delta = 0
            if (up > 0 && area.top < view.top)
              delta = -Math.min(view.top - area.top, Math.min(6, up / 6) * ticks)
            if (canScrollDown && down > 0 && area.bottom > view.bottom)
              delta = Math.min(area.bottom - view.bottom, Math.min(6, down / 6) * ticks)
            if (delta) {
              main.scrollTop += delta
              setHot(gapAt(blocks, at.x, at.y))
            }
          }
        }
        frame = requestAnimationFrame(scroll)
      })
    }
    return () => {
      window.removeEventListener('keydown', key, true)
      window.removeEventListener('resize', resize)
      window.parent.removeEventListener('resize', resize)
      window.removeEventListener('blur', end)
      document.removeEventListener('visibilitychange', end)
      cancelAnimationFrame(frame)
    }
  }, [carried, list])

  useEffect(() => {
    if (!carried?.keyboard) return
    const gap = list.current?.querySelector('[data-gap="hot"]')
    if (gap) reveal(gap)
  }, [carried, hot, list])

  function drag(item: Held<K>) {
    function stop(event: PointerEvent) {
      if (event.pointerId === press.current?.id) end()
    }
    return {
      onPointerDown(event: PointerEvent<HTMLButtonElement>) {
        if (!event.isPrimary || event.button !== 0) return
        const rect = event.currentTarget.getBoundingClientRect()
        moved.current = false
        press.current = {
          id: event.pointerId,
          release: protect(event),
          x: event.clientX,
          y: event.clientY,
          dx: event.clientX - rect.left,
          dy: event.clientY - rect.top,
          left: strip.current?.scrollLeft ?? 0,
          mode: 'press',
        }
        event.currentTarget.setPointerCapture(event.pointerId)
      },
      onPointerMove(event: PointerEvent<HTMLButtonElement>) {
        const held = press.current
        if (!held || held.id !== event.pointerId) return
        const row = strip.current
        if (!row) return
        const dx = event.clientX - held.x
        const dy = event.clientY - held.y
        if (held.mode === 'press') {
          if (Math.hypot(dx, dy) < slop) return
          moved.current = true
          if ('kind' in item && Math.abs(dx) > Math.abs(dy)) {
            // The browser pans for touch and pen, then cancels this pointer.
            if (event.pointerType !== 'mouse') return
            if (row.scrollWidth > row.clientWidth) held.mode = 'pan'
          }
          if (held.mode !== 'pan') {
            held.mode = 'lift'
            if (event.pointerType === 'touch') held.dy += lift
            carry(item)
          }
        }
        if (held.mode === 'pan') {
          row.scrollLeft = held.left - dx
          return
        }
        pointer.current = { x: event.clientX, y: event.clientY }
        const x = event.clientX - ('kind' in item ? held.dx : 108)
        const y = event.clientY - held.dy
        transform.current = 'translate3d(' + x + 'px,' + y + 'px,0)'
        if (ghost.current) ghost.current.style.transform = transform.current
        setHot(gapAt(list.current, event.clientX, event.clientY))
      },
      onPointerUp(event: PointerEvent<HTMLButtonElement>) {
        const held = press.current
        if (!held || held.id !== event.pointerId) return
        // Measure again. The panel may have scrolled since the last move.
        const index = held.mode === 'lift' ? gapAt(list.current, event.clientX, event.clientY) : null
        if (held.mode === 'press') press.current = null
        else end()
        if (index !== null) {
          if ('kind' in item) add(item.kind, index)
          else move(item.key, index)
        }
      },
      onPointerCancel: stop,
      onLostPointerCapture: stop,
    }
  }

  function pill(kind: K) {
    return {
      ...drag({ kind, keyboard: false }),
      onBlur() {
        if (carried?.keyboard) end()
      },
      onKeyDown(event: React.KeyboardEvent) {
        if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
        event.preventDefault()
        if (press.current) return
        const from = carried?.keyboard && hot !== null ? hot : count
        const next = Math.max(0, Math.min(count, from + (event.key === 'ArrowUp' ? -1 : 1)))
        carry({ kind, keyboard: true })
        setHot(next)
        place(next)
      },
      // A drag can still end in a click. Keyboard clicks have no detail.
      onClick(event: React.MouseEvent) {
        if (moved.current && event.detail) return
        const index = carried?.keyboard && hot !== null ? hot : count
        end()
        add(kind, index)
      },
    }
  }

  return {
    strip,
    pill,
    grip: (key: string, label: string) => drag({ key, label, keyboard: false }),
    ghost: (node: HTMLDivElement | null) => {
      ghost.current = node
      if (node) node.style.transform = transform.current
    },
    lifted: carried && !carried.keyboard && 'kind' in carried ? carried.kind : null,
    moving: carried && 'key' in carried ? carried : null,
    landing: hot !== null,
    gap: (index: number) => (hot === index ? 'hot' : carried ? 'armed' : 'idle'),
  }
}

export function Gap({ mode }: { mode: string }) {
  return <div className="block-gap" data-gap={mode} aria-hidden="true" />
}

export function AddStrip<K extends string>({
  kinds,
  insert,
}: {
  kinds: Record<K, Kind>
  insert: ReturnType<typeof useInsert<K>>
}) {
  const { lifted, moving } = insert
  return (
    <>
      <div className="block-strip" data-aux-grip>
        <ChipTrack ref={insert.strip} label="Add a block" spacing="standard">
          {(Object.keys(kinds) as K[])
            .filter((kind) => !kinds[kind].hidden)
            .map((kind) => (
              <Button
                key={kind}
                variant="outline"
                className="touch-target"
                data-add={kind}
                data-lifted={lifted === kind || undefined}
                aria-label={'Add ' + kinds[kind].label.toLowerCase()}
                aria-description="Adds to the end. Use the up and down arrow keys to choose a place"
                aria-keyshortcuts="ArrowUp ArrowDown"
                title="Tap to add or drag up to place"
                {...insert.pill(kind)}
              >
                {kinds[kind].icon}
                {kinds[kind].label}
              </Button>
            ))}
        </ChipTrack>
      </div>
      {(lifted || moving) &&
        createPortal(
          <div
            className="block-ghost"
            data-landing={insert.landing || undefined}
            ref={insert.ghost}
            aria-hidden="true"
          >
            <span className="button outline">
              {lifted ? (
                <>
                  {kinds[lifted].icon}
                  {kinds[lifted].label}
                </>
              ) : (
                <span>{moving?.label}</span>
              )}
            </span>
          </div>,
          document.body,
        )}
    </>
  )
}
