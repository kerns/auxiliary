import { useEffect, useRef, type PointerEvent } from 'react'

type Drag = { move: (event: globalThis.PointerEvent) => void; finish: (event: Event) => void }

// iOS can select text outside a handle during a long press. Limit the guard
// to this document and this pointer. Ordinary selection never needs a reset.
export function useDragGuard() {
  const holding = useRef<AbortController | null>(null)
  useEffect(() => () => holding.current?.abort(), [])
  return ({ pointerId, currentTarget }: PointerEvent<HTMLElement>, drag?: Drag) => {
    holding.current?.abort()
    const doc = currentTarget.ownerDocument
    const view = doc.defaultView ?? window
    const controller = new AbortController()
    holding.current = controller
    const options = { capture: true, signal: controller.signal }
    const release = () => controller.abort()
    const finish = (event: Event) => {
      if ('pointerId' in event && event.pointerId !== pointerId) return
      release()
      drag?.finish(event)
    }
    const prevent = (event: Event) => event.preventDefault()
    doc.documentElement.setAttribute('data-aux-hold', '')
    doc.getSelection()?.removeAllRanges()
    controller.signal.onabort = () => doc.documentElement.removeAttribute('data-aux-hold')
    if (drag) {
      currentTarget.addEventListener('pointermove', drag.move, options)
      doc.addEventListener('dragstart', prevent, options)
    }
    view.addEventListener('pointerup', finish, options)
    view.addEventListener('pointercancel', finish, options)
    currentTarget.addEventListener('lostpointercapture', finish, options)
    view.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') finish(event)
    }, options)
    for (const name of ['blur', 'pagehide', 'dragend'])
      view.addEventListener(name, finish, { signal: controller.signal })
    doc.addEventListener('visibilitychange', finish, options)
    for (const name of ['selectstart', 'contextmenu']) doc.addEventListener(name, prevent, options)
    return release
  }
}
