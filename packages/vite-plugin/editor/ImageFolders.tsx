import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { useMediaPreview } from './MediaPreview'
import { CarriedStack, useCarry } from './mediaCarry'
import { Menu } from '@base-ui/react/menu'
import {
  ChevronRight, EllipsisVertical, FolderInput, FolderPlus, Pencil, Sparkles, Trash2, Undo2,
} from 'lucide-react'
import { folderKey, readFolders, writeFolders, type Folders } from '../src/folders'
import { trashKeys, type ImageView } from '../src/image-fields'
import { ContextButton, useContextCopy } from './ContextButton'
import { folderContext, removalContext, type AgentContext } from './agentContext'
import { Choice } from './Options'
import { useActiveTrack } from './ChipTrack'
import { FolderShelf } from './FolderShelf'
import { Dialog } from './Dialog'
import { FooterAction, LibraryActions } from './Shell'
import { Button } from './Button'
import { Input } from './Input'
import { useFolderName } from './useFolderName'
import { MediaFilters, useMediaResults, Tiles, type MediaItem, type useMediaFilter } from './MediaBrowser'
import type { useSession } from './session'
import { MediaActions, newFolderDrop, trashDrop } from './MediaActions'

type Session = ReturnType<typeof useSession>
type Move = { count?: number | undefined; action: string; from: string; to: string; revision: string }

export function FolderChoice({ folders, id, session }: { folders: Folders; id: string; session: Session }) {
  if (!folders.folders.size) return null
  return (
    <Choice
      disabled={session.saving || session.conflict}
      label="Folder"
      value={folders.filed.get(id) ?? ''}
      options={['', ...folders.folders.keys()]}
      optionLabel={(key) => folders.folders.get(key) ?? 'No folder'}
      onChange={(key) => {
        const raw = String(session.values[folderKey])
        const next = readFolders(raw)
        if (key) next.filed.set(id, key)
        else next.filed.delete(id)
        session.edit(folderKey, writeFolders(raw, next))
      }}
    />
  )
}

// The library stays mounted while a detail replaces the grid.
export function useOrganization() {
  const [panel, show] = useState<'create' | 'move' | 'trash' | 'restore' | null>(null)
  const [name, rename] = useState('')
  const [active, activate] = useState('')
  const [selected, select] = useState<string[]>([])
  const [last, remember] = useState<Move>()
  return { active, activate, selected, select, last, remember, panel, show, name, rename }
}

