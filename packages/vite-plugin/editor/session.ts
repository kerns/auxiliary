import { hostPath as pathname } from '../src/editor-host'
import { folderKey, readFolders, writeFolders } from '../src/folders'
import { projectMedia } from '../src/article-media'
import { frameKeys } from '../src/image-fields'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { fieldValue, mixedEndings, type Value, type Values } from '../src/fields'
import { gainsUnavailable, missingOrder } from '../src/picks'
import { projectLinkField } from '../src/inline-links'
import { isLinkField, listRows, pickedAs, problem, shownRows } from '../src/describe'
import { adminPath, canNavigate, matchesHost, useEditorLocation } from './location'
import { previewMode } from './preview'
import { openRecovery, type Draft } from './recovery'
import { object } from '../src/json'
import {
  isRecordState,
  savedRevision,
  type DraftEvent,
  type Message,
  type RecordState,
} from '../src/protocol'

function sourceText(text: string, disk: RecordState) {
  // A textarea exposes LF regardless of the original line endings.
  return disk.newline === '\r\n' ? text.replace(/\r?\n/g, '\r\n') : text.replace(/\r\n/g, '\n')
}

export async function request(page: string | undefined, body: Message): Promise<unknown> {
  if (page?.startsWith('/') && window.frameElement?.hasAttribute('data-aux-withdrawn')) {
    if (body.action === 'draft') return
    if (body.action === 'read' || body.action === 'save')
      throw Error('This page is no longer published. Copy any unsaved text before leaving.')
  }
  if (body.action === 'save') {
    const exact = window.frameElement?.getAttribute('data-aux-path')
    const mounted = window.frameElement?.getAttribute('data-aux-document')
    const path = window.parent.location.pathname
    if ((exact && exact !== path) || (mounted && (path.includes('//') || mounted !== (path.replace(/\/$/, '') || '/'))))
      throw Error('The page changed. Return to the original page to save your edits.')
  }
  const response = await fetch('/__auxiliary/page', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Auxiliary': 'editor' },
    body: JSON.stringify({ page, ...body }),
  })
  if (response.status === 413) throw Error('Too large to save here. Copy your text to the file')
  const reply: unknown = await response.json().catch(() => null)
  if (response.status === 409 || response.status === 422) {
    const message = object(reply) && typeof reply.message === 'string' && reply.message
    throw Error(message || (response.status === 409 ? 'The file changed' : 'Check the file and try again'))
  }
  if (!response.ok) throw Error('Check the file and try again')
  return reply
}

function projected(disk: RecordState, source: Values) {
  const values: Record<string, unknown> = { ...source }
  // The page gets lists as lists, the way its own data module supplies them.
  for (const { key, described } of disk.fields) {
    if (isLinkField(described)) values[key] = projectLinkField(described, values[key], disk.links)
    else if (described?.kind === 'list') values[key] = shownRows(values[key], described)
  }
  const key = disk.newline ? 'body' : disk.images?.collection
  if (key) {
    try {
      values[key] = projectMedia(String(values[key]), !!disk.newline, disk.images?.collection ? undefined : disk.path, disk.links, !!disk.images?.destinations)
    } catch {
      if (disk.newline) values[key] = ''
      else delete values[key]
    }
  }
  return values
}

