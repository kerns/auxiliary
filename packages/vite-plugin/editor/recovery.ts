import { parseJson, object } from '../src/json'
import { values, type DraftPage } from '../src/protocol'
export type { DraftPage } from '../src/protocol'
import type { Values } from '../src/fields'
// `from` says what each picked value was chosen as: its source, and one or several. The same ID means another thing in another source.
export type Draft = {
  revision: string
  original: Values
  value: Values
  from?: Record<string, string>
  /** Manual sequences copied for preview, still untouched by the editor. */
  seeded?: string[]
}

function parse(text: string, single?: string): Draft & { updated: number | undefined } {
  const draft: unknown = parseJson(text)
  if (!object(draft) || typeof draft.revision !== 'string') throw Error('Unreadable draft')
  function fields(value: unknown): Values {
    if (single !== undefined && (typeof value === 'string' || typeof value === 'boolean'))
      return { [single]: value }
    if (!values(value) || !Object.keys(value).length) throw Error('Unreadable draft')
    return value
  }
  const original = fields(draft.original)
  const value = fields(draft.value)
  if (Object.keys(value).some((key) => !Object.hasOwn(original, key))) throw Error('Missing original text')
  const from = draft.from
  return {
    revision: draft.revision,
    original,
    value,
    ...(Array.isArray(draft.seeded) && { seeded: draft.seeded.filter((key): key is string => typeof key === 'string') }),
    ...(object(from) && {
      from: Object.fromEntries(Object.entries(from).flatMap(([key, name]) => (typeof name === 'string' ? [[key, name]] : []))),
    }),
    updated: typeof draft.updated === 'number' && Number.isFinite(draft.updated) ? draft.updated : undefined,
  }
}

// A duplicated tab inherits sessionStorage. Only one document may resume a
// given copy. The browser also releases this lock when the document goes away.
function claim(key: string, signal: AbortSignal) {
  return new Promise<boolean>((resolve, reject) => {
    navigator.locks
      .request(key, { ifAvailable: true }, (lock) => {
        if (!lock || signal.aborted) return resolve(false)
        resolve(true)
        return new Promise<void>((release) =>
          signal.addEventListener('abort', () => release(), { once: true }),
        )
      })
      .catch(reject)
  })
}


function candidates(file: string, fields: string[], names: string[]) {
  // A single-field installation can also be reopened after a package rollback.
  const single = fields.length === 1 ? fields[0] : undefined
  const id = single === undefined ? file : file + ':' + single
  const prefixFor = (id: string) => 'auxiliary:recovery:' + encodeURIComponent(id)
  const multiPrefix = prefixFor(file) + ':'
  const singlePrefix = prefixFor(file + ':')
  const prefix = prefixFor(id) + ':'
  const pointer = 'auxiliary:resume:' + id
  let draft: Draft | null = null
  let warning = ''
  let oldSession = ''
  let preferred: string | null = null
  try {
    preferred = sessionStorage.getItem(pointer)
    // A previous migration may have left another field for later.
    if (!preferred || !localStorage.getItem(preferred))
      for (const field of fields) {
        const legacyKey = 'auxiliary:draft:' + file + ':' + field
        const legacy = sessionStorage.getItem(legacyKey)
        if (!legacy) continue
        draft = parse(legacy, field)
        oldSession = legacyKey
        break
      }
  } catch {
    warning = 'Couldn’t read this tab’s previous edit'
  }

  const withheld: Values[] = []
  const copies: { key: string; field: string | undefined; updated: number }[] = []
  if (!draft) {
    for (const name of names) {
      try {
        // The record ID is a hash. Only the single-field format encodes a field after it.
        let field: string | undefined
        if (name.startsWith(singlePrefix)) {
          const end = name.indexOf(':', singlePrefix.length)
          if (end <= singlePrefix.length) continue
          field = decodeURIComponent(name.slice(singlePrefix.length, end))
        } else if (!name.startsWith(multiPrefix)) continue
        const text = localStorage.getItem(name)
        if (!text) continue
        const copy = parse(text, field)
        if ((field !== undefined && !fields.includes(field)) || Object.keys(copy.value).some((key) => !fields.includes(key))) {
          // A partial recovery could later clear the rest. Inspect only, without claiming the key.
          const edits = Object.entries(copy.value).filter(([key, value]) => copy.original[key] !== value)
          if (edits.length) withheld.push(Object.fromEntries(edits))
          continue
        }
        copies.push({ key: name, field, updated: copy.updated ?? 0 })
      } catch {
        warning = 'Couldn’t read an earlier edit'
      }
    }
    // A reload resumes its own copy. A fresh browser takes the newest free one.
    copies.sort((a, b) => {
      if (a.key === preferred) return -1
      if (b.key === preferred) return 1
      return b.updated - a.updated
    })
  }
  return { single, prefix, pointer, preferred, copies, draft, oldSession, warning, withheld }
}

