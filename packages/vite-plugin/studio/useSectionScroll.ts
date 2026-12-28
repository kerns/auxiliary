import { useLayoutEffect, type RefObject } from 'react'

// Like the original panel, ask for a single glide. Repeating smooth scroll on
// iOS can leave tap targets behind the visible rows until the animation lands.
export function useSectionScroll(list: RefObject<HTMLElement | null>, open: string | null, visit: number) {
  useLayoutEffect(() => {
    const root = list.current
    const row = root?.querySelector<HTMLElement>('[data-expanded]')
    const box = root?.closest('main')
    if (!root || !box || !row) return
    const offset = 16
    const top = () =>
      row.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop - offset
    // Supply just enough space after a short final item to align its header.
    const room = () => {
      const remaining = root.getBoundingClientRect().bottom - row.getBoundingClientRect().top
      root.style.marginBottom = Math.max(0, box.clientHeight - offset - remaining) + 'px'
    }
    room()
    const observer = new ResizeObserver(room)
    observer.observe(box)
    observer.observe(root)
    const instant = matchMedia('(prefers-reduced-motion: reduce)').matches
    let landed = instant
    let stopped = false
    function land() {
      landed = true
    }
    const inputs = ['pointerdown', 'wheel', 'touchstart', 'keydown']
    const stop = () => {
      stopped = true
      inputs.forEach((type) => window.removeEventListener(type, stop, true))
      box.removeEventListener('scrollend', land)
      cancelAnimationFrame(frame)
    }
    let frame = 0
    const start = performance.now()
    const follow = (now: number) => {
      if (stopped) return
      if (now - start > 2000) return stop()
      if (now - start > 650) landed = true
      if (landed) {
        const target = top()
        if (Math.abs(target - box.scrollTop) > 1) box.scrollTo({ top: target, behavior: 'instant' })
      }
      frame = requestAnimationFrame(follow)
    }
    inputs.forEach((type) => window.addEventListener(type, stop, { capture: true, passive: true }))
    box.addEventListener('scrollend', land, { once: true })
    box.scrollTo({ top: top(), behavior: instant ? 'instant' : 'smooth' })
    frame = requestAnimationFrame(follow)
    return () => {
      stop()
      observer.disconnect()
      root.style.marginBottom = ''
    }
  }, [list, open, visit])
}
