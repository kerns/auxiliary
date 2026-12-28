import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type MouseEvent,
  type PointerEvent,
  type RefObject,
} from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion, useMotionValue, useReducedMotion, type MotionValue } from 'motion/react'
import { useDragGuard } from './useDragGuard'
import './media-carry.css'

const hold = 450
const slop = { mouse: 6, touch: 10 }
// Within this distance of the top or bottom edge, the page scrolls.
const edge = 72
const speed = 0.9
// These match .media-carry in media-carry.css.
const box = 128
const card = { width: 88, height: 66 }
const fan = [
  { x: 0, y: 0, rotate: 0 },
  { x: 5, y: 3, rotate: 4 },
  { x: -5, y: 4, rotate: -5 },
  { x: 2, y: 8, rotate: 2 },
]

type Start = { x: number; y: number; scale: number; opacity: number }
type Stack<T> = { ids: T[]; over?: string | undefined; starts: (Start | null)[] }
type Tap<T> = { pointerId: number; asset: T; x: number; y: number; time: number }
type Props<T> = {
  parseId: (raw: string) => T
  chosen: T[]
  holdMouse?: boolean
  /** Reveal offscreen drop targets when a stack reaches either end of the row. */
  dropTrack?: RefObject<HTMLElement | null>
  canDrop: (ids: T[], folder: string) => boolean
  onDrop: (ids: T[], folder: string) => void
  /** Opt in to dropping outside named folders within the same scroll surface. */
  background?: (hit: Element) => boolean
  /** Let go without a destination. Nothing moves and the stack stays selected. */
  onKeep: (ids: T[]) => void
}
export type Carry<T extends string | number> = ReturnType<typeof useCarry<T>>

const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n))

