// Only the dev client shares draft fields between mounted routes. This module
// is inlined into the framework readers and must have no runtime imports.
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
  type Change = { original: Fields; values: Fields }
  const pages = new Map<string, Change>()
  const records = new Map<string, Change>()
  let savedOnly = false

  // HMR replaces the entire catalogue even for a single file. Keep edits to
  // unrelated rows, but never replay onto a missing or changed source field.
  function matches(rows: Rows, key: string, original: Fields) {
    const row = Object.hasOwn(rows, key) && rows[key]
    return !!row && Object.entries(original).every(([name, value]) =>
      Object.hasOwn(row, name) && JSON.stringify(row[name]) === JSON.stringify(value))
  }

  function retain(data: Fields) {
    if (typeof data.savedOnly === 'boolean') savedOnly = data.savedOnly
    if (!multi || !Object.hasOwn(data, 'retain')) return
    const record = typeof data.record === 'string'
    const key = record ? data.record : data.route ?? data.page
    if (typeof key !== 'string' || (!record && !key.startsWith('/'))) return
    const changes = record ? records : pages
    const rows = record ? base.records : base.pages
    const next = data.retain
    if (fields(next) && fields(next.original) && fields(next.values)) {
      const change = { original: { ...next.original }, values: { ...next.values } }
      // A public list can omit unpublished IDs visible to the editor.
      // Skip that list without dropping an independent title or color.
      if (Array.isArray(next.picks)) for (const name of next.picks) {
        if (typeof name !== 'string' || matches(rows, key, { [name]: change.original[name] })) continue
        delete change.original[name]
        delete change.values[name]
      }
      if (Object.keys(change.original).length && matches(rows, key, change.original)) {
        changes.set(key, change)
        return
      }
    }
    // A successful save can beat the module update. Bridge only that gap.
    if (!data.saved) changes.delete(key)
  }

  function preview(rows: Rows, changes: Map<string, Change>) {
    for (const [key, change] of changes) rows = overlay(rows, key, change.values)
    return rows
  }

  const subscribers = new Set<() => void>()
  function fromAdmin(event: Event) {
    if (!('detail' in event) || !fields(event.detail)) return
    retain(event.detail)
    for (const refresh of subscribers) refresh()
  }
  if (multi) window.addEventListener('auxiliary:retain', fromAdmin)
  function dispose() {
    if (multi) window.removeEventListener('auxiliary:retain', fromAdmin)
  }
  function update(change: Partial<Content>) {
    base = { ...base, ...change }
    for (const [key, edit] of pages) if (!matches(base.pages, key, edit.original)) pages.delete(key)
    for (const [key, edit] of records) if (!matches(base.records, key, edit.original)) records.delete(key)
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
      const catalogue = path && !savedOnly ? preview(base.pages, pages) : base.pages
      const shared = path && !savedOnly ? preview(base.records, records) : base.records
      snapshot = savedOnly && multi ? { ...base, saved: base.pages } : {
        saved: base.pages,
        pages: overlay(overlay(catalogue, path, page), entry?.path, entry?.values),
        records: overlay(shared, record, settings),
        links: base.links,
      }
      for (const notify of listeners) notify()
    }
    function receive(event: Event) {
      // An event created in the editor iframe has a different realm.
      const data: unknown = 'detail' in event ? event.detail : undefined
      if (!fields(data) || !fields(data.values)) return
      retain(data)
      if (record) {
        if (data.record === record) settings = data.values
      } else if (data.parentPage === path && typeof data.page === 'string') {
        entry = { path: data.page, values: data.values }
      } else if (!data.record && !data.parentPage && data.page === (multi ? path : undefined)) {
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
  return { view, update, dispose }
}
