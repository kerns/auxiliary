import { editKey, hostPath, recordKey } from '../src/editor-host'
import { parseJson, array, text, object } from '../src/json'
import { useSyncExternalStore } from 'react'

const host = window.parent
const installed = location.pathname === '/__auxiliary/ui/'
export const adminPath = window.frameElement?.getAttribute('data-aux-admin') ?? ''
export const publicOrigin = window.frameElement?.getAttribute('data-aux-public-origin')
const multi = window.frameElement?.hasAttribute('data-aux-page')
export const router = !!window.frameElement?.hasAttribute('data-aux-router')
export const sourcePrefix = 'source:'
export const library = window.frameElement?.getAttribute('data-aux-library') ?? ''
export const inboxLibrary = window.frameElement?.getAttribute('data-aux-inbox') ?? ''
export const draftCollections = window.frameElement?.getAttribute('data-aux-create')?.split(' ') ?? []
const labels = window.frameElement?.getAttribute('data-aux-records')
function readLabels(value: string | null | undefined) {
  const entries = new Map<string, string>()
  if (!value) return entries
  try {
    const rows = parseJson(decodeURIComponent(value))
    if (array(rows))
      for (const pair of rows) {
        if (array(pair) && pair.length === 2 && text(pair[0]) && text(pair[1])) entries.set(pair[0], pair[1])
      }
  } catch {
    // Invalid host metadata cannot select a record.
  }
  return entries
}
export const recordLabels = readLabels(labels)
export const libraryLabel = recordLabels.get(library) ?? 'Media'
const changed = 'auxiliary:location'
type Mode = 'panel' | 'full' | 'closed'

function selected(url: URL) {
  const key = recordKey(url)
  return key && recordLabels.has(key) ? key : undefined
}

function path(url: URL) {
  return multi ? hostPath(url) : undefined
}

function editing(url: URL) {
  const key = router && editKey(url)
  return key && key === window.frameElement?.getAttribute('data-aux-edit') ? key : undefined
}

function sameSelection(a: URL, b: URL) {
  return path(a) === path(b) && selected(a) === selected(b) && (!router || editKey(a) === editKey(b))
}

function inAdmin(url: URL) {
  return !!adminPath && path(url) === adminPath
}

// The browser address can change before the router confirms the new editor session.
// Inline entries and shared records also belong to the host page that opened them.
export function matchesHost(url: URL) {
  if (!installed || !multi || inAdmin(url)) return true
  const live = new URL(host.location.href)
  return !live.pathname.includes('//') && sameSelection(url, live)
}

function adminKey(url: URL) {
  const record = selected(url)
  if (!inAdmin(url)) return record ? '@' + record : editing(url) ?? path(url)
  const p = url.searchParams
  const keys = ['aux_page', 'aux_record', 'aux_collection', 'aux_id']
  if (keys.some((key) => p.getAll(key).length > 1)) return ''
  const page = p.get('aux_page')
  const group = p.get('aux_collection')
  const id = p.get('aux_id')
  if (group && id && !p.has('aux_page') && !p.has('aux_record') && /^[a-zA-Z][\w-]*$/.test(group))
    return ':' + group + ':' + id
  if (keys.filter((key) => p.has(key)).length !== 1) return ''
  if (record) return '@' + record
  return page?.startsWith('/') ? page : ''
}

// A router can reject Back after the browser has already changed its address.
// Follow a different page only when the host confirms it.
let current = new URL(installed ? host.location.href : location.origin)
function subscribe(notify: () => void) {
  function accept(event?: Event) {
    if (installed) {
      const href = (event as CustomEvent | undefined)?.detail
      const next = new URL(href ?? host.location.href, host.location.origin)
      if (next.href !== current.href) current = next
    }
    notify()
  }
  function traverse() {
    if (!installed) return
    const next = new URL(host.location.href)
    if (!inAdmin(next) && !inAdmin(current) && sameSelection(next, current)) accept()
  }
  host.addEventListener(changed, accept)
  host.addEventListener('popstate', traverse)
  return () => {
    host.removeEventListener(changed, accept)
    host.removeEventListener('popstate', traverse)
  }
}

// A library item, a field and one occurrence in a field are distinct destinations.
// Never overload a field name with a suffix or a serialized tuple.
type Target =
  | { item: string; tab?: 'edit' | 'usage' }
  | { focus: string; tab?: 'edit' }
  | { focus: string; use: string; ref: string }

