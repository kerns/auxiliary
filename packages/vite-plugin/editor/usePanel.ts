import { pushLayout } from '../src/push'
import { parseJson, object } from '../src/json'
import { useLayoutEffect, useRef, useState, type PointerEvent } from 'react'

import { resume, setView, useEditorLocation } from './location'
import { useDragGuard } from './useDragGuard'
type Side = 'left' | 'right'
export type Placement = { edge: Side | 'top' | 'bottom'; offset: number }
const defaults = { side: 'right', edge: 'right', offset: 0.9, width: 360, push: true, buttons: true } as const
const minimum = defaults.width
// Lift the sheet while typing without constraining a subsequent manual drag.
const sheetHeight = 'max(50%, var(--aux-typing-height, 0px))'
const desktop = { duration: 200, easing: 'ease-in-out' }
const rise = { duration: 280, easing: 'cubic-bezier(.22,1,.36,1)' }
const host = window.parent
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const frame = window.frameElement as HTMLIFrameElement | null
const panelWidth = (width: number) => `clamp(${minimum}px, ${width}px, 100vw - 240px)`
const clamp = (width: number) => Math.round(Math.max(minimum, Math.min(width, host.innerWidth - 240)))
const pref = 'auxiliary:panel'

function preferences(): Placement & { side: Side; width: number; push: boolean; buttons: boolean } {
  try {
    const saved = parseJson(localStorage.getItem(pref) ?? '{}')
    if (!object(saved)) return defaults
    return {
      side: saved.side === 'left' ? 'left' : defaults.side,
      edge: saved.edge === 'left' || saved.edge === 'right' || saved.edge === 'top' || saved.edge === 'bottom' ? saved.edge : defaults.edge,
      offset:
        typeof saved.offset === 'number' && saved.offset >= 0 && saved.offset <= 1 && Number.isFinite(saved.offset)
          ? Number(saved.offset)
          : defaults.offset,
      push: saved.push !== false,
      buttons: saved.buttons !== false,
      width: Number.isFinite(saved.width) ? Number(saved.width) : minimum,
    }
  } catch {
    return defaults
  }
}

// The keyboard can shrink and pan the host's visual viewport while the
// layout viewport and the iframe's own viewport both stay the same size.
function visibleArea() {
  const view = host.visualViewport
  if (!view || Math.abs(view.scale - 1) > 0.01 || view.height <= 0)
    return { bottom: '0px', height: host.innerHeight }
  // With Safari's toolbar collapsed, clientHeight can be shorter than the
  // fixed containing block. Let CSS measure that block and count the pan once.
  const bottom = `max(0px, 100% - ${view.offsetTop + view.height}px)`
  return { bottom, height: view.height }
}

function revealField() {
  const field = document.activeElement
  // An expanded field scrolls on its own, above the panel.
  const main = field?.closest('dialog[open] .focus-body, main')
  if (!field || !main || !field.matches('input, textarea, select, [contenteditable=true]')) return
  // The caret can be several screens below the start of a rich text field.
  const selection = document.getSelection()
  const caret =
    field.matches('[contenteditable=true]') && selection?.rangeCount && field.contains(selection.focusNode)
      ? selection.getRangeAt(0).getBoundingClientRect()
      : null
  const rect = caret?.height ? caret : field.getBoundingClientRect()
  const bounds = main.getBoundingClientRect()
  const top = bounds.top + (parseFloat(getComputedStyle(main).scrollPaddingTop) || 0) + 4
  const bottom = bounds.bottom - (parseFloat(getComputedStyle(main).scrollPaddingBottom) || 0) - 4
  if (rect.top < top || rect.height > bottom - top) main.scrollTop += rect.top - top
  else if (rect.bottom > bottom) main.scrollTop += rect.bottom - bottom
}

