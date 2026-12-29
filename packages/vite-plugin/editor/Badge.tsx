import { pushLayout } from '../src/push'
import { fallbackName } from '../src/page-name'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { EyeOff, PanelLeft, PanelRight, Pencil, Pin } from 'lucide-react'
import { ChangeDot } from './ChangeDot'
import { listAdmin } from './Admin'
import { adminPath, useEditorLocation, recordLabels, router, setView } from './location'
import { draftRoutes, type DraftPage } from './recovery'
import { auxiliaryMark } from './mark'
import { Button } from './Button'
import { Toggle } from './Options'
import { choosePreview, previewMode } from './preview'
import { Segments } from './Segments'
import { Disk } from './Disk'
import { ContextButton } from './ContextButton'
import type { AgentContext } from './agentContext'
import type { usePanel } from './usePanel'
import { usePointerFocus } from './usePointerFocus'
import css from './badge.css?inline'

const host = window.parent
const doc = host.document

function icons() {
  const links = Array.from(
    doc.querySelectorAll<HTMLLinkElement>('link[rel~="icon" i],link[rel~="apple-touch-icon" i]'),
  )
  const declared = links
    .filter((link) => link.href && (!link.media || host.matchMedia(link.media).matches))
    .map((link) => link.href)
    .filter(
      (href) =>
        URL.canParse(href) && (new URL(href).origin === host.location.origin || /^data:image\//i.test(href)),
    )
  const file = window.frameElement?.getAttribute('data-aux-icon')
  if (file) declared.push(new URL(file, host.location.origin).href)
  return [...new Set(declared)]
}

function SiteIcon() {
  const [sources] = useState(icons)
  const [index, next] = useState(0)
  return (
    <>
      {sources[index] && (
        <img
          alt=""
          draggable={false}
          src={sources[index]}
          referrerPolicy="no-referrer"
          onLoad={(e) => (e.currentTarget.dataset.ready = '')}
          onError={() => next(index + 1)}
        />
      )}
      <svg viewBox="0 0 48 48" fill="currentColor" aria-hidden="true">
        <path d={auxiliaryMark} />
      </svg>
    </>
  )
}

function draftName(route: string) {
  if (route.startsWith('@')) return recordLabels.get(route.slice(1)) ?? route.slice(1)
  return fallbackName(route)
}

type Props = {
  panel: ReturnType<typeof usePanel>
  theme: string
  context?: AgentContext | undefined
  editLinks: boolean
  dirty: boolean
  draftPages?: DraftPage[] | undefined
  stayOnPage?: boolean | undefined
}

const followKey = 'auxiliary:page-follows-editor'
function followsPage() {
  try {
    return !router || sessionStorage.getItem(followKey) !== 'off'
  } catch {
    return true
  }
}

export function Badge({ panel, theme, context, editLinks, dirty, draftPages, stayOnPage }: Props) {
  const [root] = useState(() => {
    const node = doc.createElement('auxiliary-badge')
    node.dataset.auxBadge = ''
    return node.attachShadow({ mode: 'open' })
  })
  usePointerFocus(root.host)
  const [mode, setMode] = useState(previewMode)
  const [follow, setFollow] = useState(followsPage)
  useLayoutEffect(() => {
    const frame = window.frameElement
    if (!frame || follow) return
    const edit = (event: Event) => setView('panel', undefined, { page: (event as CustomEvent<string>).detail })
    window.addEventListener('auxiliary:edit', edit)
    frame.setAttribute('data-aux-pinned', '')
    return () => {
      frame.removeAttribute('data-aux-pinned')
      window.removeEventListener('auxiliary:edit', edit)
    }
  }, [follow])
  const [supportsPush, setSupportsPush] = useState(false)
  const { open, mobile, settings, configure, disk } = panel
  const { edge, offset, buttons, push } = settings
  const menu = useRef<HTMLDivElement>(null)
  const [routes, setRoutes] = useState<Awaited<ReturnType<typeof draftRoutes>>>([])
  const { page } = useEditorLocation()
  const drafts = draftPages || adminPath ? routes : []
  const marked = dirty || drafts.length > 0

  useEffect(() => {
    const popup = menu.current
    if ((!adminPath && !draftPages) || !popup) return
    let generation = 0
    const refresh = async (event?: Event) => {
      if (adminPath && !popup.matches(':popover-open') && event?.type !== 'beforetoggle') return
      const current = ++generation
      const pages = draftPages ?? (await listAdmin(page).catch(() => []))
      const next = await draftRoutes(
        pages.map((row) =>
          'path' in row && typeof row.path === 'string' ? { ...row, route: row.path } : row,
        ),
        dirty,
      )
      if (current === generation) setRoutes(next)
    }
    function changed(event: StorageEvent) {
      if (!event.key || (event.key.startsWith('auxiliary:recovery:') && (!event.oldValue || !event.newValue)))
        void refresh()
    }
    if (!adminPath || popup.matches(':popover-open')) void refresh()
    // Releasing a tab's lock doesn't change the stored copy.
    popup.addEventListener('beforetoggle', refresh)
    host.addEventListener('focus', refresh)
    doc.addEventListener('visibilitychange', refresh)
    host.addEventListener('storage', changed)
    return () => {
      generation++
      popup.removeEventListener('beforetoggle', refresh)
      host.removeEventListener('focus', refresh)
      doc.removeEventListener('visibilitychange', refresh)
      host.removeEventListener('storage', changed)
    }
  }, [draftPages, dirty, page])

  useLayoutEffect(() => {
    const node = root.host
    doc.body.append(node)
    const detach = (event?: PageTransitionEvent) => {
      if (!event?.persisted) node.remove()
    }
    window.addEventListener('pagehide', detach)
    return () => {
      window.removeEventListener('pagehide', detach)
      detach()
    }
  }, [root])
  useLayoutEffect(() => {
    root.host.setAttribute('data-theme', theme)
  }, [root, theme])

  useLayoutEffect(() => {
    const trigger = disk.current
    const popup = menu.current
    if (!trigger || !popup) return
    const close = () => {
      if (popup.matches(':popover-open')) popup.hidePopover()
    }
    function detect() {
      setSupportsPush(!!pushLayout(doc, settings.side))
    }
    const position = () => {
      if (!popup.matches(':popover-open')) return
      const box = trigger.getBoundingClientRect()
      const left = box.left + box.width / 2 > host.innerWidth / 2 ? box.right - popup.offsetWidth : box.left
      const top = box.top > popup.offsetHeight + 16 ? box.top - popup.offsetHeight - 8 : box.bottom + 8
      popup.style.left = Math.max(8, Math.min(left, host.innerWidth - popup.offsetWidth - 8)) + 'px'
      popup.style.top = Math.max(8, Math.min(top, host.innerHeight - popup.offsetHeight - 8)) + 'px'
    }
    const observer = new ResizeObserver(position)
    observer.observe(popup)
    popup.addEventListener('beforetoggle', detect)
    popup.addEventListener('toggle', position)
    host.addEventListener('resize', position)
    // Clicks in the editor belong to another document and don't light-dismiss the host popover.
    document.addEventListener('pointerdown', close, true)
    document.addEventListener('focusin', close)
    return () => {
      observer.disconnect()
      popup.removeEventListener('beforetoggle', detect)
      popup.removeEventListener('toggle', position)
      host.removeEventListener('resize', position)
      document.removeEventListener('pointerdown', close, true)
      document.removeEventListener('focusin', close)
    }
  }, [disk])

  const canPush = !mobile && supportsPush
  return createPortal(
    <>
      <style>{css}</style>
      <div
        className="rail"
        style={open && !panel.full
          ? mobile
            ? { bottom: 'calc(50% + var(--pad))' }
            : { [settings.side]: `calc(${panel.width}px + var(--pad))` }
          : undefined}
      >
        <Disk
          ref={disk}
          edge={edge}
          offset={offset}
          place={configure}
          data-editor-open={open || undefined}
          aria-label="Auxiliary menu"
          aria-description={marked ? 'Unsaved changes' : undefined}
          title={follow ? 'Auxiliary · Drag to move' : 'Auxiliary · Page pinned · Drag to move'}
          popoverTarget="options"
        >
          <SiteIcon />
          {!follow && <span className="page-pin" aria-hidden="true"><Pin size={12} /></span>}
          <ChangeDot changed={marked} />
        </Disk>
      </div>
      <div
        popover="auto"
        id="options"
        ref={menu}
        role="dialog"
        aria-label="Auxiliary"
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.preventDefault()
            menu.current?.hidePopover()
            disk.current?.focus({ preventScroll: true })
          }
        }}
      >
        {!open && (
          <Button
            variant="ghost"
            onClick={() => {
              menu.current?.hidePopover()
              panel.show()
            }}
          >
            <Pencil />
            Edit this page
            <ChangeDot changed={dirty} />
          </Button>
        )}
        {context && <ContextButton context={context} showLabel />}
        {drafts.length > 0 && (
          <div className="drafts" role="group" aria-label="Unsaved changes in this browser">
            <small>Unsaved changes in this browser</small>
            {drafts.map(({ route, current, status }) => (
              <Button
                key={route}
                variant="ghost"
                title={route}
                disabled={!!status || stayOnPage}
                onClick={() => {
                  menu.current?.hidePopover()
                  panel.resume(current ? host.location.href : route)
                }}
              >
                <ChangeDot changed />
                <span className="draft-name">{current ? 'This page' : draftName(route)}</span>
                {status && <small>{status}</small>}
              </Button>
            ))}
          </div>
        )}
        <div className="settings">
          <div className="row">
            Preview
            <Segments
              compact
              label="Preview"
              options={['Drafts', 'Saved'] as const}
              value={mode}
              onChange={(choice) => {
                setMode(choice)
                choosePreview(choice)
              }}
            />
          </div>
          <Toggle label="Show edit buttons" value={buttons} onChange={(buttons) => configure({ buttons })} />
          {router && (
            <Toggle label="Page follows editor" value={follow} onChange={(next) => {
              setFollow(next)
              try {
                sessionStorage.setItem(followKey, next ? 'on' : 'off')
              } catch {
                // Still works until reload when tab storage is unavailable.
              }
            }} />
          )}
          {editLinks && <Toggle label="Show edit links" value={panel.links} onChange={panel.setLinks} />}
          {!mobile && (
            <div className="row">
              Dock
              <Segments
                label="Dock"
                options={['left', 'right'] as const}
                icons={{ left: <PanelLeft />, right: <PanelRight /> }}
                value={settings.side}
                onChange={(side) => configure({ side })}
              />
            </div>
          )}
          {canPush && (
            <div className="row">
              Page
              <Segments
                compact
                label="Page layout"
                options={['Push', 'Overlay']}
                value={push ? 'Push' : 'Overlay'}
                onChange={(choice) => configure({ push: choice === 'Push' })}
              />
            </div>
          )}
        </div>
        <Button variant="ghost" disabled={stayOnPage} onClick={panel.hideUntilReload}>
          <EyeOff />
          Hide all until reload
        </Button>
      </div>
    </>,
    root,
  )
}