function readTarget(params: URLSearchParams, record: string | undefined): Target | undefined {
  const one = (key: string) => {
    const values = params.getAll(key)
    return values.length === 1 ? values[0] : undefined
  }
  const tab = one('aux_tab')
  const item = one('aux_item')
  const focus = one('aux_focus')
  if (params.has('aux_use') || params.has('aux_ref')) {
    const use = one('aux_use')
    const ref = one('aux_ref')
    if (!focus || !use || !ref || params.has('aux_item') || params.has('aux_tab')) return
    return { focus, use, ref }
  }
  if (params.has('aux_item')) {
    if (!item || params.has('aux_focus') || !record || record !== library) return
    if (tab === 'usage' || (tab === 'edit' && !item.startsWith(sourcePrefix))) return { item, tab }
    return { item }
  }
  if (!focus) return
  return tab === 'edit' ? { focus, tab } : { focus }
}

export function useEditorLocation() {
  const url = useSyncExternalStore(subscribe, () => current)
  const value = url.searchParams.get('aux_editor')
  const admin = inAdmin(url)
  const mode = admin ? 'full' : value === 'closed' || value === 'full' ? value : 'panel'
  const record = selected(url)
  const target = mode === 'closed' ? undefined : readTarget(url.searchParams, record)
  return {
    page: adminKey(url),
    admin,
    inbox:
      admin &&
      !!inboxLibrary &&
      record === inboxLibrary &&
      !target &&
      url.searchParams.get('aux_section') === 'inbox',
    url,
    record,
    mode,
    target,
    focus: target && 'focus' in target && !('use' in target) ? target.focus : null,
    item: target && 'item' in target ? target.item : undefined,
    tab: target && 'tab' in target ? target.tab : undefined,
    placement: target && 'use' in target ? target : undefined,
  } as const
}

export function setView(mode: Mode, target?: Target, destination?: { page: string } | { record: string }) {
  const requested = destination && 'page' in destination ? destination.page : undefined
  const pinned = requested?.startsWith('/') && window.frameElement?.hasAttribute('data-aux-pinned')
  const page = pinned ? undefined : requested
  // Media and other shared records temporarily take precedence over the page.
  // Keep the selected entry for Back, including while browsing individual items.
  const edit = mode === 'closed' || page || requested === path(current) ? undefined : requested ?? editing(current)
  const key = destination && 'record' in destination ? destination.record : selected(current)
  const record = !requested && mode !== 'closed' && key ? key : undefined
  // Include absent keys so a client router can clear the previous destination.
  const focus = target && 'focus' in target ? target.focus : undefined
  const placement = target && 'use' in target ? target : undefined
  const search = {
    aux_editor: mode,
    ...(router && { aux_edit: edit }),
    ...(recordLabels.size && { aux_record: record }),
    aux_item: target && 'item' in target ? target.item : undefined,
    aux_focus: focus,
    aux_tab: target && 'tab' in target ? target.tab : undefined,
    aux_use: placement?.use,
    aux_ref: placement?.ref,
  }
  if (inAdmin(current) || (adminPath && page?.startsWith(':'))) {
    const key = page ?? (record ? '@' + record : adminKey(current))
    return navigateAdmin(adminURL(key, target), !destination)
  }
  // A mode change must never confirm a pending router transition.
  if (!page && !matchesHost(current)) return false
  if ((record !== selected(current) || edit !== editing(current) || (page && page !== path(current))) && !canNavigate()) return false
  const next = new URL(page ?? (installed ? host.location.href : current.href), current.href)
  for (const [key, value] of Object.entries(search)) {
    if (value === undefined) next.searchParams.delete(key)
    else next.searchParams.set(key, value)
  }
  // Routers can use the completed path without reimplementing editor query rules.
  const detail = { mode, page, record, search, href: next.pathname + next.search + next.hash }
  if (installed && !host.dispatchEvent(new CustomEvent('auxiliary:navigate', { cancelable: true, detail })))
    return
  if (page) return host.location.assign(next.href)
  if (installed) host.history.replaceState(host.history.state, '', next)
  else current = next
  host.dispatchEvent(new Event(changed))
}

export function adminURL(key?: string, target?: Target) {
  const url = new URL(adminPath, host.location.origin)
  const p = url.searchParams
  if (key?.startsWith('@')) p.set('aux_record', key.slice(1))
  else if (key?.startsWith(':')) {
    const split = key.indexOf(':', 1)
    p.set('aux_collection', key.slice(1, split))
    p.set('aux_id', key.slice(split + 1))
  } else if (key) p.set('aux_page', key)
  if (target && 'focus' in target) p.set('aux_focus', target.focus)
  if (target && 'item' in target) p.set('aux_item', target.item)
  if (target && 'tab' in target && target.tab) p.set('aux_tab', target.tab)
  if (target && 'use' in target) {
    p.set('aux_use', target.use)
    p.set('aux_ref', target.ref)
  }
  return url
}

