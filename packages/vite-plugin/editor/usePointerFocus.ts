import { useEffect } from 'react'

// WebKit can carry :focus-visible from a dialog input to the button that
// regains focus after a tap. Preserve focus and quiet only the pointer ring.
export function usePointerFocus(root: Element = document.documentElement) {
  useEffect(() => {
    const pointer = () => root.setAttribute('data-pointer-focus', '')
    const reset = () => root.removeAttribute('data-pointer-focus')
    const activate = (event: Event) => {
      if ((event as MouseEvent).detail === 0) reset()
    }
    const view = root.ownerDocument.defaultView
    root.addEventListener('pointerdown', pointer, true)
    root.addEventListener('keydown', reset, true)
    root.addEventListener('click', activate, true)
    view?.addEventListener('blur', reset)
    return () => {
      root.removeEventListener('pointerdown', pointer, true)
      root.removeEventListener('keydown', reset, true)
      root.removeEventListener('click', activate, true)
      view?.removeEventListener('blur', reset)
      reset()
    }
  }, [root])
}
