import { flushSync } from 'react-dom'
import {
  lazy,
  Suspense,
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { Menu } from '@base-ui/react/menu'
import { ArrowUpRight, ArrowRight, Check, ChevronDown, ChevronRight, Copy, Ellipsis, ExternalLink, EyeOff, Globe, Link2, Search, Trash2 } from 'lucide-react'
import { ThemeButton } from './ThemeButton'
import type { Appearance } from './useSiteTheme'
import {
  adminPath, adminURL, draftCollections, inboxLibrary, navigateAdmin, publicOrigin, recordLabels, returnPoint, setView, useEditorLocation,
} from './location'
import { ChipTrack, useActiveTrack } from './ChipTrack'
import { BackLabel, Button } from './Button'
import { recordContext } from './agentContext'
import { ContextButton } from './ContextButton'
import { ChangeDot } from './ChangeDot'
import { request } from './session'
import { readBuffer } from './placementBuffer'
import { draftRoutes } from './recovery'
import { object } from '../src/json'
import { pageDetail, pageName } from '../src/page-name'
import { Dialog } from './Dialog'
import { isAdminList, isImpact, isPublicationPreview, savedRevision, type Impact, type PublicationRequest, type AdminRow } from '../src/protocol'
import './icon-select.css'
import './admin.css'

const Finder = lazy(() => import('./Finder'))

export const AdminContext = createContext<
  { target?: string | undefined; id: string; revision: string; field?: string | undefined } | undefined
>(undefined)

export function AdminLink({ use }: { use?: { key: string; ref: string } }) {
  const { target, admin } = useEditorLocation()
  const disk = useContext(AdminContext)
  if (!adminPath || admin || !disk?.target) return null
  const url = adminURL(
    disk.target,
    use && disk.field ? { focus: disk.field, use: use.key, ref: use.ref } : target,
  )
  return (
    <a
      className={'button ghost admin-link touch-target ' + (use ? 'icon' : 'back-button')}
      aria-label={use ? 'Open this placement in Auxiliary' : undefined}
      title={use ? 'Open this placement in Auxiliary' : 'Open in admin'}
      href={url.href}
      target="_top"
      onPointerDown={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.preventDefault()}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
        e.preventDefault()
        const field = document.activeElement?.closest<HTMLElement>('[data-aux-field]')?.dataset.auxField
        if (!target && !use && field) url.searchParams.set('aux_focus', field)
        navigateAdmin(url)
      }}
    >
      {use ? <ArrowUpRight aria-hidden="true" /> : <BackLabel destination="Auxiliary" />}
    </a>
  )
}

export async function listAdmin(page?: string, includeTrash = false) {
  const result = await request(page, { action: 'list' })
  if (!isAdminList(result)) throw Error('Couldn’t load content')
  return includeTrash ? result : result.filter(row => !row.trashRevision)
}

type EntryChange = PublicationRequest['intent']
const actionLabels = {
  publish: 'Publish', unpublish: 'Unpublish', trash: 'Move to trash', restore: 'Restore as Draft',
}

function EntryUses({ report, change, sources, visit, draft }: {
  draft: boolean
  report: Impact
  change: EntryChange | undefined
  sources: AdminRow[]
  visit: (row: AdminRow) => void
}) {
  const rows = new Map(sources.map(row => [row.id, row]))
  const name = (id: string) => rows.get(id)?.title || 'Another page'
  const required = report.locations.find(use => use.role === 'required')
  if (change) {
    if (!report.complete) return <p role="alert">Couldn’t check all uses. Try again.</p>
    if (required && change !== 'publish')
      return <p role="alert">{required.label
        ? `Choose a different entry for “${required.label}” on ${name(required.source)} first.`
        : `Replace this entry on “${name(required.source)}” first.`}</p>
    if (change === 'trash')
      return <p>{draft ? '' : isPublicationPreview(report) && report.route ? 'This removes the public page. ' : 'This removes it from the site. '}
        You can restore it as a draft from Trash.</p>
    if (change === 'unpublish') return <p>It will return to drafts.</p>
    if (change === 'publish') return <p>It will appear on the next site update.</p>
    return null
  }
  const descriptions = { required: 'Required', link: 'Link', order: 'Saved order', selection: 'Selected' }
  const uses = new Map<string, Set<string>>()
  for (const use of report.locations) {
    const labels = uses.get(use.source) ?? new Set<string>()
    labels.add((use.label || (use.hidden ? 'Hidden link' : descriptions[use.role])) + (use.private ? ' · Private' : ''))
    uses.set(use.source, labels)
  }
  return (
    <>
      {!report.complete && <p role="alert">Some uses couldn’t be checked.</p>}
      {report.complete && !uses.size && <p>No saved uses found.</p>}
      {!!uses.size && (
        <ul>
          {[...uses].map(([source, labels]) => {
            const row = rows.get(source)
            const label = <span>{name(source)}<small>{[...labels].join(' · ')}</small></span>
            return (
              <li key={source}>
                {row && !row.trashRevision ? (
                  <Button variant="ghost" onClick={() => visit(row)}>
                    {label}<ChevronRight data-icon="inline-end" />
                  </Button>
                ) : label}
              </li>
            )
          })}
        </ul>
      )}
    </>
  )
}

