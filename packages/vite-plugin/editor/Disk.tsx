import { useRef, type ComponentProps, type PointerEvent } from 'react'
import { flushSync } from 'react-dom'
import { useDragGuard } from './useDragGuard'
import type { Placement } from './usePanel'

// The rail describes the centers the disk can reach, inside the exposed page.
function snap(rect: DOMRect, disk: DOMRect): Placement {
  const x = Math.min(rect.width, Math.max(0, disk.x + disk.width / 2 - rect.left))
  const y = Math.min(rect.height, Math.max(0, disk.y + disk.height / 2 - rect.top))
  const dx = Math.min(x, rect.width - x),
    dy = Math.min(y, rect.height - y)
  const side = x < rect.width / 2 ? 'left' : 'right'
  if (dx <= rect.width * 0.2 && dy <= rect.height * 0.2)
    return { edge: side, offset: y < rect.height / 2 ? 0 : 1 }
  return dx <= dy
    ? { edge: side, offset: y / (rect.height || 1) }
    : { edge: y < rect.height / 2 ? 'top' : 'bottom', offset: x / (rect.width || 1) }
}

type DiskProps = ComponentProps<'button'> & Placement & { place: (next: Placement) => void }

export function Disk({ edge, offset, place, ...props }: DiskProps) {
  const protect = useDragGuard()
  const dragged = useRef(false)
  function start(event: PointerEvent<HTMLButtonElement>) {
    if (!event.isPrimary || event.button !== 0) return
    const { currentTarget: disk, pointerId, clientX, clientY } = event
    const view = disk.ownerDocument.defaultView ?? window
    // Pick up a moving disk at its visible position.
    const origin = disk.getBoundingClientRect()
    let startX = clientX,
      startY = clientY
    dragged.current = false
    disk.setPointerCapture(pointerId)
    protect(event, { move, finish })
    function move(e: globalThis.PointerEvent) {
      if (e.pointerId !== pointerId) return
      if (!dragged.current) {
        if (Math.hypot(e.clientX - clientX, e.clientY - clientY) < 6) return
        const popup = disk.popoverTargetElement as HTMLElement | null
        popup?.hidePopover()
        for (const animation of disk.getAnimations()) animation.cancel()
        const rest = disk.getBoundingClientRect()
        startX += rest.x - origin.x
        startY += rest.y - origin.y
        disk.dataset.dragging = ''
        dragged.current = true
      }
      disk.style.translate = `${e.clientX - startX}px ${e.clientY - startY}px`
    }
    function finish(e: Event) {
      if (disk.hasPointerCapture(pointerId)) disk.releasePointerCapture(pointerId)
      if (e.type === 'pointerup') move(e as globalThis.PointerEvent)
      if (!dragged.current) return
      const from = disk.getBoundingClientRect()
      delete disk.dataset.dragging
      disk.style.translate = ''
      // Unexpected capture loss keeps the last visible drop. Escape and touch cancel undo it.
      const canceled = e.type === 'pointercancel' && (e as globalThis.PointerEvent).pointerType !== 'mouse'
      if (disk.parentElement && e.type !== 'keydown' && !canceled) {
        const next = snap(disk.parentElement.getBoundingClientRect(), from)
        flushSync(() => place(next))
      }
      if (view.matchMedia('(prefers-reduced-motion: reduce)').matches) return
      const to = disk.getBoundingClientRect()
      const x = from.x - to.x,
        y = from.y - to.y
      const distance = Math.hypot(x, y)
      if (distance > 1)
        disk.animate(
          { translate: [`${x}px ${y}px`, '0px 0px'] },
          { duration: Math.min(280, 145 + distance * 0.45), easing: 'cubic-bezier(.2,.72,.24,1)' },
        )
    }
  }
  let along = offset * 100 + '%'
  // Leave the centered launcher and its touch area clear on the bottom edge.
  if (edge === 'bottom') {
    const gap = 'var(--clearance, 0px)'
    along = offset < 0.5 ? `min(${along}, 50% - ${gap})` : `max(${along}, 50% + ${gap})`
  }
  return (
    <button
      type="button"
      className="disk"
      data-aux-grip
      {...props}
      style={{
        left: edge === 'left' ? 0 : edge === 'right' ? '100%' : along,
        top: edge === 'top' ? 0 : edge === 'bottom' ? '100%' : along,
      }}
      onPointerDown={start}
      onClickCapture={(event) => {
        if (dragged.current && event.detail) {
          event.preventDefault()
          event.stopPropagation()
        }
        dragged.current = false
      }}
    />
  )
}