export function ImageFolders({
  items,
  filters,
  folders,
  session,
  state,
  onOpen,
  addImage,
  importing,
  uploadTile,
}: {
  importing: boolean
  addImage?: ReactNode
  uploadTile?: ReactNode
  filters: ReturnType<typeof useMediaFilter>
  folders: Folders
  items: MediaItem[]
  session: Session
  state: ReturnType<typeof useOrganization>
  onOpen: (id: string, group: MediaItem[], destination?: 'usage') => void
}) {
  const root = useRef<HTMLDivElement>(null)
  const { active, activate, selected, select, last, remember, panel, show, name, rename } = state
  const { values, disk } = session
  const raw = String(values[folderKey])
  const locked = !disk || session.saving || session.conflict || !!session.blocked || !session.ready
  const undo =
    !selected.length && !panel && !locked && last && last.revision === disk?.revision && raw === last.to
  const toolbar = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const moveButton = useRef<HTMLButtonElement>(null)
  const deleteButton = useRef<HTMLButtonElement>(null)
  const trashButton = useRef<HTMLButtonElement>(null)
  const restore = useRef(false)
  const returnTo = useRef(panel)
  useLayoutEffect(() => {
    if (!restore.current) return
    restore.current = false
    const target =
      returnTo.current === 'trash'
        ? deleteButton.current
        : returnTo.current === 'move'
          ? moveButton.current
          : returnTo.current === 'restore'
            ? trashButton.current
            : null
    const button = target ?? trigger.current
    // Keep the grid in place if New folder has scrolled out of the tray.
    const main = button?.closest('main')
    const offscreen = button && main && button.getBoundingClientRect().top < main.getBoundingClientRect().top
    const destination = offscreen && toolbar.current ? toolbar.current : button
    destination?.focus({ preventScroll: true })
  })
  const labels = new Set([...folders.folders.values()].map((label) => label.toLowerCase()))
  const folder = useFolderName(name, labels)
  const current = folders.folders.get(active)
  // Search and Trash can hide items without removing their folder assignments.
  const members = current ? [...folders.filed.values()].filter(id => id === active).length : 0
  const track = useActiveTrack(active)
  const known = new Map(items.map((item) => [item.id, item.label]))
  const missing = [...folders.filed.keys()].filter((id) => !known.has(id))
  const results = useMediaResults(items, filters, folders, active)
  const { visible, scope, totals, batch } = results
  const preview = useMediaPreview(scope)
  const anchor = useRef<string | null>(null)
  useEffect(() => {
    anchor.current = null
  }, [scope])
  useEffect(() => {
    if (active && !current) activate('')
    if (last && (raw !== last.to || disk?.revision !== last.revision)) remember(undefined)
  }, [active, current, activate, last, remember, raw, disk?.revision])

  const shown = new Set(visible.slice(0, batch.limit).map((item) => item.id))
  const hidden = selected.filter((id) => !shown.has(id)).length
  const trash = items.filter((item) => item.trashed)
  const available = new Set(items.filter((item) => !item.trashed).map((item) => item.id))
  const valid = (ids: string[]) => ids.every((id) => available.has(id))
  const images = disk?.images
  function canMove(ids: string[], to: string) {
    return (
      !locked &&
      (to === '' || folders.folders.has(to)) &&
      valid(ids) &&
      ids.some((id) => (folders.filed.get(id) ?? '') !== to)
    )
  }
  const carry = useCarry<string>(root, {
    parseId: (raw) => raw,
    chosen: selected,
    holdMouse: true,
    dropTrack: track,
    canDrop: (ids, to) => {
      if (locked || panel || hidden || !ids.every((id) => shown.has(id))) return false
      if (to === newFolderDrop || to === trashDrop) return true
      return canMove(ids, to)
    },
    onDrop: act,
    onKeep: (ids) => {
      if (!locked && !hidden && valid(ids)) select(ids)
    },
  })
  function act(ids: string[], to: string) {
    if (to !== newFolderDrop && to !== trashDrop) return move(to, ids)
    select(ids)
    show(to === newFolderDrop ? 'move' : 'trash')
  }
  function closePanel() {
    returnTo.current = panel
    show(null)
    rename('')
  }
  function clear() {
    closePanel()
    select([])
    anchor.current = null
  }
  function update(action: string, change: (next: Folders) => void, count?: number) {
    if (!disk || locked) return
    const next = readFolders(raw)
    change(next)
    const to = writeFolders(raw, next)
    if (to !== raw) {
      remember({ action, from: raw, to, revision: disk.revision, count })
      session.edit(folderKey, to)
    }
    // A rename keeps its folder and restores focus to that folder’s menu.
    restore.current = action !== 'rename'
    if (panel === 'create') closePanel()
    else clear()
  }
  function move(to: string, ids: string[]) {
    if (!canMove(ids, to)) return
    const changed = ids.filter((id) => (folders.filed.get(id) ?? '') !== to)
    update(
      'move',
      (next) => {
        for (const id of changed) {
          if (to) next.filed.set(id, to)
          else next.filed.delete(id)
        }
      },
      changed.length,
    )
  }
  const moving = panel === 'move'
  const moveTitle = 'Move ' + selected.length + (selected.length === 1 ? ' item' : ' items')
  const canCreate = !locked && !!folder.value && (!moving || (selected.length > 0 && valid(selected)))
  function create() {
    if (!canCreate) return
    const id = crypto.randomUUID()
    update(
      'create',
      (next) => {
        next.folders.set(id, folder.value)
        if (moving) for (const item of selected) next.filed.set(item, id)
      },
      moving ? selected.length : undefined,
    )
  }
  function cancel() {
    restore.current = true
    if (panel) closePanel()
    else if (selected.length) clear()
    else activate('')
  }
  const dragging = carry.stack
  const canUnfile = !hidden && canMove(dragging?.ids ?? selected, '')
  const moveHere = moveTitle + ' to ' + current
  return (
    <div
      ref={root}
      className="media-browser folder-browser"
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || event.nativeEvent.isComposing || event.defaultPrevented) return
        if (event.target instanceof HTMLInputElement && event.target.type === 'search' && filters.query) {
          filters.search('')
        } else if (panel || selected.length || current) cancel()
        else return
        event.stopPropagation()
        event.preventDefault()
      }}
    >
      {!!missing.length && <small role="status">Unregistered media in folders · {missing.join(', ')}</small>}
      <div className="folder-toolbar" ref={toolbar} tabIndex={-1}>
        <div className="media-tools">
          <MediaFilters filters={filters} results={results} />
          <LibraryActions inert={importing}>
            <Button
              ref={trigger}
              variant="ghost"
              size="icon-field"
              aria-label="New folder"
              title="New folder"
              disabled={locked}
              onClick={() => show('create')}
            >
              <FolderPlus />
            </Button>
            {addImage}
          </LibraryActions>
        </div>
        {!!folders.folders.size && (
          <FolderShelf
            edit={
              current &&
              disk &&
              images &&
              (selected.length ? (
                <Button
                  size="icon"
                  variant="ghost"
                  data-ignore-drop
                  className="folder-edit"
                  title={moveHere}
                  aria-label={moveHere}
                  disabled={!!panel || !canMove(selected, active)}
                  onClick={() => move(active, selected)}
                >
                  <FolderInput />
                </Button>
              ) : (
                <EditFolder
                  key={active}
                  name={current}
                  context={() => folderContext(disk.path, active, folders, images.assets, items, !!session.draft)}
                  disabled={locked || !!panel}
                  labels={labels}
                  members={members}
                  onRename={(next) =>
                    update(next ? 'rename' : 'delete', (index) => {
                      if (next) index.folders.set(active, next)
                      else {
                        index.folders.delete(active)
                        activate('')
                      }
                    })
                  }
                />
              ))
            }
            folders={folders.folders}
            track={track}
            active={active}
            totals={totals}
            kind={results.active}
            filtered={results.filtered}
            over={carry.stack?.over}
            ineligible={(id) => !!carry.stack && !canMove(carry.stack.ids, id)}
            toggle={(id) => activate(id === active ? '' : id)}
          />
        )}
      </div>
      {undo && !dragging && (
        <div className="media-dock">
          {' '}
          <Button
            variant="ghost"
            aria-label={'Undo ' + last.action}
            onClick={() => {
              restore.current = true
              session.edit(folderKey, last.from)
              remember(undefined)
            }}
          >
            <Undo2 data-icon="inline-start" /> Undo
            {last.count && <small role="status"> · {last.count} moved</small>}
          </Button>
        </div>
      )}
      {!panel && (
        <MediaActions
          selected={selected}
          drag={dragging}
          hidden={hidden}
          locked={locked}
          canUnfile={canUnfile}
          clear={cancel}
          act={act}
          moveButton={moveButton}
          deleteButton={deleteButton}
        />
      )}
      {!!trash.length && (
        <FooterAction>
          <Button
            ref={trashButton}
            variant="ghost"
            className="trash-link"
            aria-haspopup="dialog"
            onClick={() => show('restore')}
          >
            Trash ({trash.length})
          </Button>
        </FooterAction>
      )}
      {panel === 'trash' && (
        <TrashSelection
          selected={selected}
          images={images}
          draft={!!session.draft}
          labels={known}
          hidden={hidden}
          stale={locked || !valid(selected)}
          cancel={cancel}
          viewUsage={(id) => {
            closePanel()
            onOpen(id, visible, 'usage')
          }}
          confirm={(entries) =>
            update('trash', (next) => {
              for (const [id, key] of entries) next.trash.set(id, key)
            })
          }
        />
      )}
      {panel === 'restore' && (
        <LibraryDialog title="Trash" cancel={cancel}>
          <small>Direct links to these files still work</small>
          <div className="trash-list">
            {trash.map((item) => (
              <div key={item.id}>
                <span className="media-thumb">{preview.thumbnail(item)}</span>
                <span>{item.label}</span>
                <Button
                  variant="outline"
                  disabled={locked}
                  aria-label={'Restore ' + item.label}
                  onClick={() => update('restore', (next) => next.trash.delete(item.id))}
                >
                  Restore
                </Button>
              </div>
            ))}
          </div>
          <div className="actions button-group">
            <Button variant="outline" onClick={cancel}>
              Close
            </Button>
          </div>
        </LibraryDialog>
      )}
      {(panel === 'create' || moving) && (
        <LibraryDialog title={moving ? moveTitle + ' to a new folder' : 'New folder'} cancel={cancel}>
          {moving && !valid(selected) && (
            <small role="alert">Some selected items are no longer available</small>
          )}
          {moving && hidden > 0 && <small>{hidden} hidden by filters</small>}
          <Input
            {...folder.input}
            aria-label="Folder name"
            data-dialog-focus
            placeholder="Folder name"
            maxLength={80}
            value={name}
            onValueChange={rename}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                e.preventDefault()
                create()
              }
            }}
          />
          {folder.note}
          <div className="actions button-group">
            <Button variant="outline" onClick={cancel}>
              Cancel
            </Button>
            <Button disabled={!canCreate} onClick={create}>
              {moving ? 'Create and move' : 'Create folder'}
            </Button>
          </div>
        </LibraryDialog>
      )}
      {visible.length || uploadTile ? (
        <Tiles
          preview={preview}
          uploadTile={uploadTile}
          key={scope}
          items={visible}
          batch={batch}
          organize={{
            disabled: locked,
            carry: locked || panel || hidden ? undefined : carry,
            open: onOpen,
          }}
          multiple
          selected={carry.stack?.ids ?? selected}
          onChoose={(id, group, event, touch) => {
            if (locked || panel) return
            const toggle =
              touch ||
              !event.detail ||
              event.metaKey ||
              event.ctrlKey ||
              hidden > 0 ||
              (selected.length === 1 && selected[0] === id)
            const start = group.findIndex((item) => item.id === anchor.current)
            if (event.shiftKey && start >= 0) {
              const end = group.findIndex((item) => item.id === id)
              const range = group.slice(Math.min(start, end), Math.max(start, end) + 1).map((item) => item.id)
              select(toggle ? [...new Set([...selected, ...range])] : range)
            } else {
              anchor.current = id
              select(
                !toggle
                  ? [id]
                  : selected.includes(id)
                    ? selected.filter((item) => item !== id)
                    : [...selected, id],
              )
            }
          }}
        />
      ) : (
        <small tabIndex={-1} role="status" className="empty-media">
          {results.filtered ? 'No matching media'
            : !current ? 'No media yet'
            : !members ? 'Empty folder'
            : trash.some(item => folders.filed.get(item.id) === active) ? 'Folder contains items in Trash'
            : 'No visible media'}
        </small>
      )}
      <CarriedStack carry={carry} render={(id) => {
        const item = items.find(item => item.id === id)
        return item && preview.thumbnail(item)
      }} />
    </div>
  )
}

