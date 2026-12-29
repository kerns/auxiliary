import { useLayoutEffect, useRef, type ReactNode, type Ref } from 'react'
import { ScrollArea } from '@base-ui/react/scroll-area'
import './chip-track.css'

type Props = {
  label?: string
  spacing: 'compact' | 'standard' | 'spacious'
  children: ReactNode
  ref?: Ref<HTMLDivElement>
  className?: string
}

// Scroll the strip alone, without moving the editor or focusing a button.
// Native smooth scrolling survives the keyboard closing during a reveal.
export function scrollTrackToEnd(view: HTMLElement) {
  view.scrollTo({
    left: view.scrollWidth,
    behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
  })
}

export function useActiveTrack(value: string) {
  const track = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const view = track.current
    if (!view) return
    const active = view.querySelector<HTMLElement>('[aria-pressed=true], [aria-current=location]')
    if (!active) return
    // Pan only this strip. scrollIntoView would also move the surrounding editor.
    const reveal = () => {
      const box = view.getBoundingClientRect()
      const item = active.getBoundingClientRect()
      const pad = Math.min(28, Math.max(0, (box.width - item.width) / 2))
      const left = Math.min(0, item.left - box.left - pad) || Math.max(0, item.right - box.right + pad)
      if (left) view.scrollBy({ left })
    }
    const observer = new ResizeObserver(reveal)
    observer.observe(view)
    return () => observer.disconnect()
  }, [value])

  return track
}

// Forward the scrolling element so a caller can pan it or reveal an added chip.
export function ChipTrack({ label, spacing, children, ref, className }: Props) {
  return (
    <ScrollArea.Root className={className}>
      <ScrollArea.Viewport
        ref={ref}
        role={label ? 'group' : undefined}
        aria-label={label}
        className="chip-track"
        style={{ overflowY: 'hidden' }}
      >
        <ScrollArea.Content className="chip-row button-group" data-spacing={spacing}>{children}</ScrollArea.Content>
      </ScrollArea.Viewport>
    </ScrollArea.Root>
  )
}
