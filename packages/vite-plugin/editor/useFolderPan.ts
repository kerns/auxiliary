import { useLayoutEffect, useRef, type HTMLAttributes, type RefObject } from 'react'
import { animate, useMotionValue, useReducedMotion } from 'motion/react'
import { scrollTrackToEnd } from './ChipTrack'

// Keep native scrolling for touch, trackpads and keyboard. Only mouse drags
// need momentum. The row can stretch a little beyond the browser's hard stop.
export function useFolderPan(track: RefObject<HTMLDivElement | null>, count: number) {
  const reduced = useReducedMotion()
  const position = useMotionValue(0)
  const press = useRef<{ id: number; x: number; left: number; moved: boolean } | null>(null)
  const previous = useRef(count)
  const limit = useRef(0)
  useLayoutEffect(() => {
    const view = track.current
    const row = view?.querySelector<HTMLElement>('.chip-row')
    if (!view || !row) return
    const stop = () => {
      position.stop()
      row.style.translate = ''
      press.current = null
    }
    const unsubscribe = position.on('change', (value) => {
      const left = Math.max(0, Math.min(value, limit.current))
      view.scrollLeft = left
      const excess = left - value
      row.style.translate = excess && !reduced ? 24 * Math.tanh(excess / 85) + 'px' : ''
    })
    if (count > previous.current) scrollTrackToEnd(view)
    previous.current = count
    const controller = new AbortController()
    for (const event of ['pointerdown', 'keydown', 'wheel', 'blur', 'resize'])
      window.addEventListener(event, stop, {
        capture: event !== 'blur',
        passive: true,
        signal: controller.signal,
      })
    return () => {
      controller.abort()
      unsubscribe()
      stop()
    }
  }, [track, count, position, reduced])

  const pan: HTMLAttributes<HTMLElement> = {
    onPointerDown(event) {
      const view = track.current
      if (!view || event.pointerType !== 'mouse' || event.button !== 0 || !event.isPrimary) return
      const end = view.scrollWidth - view.clientWidth
      if (end <= 0) return
      limit.current = end
      const target = (event.target as Element).closest('button') ?? view
      target.setPointerCapture(event.pointerId)
      press.current = { id: event.pointerId, x: event.clientX, left: view.scrollLeft, moved: false }
      position.jump(view.scrollLeft)
    },
    onPointerMove(event) {
      const start = press.current
      if (!start || start.id !== event.pointerId || !(event.buttons & 1)) return
      const dx = event.clientX - start.x
      if (!start.moved && Math.abs(dx) < 6) return
      start.moved = true
      position.set(start.left - dx)
    },
    onPointerUp(event) {
      const start = press.current
      if (!start?.moved || start.id !== event.pointerId || reduced) return
      const velocity = Math.max(-1800, Math.min(1800, position.getVelocity()))
      const target = Math.max(0, Math.min(limit.current, position.get() + velocity * 0.24))
      animate(position, target, {
        type: 'inertia',
        velocity,
        min: 0,
        max: limit.current,
        power: 0.24,
        timeConstant: 220,
        bounceStiffness: 430,
        bounceDamping: 42,
      })
    },
    onPointerCancel() {
      const view = track.current
      if (view) position.jump(view.scrollLeft)
      press.current = null
    },
    onClickCapture(event) {
      if (event.detail && press.current?.moved) {
        event.preventDefault()
        event.stopPropagation()
      }
      press.current = null
    },
  }
  return pan
}
