import { useAdmin, AdminLink, AdminContext, RecordMenu } from './Admin'
import { pageName } from '../src/page-name'
import { ScrollArea } from '@base-ui/react/scroll-area'
import { createPortal } from 'react-dom'
import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react'
import { Maximize2, Minimize2, Images, Settings2, X } from 'lucide-react'
import type { DraftPage } from './recovery'
import { Badge } from './Badge'
import { ContextButton } from './ContextButton'
import { EditAction, EditButtons } from './EditAction'
import { FocusSurface } from './FocusField'
import { BackHeading, Button } from './Button'
import { adminPath, library, libraryLabel, returnPoint, recordLabels, setView, useEditorLocation } from './location'
import { usePanel } from './usePanel'
import { usePointerFocus } from './usePointerFocus'
import type { AgentContext } from './agentContext'
import { PreviewTheme, useSiteTheme } from './useSiteTheme'

// The host can replace its title on route changes while a record stays open.
function watchPageTitle(notify: () => void) {
  const observer = new MutationObserver(notify)
  observer.observe(window.parent.document.head, { subtree: true, childList: true, characterData: true })
  return () => observer.disconnect()
}

function RecordHeading({
  record,
  disabled,
  back,
}: {
  record: string
  disabled: boolean | undefined
  back: () => void
}) {
  const title = useSyncExternalStore(watchPageTitle, () => window.parent.document.title.trim())
  return (
    <BackHeading
      label={title ? 'Back to page · ' + title : 'Back to page'}
      destination={title.startsWith(recordLabels.get(record) + ' · ') ? 'Page' : title || 'Page'}
      disabled={disabled}
      onClick={back}
    >
      {recordLabels.get(record)}
    </BackHeading>
  )
}

const LibrarySlot = createContext<HTMLDivElement | null>(null)

// Only the live library has a page heading. Other layouts keep their toolbar.
export function LibraryActions({ children, inert }: { children: ReactNode; inert: boolean }) {
  const slot = useContext(LibrarySlot)
  const actions = <div className="image-bar button-group" inert={inert}>{children}</div>
  return slot ? createPortal(actions, slot) : actions
}

const NoticeSlot = createContext<HTMLDivElement | null>(null)

export function EntryNotice({ children }: { children: ReactNode }) {
  const slot = useContext(NoticeSlot)
  return slot && createPortal(children, slot)
}

const FooterSlot = createContext<HTMLDivElement | null>(null)

export function FooterAction({ children }: { children: ReactNode }) {
  const slot = useContext(FooterSlot)
  return slot && createPortal(children, slot)
}

type ShellProps = {
  children: ReactNode
  title?: string | undefined
  context?: AgentContext | undefined
  dirty: boolean
  draftPages?: DraftPage[] | undefined
  stayOnPage?: boolean
  onSave: (fromReview?: boolean) => void
  apart?: ReactNode
  actions: ReactNode | ((publish: ReactNode) => ReactNode)
  editLinks?: boolean
  preview?: (show: () => void, links: boolean) => ReactNode
}

