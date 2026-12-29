import { isDestinations, type Destinations } from './inline-links.js'
import { array, object, text } from './json.js'
import { validGroupOptions, validCards, validPickers, type ResolvedField, type Values } from './fields.js'
import { isDescribed, isValueOf, validName } from './describe.js'
import { isMediaSourceKind, validViews, validAlternateImage, validAlternatePoster, type ImageView } from './image-fields.js'
import { isOrders, isPicks, type Orders, type Picks } from './picks.js'

const events = ['started', 'restored', 'cleared', 'unavailable', 'blocked', 'reconciled'] as const
export type DraftEvent = (typeof events)[number]
export type PublicationRequest = { intent: 'publish' | 'unpublish' | 'trash' | 'restore'; revision: string; confirm?: string }

export type Message =
  | { action: 'read'; includePages?: boolean }
  | { action: 'list' }
  | { action: 'impact' }
  | ({ action: 'publication' } & PublicationRequest)
  | { action: 'create'; collection: string; copy?: { key: string; revision: string } }
  | { action: 'draft'; event: DraftEvent }
  // `from` names the source each changed pick was chosen from, as the editor knew the field.
  | { action: 'save'; id: string; revision: string; changes: Values; from?: Record<string, string> }

export type DraftPage = { route: string; current: boolean; id: string; fields: string[] }
export type EntryIdentity = { kind: string; id: string }
export type LocatedPage = DraftPage & { file: string; entry?: EntryIdentity | undefined }
function validEntry(value: unknown) {
  return value === undefined || (object(value) && text(value.kind) && text(value.id))
}
// Agents get the full audit via refs. The editor needs the source and how it is used.
export type Impact = {
  locations: {
    source: string
    label?: string | undefined
    role: 'required' | 'link' | 'order' | 'selection'
    hidden: boolean
    private: boolean
  }[]
  complete: boolean
}
export function isImpact(v: unknown): v is Impact {
  return object(v) && typeof v.complete === 'boolean' &&
    array(v.locations) && v.locations.every(item =>
      object(item) && text(item.source) && (item.label === undefined || text(item.label)) &&
      typeof item.hidden === 'boolean' && typeof item.private === 'boolean' &&
      (item.role === 'required' || item.role === 'link' || item.role === 'selection' || item.role === 'order'))
}

export type PublicationPreview = Impact & { route: string | null; token: string | null }
export function isPublicationPreview(v: unknown): v is PublicationPreview {
  return object(v) && (v.route === null || text(v.route)) && (v.token === null || hash(v.token)) && isImpact(v)
}

export type AdminRow = LocatedPage & { trashRevision?: string; trashable?: boolean; publishable?: boolean; impact?: boolean; title: string; draft: boolean; path?: string; menu?: string; count?: number }
function draftPage(page: Record<string, unknown>) {
  return hash(page.id) && text(page.route) && typeof page.current === 'boolean' &&
    array(page.fields) && page.fields.every(text)
}

function locatedPage(page: Record<string, unknown>) {
  return draftPage(page) && text(page.file) && validEntry(page.entry)
}

export function isAdminList(v: unknown): v is AdminRow[] {
  return (
    array(v) &&
    v.every(
      item =>
        object(item) && locatedPage(item) &&
        text(item.title) &&
        (item.trashRevision === undefined || hash(item.trashRevision)) &&
        (item.trashable === undefined || typeof item.trashable === 'boolean') &&
        (item.publishable === undefined || typeof item.publishable === 'boolean') &&
        (item.impact === undefined || typeof item.impact === 'boolean') &&
        typeof item.draft === 'boolean' &&
        (item.path === undefined || text(item.path)) &&
        (item.menu === undefined || text(item.menu)) &&
        (item.count === undefined ||
          (typeof item.count === 'number' && Number.isSafeInteger(item.count) && item.count >= 0)),
    )
  )
}
export type RecordState = {
  panels?: { record: string; from: string; id: string }[]
  links?: Destinations | undefined
  entry?: EntryIdentity | undefined
  target?: string | undefined
  route?: string | undefined
  images?: ImageView | undefined
  collection?: string
  /** The items of each source used by the editor. */
  picks?: Picks | undefined
  orders?: Orders | undefined
  id: string
  pathId?: string | undefined
  draftPages?: DraftPage[] | undefined
  entryPages?: LocatedPage[] | undefined
  path: string
  fields: readonly ResolvedField[]
  values: Values
  /** Fields this file holds in a form the editor won't rewrite, each with the reason. */
  locked?: Record<string, string> | undefined
  revision: string
  newline?: '\n' | '\r\n' | undefined
}

