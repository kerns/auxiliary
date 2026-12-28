import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { object, parseJson, text } from '../src/json'
import type { useSession } from './session'
import { StatusNote } from './StatusNote'

type Session = ReturnType<typeof useSession>
// A photo import can reload the editor. Restore the visual order of empty
// cards around the fingerprinted article, without copying any of its content.
const kinds = ['heading', 'subheading', 'paragraph', 'blockquote', 'media'] as const
export type Outline = (typeof kinds[number] | number)[]
export type BlockTarget = { index: number; outline: Outline }
export type PickerTarget = {
  cover?: boolean
  block?: BlockTarget | undefined
  replace?: string | undefined
  ids?: string[]
}
type Resume = PickerTarget & { recent: string }
type Picker = {
  revision: string
  reason: string
  start: (target: PickerTarget) => Promise<(key?: string) => void>
  resume: Resume | undefined
  finish: (opened: boolean) => void
}

const Context = createContext<Picker | undefined>(undefined)
export const usePickerSession = () => useContext(Context)

// A catalog import restarts Vite. Tie the transient picker to the exact recovered
// page, including unsaved edits. Never put article text or file bytes in the hint.
async function fingerprint({ disk, draft }: Session) {
  const bytes = new TextEncoder().encode(JSON.stringify([disk?.revision, draft?.value]))
  return btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))))
}

function target(value: unknown): value is PickerTarget {
  if (!object(value)) return false
  const { cover, block, replace, ids } = value
  if (cover) return cover === true && block === undefined && replace === undefined && ids === undefined
  return (
    cover === undefined &&
    (block === undefined ||
      (object(block) &&
        typeof block.index === 'number' &&
        block.index >= 0 &&
        Number.isSafeInteger(block.index) &&
        Array.isArray(block.outline) &&
        block.index < block.outline.length &&
        block.outline.every(kind => (typeof kind === 'number' && Number.isSafeInteger(kind) && kind >= 0) || kinds.some(value => value === kind)))) &&
    (replace === undefined || text(replace)) &&
    (ids === undefined || (Array.isArray(ids) && ids.every(text)))
  )
}

function readHint(token: string) {
  try {
    return sessionStorage.getItem(token)
  } catch {
    return null
  }
}

// Reopen only a current row of this list. The session still checks the exact
// file, draft, catalog revision and uploaded asset before showing the picker.
export const InlinePicker = createContext<string | undefined>(undefined)
export function uploadedEntry(token: string) {
  try {
    const hint = parseJson(readHint(token) ?? 'null')
    if (object(hint) && text(hint.key) && typeof hint.until === 'number' && hint.until > Date.now() && text(hint.entry))
      return hint.entry
  } catch {
    // A hint cannot authorize a change.
  }
  return undefined
}

// Mount once per recovered placement record. A hint can reopen controls only.
// A placement still needs an explicit choice, even after a successful upload.
export function PickerSession({ session, children }: { session: Session; children: ReactNode }) {
  const { disk, saving, conflict, blocked, storageError, error } = session
  const images = disk?.images
  const revision = images?.importRevision
  const list = useContext(InlinePicker)
  const token = list ?? 'auxiliary:picker:' + disk?.id
  const [hint, setHint] = useState(() => readHint(token))
  const [resume, setResume] = useState<Resume>()
  const [failed, warn] = useState(false)
  const reason = saving
    ? 'Wait for saving to finish'
    : conflict || blocked || storageError || error
      ? 'Resolve page changes before uploading'
      : ''
  useEffect(() => {
    if (!hint) return
    let cancelled = false
    async function restore(raw: string) {
      const value = parseJson(raw)
      if (
        !object(value) ||
        (list && value.entry !== disk?.id) ||
        !target(value.target) ||
        typeof value.until !== 'number' ||
        value.until < Date.now() ||
        !revision ||
        value.revision === revision ||
        reason ||
        value.page !== (await fingerprint(session))
      )
        return
      const { cover, block } = value.target
      if (
        !text(value.field) ||
        value.field !== (cover ? images?.key : images?.collection) ||
        (!cover && !!block !== !!disk?.newline)
      )
        return
      const asset = images?.assets.find((entry) => entry.key === value.key)
      if (asset) return { ...value.target, recent: asset.id }
      return undefined
    }
    void restore(hint)
      .catch(() => undefined)
      .then((next) => {
        if (cancelled) return
        try {
          sessionStorage.removeItem(token)
        } catch {
          next = undefined
        }
        setResume(next)
        warn(!next)
        setHint(null)
      })
    return () => {
      cancelled = true
    }
  }, [hint, disk, session.draft, reason])
  if (hint) return null
  async function start(target: PickerTarget) {
    const intent = {
      ...(list && { entry: disk?.id }),
      target,
      field: target.cover ? images?.key : images?.collection,
      page: await fingerprint(session),
      revision,
      until: Date.now() + 150000,
    }
    sessionStorage.setItem(token, JSON.stringify(intent))
    return (key?: string) => {
      if (key) sessionStorage.setItem(token, JSON.stringify({ ...intent, key }))
      else sessionStorage.removeItem(token)
    }
  }
  return (
    <Context.Provider
      value={
        revision
          ? {
              revision,
              reason,
              start,
              resume,
              finish: (opened) => {
                setResume(undefined)
                warn(!opened)
              },
            }
          : undefined
      }
    >
      {failed && (
        <StatusNote>Couldn’t reopen the picker. Check the library before uploading again.</StatusNote>
      )}
      {children}
    </Context.Provider>
  )
}
