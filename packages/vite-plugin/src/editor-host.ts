// Served as a development module after hydration. Keep runtime imports out.
type Subscribe = (accept: (href: string) => void, canLeave: (href: string) => boolean) => () => void

export function hostPath(url: URL) {
  return url.pathname.includes('//') ? url.pathname : url.pathname.replace(/\/$/, '') || '/'
}

export function recordKey(url: URL) {
  const keys = url.searchParams.getAll('aux_record')
  return url.searchParams.get('aux_editor') !== 'closed' && keys.length === 1 ? keys[0] || undefined : undefined
}

export function editKey(url: URL) {
  const keys = url.searchParams.getAll('aux_edit')
  if (keys.length !== 1 || url.searchParams.get('aux_editor') === 'closed') return
  return keys[0] || undefined
}

function sameTarget(a: URL, b: URL) {
  return a.origin === b.origin && hostPath(a) === hostPath(b) &&
    recordKey(a) === recordKey(b) && editKey(a) === editKey(b)
}

export function editorHost(paths: string[] | null, attrs: Record<string, string>, manual: boolean, editorPaths?: string[]) {
  const noop = () => {}
  let owner: HTMLIFrameElement | undefined
  let mounted = false
  let accepted: URL

  function routes(next: string[]) {
    if (!paths) return
    paths = next
    if (owner?.hasAttribute('data-aux-router') && owner.dataset.auxDocument) {
      owner.toggleAttribute('data-aux-withdrawn', !next.includes(owner.dataset.auxEdit ?? owner.dataset.auxDocument))
      window.dispatchEvent(new Event('auxiliary:refresh'))
    }
  }

  function mountEditor(subscribe?: Subscribe) {
    const existing = () => document.querySelector('iframe[src="' + attrs.src + '"]')
    if (subscribe && !manual) throw Error("Set editorMount: 'manual' before subscribing to a router")
    if (mounted) return noop
    if (!owner && existing()) {
      if (subscribe) throw Error('Another editor is already mounted')
      return noop
    }
    if (!owner) accepted = new URL(location.href)
    let disposed = false

    function remove() {
      owner?.contentWindow?.dispatchEvent(new Event('auxiliary:unmount'))
      owner?.remove()
      owner = undefined
    }

    function canUnmount() {
      return !owner || window.dispatchEvent(new Event('auxiliary:before-navigate', { cancelable: true }))
    }

    function canLeave(href: string) {
      return disposed || sameTarget(accepted, new URL(href, location.origin)) || canUnmount()
    }

    function edit(event: MouseEvent) {
      if (!owner?.hasAttribute('data-aux-pinned') || event.defaultPrevented || event.button !== 0 ||
          event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
      const link = event.target instanceof Element && event.target.closest<HTMLAnchorElement>('a[data-aux-edit][href]')
      if (!link || link.hasAttribute('download') || (link.target && link.target !== '_self')) return
      const url = new URL(link.href)
      const path = hostPath(url)
      if (url.origin !== location.origin || !paths?.includes(path)) return
      event.preventDefault()
      owner.contentWindow?.dispatchEvent(new CustomEvent('auxiliary:edit', { detail: path }))
    }

    function select(live: URL) {
      if (!owner || !paths) return
      const edit = subscribe && editKey(live)
      // Keep a withdrawn selection in place so the author can copy unsaved text.
      if (edit && (paths.includes(edit) || edit === owner.dataset.auxEdit)) owner.dataset.auxEdit = edit
      else delete owner.dataset.auxEdit
      owner.toggleAttribute('data-aux-withdrawn', !paths.includes(owner.dataset.auxEdit ?? hostPath(live)))
    }

    function replaced(event: Event) {
      // The editor's own replaceState fallback has no router callback or detail.
      if ('detail' in event || !owner) return
      const live = new URL(location.href)
      if (hostPath(live) !== hostPath(accepted)) return
      accepted = live
      select(live)
    }

    function accept(href: string) {
      const live = new URL(location.href)
      // A slow loader can finish after a second navigation or a failed recovery write.
      if (disposed || !sameTarget(new URL(href, live.origin), live) || !canLeave(href)) return
      const key = hostPath(live)
      const staying = owner && hostPath(accepted) === key
      accepted = live
      if (editorPaths && !editorPaths.includes(live.pathname)) return remove()
      if (paths && (live.pathname.includes('//') || (!staying && !paths.includes(key)))) return remove()
      if (!owner) {
        if (existing()) return
        owner = document.createElement('iframe')
        for (const [name, value] of Object.entries(attrs)) owner.setAttribute(name, value)
        if (paths && subscribe) owner.dataset.auxRouter = ''
      }
      if (paths) owner.dataset.auxPage = key
      if (editorPaths) owner.dataset.auxPath = live.pathname
      else owner.dataset.auxDocument = key
      select(live)
      if (!owner.isConnected) document.body.append(owner)
      else window.dispatchEvent(new CustomEvent('auxiliary:location', { detail: live.href }))
    }

    accept(location.href)
    if (!owner && !(paths && subscribe)) return noop
    mounted = true
    let stop = noop
    function dispose() {
      if (disposed) return
      disposed = true
      document.removeEventListener('click', edit, true)
      window.removeEventListener('auxiliary:location', replaced)
      try {
        stop()
      } finally {
        mounted = false
        // A root remount must preserve the only copy of a draft if recovery storage failed.
        if (canUnmount()) remove()
      }
    }
    try {
      if (paths && subscribe) {
        document.addEventListener('click', edit, true)
        window.addEventListener('auxiliary:location', replaced)
        stop = subscribe(accept, canLeave)
      }
      return dispose
    } catch (error) {
      dispose()
      throw error
    }
  }
  return { mountEditor, routes }
}