export function usePanel() {
  const protect = useDragGuard()
  const [settings, setSettings] = useState(preferences)
  const [dismissed, setDismissed] = useState(false)
  const [links, setLinks] = useState(false)
  const disk = useRef<HTMLButtonElement>(null)
  const { side, width, push, buttons } = settings
  const [landing, setLanding] = useState<Side | null>(null)
  const [viewport, setViewport] = useState(host.innerWidth)
  const mobile = viewport < 680
  const view = useEditorLocation()
  const open = !dismissed && view.mode !== 'closed'
  const full = view.mode === 'full'
  const setFull = (expand: boolean) => setView(expand ? 'full' : 'panel', view.target)
  const [fieldOpen, focusField] = useState(false)
  const mode = full ? 'full' : mobile ? 'sheet' : side
  const pin = !fieldOpen || full ? undefined : mobile ? { height: sheetHeight } : { width: panelWidth(width) }
  const draggedHeight = useRef<number | null>(null)
  const previous = useRef<{ open: boolean; full: boolean } | null>(null)
  const motion = useRef<Animation | null>(null)
  const tray = useRef<HTMLDivElement>(null)
  const launch = useRef<HTMLButtonElement>(null)
  const surface = useRef<HTMLFormElement>(null)
  const returnFocus = useRef(false)
  const oldFocus = useRef<HTMLElement | null>(null)

  // Site-owned Edit links live outside the editor's React tree.
  useLayoutEffect(() => {
    if (!frame || !buttons || dismissed) return
    frame.setAttribute('data-aux-edit-buttons', '')
    return () => frame.removeAttribute('data-aux-edit-buttons')
  }, [buttons, dismissed])

  function animate(from: Keyframe, to: Keyframe, done?: () => void) {
    motion.current?.cancel()
    if (!frame || reduced.matches) {
      done?.()
      return
    }
    // Hold the exit pose until layout has swapped the sheet for the launcher.
    const animation = frame.animate([from, to], {
      ...(mobile ? rise : desktop),
      fill: done ? 'forwards' : 'none',
    })
    motion.current = animation
    if (done)
      animation.onfinish = () => {
        if (animation.playState === 'finished') done()
      }
  }

  const hidden = mobile
    ? { transform: 'translateY(100%)' }
    : { transform: 'translateX(' + (side === 'left' ? -40 : 40) + 'px)', opacity: 0 }
  const rest = { transform: 'translate(0,0)', opacity: 1 }

  function hide(keyboard = false) {
    if (motion.current?.onfinish && motion.current.playState !== 'idle') return
    returnFocus.current = keyboard
    const focused = document.activeElement
    oldFocus.current = focused instanceof HTMLElement && surface.current?.contains(focused) ? focused : null
    const address = host.location.href
    animate(rest, hidden, () => {
      if (address !== host.location.href || setView('closed') === false) motion.current?.cancel()
    })
  }

  useLayoutEffect(() => {
    const update = () => setViewport(host.innerWidth)
    host.addEventListener('resize', update)
    return () => host.removeEventListener('resize', update)
  }, [])

  useLayoutEffect(() => {
    if (!frame) return
    const prev = previous.current
    const style = frame.style
    const root = host.document.documentElement.style
    const changing = prev?.open && open && prev.full !== full && draggedHeight.current === null
    const size = panelWidth(width)
    style.transition =
      changing && !reduced.matches
        ? 'width 200ms ease-in-out, height 280ms cubic-bezier(.22,1,.36,1)'
        : 'none'
    style.left = !open || side === 'left' ? '0' : 'auto'
    style.right = !open || side === 'right' ? '0' : 'auto'
    style.marginInline = open ? '' : 'auto'
    let observer: ResizeObserver | undefined
    if (!open && buttons && tray.current) {
      // The launcher can gain a context button or a draft marker after the first read.
      const fit = () => {
        const width = (tray.current?.offsetWidth ?? 0) + 32
        style.width = width + 'px'
        disk.current?.style.setProperty('--launcher', width + 'px')
      }
      fit()
      observer = new ResizeObserver(fit)
      observer.observe(tray.current)
    } else style.width = mobile || full || fieldOpen ? '100%' : size
    style.height = !open ? '76px' : !mobile || full || fieldOpen ? '100%' : sheetHeight
    // The iframe clips shadows drawn by the shell inside it.
    const docked = open && !full && !fieldOpen
    style.borderRadius = docked && mobile ? '20px 20px 0 0' : ''
    style.boxShadow = docked ? '0 0 5px #0002' : ''
    style.transform = ''
    if (draggedHeight.current !== null) {
      animate({ height: draggedHeight.current + 'px' }, { height: style.height })
      draggedHeight.current = null
    }
    style.visibility = !open && (!buttons || !tray.current) ? 'hidden' : ''
    const reserveSide = landing ?? side
    const reserve = open && !mobile && !full && push
    let margin: HTMLStyleElement | undefined
    if (reserve) {
      const rule = pushLayout(host.document, reserveSide)?.rule
      if (rule) {
        margin = host.document.createElement('style')
        margin.textContent = rule
        host.document.head.append(margin)
      }
      root.setProperty('--aux-' + reserveSide, size)
    }
    const release = (event?: PageTransitionEvent) => {
      if (!reserve || event?.persisted) return
      margin?.remove()
      root.removeProperty('--aux-' + reserveSide)
    }
    window.addEventListener('pagehide', release)
    if (!open) {
      motion.current?.cancel()
      if (prev?.open && !reduced.matches)
        tray.current?.animate([{ opacity: 0, transform: 'translateY(12px)' }, rest], desktop)
      if (prev?.open && returnFocus.current)
        (buttons && launch.current ? launch.current : disk.current)?.focus({ preventScroll: true })
    } else if (prev && !prev.open) {
      // A new document starts in place. Animate only an explicit reopen.
      animate(hidden, rest)
      const target = oldFocus.current?.isConnected ? oldFocus.current : surface.current
      target?.focus({ preventScroll: true })
    }
    previous.current = { open, full }
    return () => {
      observer?.disconnect()
      disk.current?.style.removeProperty('--launcher')
      window.removeEventListener('pagehide', release)
      release()
    }
  }, [open, mobile, full, side, width, push, buttons, fieldOpen, landing, dismissed, view.url.pathname])

  // The dialog only blocks its own document. Keep Tab and screen readers out of the page it covers.
  useLayoutEffect(() => {
    if (!frame || (!fieldOpen && !view.admin)) return
    const page = (Array.from(host.document.body.children) as HTMLElement[]).filter(
      (element) => !element.contains(frame) && !element.inert,
    )
    for (const element of page) element.inert = true
    return () => {
      for (const element of page) element.inert = false
    }
  }, [fieldOpen, view.admin])

  useLayoutEffect(() => {
    if (!frame || !open) return
    const view = host.visualViewport
    const style = frame.style
    let tick = 0
    function fit() {
      const { bottom, height } = visibleArea()
      style.bottom = bottom
      style.maxHeight = height + 'px'
      const typing = document.activeElement?.matches('input, textarea, [contenteditable=true]')
      const limited = host.innerHeight - height > 100 || height < 500
      // The panel needs the same height when an expanded field pins it inside the frame.
      for (const target of [style, surface.current?.style]) {
        if (mobile && typing && limited) target?.setProperty('--aux-typing-height', height + 'px')
        else target?.removeProperty('--aux-typing-height')
      }
      if (height < host.innerHeight || limited) revealField()
    }
    function update() {
      cancelAnimationFrame(tick)
      tick = requestAnimationFrame(fit)
    }
    fit()
    host.addEventListener('resize', update)
    // WebKit can deliver the frame's new height after the host viewport event.
    window.addEventListener('resize', update)
    view?.addEventListener('resize', update)
    view?.addEventListener('scroll', update)
    document.addEventListener('focusin', update)
    document.addEventListener('focusout', update)
    return () => {
      cancelAnimationFrame(tick)
      host.removeEventListener('resize', update)
      window.removeEventListener('resize', update)
      view?.removeEventListener('resize', update)
      view?.removeEventListener('scroll', update)
      document.removeEventListener('focusin', update)
      document.removeEventListener('focusout', update)
      style.bottom = '0'
      style.maxHeight = ''
      style.removeProperty('--aux-typing-height')
      surface.current?.style.removeProperty('--aux-typing-height')
    }
  }, [open, mobile])

  function configure(change: Partial<ReturnType<typeof preferences>>) {
    const value = { ...settings, ...change }
    setSettings(value)
    try {
      localStorage.setItem(pref, JSON.stringify(value))
    } catch {
      /* Optional preference */
    }
  }

  // Keep the frame still. Only crossing the host midpoint changes the preview.
  function beginDock(event: PointerEvent<HTMLElement>, left: number) {
    const { pointerId, clientX } = event
    const grip: HTMLElement = event.currentTarget
    const release = protect(event)
    const controller = new AbortController()
    const { signal } = controller
    let moving = false
    const destination = (x: number) => (left + x < host.innerWidth / 2 ? 'left' : 'right')
    function cancel() {
      controller.abort()
      release()
      if (grip.hasPointerCapture(pointerId)) grip.releasePointerCapture(pointerId)
      delete grip.dataset.dragging
      setLanding(null)
    }
    function escape(e: KeyboardEvent) {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      cancel()
    }
    grip.addEventListener(
      'pointermove',
      (e) => {
        if (e.pointerId !== pointerId || (!moving && Math.abs(e.clientX - clientX) < 6)) return
        if (!moving) grip.dataset.dragging = ''
        moving = true
        const next = destination(e.clientX)
        setLanding(next === side ? null : next)
      },
      { signal },
    )
    grip.addEventListener(
      'pointerup',
      (e) => {
        if (e.pointerId !== pointerId) return
        cancel()
        if (moving) configure({ side: destination(e.clientX) })
      },
      { signal },
    )
    grip.addEventListener('lostpointercapture', cancel, { signal })
    grip.addEventListener('pointercancel', cancel, { signal })
    host.addEventListener('resize', cancel, { signal })
    host.addEventListener('blur', cancel, { signal })
    for (const view of [host, window]) view.addEventListener('keydown', escape, { capture: true, signal })
  }

  function begin(event: PointerEvent<HTMLElement>, resize = false) {
    if (
      !frame ||
      !event.isPrimary ||
      event.button !== 0 ||
      (event.target as Element).closest('button') ||
      (full && !mobile)
    )
      return
    event.preventDefault()
    const target = event.currentTarget
    const panel = frame
    const rect = panel.getBoundingClientRect()
    // Measure in the host viewport. The frame moves under the pointer,
    // and screen coordinates can use an inverted Y axis on WebKit.
    const { pointerId } = event
    const startX = rect.left + event.clientX
    const startY = rect.top + event.clientY
    target.setPointerCapture(pointerId)
    if (!resize && !mobile) return beginDock(event, rect.left)
    protect(event)
    let moved = false,
      dy = 0,
      dx = 0,
      speed = 0,
      last = event.timeStamp
    function move(e: globalThis.PointerEvent) {
      if (e.pointerId !== pointerId) return
      const bounds = panel.getBoundingClientRect()
      dx = bounds.left + e.clientX - startX
      const next = bounds.top + e.clientY - startY
      speed = (1000 * (next - dy)) / Math.max(1, e.timeStamp - last)
      dy = next
      last = e.timeStamp
      if (!moved && Math.abs(mobile ? dy : dx) < 6) return
      moved = true
      target.dataset.dragging = ''
      panel.style.transition = 'none'
      motion.current?.cancel()
      if (resize) {
        const px = clamp(rect.width + (side === 'left' ? dx : -dx)) + 'px'
        panel.style.width = px
        if (push) host.document.documentElement.style.setProperty('--aux-' + side, px)
      } else panel.style.height = Math.min(visibleArea().height, Math.max(0, rect.height - dy)) + 'px'
    }
    function finish(e: globalThis.PointerEvent) {
      if (e.pointerId !== pointerId) return
      target.removeEventListener('pointermove', move)
      target.removeEventListener('pointerup', finish)
      target.removeEventListener('lostpointercapture', finish)
      delete target.dataset.dragging
      if (!moved) return
      const cancel = e.type !== 'pointerup'
      panel.style.transform = ''
      if (resize) {
        const finalWidth = cancel ? width : clamp(rect.width + (side === 'left' ? dx : -dx))
        // Restore the responsive constraint even if the preference didn't change.
        panel.style.width = panelWidth(finalWidth)
        if (push) host.document.documentElement.style.setProperty('--aux-' + side, panel.style.width)
        if (!cancel) configure({ width: finalWidth })
      } else if (mobile) {
        if (e.timeStamp - last > 100) speed = 0
        const height = panel.getBoundingClientRect().height
        const half = full ? visibleArea().height / 2 : rect.height
        const flick = Math.abs(speed) > 450 && Math.abs(dy) > 10 && speed * dy > 0
        if (!cancel && (height < half - 90 || (!full && flick && speed > 0))) {
          hide()
          return
        }
        const expand = cancel ? full : flick ? speed < 0 : height > half * 1.5
        if (expand !== full) {
          draggedHeight.current = height
          setFull(expand)
        } else {
          panel.style.height = full ? '100%' : sheetHeight
          animate({ height: height + 'px' }, { height: panel.style.height })
        }
      }
    }
    target.addEventListener('pointermove', move)
    target.addEventListener('pointerup', finish)
    target.addEventListener('lostpointercapture', finish)
  }

  return {
    settings,
    dismissed,
    hideUntilReload: () => setDismissed(true),
    landing,
    links,
    setLinks,
    disk,
    configure,
    surface,
    pin,
    focusField,
    launch,
    tray,
    minimum,
    maximum: viewport - 240,
    width: clamp(width),
    mode,
    full,
    open,
    mobile,
    hide,
    begin,
    resume,
    show: () => {
      motion.current?.cancel()
      setView('panel')
    },
    toggle: () => setFull(!full),
    resize: (delta: number) => configure({ width: clamp(clamp(width) + delta * (side === 'left' ? 1 : -1)) }),
  }
}
