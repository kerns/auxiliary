import { validAlternatePoster } from './image-fields.js'
import type { MediaSource } from './placements.js'
import { array, object, text } from './json.js'
import { picked, sourcesOf, Refused, type Described } from './describe.js'
import type { ResolvedField, Values } from './fields.js'

/** One thing a field can pick. The site decides what an ID means and where its picture lives. */
export type PickItem = {
  id: string
  label?: string
  /** A still picture to show: a root-relative path or an http(s) address. */
  image?: string
  kind?: (typeof pickKinds)[number]
  /** A folder name to browse by. */
  folder?: string
  /** Optional still for a collection accordion. Omit for a text-only row. */
  poster?: string
  /** Other appearance of this poster, forwarded from a Live catalog item. */
  alternate?: MediaSource['alternate']
  /** Registered page path or :collection:id admin key to edit in this row. Never a URL to fetch. */
  editPage?: string
}
/** What a site hands over for a pick field: its items now, read each time an editor opens. */
type SourceItems = readonly PickItem[] | {
  items: readonly PickItem[]
  /** One sequence of the same IDs per automatic choice, computed by the site. */
  orders: Readonly<Record<string, readonly string[]>>
}
export type PickSource = () => SourceItems | Promise<SourceItems>
export type PickSources = Readonly<Record<string, PickSource>>
export type Picks = Record<string, PickItem[]>

export type Orders = Record<string, Record<string, string[]>>

export function usesOrder({ orderBy }: ResolvedField, key: string, value: unknown) {
  return !!orderBy && orderBy !== 'manual' && orderBy.field === key && value !== orderBy.manual
}

// A choice can drive several lists. Each source must supply the chosen sequence.
export function missingOrder(fields: readonly ResolvedField[], key: string, value: string, orders?: Orders) {
  for (const field of fields) {
    if (!usesOrder(field, key, value)) continue
    const from = field.described?.kind === 'list' && field.described.from
    const choices = from && orders && Object.hasOwn(orders, from) && orders[from]
    if (!choices || !Object.hasOwn(choices, value))
      return 'This order is unavailable for ' + (field.label ?? field.key)
  }
  return undefined
}

export function isOrders(value: unknown, picks: Picks): value is Orders {
  return object(value) && Object.entries(value).every(([source, orders]) => {
    const items = Object.hasOwn(picks, source) && picks[source]
    if (!items || !object(orders)) return false
    const known = new Set(items.map(item => item.id))
    return Object.values(orders).every(ids => array(ids) && ids.length === known.size &&
      new Set(ids).size === known.size && ids.every(id => text(id) && known.has(id)))
  })
}

export const pickKinds = ['Image', 'SVG', 'Video', 'Audio', 'Live'] as const
const keys = ['id', 'label', 'image', 'kind', 'folder', 'poster', 'alternate', 'editPage'] as const
const line = (v: unknown): v is string => text(v) && !!v.trim() && !/[\r\n\0]/.test(v)
const some = (v: unknown) => v === undefined || line(v)
// Never a script or a data address: the editor puts this straight into an image.
const still = (v: unknown) =>
  v === undefined || (line(v) && ((/^https?:\/\/[^\s]+$/i.test(v) && URL.canParse(v)) || /^\/(?!\/)[^\s\\]*$/.test(v)))

function item(v: unknown): v is PickItem {
  return (
    object(v) &&
    Object.keys(v).every((key) => keys.some((known) => known === key)) &&
    line(v.id) &&
    some(v.label) &&
    still(v.image) &&
    still(v.poster) &&
    (v.alternate === undefined || (v.image === undefined &&
      validAlternatePoster({ thumbnail: v.poster, alternate: v.alternate }, value => value !== undefined && still(value)))) &&
    some(v.folder) &&
    (v.editPage === undefined || (line(v.editPage) && /^(?:\/(?!\/)|:[a-zA-Z][a-zA-Z0-9_-]*:.+)/.test(v.editPage))) &&
    (v.kind === undefined || pickKinds.some((kind) => kind === v.kind))
  )
}

export function isPicks(v: unknown): v is Picks {
  return (
    object(v) &&
    Object.values(v).every(
      (items) => array(items) && items.every(item) && new Set(items.map((entry) => entry.id)).size === items.length,
    )
  )
}