// One pointer carries pictures to a [data-drop] folder. Touch scrolls until it
// has held still, and every ending other than a release puts the stack back.
export function useCarry<T extends string | number>(root: RefObject<HTMLElement | null>, props: Props<T>) {
  const protect = useDragGuard()
  const x = useMotionValue(0)
  const y = useMotionValue(0)
  const [stack, setStack] = useState<Stack<T> | null>(null)
  const latest = useRef(props)
  latest.current = props
  const press = useRef<AbortController | null>(null)
  const lifted = useRef(false)
  const quiet = useRef(0)

  useEffect(() => {
    // Browsers decide whether a touch can scroll when it starts, so this
    // listener has to be in place before the press.
    const element = root.current
    const still = (event: TouchEvent) => {
      if (lifted.current && event.cancelable) event.preventDefault()
    }
    element?.addEventListener('touchstart', still, { passive: false })
    element?.addEventListener('touchmove', still, { passive: false })
    return () => {
      element?.removeEventListener('touchstart', still)
      element?.removeEventListener('touchmove', still)
      press.current?.abort()
    }
  }, [root])

  function begin(event: PointerEvent<HTMLElement>, id: T) {
    const mouse = event.pointerType === 'mouse'
    if (lifted.current || !event.isPrimary || event.button !== 0 || (mouse && event.ctrlKey)) return
    press.current?.abort()
    quiet.current = 0
    const release = protect(event)

    const { pointerId, currentTarget: tile } = event
    const scroller = tile.closest<HTMLElement>('main')
    const start = { x: event.clientX, y: event.clientY }
    let point = start
    let ids: T[] = []
    let tap: Tap<T> | undefined
    let over: string | undefined
    let moved = false
    let timer = 0
    let frame = 0
    const controller = new AbortController()
    press.current = controller
    const options = { capture: true, signal: controller.signal }
    const end = () => controller.abort()
    controller.signal.onabort = () => {
      release()
      clearTimeout(timer)
      cancelAnimationFrame(frame)
      if (!lifted.current) return
      lifted.current = false
      // The click that follows a drag is not a press.
      quiet.current = performance.now() + 400
      setStack(null)
    }

    let dockTop: number | undefined
    function place() {
      x.set(clamp(point.x, box / 2 + 4, window.innerWidth - box / 2 - 4) - box / 2)
      const top = point.y - card.height - 28
      y.set(clamp(top, 8, (dockTop ?? window.innerHeight) - card.height - 14))
    }
    function look() {
      // A resting finger is still choosing, even with pictures from other folders.
      const hit = moved ? document.elementFromPoint(point.x, point.y) : null
      // Keep the action labels visible as the pointer crosses the dock.
      const top = hit?.closest('.media-dock')?.getBoundingClientRect().top
      if (dockTop !== top) {
        dockTop = top
        place()
      }
      let name: string | undefined
      if (hit && !tile.contains(hit)) {
        const found = hit.closest<HTMLElement>('[data-drop]')
        if (found) {
          if (root.current?.contains(found) && !hit.closest('[data-ignore-drop]')) name = found.dataset.drop
        } else if ((scroller ?? root.current)?.contains(hit) && latest.current.background?.(hit)) name = ''
      }
      const next = name !== undefined && latest.current.canDrop(ids, name) ? name : undefined
      if (next === over) return
      over = next
      setStack((current) => current && { ...current, over: next })
    }
    // Motion keeps existing cards by key. Only measure a new card on pickup.
    function draw(arrival?: T) {
      const starts = ids.slice(0, fan.length).map((asset) => {
        if (arrival !== undefined && asset !== arrival) return null
        const rect = root.current
          ?.querySelector(`[data-picture="${CSS.escape(String(asset))}"] :is(.frame, .media-thumb)`)
          ?.getBoundingClientRect()
        if (!rect?.width) return { x: 0, y: 0, scale: 0.7, opacity: 0 }
        return {
          x: rect.left + rect.width / 2 - x.get() - box / 2,
          y: rect.top + rect.height / 2 - y.get() - card.height / 2,
          scale: rect.width / card.width,
          opacity: 1,
        }
      })
      setStack({ ids, starts, over })
    }
    function finishTap(up: globalThis.PointerEvent, other: Tap<T>) {
      tap = undefined
      if (
        up.timeStamp - other.time > hold ||
        Math.hypot(up.clientX - other.x, up.clientY - other.y) > slop.touch
      )
        return
      const target = document.elementFromPoint(up.clientX, up.clientY)?.closest('[data-picture]')
      if (target?.getAttribute('data-picture') !== String(other.asset) || !root.current?.contains(target))
        return
      // The first picture stays on top. Even the fifth pickup animates just below it.
      ids = ids.includes(other.asset)
        ? ids.filter((asset) => asset !== other.asset)
        : [id, other.asset, ...ids.slice(1)]
      draw(other.asset)
      look()
    }
    function lift() {
      clearTimeout(timer)
      const { chosen } = latest.current
      const rest = chosen.filter((other) => other !== id)
      // A finger adds the picture it holds to the selection. A mouse takes an
      // unselected picture by itself, as a file manager does.
      ids = mouse && rest.length === chosen.length ? [id] : [id, ...rest]
      lifted.current = true
      if (mouse) tile.setPointerCapture(pointerId)
      navigator.vibrate?.(8)
      place()
      draw()
    }

    // Only keep requesting frames while edge scrolling actually moves the grid.
    let before = 0
    function step(now: number) {
      frame = 0
      const near = (gap: number, zone = edge) => clamp(1 - gap / zone, 0, 1)
      const track = latest.current.dropTrack?.current
      const row = track?.getBoundingClientRect()
      const distance = speed * Math.min(32, now - before)
      if (
        track &&
        row &&
        point.y >= row.top &&
        point.y <= row.bottom &&
        point.x >= row.left &&
        point.x <= row.right
      ) {
        const previous = track.scrollLeft
        track.scrollLeft += (near(row.right - point.x, 32) - near(point.x - row.left, 32)) * distance
        if (track.scrollLeft !== previous) frame = requestAnimationFrame(step)
      } else {
        const rect = scroller?.getBoundingClientRect()
        const pull = near((rect?.bottom ?? window.innerHeight) - point.y) - near(point.y - (rect?.top ?? 0))
        if (pull && moved && !document.elementFromPoint(point.x, point.y)?.closest('.media-dock')) {
          const previous = scroller?.scrollTop ?? window.scrollY
          ;(scroller ?? window).scrollBy({
            top: pull * distance,
            behavior: 'instant',
          })
          if ((scroller?.scrollTop ?? window.scrollY) !== previous) frame = requestAnimationFrame(step)
        }
      }
      before = now
      look()
    }

    if (!mouse || (props.holdMouse && !event.shiftKey && !event.metaKey)) {
      timer = window.setTimeout(lift, hold)
      window.addEventListener(
        'scroll',
        (scroll) => {
          // A search field can scroll its text back to the start on blur.
          if (!lifted.current && scroll.target instanceof Node && scroll.target.contains(tile)) end()
        },
        options,
      )
    }
    if (event.pointerType === 'touch') {
      window.addEventListener(
        'pointerdown',
        (down) => {
          if (down.pointerType !== 'touch' || down.pointerId === pointerId) return
          if (!lifted.current) return end()
          const target = down.target instanceof Element && down.target.closest<HTMLElement>('[data-picture]')
          if (!target || !root.current?.contains(target) || tap) return
          const asset = latest.current.parseId(target.dataset.picture ?? '')
          if (asset !== id)
            tap = { pointerId: down.pointerId, asset, x: down.clientX, y: down.clientY, time: down.timeStamp }
        },
        options,
      )
    }
    window.addEventListener(
      'pointermove',
      (move) => {
        if (
          move.pointerId === tap?.pointerId &&
          Math.hypot(move.clientX - tap.x, move.clientY - tap.y) > slop.touch
        )
          tap = undefined
        if (move.pointerId !== pointerId) return
        // The button came up somewhere this window couldn't hear it.
        if (mouse && move.buttons === 0) return end()
        point = { x: move.clientX, y: move.clientY }
        if (!moved && Math.hypot(point.x - start.x, point.y - start.y) <= slop[mouse ? 'mouse' : 'touch'])
          return
        if (!lifted.current) {
          if (!mouse) return end()
          lift()
        }
        moved = true
        place()
        if (!frame) frame = requestAnimationFrame(step)
      },
      options,
    )
    window.addEventListener(
      'pointerup',
      (up) => {
        if (up.pointerId === tap?.pointerId) return finishTap(up, tap)
        if (up.pointerId !== pointerId) return
        if (!lifted.current) return end()
        point = { x: up.clientX, y: up.clientY }
        look()
        const to = over
        end()
        if (to === undefined) latest.current.onKeep(ids)
        else latest.current.onDrop(ids, to)
      },
      options,
    )
    window.addEventListener(
      'pointercancel',
      (cancel) => {
        if (cancel.pointerId === tap?.pointerId) tap = undefined
        if (cancel.pointerId === pointerId) end()
      },
      options,
    )
    window.addEventListener(
      'keydown',
      (key) => {
        if (key.key !== 'Escape' || !lifted.current) return
        key.preventDefault()
        key.stopPropagation()
        end()
      },
      options,
    )
    const width = window.innerWidth
    window.addEventListener(
      'resize',
      () => {
        if (window.innerWidth !== width) end()
      },
      options,
    )
    window.addEventListener('blur', end, { signal: controller.signal })
    document.addEventListener('visibilitychange', end, options)
  }

  return {
    stack,
    x,
    y,
    begin,
    /** True for the click a drag leaves behind. Keyboard clicks always count. */
    spent: (event: MouseEvent) => event.detail > 0 && (lifted.current || performance.now() < quiet.current),
  }
}