function EntryActions({ row, revision, mode, duplicate, hasChanges, sources = [], onChange }: {
  sources?: AdminRow[]
  row: AdminRow
  revision: string | undefined
  mode?: 'menu' | 'publish'
  duplicate?: (() => void) | undefined
  hasChanges?: boolean
  onChange: (intent: EntryChange) => void
}) {
  const trigger = useRef<HTMLButtonElement>(null)
  const [open, show] = useState<{ change: EntryChange | undefined; revision: string | undefined }>()
  const change = open?.change
  const title = change ? actionLabels[change] : 'Appears in'
  const question = change === 'restore' ? 'Restore “' + row.title + '” as a draft?'
    : change === 'trash' ? 'Move “' + row.title + '” to trash?'
    : change ? title + ' “' + row.title + '”?' : title
  const [report, setReport] = useState<Impact>()
  const [summary, summarize] = useState<{ row: AdminRow; count: number | undefined }>()
  const count = summary?.row === row ? summary.count : undefined
  const [busy, working] = useState(false)
  const [error, fail] = useState('')
  const preview = isPublicationPreview(report) ? report : undefined
  const stale = change && (open.revision !== revision || (change === 'trash' && hasChanges))
  // Only prefetch for the active entry. Recheck on opening the dialog without
  // repeating the scan when it closes or refreshing a pending confirmation.
  const lookup = open ?? (mode !== 'publish' && row.impact && !row.trashRevision && summary?.row !== row ? row : undefined)
  useEffect(() => {
    if (!lookup) return
    let current = true
    request(row.route, change && open?.revision
      ? { action: 'publication', intent: change, revision: open.revision }
      : { action: 'impact' }).then(reply => {
      if (!isImpact(reply) || (change && !isPublicationPreview(reply))) throw Error('Could not check uses')
      if (!current) return
      if (!change) summarize({ row, count: reply.complete ? new Set(reply.locations.map(use => use.source)).size : undefined })
      if (open) setReport(reply)
    }).catch(reason => {
      if (!current) return
      if (!change) summarize({ row, count: undefined })
      if (open) fail(reason instanceof Error ? reason.message : 'Could not check uses')
    })
    return () => { current = false }
  }, [lookup, row.route])
  // The dialog's original focus target disappeared when the menu closed.
  const wasOpen = useRef(false)
  useLayoutEffect(() => {
    if (wasOpen.current && !open) trigger.current?.focus({ preventScroll: true })
    wasOpen.current = !!open
  }, [open])
  const close = () => { if (!busy) show(undefined) }
  async function confirm() {
    if (!change || !preview?.token || !revision || busy || stale || (change !== 'restore' && readBuffer(row.id))) return
    working(true)
    try {
      if (change === 'trash' && ((await draftRoutes([row], false)).length || readBuffer(row.id)))
        throw Error('Review unsaved changes before moving this entry to Trash.')
      savedRevision(await request(row.route, {
        action: 'publication', intent: change, revision, confirm: preview.token,
      }))
      show(undefined)
      onChange(change)
    } catch (reason) {
      fail(reason instanceof Error ? reason.message : 'Check the entry before trying again')
    } finally { working(false) }
  }
  function action(intent?: EntryChange) {
    const disabled = !!intent && (!revision || (intent === 'trash' && !!hasChanges))
    const label = intent ? actionLabels[intent] : count === undefined ? 'Appears in' : 'Appears in (' + count + ')'
    function select() {
      setReport(undefined)
      fail('')
      show({ change: intent, revision })
    }
    return mode === 'menu' ? (
      <Menu.Item className="icon-select-item" data-destructive={intent === 'trash' || undefined}
        disabled={disabled} onClick={select}>
        {intent === 'trash' ? <Trash2 /> : intent === 'unpublish' ? <EyeOff /> : <Link2 />}
        {label}
      </Menu.Item>
    ) : (
      <Button variant={mode === 'publish' ? 'default' : 'outline'} disabled={disabled} onClick={select}>{label}</Button>
    )
  }
  const unpublish = row.publishable && !row.draft
  const uses = row.impact && count !== 0
  const page = mode === 'menu' && publicOrigin && row.path && !row.draft && !row.trashRevision
    ? new URL(row.path, publicOrigin) : undefined
  const link = page?.origin === publicOrigin ? page : undefined
  const other = uses || link || unpublish || duplicate
  if (mode === 'menu' && !open && !other && !row.trashable) return null
  const commands = mode === 'publish' ? action('publish') : row.trashRevision ? action('restore') : (
    <>
      {uses && action()}
      {link && (
        <Menu.LinkItem className="icon-select-item" href={link.href} target="_blank" rel="noopener noreferrer" closeOnClick>
          <ExternalLink />Open on {link.host}
        </Menu.LinkItem>
      )}
      {unpublish && action('unpublish')}
      {duplicate && (
        <Menu.Item className="icon-select-item" disabled={!revision} onClick={duplicate}>
          <Copy />Duplicate entry
        </Menu.Item>
      )}
      {row.trashable && !!other && <Menu.Separator />}
      {row.trashable && action('trash')}
    </>
  )
  return (
    <>
      {mode === 'menu' ? (
        <Menu.Root>
          <Menu.Trigger ref={trigger} aria-label="Entry actions" title="Entry actions"
            render={<Button size="icon" variant="ghost" className="touch-target" />}>
            <Ellipsis />
          </Menu.Trigger>
          <Menu.Portal>
            <Menu.Positioner className="icon-select-position" side="top" align="start" sideOffset={6}>
              <Menu.Popup className="icon-select-popup entry-menu entry-commands" aria-label="Entry actions" finalFocus={!open}>
                {commands}
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      ) : commands}
      {open && (
        <Dialog title={title} width={360} cancel={close} className="entry-uses">
          <strong>{question}</strong>
          {error || stale ? <p role="alert">{error || 'Entry changed. Check again.'}</p> :
            !report ? <p role="status">Checking…</p> :
              <EntryUses draft={row.draft} report={report} change={change} sources={sources} visit={source => {
                if (source.id === row.id || navigateAdmin(adminURL(source.route)) !== false) close()
              }} />}
          <div className="actions button-group">
            <Button data-dialog-focus variant={change ? 'outline' : 'default'} disabled={busy} onClick={close}>
              {change && preview?.token && !error && !stale ? 'Cancel' : 'Done'}
            </Button>
            {preview?.token && !error && !stale &&
              <Button disabled={busy} onClick={confirm}>{busy ? 'Updating…' : change === 'restore' ? 'Restore' : title}</Button>}
          </div>
        </Dialog>
      )}
    </>
  )
}