export function checkSources(sources: unknown, used: Iterable<string>): asserts sources is PickSources | undefined {
  if (sources !== undefined && (!object(sources) || Object.values(sources).some((read) => typeof read !== 'function')))
    throw Error('Give each source a function that returns its items')
  for (const name of used)
    if (!sources || !Object.hasOwn(sources, name)) throw Error('Add the source "' + name + '" to sources')
}

// A source is the site's code. One that never answers must not hold a save, or the page, forever.
const patience = 15000

async function readSource(sources: PickSources | undefined, name: string) {
  const read = sources && Object.hasOwn(sources, name) ? sources[name] : undefined
  if (!read) throw new Refused('The source "' + name + '" is missing')
  let items: unknown
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    items = await Promise.race([
      Promise.resolve().then(read),
      new Promise<never>((_, late) => {
        timer = setTimeout(() => late(Error('late')), patience)
      }),
    ])
  } catch {
    throw new Refused('The source "' + name + '" could not be read')
  } finally {
    clearTimeout(timer)
  }
  const ordered = object(items) ? items : undefined
  if (ordered) items = ordered.items
  // A site's own records can carry more. Only these keys travel to the editor. A gap in the
  // list becomes an item that is refused, not a null the editor can't read.
  const made = {
    [name]: array(items)
      ? Array.from(items, (entry: unknown) =>
          object(entry)
            ? Object.fromEntries(keys.filter((key) => entry[key] !== undefined).map((key) => [key, entry[key]]))
            : entry,
        )
      : items,
  }
  if (!isPicks(made))
    throw new Refused(
      'The source "' + name + '" needs a list of items, each with a distinct one-line id. An image or poster needs a root-relative path or an http(s) address. An alternate poster needs a distinct thumbnail and a light or dark theme',
    )
  const orders = ordered ? { [name]: ordered.orders } : {}
  if (!isOrders(orders, made))
    throw new Refused('Each order for "' + name + '" needs every item ID exactly once')
  return { picks: made, orders }
}

/** The items of each source these fields pick from, checked. A broken source names itself. */
export async function readPicks(sources: PickSources | undefined, rules: Iterable<Described | undefined>) {
  const { picks, orders, broken } = await openPicks(sources, rules)
  const failure = Object.values(broken)[0]
  if (failure) throw new Refused(failure)
  return { picks, orders }
}

/**
 * The same for an editor that is opening: a source that can't be read keeps its own fields
 * from being edited, and says why. The rest of the file stays editable.
 */
export async function openPicks(sources: PickSources | undefined, rules: Iterable<Described | undefined>, collection?: string) {
  const picks: Picks = {}
  const orders: Orders = {}
  const broken: Record<string, string> = {}
  const names = sourcesOf(rules)
  if (collection) names.add(collection)
  await Promise.all(
    [...names].map(async (name) => {
      try {
        const result = await readSource(sources, name)
        Object.assign(picks, result.picks)
        Object.assign(orders, result.orders)
      } catch (error) {
        if (!(error instanceof Refused)) throw error
        broken[name] = error.message
      }
    }),
  )
  return { picks, broken, orders }
}

// Keep each retired ID as often as the file holds it. It can't be picked again.
export function gainsUnavailable(rule: Described, current: unknown, proposed: unknown, items: readonly PickItem[]) {
  const known = new Set(items.map(item => item.id))
  const held = new Map<string, number>()
  for (const id of picked(rule, current)) held.set(id, (held.get(id) ?? 0) + 1)
  for (const id of picked(rule, proposed)) {
    if (known.has(id)) continue
    const left = held.get(id) ?? 0
    if (!left) return true
    held.set(id, left - 1)
  }
  return false
}

export function unpickable(
  fields: readonly { key: string; described?: Described }[],
  changes: Readonly<Values>,
  current: Readonly<Values>,
  picks: Picks,
) {
  for (const { key, described } of fields) {
    if (!described || !Object.hasOwn(changes, key)) continue
    const from = described.kind === 'text' || described.kind === 'list' ? described.from : undefined
    if (!from) continue
    if (gainsUnavailable(described, current[key], changes[key], picks[from] ?? []))
      return 'Choose a current item for "' + key + '"'
  }
  return undefined
}