export function CarriedStack<T extends string | number>({
  carry,
  render,
}: {
  carry: Carry<T>
  render: (id: T) => ReactNode
}) {
  const { stack } = carry
  return createPortal(
    <AnimatePresence>
      {stack && <Carried key="stack" stack={stack} x={carry.x} y={carry.y} render={render} />}
    </AnimatePresence>,
    document.body,
  )
}

function Carried<T extends string | number>({
  stack: { ids, over, starts },
  x,
  y,
  render,
}: {
  stack: Stack<T>
  x: MotionValue<number>
  y: MotionValue<number>
  render: (id: T) => ReactNode
}) {
  const still = useReducedMotion()
  return (
    <motion.div
      className="media-carry"
      aria-hidden="true"
      style={{ x, y }}
      initial={{ opacity: 1 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: still ? 0 : 0.14 } }}
    >
      <div className="cards">
        {starts.map((start, i) => (
          <motion.span
            key={ids[i]}
            style={{ zIndex: fan.length - i }}
            initial={still || !start ? false : { ...start, rotate: 0 }}
            animate={{ ...fan[i], scale: 1, opacity: 1 }}
            transition={{
              duration: still ? 0 : 0.3,
              delay: still || !starts[0] ? 0 : i * 0.04,
              ease: [0.4, 0, 0.2, 1],
            }}
          >
            {ids[i] !== undefined && render(ids[i])}
            <span className="drop-cue" data-active={over !== undefined || undefined} />
          </motion.span>
        ))}
        {ids.length > 1 && <b>{ids.length}</b>}
      </div>
    </motion.div>
  )
}