function TrashSelection({
  selected,
  images,
  draft,
  labels,
  hidden,
  stale,
  cancel,
  viewUsage,
  confirm,
}: {
  selected: string[]
  images: ImageView | undefined
  draft: boolean
  labels: Map<string, string>
  hidden: number
  stale: boolean
  cancel: () => void
  viewUsage: (id: string) => void
  confirm: (entries: [string, string][]) => void
}) {
  const keys = images && trashKeys(images)
  const used = new Set(images?.uses.map((use) => use.id))
  const entries: [string, string][] = []
  let inUse = 0
  for (const id of selected) {
    const key = keys?.get(id)
    if (!key) continue
    if (used.has(id)) inUse++
    else entries.push([id, key])
  }
  // Never expand a confirmation to cover a newly eligible or replaced item.
  const [reviewed] = useState(entries)
  const blocked =
    stale || JSON.stringify(reviewed) !== JSON.stringify(entries)
      ? 'The selection changed. Select the items again.'
      : hidden
        ? 'Show all selected items or clear the selection and try again'
        : !images || images.incompleteUses
          ? 'Couldn’t check where these items are used. Reload the library and try again.'
          : ''
  const count = entries.length
  const other = selected.length - count - inUse
  const ready = !blocked && count > 0
  const skipped = selected.filter((id) => !keys?.has(id) || used.has(id))
  const single = selected.length === 1 ? selected[0] : undefined
  const title = ready
    ? 'Move ' + count + (count === 1 ? ' item' : ' items') + ' to Trash?'
    : blocked
      ? 'Can’t move to Trash'
      : single
        ? 'Can’t delete this item'
        : 'Can’t delete these items'
  return (
    <LibraryDialog title={title} cancel={cancel}>
      {blocked ? (
        <small role="alert">{blocked}</small>
      ) : (
        <>
          {ready && (
            <small className="review-names">{entries.map(([id]) => labels.get(id)).join(', ')}</small>
          )}
          {!!inUse && (
            <small>
              {single
                ? 'It’s still in use'
                : inUse === selected.length
                  ? 'They’re still in use'
                  : inUse + (inUse === 1 ? ' item is' : ' items are') + ' in use and won’t be moved'}
            </small>
          )}
          {!!other && (
            <small>
              {ready ? 'Live components won’t be moved.' : 'Live components can’t be deleted here.'}
            </small>
          )}
          {!ready && !single && selected.some((id) => used.has(id)) && (
            <div className="media-uses usage-links">
              {selected
                .filter((id) => used.has(id))
                .map((id) => (
                  <Button
                    key={id}
                    variant="ghost"
                    aria-label={labels.get(id) + ' · Appears in'}
                    onClick={() => viewUsage(id)}
                  >
                    {labels.get(id)}
                    <ChevronRight data-icon="inline-end" />
                  </Button>
                ))}
            </div>
          )}
          {ready && <small>Save to apply this change. Direct links will still work.</small>}
        </>
      )}
      <div className="actions button-group">
        {!blocked && images && !!skipped.length && (
          <ContextButton
            context={removalContext(images, skipped, labels, draft)}
            showLabel={!ready && (!single || !used.has(single))}
          />
        )}
        <Button data-dialog-focus variant="outline" onClick={cancel}>
          {ready ? 'Cancel' : 'Close'}
        </Button>
        {!blocked && single && used.has(single) && (
          <Button onClick={() => viewUsage(single)}>Appears in</Button>
        )}
        {ready && <Button onClick={() => confirm(reviewed)}>Move to Trash</Button>}
      </div>
    </LibraryDialog>
  )
}

