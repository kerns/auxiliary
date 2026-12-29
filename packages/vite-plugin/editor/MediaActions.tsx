import type { Ref } from 'react'
import { FolderMinus, FolderPlus, Images, Trash2, X } from 'lucide-react'
import { Button } from './Button'
import type { Carry } from './mediaCarry'

// Folder IDs cannot contain newlines. Keep virtual targets out of their namespace.
export const newFolderDrop = '\ncreate'
export const trashDrop = '\ntrash'

export function MediaActions({
  selected, drag, hidden = 0, locked, canUnfile, clear, act, moveButton, deleteButton,
}: {
  selected: string[]
  drag: Carry<string>['stack']
  hidden?: number
  locked?: boolean
  canUnfile: boolean
  clear: () => void
  act: (ids: string[], to: string) => void
  moveButton?: Ref<HTMLButtonElement>
  deleteButton?: Ref<HTMLButtonElement>
}) {
  const count = drag?.ids.length ?? selected.length
  if (!count) return null
  const actions = [
    { to: newFolderDrop, label: 'New', title: 'Move to new folder', icon: FolderPlus, ref: moveButton },
    { to: '', label: 'Remove', title: 'Remove from folder', icon: FolderMinus },
    { to: trashDrop, label: 'Delete', title: 'Delete', icon: Trash2, ref: deleteButton },
  ]
  return (
    <div className="media-dock toolbar-actions button-group" role="group" aria-label="Media actions" data-drag={!!drag || undefined}>
      {drag ? (
        <span role="status"><Images />{count} selected</span>
      ) : (
        <Button
          variant="ghost"
          title="Clear selection"
          aria-label={'Clear selection, ' + count + ' selected' + (hidden ? ', ' + hidden + ' hidden' : '')}
          onClick={clear}
        >
          <X />
          <span role="status">{count} selected{!!hidden && <small> · {hidden} hidden</small>}</span>
        </Button>
      )}
      {actions.map(({ to, label, title, icon: Icon, ref }) => (
        <Button
          key={to}
          ref={ref}
          variant="ghost"
          title={title}
          aria-label={title}
          disabled={locked || (to === '' && !canUnfile)}
          data-drop={drag ? to : undefined}
          data-over={drag?.over === to || undefined}
          onClick={drag ? undefined : () => act(selected, to)}
        >
          <Icon />{label}
        </Button>
      ))}
    </div>
  )
}