// Keep return data in the history entry. Plain document navigation needs a
// one-time handoff because the destination document creates its own entry.
const pending = 'auxiliary:arrival'
function arrive() {
  try {
    const raw = sessionStorage.getItem(pending)
    if (!raw) return
    sessionStorage.removeItem(pending)
    const value = parseJson(raw)
    if (!object(value) || value.href !== host.location.href) return
    if (value.pointer === true) document.documentElement.setAttribute('data-pointer-focus', '')
    if (object(value.origin))
      host.history.replaceState({ ...host.history.state, auxOrigin: value.origin }, '')
  } catch {
    /* No tab storage. A direct visit still works. */
  }
}
if (adminPath) arrive()

// Only the empty admin document served by the plugin owns its history.
// A site router that opened admin from a page still reports accepted URLs.
const standalone =
  installed && !!adminPath && window.frameElement?.getAttribute('data-aux-page') === adminPath
export const canNavigate = () => host.dispatchEvent(new Event('auxiliary:before-navigate', { cancelable: true }))
const history = host.history
const originState = standalone ? history.state?.auxOrigin : undefined
let index = 0
let reverting = false
if (standalone) {
  if (Number.isSafeInteger(history.state?.auxIndex)) index = history.state.auxIndex
  else history.replaceState({ ...history.state, auxIndex: index }, '')
  host.addEventListener('popstate', (event) => {
    const next = new URL(host.location.href)
    if (!inAdmin(next)) return
    const to = event.state?.auxIndex
    if (next.href === current.href && Number.isSafeInteger(to)) {
      index = to
      reverting = false
      return
    }
    if (!Number.isSafeInteger(to)) {
      // A manually added fragment has no index. It doesn't select a record.
      if (next.search === current.search) {
        history.replaceState({ ...event.state, auxOrigin: originState, auxIndex: ++index }, '')
      } else if (canNavigate()) return host.location.reload()
      else return history.replaceState({ auxIndex: index, auxOrigin: originState }, '', current)
    } else if (reverting || !canNavigate()) {
      if (index === to) {
        reverting = false
        return history.replaceState({ ...event.state, auxOrigin: originState }, '', current)
      }
      reverting = true
      history.go(index - to)
      return
    } else index = to
    host.dispatchEvent(new Event(changed))
  })
}

export function returnPoint() {
  const state: unknown = host.history.state
  const o = object(state) && state.auxOrigin
  if (
    !object(o) ||
    !text(o.href) ||
    !URL.canParse(o.href) ||
    new URL(o.href).origin !== host.location.origin ||
    typeof o.y !== 'number' ||
    typeof o.top !== 'number'
  )
    return
  return {
    href: o.href,
    y: o.y,
    top: o.top,
    field: text(o.field) ? o.field : undefined,
    start: typeof o.start === 'number' ? o.start : undefined,
    end: typeof o.end === 'number' ? o.end : undefined,
  }
}

export function navigateAdmin(url: URL, replace = false) {
  if (reverting || !canNavigate()) return false
  const field = document.activeElement
  const origin = inAdmin(current)
    ? returnPoint()
    : {
        ...(field instanceof HTMLInputElement &&
          !field.closest('dialog[open]') && {
            field: field.closest<HTMLElement>('[data-aux-field]')?.dataset.auxField,
            start: field.selectionStart,
            end: field.selectionEnd,
          }),
        href: current.href,
        y: host.scrollY,
        top: document.querySelector('.shell > main')?.scrollTop ?? 0,
      }
  const detail = { adminUrl: url.href, origin, replace }
  if (!host.dispatchEvent(new CustomEvent('auxiliary:navigate', { cancelable: true, detail }))) return
  if (standalone && inAdmin(current) && inAdmin(url)) {
    if (url.href === current.href) return
    const next = replace ? index : index + 1
    history[replace ? 'replaceState' : 'pushState'](
      { ...history.state, auxOrigin: origin, auxIndex: next },
      '',
      url,
    )
    index = next
    host.dispatchEvent(new Event(changed))
    return
  }
  if (replace) {
    host.history.replaceState(host.history.state, '', url.href)
    host.dispatchEvent(new Event(changed))
    return
  }
  const pointer = inAdmin(url) && document.documentElement.hasAttribute('data-pointer-focus')
  if (origin || pointer) {
    try {
      sessionStorage.setItem(pending, JSON.stringify({ href: url.href, origin, pointer }))
    } catch {
      if (origin) return false
    }
  }
  return host.location.assign(url.href)
}

export function resume(route: string) {
  if (route.startsWith(':')) return navigateAdmin(adminURL(route))
  if (route.startsWith('@')) return setView('panel', undefined, { record: route.slice(1) })
  if (route !== host.location.href) return setView('panel', undefined, { page: route })
  // Reclaim a draft released by another tab on this very page.
  const next = new URL(route)
  next.searchParams.set('aux_editor', 'panel')
  if (next.href === route) host.location.reload()
  else host.location.replace(next)
}