// The bar names the group once. Each record keeps its own address and Save.
export function RecordMenu<T extends { route: string; title: string }>({
  title, icon, rows, current, changes, disabled, label, choose,
}: {
  title: string
  icon?: ReactNode
  rows: T[]
  current: string
  changes?: Map<string, string>
  disabled: boolean | undefined
  label?: (row: T) => ReactNode
  choose: (route: string) => void
}) {
  const active = rows.find(row => row.route === current)
  return (
    <Menu.Root>
      <Menu.Trigger disabled={disabled} aria-label={active ? title + ': ' + active.title : title}
        aria-current={active ? 'location' : undefined} render={<Button variant="ghost" size={icon ? 'icon' : 'default'} title={icon ? title : undefined} />}>
        {icon ?? <>{title}<ChevronDown aria-hidden="true" /></>}
        {changes && rows.some(row => changes.has(row.route)) && <ChangeDot changed />}
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner className="icon-select-position" side="bottom" align={icon ? 'end' : 'start'} sideOffset={4} collisionPadding={8}>
          <Menu.Popup className="icon-select-popup entry-menu" aria-label={title}>
            {rows.map(row => (
              <Menu.Item key={row.route} className="icon-select-item" aria-current={row === active ? 'page' : undefined}
                onClick={() => choose(row.route)}>
                {label ? label(row) : row.title}
                {row === active && <Check size={16} aria-hidden="true" />}
              </Menu.Item>
            ))}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  )
}