function LibraryDialog({
  title,
  cancel,
  count,
  children,
}: {
  title: string
  cancel: () => void
  count?: number
  children: ReactNode
}) {
  return (
    <Dialog title={title} cancel={cancel} className="library-dialog">
      <header
        tabIndex={count !== undefined ? -1 : undefined}
        data-dialog-focus={count !== undefined || undefined}
      >
        <strong>{title}</strong>
        {count !== undefined && (
          <span>
            {count} {count === 1 ? 'item' : 'items'}
          </span>
        )}
      </header>
      {children}
    </Dialog>
  )
}

function EditFolder({
  name,
  context,
  disabled,
  labels,
  members,
  onRename,
}: {
  name: string
  context: () => AgentContext
  disabled: boolean
  labels: Set<string>
  members: number
  onRename: (next: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [text, edit] = useState(name)
  const options = useRef<HTMLButtonElement>(null)
  // The dialog's original focus target was a menu item that has since unmounted.
  const wasOpen = useRef(false)
  useLayoutEffect(() => {
    if (wasOpen.current && !open) options.current?.focus({ preventScroll: true })
    wasOpen.current = open
  }, [open])
  const { copy, message, feedback: TriggerIcon = EllipsisVertical } = useContextCopy()
  const label = 'Folder options for ' + name
  // A tap places the caret after focus. Wait for click on that first entry only.
  const entry = useRef<'ready' | 'pointer' | 'done'>('ready')
  function selectName(input: HTMLInputElement) {
    entry.current = 'done'
    input.setSelectionRange(0, input.value.length)
  }
  const next = useFolderName(text, labels, { current: name })
  const valid = !disabled && next.value && next.value !== name
  function apply() {
    if (!valid) return
    setOpen(false)
    onRename(next.value)
  }
  function remove() {
    if (members || disabled) return
    setOpen(false)
    onRename('')
  }
  return (
    <>
      <Menu.Root>
        <Menu.Trigger
          ref={options}
          render={<Button size="icon" variant="ghost" className="folder-edit" />}
          data-ignore-drop
          title={message || label}
          aria-label={label}
          disabled={disabled}
        >
          <TriggerIcon aria-hidden="true" />
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Positioner className="icon-select-position" align="end" sideOffset={5}>
            <Menu.Popup
              className="icon-select-popup folder-menu"
              aria-label={label}
              finalFocus={!open}
              onPointerDown={(event) => event.stopPropagation()}
            >
              <Menu.Item
                className="icon-select-item"
                onClick={() => {
                  entry.current = 'ready'
                  edit(name)
                  setOpen(true)
                }}
              >
                <Pencil size={16} aria-hidden="true" />
                Edit folder
              </Menu.Item>
              <Menu.Item
                className="icon-select-item"
                onClick={(event) => copy(event.currentTarget, context())}
              >
                <Sparkles size={16} aria-hidden="true" />
                Copy context
              </Menu.Item>
              {members === 0 && (
                <Menu.Item className="icon-select-item" disabled={disabled} onClick={remove}>
                  <Trash2 size={16} aria-hidden="true" />
                  Delete folder
                </Menu.Item>
              )}
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
      <span className="sr-only" role="status">{message}</span>
      {open && (
        <LibraryDialog title="Edit folder" count={members} cancel={() => setOpen(false)}>
          <Input
            {...next.input}
            aria-label="Folder name"
            value={text}
            onValueChange={edit}
            maxLength={80}
            onPointerDown={() => {
              if (entry.current === 'ready') entry.current = 'pointer'
            }}
            onPointerCancel={() => {
              if (entry.current === 'pointer') entry.current = 'ready'
            }}
            onFocus={(event) => {
              if (entry.current === 'ready') selectName(event.currentTarget)
            }}
            onClick={(event) => {
              if (entry.current === 'pointer') selectName(event.currentTarget)
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                event.preventDefault()
                apply()
              }
            }}
          />
          {next.note}
          <div className="actions button-group">
            <Button
              aria-label="Delete folder"
              title={members ? 'Only empty folders can be deleted' : 'Delete folder'}
              size="icon"
              variant="ghost"
              disabled={disabled || members > 0}
              onClick={remove}
            >
              <Trash2 />
            </Button>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button disabled={!valid} onClick={apply}>
              Save
            </Button>
          </div>
        </LibraryDialog>
      )}
    </>
  )
}