const hash = (v: unknown): v is string => text(v) && /^[a-f0-9]{64}$/.test(v)
export const values = (v: unknown): v is Values =>
  object(v) && Object.values(v).every((x) => text(x) || typeof x === 'boolean')

// Validate in place. A user's field name can even be "__proto__".
export function isMessage(v: unknown): v is Message & { page?: string } {
  if (!object(v) || (v.page !== undefined && !text(v.page))) return false
  switch (v.action) {
    case 'create':
      return text(v.collection) && (v.copy === undefined ||
        (object(v.copy) && text(v.copy.key) && hash(v.copy.revision)))
    case 'publication':
      return (v.intent === 'publish' || v.intent === 'unpublish' || v.intent === 'trash' || v.intent === 'restore') && hash(v.revision) &&
        (v.confirm === undefined || hash(v.confirm))
    case 'impact':
    case 'list':
      return true
    case 'read':
      return v.includePages === undefined || typeof v.includePages === 'boolean'
    case 'draft':
      return events.some((event) => event === v.event)
    case 'save':
      return (
        text(v.id) &&
        hash(v.revision) &&
        values(v.changes) &&
        (v.from === undefined || (object(v.from) && Object.values(v.from).every(text)))
      )
    default:
      return false
  }
}

export function savedRevision(reply: unknown) {
  if (!object(reply) || !hash(reply.revision))
    throw Error('Couldn’t confirm the save. Check the file before retrying')
  return reply.revision
}

function imageView(v: unknown): v is ImageView {
  return (
    object(v) &&
    values(v.defaults) &&
    (v.importRevision === undefined || hash(v.importRevision)) &&
    (v.optional === undefined || (v.optional === true && text(v.key))) &&
    (v.incompleteUses === undefined || typeof v.incompleteUses === 'boolean') &&
    (v.key === undefined || text(v.key)) &&
    (v.collection === undefined || text(v.collection)) &&
    (v.destinations === undefined || (text(v.collection) && object(v.destinations) && Object.values(v.destinations).every(text))) &&
    (v.folders === undefined || typeof v.folders === 'boolean') &&
    Array.isArray(v.assets) &&
    v.assets.every(
      (a: unknown) =>
        object(a) &&
        text(a.key) &&
        text(a.id) &&
        text(a.src) &&
        hash(a.revision) &&
        validAlternateImage(a, true) &&
        Number.isSafeInteger(a.width) &&
        Number.isSafeInteger(a.height) &&
        (a.thumbnail === undefined || text(a.thumbnail)),
    ) &&
    Array.isArray(v.uses) &&
    v.uses.every(
      (u: unknown) =>
        object(u) &&
        text(u.id) &&
        text(u.key) &&
        text(u.page) &&
        (u.target === undefined || text(u.target)) &&
        (u.trashed === undefined || typeof u.trashed === 'boolean') &&
        (u.placement === undefined || text(u.placement)),
    ) &&
    (v.sources === undefined ||
      (Array.isArray(v.sources) &&
        v.sources.every(
          (p: unknown) =>
            object(p) &&
            text(p.id) &&
            text(p.label) &&
            isMediaSourceKind(p.kind) &&
            validViews(p.kind, p.views) &&
            validAlternatePoster(p) &&
            (p.thumbnail === undefined || text(p.thumbnail)),
        )))
  )
}