export function Shell({
  children,
  title,
  context,
  dirty,
  draftPages,
  stayOnPage,
  onSave,
  apart,
  actions,
  preview,
  editLinks = false,
}: ShellProps) {
  const { record, admin, page, focus, inbox } = useEditorLocation()
  const panel = usePanel()
  const { full, mobile, open } = panel
  const appearance = useSiteTheme(open)
  const navigation = useAdmin(dirty, stayOnPage, appearance, mobile)
  const list = admin ? navigation : undefined
  const loaded = !!useContext(AdminContext)
  const restored = useRef(false)
  useLayoutEffect(() => {
    if (admin) restored.current = false
    if (!loaded) return
    const restore = requestAnimationFrame(() => {
      // Panel replacements keep the history entry. Reopening its project later
      // must not replay the scroll position or selection from an earlier return.
      const origin = restored.current ? undefined : returnPoint()
      if (!admin) restored.current = true
      const returning = !admin && origin?.href === window.parent.location.href
      const key = returning ? origin.field : focus
      if (key && !document.querySelector('dialog[open]')) {
        const input = document.querySelector<HTMLInputElement>(
          '[data-aux-field="' + CSS.escape(key) + '"] input:not([type=hidden], [aria-hidden=true])',
        )
        if (input) {
          input.focus({ preventScroll: !!returning })
          if (
            origin?.field === key &&
            origin.start !== undefined &&
            origin.end !== undefined &&
            input.selectionStart !== null
          )
            input.setSelectionRange(origin.start, origin.end)
        }
      }
      if (!returning) return
      const main = document.querySelector('.shell > main')
      if (main) main.scrollTop = origin.top
      window.parent.scrollTo(0, origin.y)
    })
    return () => cancelAnimationFrame(restore)
  }, [admin, page, focus, loaded])
  const [librarySlot, setLibrarySlot] = useState<HTMLDivElement | null>(null)
  const [notice, setNotice] = useState<HTMLDivElement | null>(null)
  const [footer, setFooter] = useState<HTMLDivElement | null>(null)
  const { theme } = appearance
  usePointerFocus()
  // A missed file drop would otherwise navigate the editor away from its draft.
  useEffect(() => {
    function guard(event: DragEvent) {
      if (event.defaultPrevented || !event.dataTransfer?.types.includes('Files')) return
      event.preventDefault()
      if (event.type === 'dragover') event.dataTransfer.dropEffect = 'none'
    }
    window.addEventListener('dragover', guard)
    window.addEventListener('drop', guard)
    return () => {
      window.removeEventListener('dragover', guard)
      window.removeEventListener('drop', guard)
    }
  }, [])

  const bar = (
    <footer className="editor-actions">
      {list?.entryMenu}
      <NoticeSlot.Provider value={notice}>{apart}</NoticeSlot.Provider>
      <div className="footer-slot" ref={setFooter} />
      <div className="actions button-group">{typeof actions === 'function' ? actions(list?.publish) : actions}</div>
    </footer>
  )
  // Keep the site preview and editing session alive without changing the URL or preferences.
  if (panel.dismissed) return <EditButtons value={false}>{preview?.(panel.show, false)}</EditButtons>
  // Admin and Find content already provide site-wide navigation.
  const records = adminPath ? [] : [...recordLabels].filter(([key]) => key !== library)
  const single = records.length === 1 ? records[0] : undefined
  const selectRecord = (key: string) => setView(full ? 'full' : 'panel', undefined, { record: key })
  const heading = page && !record ? pageName(page, title) : undefined
  // Leave the sheet header stable while editing a shared record.
  const recordNav = record ? (
    <RecordHeading record={record} disabled={stayOnPage} back={() => selectRecord('')} />
  ) : heading ? (
    <h2 className="page-heading current-name" title={heading}>{heading}</h2>
  ) : null
  const expandLabel = full ? 'Exit full screen' : 'Full screen'
  const content = (
    <>
      <div className="fields">
        {!admin && adminPath && (record && record === library ? (
          <div className="library-heading">
            {recordNav}
            <div className="library-actions" ref={setLibrarySlot} />
          </div>
        ) : heading ? (
          <div className="entry-heading" data-unsaved={dirty || undefined}>
            {recordNav}
            <div className="entry-notice" ref={setNotice} />
            {context && <ContextButton key={page} subject={heading} context={context} />}
          </div>
        ) : recordNav)}
        <LibrarySlot.Provider value={librarySlot}>
          <FooterSlot.Provider value={footer}>
            <FocusSurface value={panel.focusField}>{children}</FocusSurface>
          </FooterSlot.Provider>
        </LibrarySlot.Provider>
      </div>
      {admin && !!page && !inbox && bar}
    </>
  )
  const documents = navigation ? navigation.documents(content) : content
  return (
    <PreviewTheme.Provider value={!open ? null : admin ? theme : appearance.siteTheme}>
      {panel.landing &&
        createPortal(
          <div
            aria-hidden="true"
            data-aux-dock={panel.landing}
            style={{
              position: 'fixed',
              insetBlock: 0,
              [panel.landing]: 0,
              width: panel.width,
              zIndex: 2147483644,
              pointerEvents: 'none',
              background: theme === 'dark' ? '#ffffff14' : '#0f172a24',
              boxShadow: 'inset 0 0 0 1px ' + (theme === 'dark' ? '#fff3' : '#0f172a1a'),
            }}
          />,
          window.parent.document.body,
        )}
      {!admin && (
        <Badge
          panel={panel}
          theme={appearance.siteTheme}
          context={context}
          editLinks={editLinks}
          dirty={dirty}
          draftPages={draftPages}
          stayOnPage={stayOnPage}
        />
      )}
      <EditButtons value={panel.settings.buttons}>{preview?.(panel.show, panel.links)}</EditButtons>
      {!preview && (
        <div hidden={open} ref={panel.tray} className="launch">
          <EditAction ref={panel.launch} dirty={dirty} onEdit={panel.show} context={context} />
        </div>
      )}
      <form
        className="shell"
        data-admin={admin || undefined}
        ref={panel.surface}
        hidden={!open}
        data-mode={panel.mode}
        data-mobile={mobile || undefined}
        data-pinned={panel.pin && ''}
        style={panel.pin}
        tabIndex={-1}
        onSubmit={(e) => {
          e.preventDefault()
          if (!inbox) onSave(!!(e.nativeEvent as SubmitEvent).submitter?.closest('.changes-dialog'))
        }}
        onKeyDown={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === 's') {
            e.preventDefault()
            if (!inbox) onSave()
          }
          if (!admin && e.key === 'Escape' && !e.nativeEvent.isComposing) {
            if (record) selectRecord('')
            else if (full) panel.toggle()
            else panel.hide(true)
          }
        }}
      >
        {admin ? (
          list?.header
        ) : (
          <header data-aux-grip={mobile || !full ? true : undefined} onPointerDown={(e) => panel.begin(e)}>
            {(mobile || !full) && (
              <div
                className="grip"
                title={mobile ? 'Drag to expand or hide' : 'Drag to dock left or right'}
              />
            )}
            {adminPath ? <AdminLink /> : (recordNav ?? <strong>Auxiliary</strong>)}
            <nav className="button-group" onMouseDown={(e) => e.preventDefault()}>
              {navigation?.trigger}
              {library && (
                <Button
                  variant="ghost"
                  size="icon"
                  title={libraryLabel}
                  aria-label={libraryLabel}
                  aria-pressed={record === library}
                  disabled={stayOnPage}
                  onClick={() => selectRecord(record === library ? '' : library)}
                >
                  <Images />
                </Button>
              )}
              {records.length > 1 && (
                <RecordMenu title="Shared settings" icon={<Settings2 />}
                  rows={records.map(([route, title]) => ({ route, title }))}
                  current={record ?? ''} disabled={stayOnPage} choose={selectRecord} />
              )}
              {single && (
                <Button
                  variant="ghost"
                  size="icon"
                  title={single[1]}
                  aria-label={single[1]}
                  aria-pressed={record === single[0]}
                  disabled={stayOnPage}
                  onClick={() => selectRecord(record === single[0] ? '' : single[0])}
                >
                  <Settings2 />
                </Button>
              )}
              <Button
                variant="ghost"
                size="icon"
                aria-label={expandLabel}
                title={expandLabel}
                onClick={panel.toggle}
              >
                {full ? <Minimize2 /> : <Maximize2 />}
              </Button>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Close editor"
                title="Close editor"
                onClick={(e) => panel.hide(e.detail === 0)}
              >
                <X />
              </Button>
            </nav>
          </header>
        )}
        {admin ? (
          <ScrollArea.Root className="admin-scroll">
            <ScrollArea.Viewport render={<main ref={list?.mainRef} />}>
              <ScrollArea.Content style={{ minWidth: 0 }}>
                {list?.before}
                {documents}
              </ScrollArea.Content>
            </ScrollArea.Viewport>
            <ScrollArea.Scrollbar className="admin-scrollbar">
              <ScrollArea.Thumb />
            </ScrollArea.Scrollbar>
          </ScrollArea.Root>
        ) : (
          <main ref={navigation?.mainRef}>{documents}</main>
        )}
        {!admin && bar}
        {!mobile && !full && (
          <div
            className="resize"
            data-aux-grip
            role="separator"
            aria-label="Resize editor"
            aria-orientation="vertical"
            aria-valuemin={panel.minimum}
            aria-valuemax={panel.maximum}
            aria-valuenow={panel.width}
            aria-valuetext={panel.width + ' pixels'}
            tabIndex={0}
            onPointerDown={(e) => panel.begin(e, true)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                e.preventDefault()
                panel.resize(e.key === 'ArrowLeft' ? -16 : 16)
              }
            }}
          />
        )}
      </form>
      {navigation?.finder}
    </PreviewTheme.Provider>
  )
}