export function useSession(entryPage?: string) {
  const location = useEditorLocation()
  const page = entryPage ?? location.page
  const record = entryPage ? undefined : location.record
  const { admin } = location
  const hostPath = window.frameElement?.hasAttribute('data-aux-router') ? pathname(location.url) : undefined
  const parentPage = entryPage ? location.page : !record && hostPath !== page ? hostPath : undefined
  const [previous, setPrevious] = useState({ page, hostPath })
  const [disk, setDisk] = useState<RecordState>()
  const [draft, setDraft] = useState<Draft | null>(null)
  const [saved, setSaved] = useState(false)
  const [saving, setSaving] = useState(false)
  const pending = useRef<{ latest: Draft } | null>(null)
  const lastRead = useRef(0)
  // Never apply a late response to the next mounted session.
  useLayoutEffect(() => () => { pending.current = null }, [page, hostPath])
  const [error, setError] = useState('')
  const [saveError, setSaveError] = useState('')
  const [recovery, setRecovery] = useState<Awaited<ReturnType<typeof openRecovery>>>()
  const [storageError, setStorageError] = useState('')

  // Reset only the record. The frame, panel, badge and their preferences stay mounted.
  if (previous.page !== page || previous.hostPath !== hostPath) {
    setPrevious({ page, hostPath })
    setSaving(false)
    if (previous.hostPath !== hostPath || !disk || !page || (page !== disk.target && page !== disk.route)) {
      setDisk(undefined)
      setRecovery(undefined)
      setDraft(null)
      setError('')
      setSaveError('')
      setStorageError('')
      setSaved(false)
    }
  }

  // A single event per transition. Recovery must still work when the server is offline.
  function draftEvent(event: DraftEvent) {
    void request(page, { action: 'draft', event }).catch(() => {})
  }

  const [restored, setRestored] = useState(0)
  const id = disk?.id
  useEffect(() => {
    if (!id || !disk) return
    const controller = new AbortController()
    void openRecovery(
      id,
      disk.fields.map((f) => f.key),
      controller.signal,
      disk.pathId,
    ).then((result) => {
      if (controller.signal.aborted) return
      setRecovery(result)
      setDraft(result.draft)
      setStorageError(result.warning)
      if (result.warning || result.withheld.length) draftEvent('unavailable')
      if (result.draft) draftEvent('restored')
    })

    // A cached document can outlive the next page's attempt to claim this draft.
    // Keep ownership during saves or when any nested editor needs its in-memory copy.
    function hide(event: PageTransitionEvent) {
      if (event.persisted && !pending.current && canNavigate()) controller.abort()
    }
    function show(event: PageTransitionEvent) {
      if (!event.persisted) return
      lastRead.current = 0
      setRestored(n => n + 1)
      if (!controller.signal.aborted) return
      setRecovery(undefined)
      setDraft(null)
      setSaveError('')
      setSaved(false)
      // Read before claiming. A new draft may match the cached file's old
      // value and would otherwise be mistaken for an already completed save.
      setDisk(undefined)
    }
    window.addEventListener('pagehide', hide)
    window.addEventListener('pageshow', show)
    return () => {
      controller.abort()
      window.removeEventListener('pagehide', hide)
      window.removeEventListener('pageshow', show)
    }
  }, [id])

  function persist(made: Draft | null) {
    if (!recovery) return
    const next = stamped(made)
    setDraft(next)
    setSaveError('')
    try {
      recovery.write(next)
      if (!!next !== !!draft) draftEvent(next ? 'started' : 'cleared')
      setStorageError('')
    } catch {
      if (!storageError) draftEvent('unavailable')
      setStorageError(next ? 'Recovery unavailable. Keep this tab open' : 'Couldn’t clear the recovery copy')
    }
  }

  useEffect(() => {
    if (admin && !page) return
    let active = true
    let reading = false
    async function refresh() {
      if (reading || saving) return
      reading = true
      try {
        const record = await request(page, { action: 'read', includePages: !adminPath && !disk })
        lastRead.current = Date.now()
        if (!active) return
        if (!isRecordState(record)) {
          setError('Update the site plugin and restart Vite')
          return
        }
        if (
          disk &&
          (disk.id !== record.id || disk.collection !== record.collection || JSON.stringify(disk.fields) !== JSON.stringify(record.fields))
        ) {
          setError('Page changed. Reload to switch pages')
          return
        }
        if (
          disk?.revision !== record.revision ||
          JSON.stringify(disk?.links) !== JSON.stringify(record.links) ||
          JSON.stringify(disk?.images) !== JSON.stringify(record.images) ||
          // A library changes without the file changing, and so does whether it can be read.
          JSON.stringify(disk?.picks) !== JSON.stringify(record.picks) ||
          JSON.stringify(disk?.entryPages) !== JSON.stringify(record.entryPages) ||
          JSON.stringify(disk?.orders) !== JSON.stringify(record.orders) ||
          JSON.stringify(disk?.locked) !== JSON.stringify(record.locked)
        ) {
          setDisk({ ...record, draftPages: record.draftPages ?? disk?.draftPages })
          if (disk?.revision !== record.revision) setSaved(false)
        }
        setError('')
      } catch (reason) {
        if (active)
          setError(
            reason instanceof Error && reason.message
              ? reason.message
              : 'Can’t read this page. Check the file',
          )
      } finally {
        reading = false
      }
    }
    // A change of what was read starts this again. Reading at once each time would never stop
    // for a library that answers differently on every read.
    if (!disk || Date.now() - lastRead.current > 2000) void refresh()
    const timer = setInterval(refresh, 10000)
    window.parent.addEventListener('auxiliary:refresh', refresh)
    window.addEventListener('focus', refresh)
    return () => {
      active = false
      clearInterval(timer)
      window.parent.removeEventListener('auxiliary:refresh', refresh)
      window.removeEventListener('focus', refresh)
    }
  }, [page, hostPath, disk, saving, admin, restored])

  // The host can reload after replacement but before the save response arrives.
  useEffect(() => {
    if (
      draft &&
      disk &&
      draft.revision !== disk.revision &&
      Object.entries(draft.value).every(([key, v]) => v === disk.values[key])
    ) {
      persist(null)
    }
  }, [draft, disk])

  const stayOnPage = saving || !!(draft && storageError)
  useLayoutEffect(() => {
    if (!stayOnPage) return
    const host = window.parent
    const block = (event: Event) => event.preventDefault()
    host.addEventListener('beforeunload', block)
    host.addEventListener('auxiliary:before-navigate', block)
    return () => {
      host.removeEventListener('beforeunload', block)
      host.removeEventListener('auxiliary:before-navigate', block)
    }
  }, [stayOnPage])

  const conflict = !!(draft && disk && draft.revision !== disk.revision)
  const values = { ...disk?.values, ...draft?.value }
  const rule = (key: string) => disk?.fields.find((field) => field.key === key)?.described
  // Each edit keeps what it was picked as, its source and one or several, for as long as the edit
  // lasts: through a save on its way, a conflict that is resolved, and a restart. A new edit
  // takes what the field is now, and so does one whose value is chosen again: only a field
  // that is open can be chosen in. One that was already there keeps what it had, or had not.
  // What an edit was picked as. A field may be named constructor or toString: only the edit's own entry counts.
  const madeAs = (key: string) => (draft?.from && Object.hasOwn(draft.from, key) ? draft.from[key] : undefined)
  function stamped(next: Draft | null): Draft | null {
    if (!next) return null
    const from: [string, string][] = []
    for (const key of Object.keys(next.value)) {
      const name =
        draft && Object.hasOwn(draft.value, key) && draft.value[key] === next.value[key]
          ? madeAs(key)
          : pickedAs(rule(key))
      if (name !== undefined) from.push([key, name])
    }
    const { from: _, seeded, ...rest } = next
    const previews = seeded?.filter(key => Object.hasOwn(next.value, key) && next.original[key] === '[]')
    return {
      ...rest,
      ...(from.length && { from: Object.fromEntries(from) }),
      ...(previews?.length && { seeded: previews }),
    }
  }
  // A list and a line of text are both strings. For a described field, an edit made against
  // this very revision must have started from the value the file gives now. Otherwise the
  // site changed what the field is, and the edit belongs to the old meaning.
  const locked = (key: string) =>
    disk?.locked && Object.hasOwn(disk.locked, key) ? disk.locked[key] : undefined
  // An unsaved edit its described field can no longer take: the site changed what the field is,
  // or the file now holds the value in a form this editor won't rewrite. It stays as it is,
  // to copy from, until the person discards it.
  function stranded(key: string) {
    const described = rule(key)
    if (!disk || !draft || !Object.hasOwn(draft.value, key)) return false
    const proposed = draft.value[key]
    const now = disk.values[key]
    // A pick whose field is no longer described at all.
    if (!described) return madeAs(key) !== undefined && proposed !== now
    if (typeof now !== typeof proposed) return true
    if (proposed === now) return false
    // Picked from a source the field no longer names, or as one where it now takes several:
    // the same ID is another thing there.
    if (madeAs(key) !== pickedAs(described)) return true
    // Several lines for a field that now takes one. Its control would drop the line breaks on the next keystroke.
    if (described.kind === 'text' && !described.format && !described.long && typeof proposed === 'string' && /[\r\n]/.test(proposed)) return true
    return (
      (draft.revision === disk.revision && draft.original[key] !== now) ||
      !!locked(key) ||
      (described.kind === 'list' && !listRows(proposed, described))
    )
  }
  const typeChanged =
    !!disk &&
    !!draft &&
    Object.entries(draft.value).some(([key, v]) => typeof disk.values[key] !== typeof v || stranded(key))
  useEffect(() => {
    // Release the active overlay when the panel changes entries without a site
    // navigation. The catalogue still retains eligible draft fields.
    if (admin || record || (!entryPage && !hostPath)) return
    return () => {
      window.parent.dispatchEvent(new CustomEvent('auxiliary:preview', {
        detail: { page, parentPage, values: {} },
      }))
    }
  }, [page, parentPage, admin, record, entryPage, hostPath])
  useEffect(() => {
    function preview() {
      if (!disk || !recovery || (admin && !record && !disk.route)) return
      const savedOnly = previewMode === 'Saved'
      const original = projected(disk, disk.values)
      const edited = draft && !typeChanged ? projected(disk, { ...disk.values, ...draft.value }) : original
      const values = savedOnly ? original : edited
      // Only carry an eligible change across navigation. Closing an inline form
      // ends its active preview but does not discard its unsaved changes.
      const keys = draft && !conflict && !typeChanged && !error ? Object.keys(draft.value) : []
      const changed = keys.filter(key => Object.hasOwn(edited, key) && Object.hasOwn(original, key))
      const retain = changed.length ? {
        original: Object.fromEntries(changed.map(key => [key, original[key]])),
        values: Object.fromEntries(changed.map(key => [key, edited[key]])),
        picks: changed.filter(key => {
          const field = rule(key)
          return field?.kind === 'list' && field.from
        }),
      } : null
      // Admin has no page preview. Keep the public catalogue in sync even
      // when the router unmounts all readers while editing here.
      if (admin) {
        window.parent.dispatchEvent(new CustomEvent('auxiliary:retain', {
          detail: { route: disk.route, record, retain, savedOnly, saved },
        }))
        return
      }
      const field = disk.fields.length === 1 ? disk.fields[0]?.key : undefined
      const detail = {
        values, savedOnly, retain, route: disk.route, saved,
        ...(field !== undefined && { field, value: values[field] }),
      }
      window.parent.dispatchEvent(
        new CustomEvent('auxiliary:preview', {
          detail: parentPage ? { ...detail, page, parentPage } : record ? { ...detail, record } : page ? { ...detail, page } : detail,
        }),
      )
    }
    preview()
    window.parent.addEventListener('auxiliary:refresh', preview)
    return () => window.parent.removeEventListener('auxiliary:refresh', preview)
  }, [page, record, disk, draft, recovery, typeChanged, conflict, error, saved, admin, parentPage])

  const body = disk?.values.body
  const mixed = !!disk?.newline && typeof body === 'string' && mixedEndings(body)
  // A site may retire an option while a draft is closed. Only proposed
  // changes must match the new choices, never an untouched value on disk.
  const unavailable = disk?.fields.find(({ key, choices, described }) => {
    const proposed = draft?.value[key]
    return (
      !described &&
      choices &&
      typeof proposed === 'string' &&
      proposed !== disk.values[key] &&
      !choices.includes(proposed)
    )
  })
  // Why a described field's unsaved value can't be saved yet, in words for its control.
  function invalid(key: string) {
    const described = rule(key)
    if (!described || !disk || !draft || !Object.hasOwn(draft.value, key) || stranded(key)) return undefined
    const proposed = draft.value[key]
    if (proposed === disk.values[key]) return undefined
    const issue = problem(described, proposed, disk.values[key])
    if (issue) return issue
    if (described.kind === 'choice' && typeof proposed === 'string')
      return missingOrder(disk.fields, key, proposed, disk.orders)
    const from = described.kind === 'text' || described.kind === 'list' ? described.from : undefined
    const items = from && disk.picks && Object.hasOwn(disk.picks, from) && disk.picks[from]
    return items && gainsUnavailable(described, disk.values[key], proposed, items) ? 'Choose a current item' : undefined
  }
  // A soft-wrapped control can receive real line breaks on paste or from an IME.
  // Keep the entire draft recoverable, even if a later layout removes wrap.
  function multiline(key: string) {
    const proposed = draft?.value[key]
    return (
      !rule(key) &&
      !(disk?.images?.folders && key === folderKey) &&
      disk?.images?.collection !== key &&
      !(disk?.newline && key === 'body') &&
      typeof proposed === 'string' &&
      /[\r\n]/.test(proposed)
    )
  }
  let folderConflict = false
  let mergedFolders: string | undefined
  if (
    disk?.images?.folders &&
    !disk.images.key &&
    !disk.images.collection &&
    draft &&
    Object.hasOwn(draft.value, folderKey) &&
    !typeChanged
  ) {
    try {
      const proposed = readFolders(draft.value[folderKey])
      if (conflict)
        mergedFolders = writeFolders(
          String(draft.original[folderKey]),
          proposed,
          String(disk.values[folderKey]),
        )
    } catch {
      folderConflict = true
    }
  }
  const blocked = !!(
    folderConflict ||
    disk?.fields.some(({ key }) => multiline(key) || invalid(key)) ||
    unavailable ||
    typeChanged ||
    (mixed && draft && Object.hasOwn(draft.value, 'body'))
  )

  function onCurrentPage() {
    if (matchesHost(location.url)) return true
    setSaveError('The page changed. Return to the original page to save your edits.')
    return false
  }

  function edit(key: string, text: Value) {
    editMany({ [key]: text })
  }

  function editMany(changes: Values, seeds: string[] = []) {
    if (!disk || !onCurrentPage() || (Object.hasOwn(changes, 'body') && mixed)) return
    // A field the file holds in a form we won't rewrite takes no edits here. Neither does one
    // holding an edit it can't take: typing over that would replace the only copy of it.
    if (Object.keys(changes).some((key) => locked(key) || stranded(key))) return
    const original: Values = Object.assign(Object.create(null), draft?.original)
    const value: Values = Object.assign(Object.create(null), draft?.value)
    for (const [key, text] of Object.entries(changes)) {
      if (!Object.hasOwn(original, key)) original[key] = fieldValue(disk.values, key)
      value[key] = disk.newline && key === 'body' && typeof text === 'string' ? sourceText(text, disk) : text
    }
    // A drag replaces the provisional sequence with the author's own order.
    const seeded = [...(draft?.seeded ?? []).filter(key => !Object.hasOwn(changes, key)), ...seeds]
    const edit = { revision: draft?.revision ?? disk.revision, original, value, seeded }
    if (pending.current) pending.current.latest = edit
    // While an edit is stranded, keep what each edit started from. Working it out again from
    // the file would make the stranded edit look like an ordinary one.
    persist(pending.current || conflict || typeChanged ? edit : difference(disk, edit))
    setSaved(false)
  }

  // A focal point only makes sense against its own image and crop. Keep the
  // group together through recovery, conflict resolution and edits during save.
  function framed({ images }: RecordState) {
    if (!images || (!images.key && images.collection)) return []
    return images.key ? [[images.key, ...frameKeys(images.key)]] : images.assets.map((a) => frameKeys(a.key))
  }
  function difference(base: RecordState, { value: changes, seeded }: Draft): Draft | null {
    const keys = new Set(Object.keys(changes).filter((k) => base.values[k] !== changes[k]))
    if (!keys.size) return null
    for (const group of framed(base)) {
      if (group.some((k) => keys.has(k))) for (const k of group) keys.add(k)
    }
    return {
      revision: base.revision,
      ...(seeded && { seeded }),
      original: Object.fromEntries([...keys].map((k) => [k, fieldValue(base.values, k)])),
      value: Object.fromEntries(
        [...keys].map((k) => [
          k,
          Object.hasOwn(changes, k) ? fieldValue(changes, k) : fieldValue(base.values, k),
        ]),
      ),
    }
  }

  function useFileValue(key: string) {
    if (!draft || pending.current || !onCurrentPage()) return
    const original = { ...draft.original }
    const value = { ...draft.value }
    // A picture's fields give way together: a crop left behind would be saved against the file's picture.
    const group = (disk && framed(disk).find((keys) => keys.includes(key))) ?? [key]
    for (const k of group) {
      delete original[k]
      delete value[k]
    }
    persist(Object.keys(value).length ? { ...draft, original, value } : null)
  }

  function reconcile(keep: boolean) {
    if (!disk || !draft || pending.current || (keep && blocked) || !onCurrentPage()) return
    const changes = { ...draft.value }
    if (mergedFolders !== undefined) changes[folderKey] = mergedFolders
    if (disk.newline && typeof changes.body === 'string') changes.body = sourceText(changes.body, disk)
    if (keep) draftEvent('reconciled')
    persist(keep ? difference(disk, { ...draft, value: changes }) : null)
    setSaved(false)
  }

  async function save(problem?: string) {
    if (!disk || !draft || conflict || pending.current || error || blocked || !onCurrentPage()) return
    if (problem) {
      draftEvent('blocked')
      setSaveError(problem)
      return
    }
    setSaveError('')
    const edit = { latest: draft }
    pending.current = edit
    setSaving(true)
    try {
      const result = await request(page, {
        action: 'save',
        id: disk.id,
        revision: draft.revision,
        changes: draft.value,
        ...(draft.from && { from: draft.from }),
      })
      if (pending.current !== edit) return
      const written = { ...disk, revision: savedRevision(result), values }
      // Acknowledge only what was sent. Typing can continue while the writer holds the lock.
      const remaining = difference(written, edit.latest)
      persist(remaining)
      setDisk(written)
      setSaved(!remaining)
      if (entryPage) window.parent.dispatchEvent(new Event('auxiliary:refresh'))
    } catch (e) {
      if (pending.current !== edit) return
      setSaveError(e instanceof Error ? e.message : 'Check the file and try again')
      // What refused it is most likely in the file: it is read again at once, not at the next turn.
      lastRead.current = 0
    } finally {
      if (pending.current === edit) {
        pending.current = null
        setSaving(false)
      }
    }
  }
  return {
    disk,
    earlier: recovery?.earlier,
    withheld: recovery?.withheld,
    draft,
    values,
    conflict,
    saving,
    saved,
    error,
    saveError,
    mixed,
    blocked,
    folderConflict,
    mergedFolders,
    typeChanged,
    unavailable,
    invalid,
    locked,
    stranded,
    multiline,
    ready: !!recovery,
    storageError,
    stayOnPage,
    edit,
    editMany,
    save,
    reconcile,
    useFileValue,
  }
}
