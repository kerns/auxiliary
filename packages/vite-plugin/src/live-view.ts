// Browser preview state belongs to a mounted route. Only saved data is shared
// between routes and server requests. Keep this module free of runtime imports.
type Fields = Record<string, unknown>
type Rows = Record<string, Fields>
type Content = { pages: Rows; records: Rows; links: Record<string, Map<string, string>> }

function fields(value: unknown): value is Fields {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function overlay(rows: Rows, key: string | undefined, values?: Fields) {
  if (!key || !values || !Object.hasOwn(rows, key) || !Object.keys(values).length) return rows
  const row = rows[key]
  if (!row) return rows
  const allowed = Object.entries(values).filter(([field, value]) => {
    if (!Object.hasOwn(row, field)) return false
    const saved = row[field]
    // Markdown can switch between plain text and a sequence of text and media.
    if (field === 'body' && (typeof saved === 'string' || Array.isArray(saved)))
      return typeof value === 'string' || Array.isArray(value)
    return Array.isArray(saved) ? Array.isArray(value) : typeof value === typeof saved
  })
  return { ...rows, [key]: { ...row, ...Object.fromEntries(allowed) } }
}

export function createLive(base: Content, multi: boolean) {
  const subscribers = new Set<() => void>()
  function update(change: Partial<Content>) {
    base = { ...base, ...change }
    for (const refresh of subscribers) refresh()
    if (typeof window !== 'undefined') window.dispatchEvent(new Event('auxiliary:refresh'))
  }

  function view(path?: string, record?: string) {
    const listeners = new Set<() => void>()
    let page: Fields | undefined
    let settings: Fields | undefined
    let entry: { path: string; values: Fields } | undefined
    let current = base
    let snapshot = { ...base, saved: base.pages }
    function refresh() {
      current = base
      const pages = overlay(base.pages, path, page)
      snapshot = {
        saved: base.pages,
        pages: overlay(pages, entry?.path, entry?.values),
        records: overlay(base.records, record, settings),
        links: base.links,
      }
      for (const notify of listeners) notify()
    }
    function receive(event: Event) {
      // An event created in the editor iframe has a different realm.
      const data: unknown = 'detail' in event ? event.detail : undefined
      if (!fields(data) || !fields(data.values)) return
      if (record) {
        if (data.record !== record) return
        settings = data.values
      } else if (data.parentPage === path && typeof data.page === 'string') {
        entry = { path: data.page, values: data.values }
      } else {
        if (data.record || data.parentPage || data.page !== (multi ? path : undefined)) return
        page = data.values
      }
      refresh()
    }
    function subscribe(notify: () => void) {
      listeners.add(notify)
      if (listeners.size === 1) {
        subscribers.add(refresh)
        refresh()
        if (path) {
          window.addEventListener('auxiliary:preview', receive)
          window.dispatchEvent(new Event('auxiliary:refresh'))
        }
      }
      return () => {
        listeners.delete(notify)
        if (listeners.size) return
        subscribers.delete(refresh)
        window.removeEventListener('auxiliary:preview', receive)
        page = entry = settings = undefined
        refresh()
      }
    }
    function read() {
      if (!listeners.size && current !== base) refresh()
      return snapshot
    }
    return { subscribe, read }
  }
  return { view, update }
}