// The server owns field policy. Check the shape before opening recovery or refreshing a draft.
export function isRecordState(v: unknown): v is RecordState {
  if (!object(v) || !hash(v.id) || !hash(v.revision) || !text(v.path) || !values(v.values)) return false
  if (!array(v.fields) || !v.fields.length) return false
  const keys = v.fields.flatMap(f => object(f) && text(f.key) ? [f.key] : [])
  const fields = v.values
  return (
    (v.panels === undefined || (array(v.panels) && v.panels.every(p =>
      object(p) && text(p.record) && text(p.from) && text(p.id)))) &&
    validEntry(v.entry) &&
    (v.target === undefined || text(v.target)) &&
    (v.route === undefined || text(v.route)) &&
    (v.pathId === undefined || hash(v.pathId)) &&
    (v.newline === undefined || v.newline === '\n' || v.newline === '\r\n') &&
    (v.images === undefined || imageView(v.images)) &&
    (v.links === undefined || isDestinations(v.links)) &&
    (v.collection === undefined || validName(v.collection)) &&
    (v.picks === undefined || isPicks(v.picks)) &&
    (v.orders === undefined || (v.picks !== undefined && isOrders(v.orders, v.picks))) &&
    (v.locked === undefined || (object(v.locked) && Object.values(v.locked).every(text))) &&
    (v.draftPages === undefined || (array(v.draftPages) && v.draftPages.every(p => object(p) && draftPage(p)))) &&
    (v.entryPages === undefined || (array(v.entryPages) && v.entryPages.every(p => object(p) && locatedPage(p)))) &&
    v.fields.every(
      (f: unknown): f is ResolvedField =>
        object(f) &&
        text(f.key) &&
        (f.panel === undefined || (text(f.panel) && /^[a-zA-Z][\w-]*$/.test(f.panel) &&
          f.key === 'document' && keys.length === 1 && text(fields[f.key]))) &&
        Object.hasOwn(fields, f.key) &&
        (f.label === undefined || text(f.label)) &&
        (f.emptyLabel === undefined || (text(f.emptyLabel) && !!f.emptyLabel.trim() &&
          object(f.described) && f.described.kind === 'choice' && !f.described.required)) &&
        (f.disabledWhen === undefined || (object(f.disabledWhen) && text(f.disabledWhen.field) &&
          Object.hasOwn(fields, f.disabledWhen.field) && text(f.disabledWhen.equals) &&
          object(f.described) && f.described.kind === 'choice' && !f.described.required)) &&
        (f.choices === undefined || (Array.isArray(f.choices) && f.choices.every(text))) &&
        (f.wrap === undefined || typeof f.wrap === 'boolean') &&
        (f.blocks === undefined || typeof f.blocks === 'boolean') &&
        (f.expandable === undefined || (f.expandable === true && f.key !== 'body' && f.orderBy === undefined &&
          object(f.described) && f.described.kind === 'list' && f.described.from === undefined &&
          (!object(v.images) || (v.images.collection !== f.key && v.images.key !== f.key)))) &&
        (f.curated === undefined || (typeof f.curated === 'boolean' && f.orderBy !== undefined &&
          object(f.described) && f.described.kind === 'list' && text(f.described.from))) &&
        (f.orderBy === undefined || f.orderBy === 'manual' ||
          (object(f.orderBy) && text(f.orderBy.field) && text(f.orderBy.manual))) &&
        (f.width === undefined || f.width === 'full' || f.width === 'half' || f.width === 'third') &&
        (f.described === undefined || (isDescribed(f.described) && isValueOf(f.described, fields[f.key]))) &&
        (f.group === undefined ||
          (object(f.group) && Number.isSafeInteger(f.group.index) && text(f.group.label) &&
            validGroupOptions(f.group, keys))),
    ) &&
    validPickers(v.fields, fields) &&
    validCards(v.fields, fields, v.images?.key)
  )
}
