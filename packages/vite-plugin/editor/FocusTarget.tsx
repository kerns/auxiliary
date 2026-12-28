import type { CSSProperties, MouseEvent, ReactNode } from 'react'
import { useDragGuard } from './useDragGuard'
import './focus-target.css'
export type Point = { x: number; y: number }
const place = (point: Point) => ({ '--x': point.x + '%', '--y': point.y + '%' }) as CSSProperties

// Goes inside a .focus element, which decides how the two parts sit together.
export function FocusTarget({
  point,
  onChange,
  inline,
  frame,
  children,
}: {
  point: Point
  onChange: (point: Point) => void
  /** Inside a scrolling form: touch drags the ring, taps place it and swipes still scroll. */
  inline?: boolean | undefined
  frame?: ReactNode
  children?: ReactNode
}) {
  const protect = useDragGuard()
  function move(event: MouseEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect()
    const pct = (n: number) => Math.round(Math.max(0, Math.min(1, n)) * 100)
    onChange({
      x: pct((event.clientX - rect.x) / rect.width),
      y: pct((event.clientY - rect.y) / rect.height),
    })
  }
  return (
    <div
      className="source"
      data-aux-grip
      data-inline={inline || undefined}
      style={place(point)}
      onPointerDown={(e) => {
        if (!e.isPrimary || e.button !== 0) return
        // The cropper owns the frame and handles. Only the ring moves the point.
        if (frame && !(e.target as Element).matches('.focus-ring')) return
        if (inline && e.pointerType !== 'mouse' && e.target === e.currentTarget) {
          // Touch implicitly captures the picture even for a scrolling swipe.
          // A tap still sets the point via click. Only the ring owns a drag.
          if (e.currentTarget.hasPointerCapture(e.pointerId))
            e.currentTarget.releasePointerCapture(e.pointerId)
          return
        }
        e.currentTarget.setPointerCapture(e.pointerId)
        protect(e)
        if (!frame) move(e)
      }}
      onPointerMove={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) move(e)
      }}
      onClick={inline ? move : undefined}
    >
      {frame ?? children}
      <span
        className="focus-ring"
        role="group"
        tabIndex={0}
        aria-label={`Focal point, ${Math.round(point.x)}% across, ${Math.round(point.y)}% down. Use arrow keys to move`}
        onKeyDown={(event) => {
          const step = event.shiftKey ? 10 : 1
          const dx = event.key === 'ArrowRight' ? step : event.key === 'ArrowLeft' ? -step : 0
          const dy = event.key === 'ArrowDown' ? step : event.key === 'ArrowUp' ? -step : 0
          if (!dx && !dy) return
          event.preventDefault()
          onChange({
            x: Math.max(0, Math.min(100, point.x + dx)),
            y: Math.max(0, Math.min(100, point.y + dy)),
          })
        }}
      />
    </div>
  )
}