function Draft() {
  return <span className="admin-draft">Draft</span>
}

function section(key: string) {
  if (key.startsWith('@')) return key
  return key.startsWith(':') ? key.slice(0, key.indexOf(':', 1)) : 'pages'
}

function destination(key: string) {
  if (key.startsWith('@')) return adminURL(key)
  const url = adminURL(key === 'inbox' ? '@' + inboxLibrary : undefined)
  if (key !== 'pages') url.searchParams.set('aux_section', key)
  return url
}

function reviewURL(route: string) {
  const url = adminURL(route)
  url.searchParams.set('aux_section', 'changes')
  return url
}

// Recheck availability after each write. Only opening the editor claims a draft.
export async function nextReview(exclude: string) {
  try {
    const rows = (await listAdmin()).filter((row) => row.id !== exclude && !readBuffer(row.id))
    const next = (await draftRoutes(rows, false)).find((row) => row.reviewable)
    if (next) return reviewURL(next.route)
  } catch {
    // Let the list show its usual Retry action if discovery is still unavailable.
  }
  return destination('changes')
}

// A record's key stays the same in the sheet, in the list and while editing.
export function useAdmin(
  dirty: boolean,
  disabled: boolean | undefined,
  appearance: Appearance,
  mobile: boolean,
) {
  const { admin, mode, page, url, inbox, target } = useEditorLocation()
  const record = useContext(AdminContext)
  const revision = record?.revision
  const currentRoute = admin ? page : record?.target ?? page
  const [rows, setRows] = useState<AdminRow[]>([])
  const [trash, setTrash] = useState<AdminRow[]>([])
  const [creating, setCreating] = useState(false)
  const [problem, setProblem] = useState('')
  const [failed, fail] = useState(false)
  const [retry, refresh] = useState(0)
  const [finding, find] = useState(false)
  const browsing = admin || finding
  const restoreSelection = useRef<(() => void) | null>(null)
  function showFinder() {
    // Native dialog dismissal restores the input's focus but can collapse its selection.
    const input = document.activeElement
    if (input instanceof HTMLInputElement || input instanceof HTMLTextAreaElement) {
      const { selectionStart, selectionEnd, selectionDirection } = input
      if (selectionStart !== null && selectionEnd !== null)
        restoreSelection.current = () => {
          if (input === document.activeElement)
            input.setSelectionRange(selectionStart, selectionEnd, selectionDirection ?? 'none')
        }
    }
    find(true)
  }
  useLayoutEffect(() => {
    if (finding) return
    restoreSelection.current?.()
    restoreSelection.current = null
  }, [finding])
  useEffect(() => {
    if (!adminPath) return
    const shortcut = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        event.altKey ||
        event.shiftKey ||
        !(event.ctrlKey || event.metaKey) ||
        event.key.toLowerCase() !== 'k'
      )
        return
      if (
        !document.querySelector('.shell:not([hidden])') ||
        document.querySelector('dialog:modal,[role=listbox]')
      )
        return
      if (
        event.currentTarget === window.parent &&
        window.parent.document.activeElement?.closest('input, textarea, [contenteditable=true]')
      )
        return
      event.preventDefault()
      if (!disabled) showFinder()
    }
    window.addEventListener('keydown', shortcut)
    window.parent.addEventListener('keydown', shortcut)
    return () => {
      window.removeEventListener('keydown', shortcut)
      window.parent.removeEventListener('keydown', shortcut)
    }
  }, [disabled])
  useLayoutEffect(() => find(false), [url])
  const [firstReview, startAt] = useState<string>()
  const [changes, mark] = useState(new Map<string, string>())
  const removed = page ? trash.find(row => row.route === page) : undefined
  const active = removed ?? rows.find((row) => row.route === page)
  const origin = returnPoint()
  const returnLabel = origin ? 'Return to page' : active?.path ? 'View page' : 'View site'
  const tab = inbox ? 'inbox' : page ? section(page) : url.searchParams.get('aux_section') || 'pages'
  const track = useActiveTrack(admin ? tab + '/' + rows.length : '')
  const mainRef = useRef<HTMLElement>(null)
  const previous = useRef({ page, tab })
  const [closing, closeRow] = useState<URL | null>(null)
  const folding = closing === url
  const collection = draftCollections.find(name => ':' + name === tab)
  const clean = !removed && !disabled && !dirty && !folding && !finding && !failed &&
    (!page || (!!active && record?.target === page && record.id === active.id && !readBuffer(active.id)))
  const canCreate = !!collection && clean
  const channel = useRef<BroadcastChannel | null>(null)
  function updated() {
    refresh(value => value + 1)
    window.parent.dispatchEvent(new Event('auxiliary:refresh'))
  }
  function changed(to?: URL) {
    if (to && window.parent.location.href === url.href) navigateAdmin(to)
    updated()
    channel.current?.postMessage('refresh')
  }
  useEffect(() => {
    if (!admin || !window.BroadcastChannel) return
    const changes = new BroadcastChannel('auxiliary:entries')
    channel.current = changes
    changes.onmessage = updated
    return () => { changes.close(); channel.current = null }
  }, [admin])
  const current = useRef<URL | undefined>(undefined)
  useLayoutEffect(() => {
    current.current = canCreate ? url : undefined
    return () => { current.current = undefined }
  }, [url, canCreate, revision])
  useEffect(() => setProblem(''), [url])
  async function create() {
    if (!collection || !canCreate || creating) return
    setCreating(true)
    setProblem('')
    try {
      const result = await request(undefined, {
        action: 'create', collection,
        ...(page && revision && { copy: { key: page, revision } }),
      })
      if (!object(result) || typeof result.key !== 'string' || !result.key.startsWith(tab + ':'))
        throw Error('Check the collection before trying again')
      refresh(value => value + 1)
      if (current.current === url) navigateAdmin(adminURL(result.key))
    } catch (error) {
      if (current.current === url)
        setProblem(error instanceof Error ? error.message : 'Check the collection before trying again')
    } finally {
      setCreating(false)
    }
  }
  // Let the live fields fold away before navigation releases the record.
  // A second press reverses the transition. A different destination wins.
  useLayoutEffect(() => {
    if (!closing) return
    if (closing !== url || disabled) {
      closeRow(null)
      return
    }
    const main = mainRef.current
    const doc = main?.querySelector('.editor-document')
    const panel = doc?.querySelector('.document-reveal')
    // Keep a pinned bar in view even with many more rows below the fold.
    if (main && doc) {
      const offset = doc.getBoundingClientRect().top - main.getBoundingClientRect().top
      if (offset < 0)
        main.scrollBy({
          top: offset,
          behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
        })
    }
    let canceled = false
    const animations = panel?.getAnimations() ?? []
    void Promise.allSettled(animations.map((animation) => animation.finished)).then(() => {
      if (!canceled && navigateAdmin(destination(tab)) === false) closeRow(null)
    })
    return () => {
      canceled = true
    }
  }, [closing, url, disabled, tab])
  const listed = !tab.startsWith('@') && !inbox
  const [loaded, setLoaded] = useState(false)
  useLayoutEffect(() => {
    const last = previous.current
    previous.current = { page, tab }
    const main = mainRef.current
    if (!admin || !main) return
    if (!page) {
      if (!loaded) return
      const row =
        last.tab === tab &&
        last.page &&
        main.querySelector<HTMLElement>('[data-route="' + CSS.escape(last.page) + '"]')
      if (row) {
        row.focus({ preventScroll: true })
        row.scrollIntoView({ block: 'nearest' })
      } else main.scrollTop = 0
      return
    }
    if (!listed) {
      main.scrollTop = 0
      return
    }
    const doc = main.querySelector<HTMLElement>('.editor-document')
    if (!doc || !active || !revision || folding) return
    if (target) {
      // The list can arrive after the field has already received focus.
      const field = document.activeElement
      if (field && doc.contains(field)) field.scrollIntoView({ block: 'nearest' })
      return
    }
    const heading = doc.querySelector('header button')
    if (heading instanceof HTMLElement) heading.focus({ preventScroll: true })
    // A long article may finish mounting after the first frame. Stop following
    // it once the header can reach the top, or as soon as the user takes over.
    const behavior = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'
    // Wait for space to scroll instead of restarting smooth scrolling on
    // every frame of the reveal. Lazy fields and images can add height later.
    const panel = doc.querySelector('.document-reveal')
    const controller = new AbortController()
    const { signal } = controller
    let frame = 0
    const align = () => {
      const top = doc.getBoundingClientRect().top - main.getBoundingClientRect().top + main.scrollTop
      const fits = top <= main.scrollHeight - main.clientHeight + 1
      if (!fits && panel?.getAnimations().length) return schedule()
      main.scrollTo({ top, behavior })
      if (fits) stop()
    }
    function schedule() {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(align)
    }
    const observer = new MutationObserver(schedule)
    function stop() {
      cancelAnimationFrame(frame)
      controller.abort()
      observer.disconnect()
    }
    schedule()
    observer.observe(doc, { childList: true, subtree: true })
    doc.addEventListener('load', schedule, { capture: true, signal })
    for (const type of ['pointerdown', 'wheel', 'keydown'])
      main.addEventListener(type, stop, { signal })
    const timer = setTimeout(stop, 2000)
    return () => {
      clearTimeout(timer)
      stop()
    }
  }, [admin, page, tab, active?.id, !!revision, loaded, folding])
  useEffect(() => {
    if (!browsing) return
    let live = true
    fail(false)
    listAdmin(page, true).then(
      (items) => {
        if (live) {
          setRows(items.filter(row => !row.trashRevision))
          setTrash(items.filter(row => row.trashRevision))
          setLoaded(true)
        }
      },
      () => {
        if (live) fail(true)
      },
    )
    return () => {
      live = false
    }
  }, [browsing, page, tab, retry, revision])
  useEffect(() => {
    if (!browsing) return
    let generation = 0
    async function update() {
      const current = ++generation
      const found = await draftRoutes(
        rows.map((row) => ({ ...row, current: row.route === currentRoute })),
        dirty,
      )
      if (generation !== current) return
      const pending = new Map(found.map((row) => [row.route, row.status]))
      for (const row of rows) {
        try {
          if (sessionStorage.getItem('auxiliary:placement:' + row.id)) pending.set(row.route, '')
        } catch {
          /* A live editor can still show its own changes. */
        }
      }
      if (currentRoute && dirty && !removed) pending.set(currentRoute, '')
      startAt(found.find(({ reviewable, id }) => reviewable && !readBuffer(id))?.route)
      mark(pending)
    }
    void update()
    window.addEventListener('storage', update)
    window.addEventListener('auxiliary:placement', update)
    window.addEventListener('focus', update)
    return () => {
      generation++
      window.removeEventListener('storage', update)
      window.removeEventListener('auxiliary:placement', update)
      window.removeEventListener('focus', update)
    }
  }, [browsing, rows, dirty, currentRoute, removed])
  if (!adminPath) return
  const tabs = new Map<string, string>()
  const menus = new Map<string, AdminRow[]>()
  const counts = new Map<string, number>()
  if (inboxLibrary) tabs.set('inbox', 'Inbox')
  tabs.set('pages', 'Pages')
  for (const name of draftCollections) tabs.set(':' + name, name.charAt(0).toUpperCase() + name.slice(1))
  for (const { route } of rows) {
    if (!route.startsWith(':')) continue
    const key = section(route)
    tabs.set(key, key.charAt(1).toUpperCase() + key.slice(2))
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  for (const row of rows) {
    const { route, title, count, menu } = row
    if (!route.startsWith('@')) continue
    // Records that share a menu name take one place in the bar.
    if (menu) {
      const key = 'menu:' + menu
      tabs.set(key, menu)
      menus.set(key, [...(menus.get(key) ?? []), row])
      continue
    }
    tabs.set(route, title)
    if (count !== undefined) counts.set(route, count)
  }
  if (trash.length || tab === 'trash') {
    tabs.set('trash', 'Trash')
    counts.set('trash', trash.length)
  }
  if (changes.size || tab === 'changes') {
    tabs.set('changes', 'Unsaved')
    counts.set('changes', changes.size)
  }
  const items =
    admin && listed
      ? rows.filter((row) => (tab === 'changes' ? changes.has(row.route) : section(row.route) === tab))
      : []
  if (tab === 'pages') {
    const home = items.findIndex(row => row.path === '/')
    if (home > 0) items.unshift(...items.splice(home, 1))
  }
  // Another session may have moved the open entry. Keep its fields and recovery session mounted.
  if (removed) items.push(removed)
  const close = () => find(false)
  const trigger = (
    <Button
      variant="ghost"
      size="icon"
      className="find-button touch-target"
      aria-label="Find content"
      title="Find content (Ctrl K or ⌘ K)"
      aria-keyshortcuts="Control+k Meta+k"
      disabled={disabled}
      onMouseDown={(event) => event.preventDefault()}
      onClick={showFinder}
    >
      <Search />
    </Button>
  )
  const available = !removed && loaded && !failed
  const actionRevision = clean && !creating ? revision : undefined
  const publish = available && active?.draft && active.publishable && (
    <EntryActions key={active.id} row={active} mode="publish" revision={actionRevision} onChange={() => changed()} />
  )
  const entryActions = available && active && (
    <EntryActions key={active.id} row={active} mode="menu"
      revision={actionRevision}
      duplicate={collection ? create : undefined}
      sources={trash.length ? [...rows, ...trash] : rows}
      hasChanges={changes.has(active.route)}
      onChange={intent => changed(intent === 'trash' ? destination(tab) : undefined)} />
  )
  const status = failed ? (
    <Button variant="outline" onClick={() => refresh(retry + 1)}>
      Retry loading content
    </Button>
  ) : (
    !loaded && <p role="status">Loading…</p>
  )
  function label(row: AdminRow) {
    return (
      <span className="admin-label">
        <span className={row.route === '/' ? 'admin-title front-page-label' : 'admin-title'}>
          {row.route === '/' && <Globe aria-hidden="true" />}
          {pageName(row.route, row.title)}
        </span>
        {row.draft && <Draft />}
        {changes.has(row.route) && (
          <>
            <ChangeDot changed />
            <span className="sr-only">Unsaved changes</span>
          </>
        )}
      </span>
    )
  }
  function rowButton(row: AdminRow) {
    const open = row === active
    const status = changes.get(row.route)
    return (
      <Button
        className="admin-row"
        variant="ghost"
        data-route={row.route}
        aria-current={open ? 'page' : undefined}
        aria-expanded={open && !folding}
        disabled={disabled || (!open && !!status)}
        onClick={() => {
          if (open) closeRow(closing ? null : url)
          else navigateAdmin(adminURL(row.route))
        }}
      >
        {label(row)}
        <small>
          {status || pageDetail(row) || (section(row.route) !== tab ? tabs.get(section(row.route)) ?? row.menu : '')}
        </small>
        <ChevronRight aria-hidden="true" />
      </Button>
    )
  }
  return {
    mainRef,
    publish,
    entryMenu: entryActions,
    trigger,
    finder: finding && (
      <Suspense fallback={null}>
        <Finder
          rows={rows}
          changes={changes}
          status={status}
          label={label}
          section={(row) => (row.route.startsWith('@') ? row.menu ?? 'Shared' : (tabs.get(section(row.route)) ?? ''))}
          close={close}
          choose={(row) => {
            flushSync(close)
            if (admin) {
              if (row.route !== page || target || inbox) navigateAdmin(adminURL(row.route))
              return
            }
            // A collection's editor key can differ from its public page path.
            if (row.route === currentRoute) {
              if (target) setView(mode)
            } else if (row.path) {
              setView(mode, undefined, { page: row.path })
            } else if (row.route.startsWith('@') && recordLabels.has(row.route.slice(1))) {
              setView(mode, undefined, { record: row.route.slice(1) })
            } else {
              navigateAdmin(adminURL(row.route))
            }
          }}
        />
      </Suspense>
    ),
    header: (
      <header className="admin-nav button-group">
        <nav aria-label="Site content">
          <ChipTrack label="Sections" spacing="compact" ref={track}>
            {[...tabs].map(([key, title]) => menus.has(key) ? (
              <RecordMenu key={key} title={title} rows={menus.get(key) ?? []} current={tab}
                changes={changes} disabled={disabled} label={label}
                choose={route => {
                  if (route !== tab || target) navigateAdmin(destination(route))
                }} />
            ) : (
              <Button
                key={key}
                variant="ghost"
                aria-current={key === tab ? 'location' : undefined}
                aria-label={title}
                aria-description={counts.has(key) ? String(counts.get(key)) : undefined}
                disabled={disabled}
                onClick={() => {
                  if (key === tab && (!page || inbox || (tab.startsWith('@') && !target))) return
                  navigateAdmin(destination(key))
                }}
              >
                {title}
                {counts.has(key) && (
                  <span className="admin-count" data-unsaved={key === 'changes' || undefined}>
                    {counts.get(key)}
                  </span>
                )}
                {changes.has(key) && <ChangeDot changed />}
              </Button>
            ))}
          </ChipTrack>
        </nav>
        <div className="admin-tools button-group">
          {trigger}
          <ThemeButton appearance={appearance} />
          <Button
            variant="ghost"
            className="admin-return touch-target"
            size={mobile ? 'icon' : 'default'}
            aria-label={returnLabel}
            title={mobile ? returnLabel : undefined}
            disabled={disabled}
            onClick={() =>
              navigateAdmin(new URL(origin?.href ?? active?.path ?? '/', window.parent.location.origin))
            }
          >
            {mobile ? (
              <ArrowRight aria-hidden="true" />
            ) : (
              <>
                {returnLabel}
                <ChevronRight data-icon="inline-end" aria-hidden="true" />
              </>
            )}
          </Button>
        </div>
      </header>
    ),
    before: (
      <>
        {!page &&
          [...url.searchParams.keys()].some((key) =>
            ['aux_record', 'aux_page', 'aux_collection', 'aux_id'].includes(key),
          ) && <p role="alert">This link doesn’t identify a record</p>}
        {failed && status}
        {active?.menu && !listed && <h1 className="record-title">{active.title}</h1>}
        {!page && collection && available && (
          <>
            {problem && <p role="alert">{problem}</p>}
            <div className="review-start" data-empty={!items.length || undefined}>
              <Button variant="outline" disabled={!canCreate || creating} onClick={create}>
                {creating ? 'Creating…' : 'New entry'}
              </Button>
            </div>
          </>
        )}
        {tab === 'changes' && !page && firstReview && !failed && (
          <div className="review-start">
            <Button onClick={() => navigateAdmin(reviewURL(firstReview))}>Review changes</Button>
          </div>
        )}
        {tab === 'trash' && !page && !failed && trash.map(row => (
          <div className="review-start trash-entry" key={row.id}>
            <span>{row.title} <small>{tabs.get(section(row.route)) ?? section(row.route).slice(1)}</small></span>
            <EntryActions row={row} revision={disabled ? undefined : row.trashRevision}
              onChange={() => changed(adminURL(row.route))} />
          </div>
        ))}
        {listed && !failed && !items.length && !page && !(tab === 'trash' && trash.length) && (status || <p role="status">{tab === 'changes' ? 'No unsaved changes' : 'No items'}</p>)}
      </>
    ),
    documents(content: ReactNode) {
      // Only the active row owns fields. The same bar remains mounted during
      // both transitions, including when a record arrives asynchronously.
      const rows = items.length && (!page || active) ? items : [undefined]
      return rows.map((row) => {
        const open = !row || row === active
        const expanded = open && !folding
        return (
          <div
            key={row?.id ?? record?.id ?? ''}
            className={open ? 'editor-document' : undefined}
            data-admin-item={row ? '' : undefined}
            data-expanded={row && expanded ? '' : undefined}
            hidden={!row && admin && !page}
          >
            {row && (
              <header>
                {rowButton(row)}
                <ContextButton subject={row.title}
                  context={recordContext(row.file, row.fields, row.entry, changes.has(row.route) || (open && dirty))} />
              </header>
            )}
            <div className="document-reveal">
              <div className="document-body" inert={!expanded}>
                {open && content}
                {open && row && problem && <p role="alert">{problem}</p>}
              </div>
            </div>
          </div>
        )
      })
    },
  }
}
