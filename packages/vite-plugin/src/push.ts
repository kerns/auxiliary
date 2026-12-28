// Also embedded in the early HTML reservation. Keep this function self-contained.
// A site with custom layout rules already consumes the dock width itself.
export function pushLayout(doc: Document, side: 'left' | 'right') {
  const root = doc.defaultView?.getComputedStyle(doc.documentElement)
  if (root?.getPropertyValue('--aux-push').trim() === '1') return { rule: '' }
  const selector = 'body[data-aux-push], body [data-aux-push]'
  if (doc.querySelectorAll(selector).length !== 1) return
  return { rule: selector + '{margin-' + side + ':var(--aux-' + side + ')!important}' }
}
