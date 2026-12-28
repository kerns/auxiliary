// Scroll only the panel. scrollIntoView can also move the page behind the frame.
export function reveal(target: Element) {
  const main = target.closest('main')
  if (!main) return
  const item = target.getBoundingClientRect()
  const view = main.getBoundingClientRect()
  const pad = 16
  const bottom = visibleBottom(main)
  if (item.top < view.top + pad || item.height > bottom - view.top - pad * 2)
    main.scrollTop += item.top - view.top - pad
  else if (item.bottom > bottom - pad) main.scrollTop += item.bottom - bottom + pad
}

export function visibleBottom(main: Element) {
  return Math.min(
    main.getBoundingClientRect().bottom,
    main.querySelector('.block-strip')?.getBoundingClientRect().top ?? Infinity,
  )
}