// Read only. The destination still has to claim the copy when it opens.
export async function draftRoutes(pages: DraftPage[], dirty: boolean) {
  const names = recoveryKeys()
  if (!names) return []
  let busy: Set<string> | undefined
  try {
    const { held } = await navigator.locks.query()
    if (held) busy = new Set(held.flatMap(({ name }) => name ?? []))
  } catch {
    // Still show drafts if ownership cannot be checked.
  }
  return pages.flatMap(({ id, fields, route, current }) => {
    // The live editor already marks its own unsaved page.
    if (current && dirty) return []
    const { draft, preferred, copies, withheld } = candidates(id, fields, names)
    if (!draft && !copies.length) return withheld.length ? [{ id, route, current, status: '', reviewable: false }] : []
    const next = copies.find(({ key }) => key === preferred || !busy?.has(key))
    const status = !busy ? 'Unavailable' : draft || (next && !busy.has(next.key)) ? '' : 'In another tab'
    return [{ id, route, current, status, reviewable: !status && !withheld.length }]
  })
}

function recoveryKeys() {
  try {
    return Object.keys(localStorage).filter((name) => name.startsWith('auxiliary:recovery:'))
  } catch {
    // A previous tab-scoped copy may still be readable.
    return undefined
  }
}

export async function openRecovery(file: string, fields: string[], signal: AbortSignal, pathId?: string) {
  const names = recoveryKeys()
  // A file at this path may now represent someone else. Offer text only, never adopt or delete it.
  const earlier: Values[] = []
  if (pathId) {
    const old = candidates(pathId, fields, names ?? [])
    earlier.push(...old.withheld)
    if (old.draft) earlier.push(old.draft.value)
    for (const copy of old.copies) {
      try {
        const text = localStorage.getItem(copy.key)
        if (text) earlier.push(parse(text, copy.field).value)
      } catch {
        // Another tab may have replaced its recovery copy.
      }
    }
  }
  const found = candidates(file, fields, names ?? [])
  const { single, prefix, pointer, preferred, copies } = found
  let { draft, warning, oldSession } = found
  let key = ''
  let oldCopy = ''
  let borrowed = false

  function remember() {
    try {
      sessionStorage.setItem(pointer, key)
    } catch {
      /* Recovery also works without the hint. */
    }
  }

  function write(next: Draft | null) {
    if (!key || signal.aborted) throw Error('Recovery unavailable')
    if (next) {
      const data =
        single === undefined
          ? next
          : { revision: next.revision, original: next.original[single], value: next.value[single], ...(next.from && { from: next.from }) }
      localStorage.setItem(key, JSON.stringify({ ...data, updated: Date.now() }))
    } else localStorage.removeItem(key)
    // Migrate only owned copies and only after the new copy is durable.
    if (oldSession) sessionStorage.removeItem(oldSession)
    if (oldCopy) localStorage.removeItem(oldCopy)
    oldSession = oldCopy = ''
    if (borrowed) {
      borrowed = false
      remember()
    }
  }

  try {
    if (!draft) {
      for (const copy of copies) {
        const owned = await claim(copy.key, signal)
        if (signal.aborted) break
        if (!owned && copy.key !== preferred) continue
        // Read again after claiming. The previous owner may have saved.
        const text = localStorage.getItem(copy.key)
        if (!text) continue
        const current = parse(text, copy.field)
        if (Object.keys(current.value).some((key) => !fields.includes(key))) continue
        draft = current
        if (owned && copy.key.startsWith(prefix)) key = copy.key
        else if (owned) oldCopy = copy.key
        else borrowed = true
        break
      }
    }
    if (!names) throw Error('Recovery unavailable')
    if (!key && !signal.aborted) {
      const fresh = prefix + crypto.randomUUID()
      if (await claim(fresh, signal)) {
        key = fresh
        // A duplicate has no work of its own until someone types.
        if (draft && !borrowed) write(draft)
      }
    }
  } catch {
    warning = 'Recovery unavailable. Keep this tab open'
  }
  // Only a resume hint is tab-scoped. Clearing it never removes a draft.
  if (key && !borrowed) remember()
  return { draft, write, warning, earlier, withheld: found.withheld }
}
