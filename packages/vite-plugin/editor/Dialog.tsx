import { useLayoutEffect, useRef, type KeyboardEvent, type ReactNode } from 'react'
import { spring } from 'motion'
import './dialog.css'

// Keep native modality and focus restoration inside the editor frame. As in
// the weather Studio, measure the contents, never the box being animated.
const resize = String(spring({ keyframes: [0, 1], stiffness: 400, damping: 30, mass: 0.8 }))

export function Dialog({
  title,
  descriptionId,
  cancel,
  children,
  className = '',
  width = 320,
  anchor,
  inline,
  alert,
  dismissOutside,
  onKeyDown,
}: {
  title: string
  descriptionId?: string | undefined
  cancel: () => void
  children: ReactNode
  className?: string
  width?: number
  anchor?: HTMLElement | undefined
  inline?: boolean
  alert?: boolean
  dismissOutside?: boolean
  onKeyDown?: (event: KeyboardEvent<HTMLDialogElement>) => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const content = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const node = dialog.current
    const panel = content.current
    if (!node || !panel) return
    panel.querySelector('[data-dialog-focus]')?.setAttribute('autofocus', '')
    if (inline) {
      node.show()
      return () => node.close()
    }
    node.showModal()
    // Keep the side stable as results change. Reconsider it when the frame changes.
    const place = (event?: Event) => {
      if (!anchor || (event?.target instanceof Node && node.contains(event.target))) return
      const rect = anchor.getBoundingClientRect()
      const edge = 12
      const gap = 8
      const above = rect.top - gap - edge
      const below = window.innerHeight - rect.bottom - gap - edge
      const room = Math.max(above, below)
      const style = node.style
      if (!anchor.isConnected || rect.bottom <= 0 || rect.top >= window.innerHeight || room < 320) {
        style.margin = '12px auto auto'
        style.inset = ''
        delete node.dataset.above
        style.removeProperty('--dialog-limit')
        return
      }
      const left = Math.max(edge, Math.min(rect.left, window.innerWidth - node.offsetWidth - edge))
      node.toggleAttribute('data-above', above > below)
      style.margin = '0'
      style.inset = below >= above
        ? `${rect.bottom + gap}px auto auto ${left}px`
        : `auto auto ${window.innerHeight - rect.top + gap}px ${left}px`
      style.setProperty('--dialog-limit', room + 'px')
    }
    if (anchor) {
      place()
      window.addEventListener('resize', place)
      window.addEventListener('scroll', place, true)
    }
    const measure = () => {
      node.style.height = panel.offsetHeight + 'px'
    }
    measure()
    node.style.transition = 'height ' + resize + ', width ' + resize
    const observer = new ResizeObserver(measure)
    observer.observe(panel, { box: 'border-box' })
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
      node.style.margin = node.style.inset = ''
      node.style.removeProperty('--dialog-limit')
      delete node.dataset.above
      node.close()
    }
  }, [inline, anchor])

  return (
    <dialog
      ref={dialog}
      data-inline={inline || undefined}
      className={'aux-dialog ' + className}
      role={alert ? 'alertdialog' : undefined}
      aria-label={title}
      aria-describedby={descriptionId}
      style={{ width }}
      onPointerDown={(event) => event.stopPropagation()}
      onCancel={(event) => {
        event.preventDefault()
        event.stopPropagation()
        cancel()
      }}
      onClick={(event) => {
        if (dismissOutside && event.target === event.currentTarget) cancel()
      }}
      onKeyDown={(event) => {
        event.stopPropagation()
        if ((event.ctrlKey || event.metaKey) && event.key === 's') event.preventDefault()
        onKeyDown?.(event)
      }}
    >
      <div className="dialog-panel" ref={content}>
        {children}
      </div>
    </dialog>
  )
}
