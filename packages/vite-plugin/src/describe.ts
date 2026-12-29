import { plainText } from './text.js'
import { validLink } from './link-address.js'
import { array, object, parseJson, text } from './json.js'

/** What a site writes for one field. Plain data, so any tool can read it. */
export type FieldDescription = { label?: string; edit?: false } & (
  | { type: 'text'; required?: boolean; long?: boolean; format?: 'inline' }
  | { type: 'text'; required?: boolean; long: true; format: 'paragraphs' }
  | { type: 'switch' }
  | { type: 'choice'; required?: boolean; options: readonly string[] }
  | { type: 'list'; required?: boolean; of?: Readonly<Record<string, RowField>> }
  | { type: 'link'; required?: boolean; many?: boolean }
  | { type: 'pick'; required?: boolean; from: string; many?: boolean }
  | { type: 'markdown'; blocks?: boolean }
)
export type RowField = { label?: string } & ({ type: 'text'; required?: boolean } | { type: 'switch' })
export type Description = Readonly<Record<string, FieldDescription>>

/** The checked rule for one key. The editor, server and file store all use this one. */
export type Sub = { kind: 'text' | 'switch'; label?: string; required?: boolean }
export type Described =
  | { kind: 'text'; format?: 'inline' | 'paragraphs'; long?: boolean; required?: boolean; from?: string; link?: true }
  | { kind: 'switch' }
  | { kind: 'choice'; options: readonly string[]; required?: boolean }
  | { kind: 'list'; of?: Readonly<Record<string, Sub>>; required?: boolean; from?: string; link?: true }
const linkRow = { label: { kind: 'text' }, href: { kind: 'text', required: true } } as const
export type LinkRule = Described & { kind: 'text' | 'list'; link: true }
export function isLinkField(rule: Described | undefined): rule is LinkRule {
  return !!rule && (rule.kind === 'text' || rule.kind === 'list') && rule.link === true
}
export type Rules = ReadonlyMap<string, Described>
export type Row = string | Record<string, string | boolean>

/** A change this file or its description doesn't allow. The message is safe to show: it never holds a value. */
export class Refused extends Error {
  override name = 'Refused'
}

// __proto__ can't be an ordinary key of a plain object, so a field by that name would vanish.
export { name as validName }
const name = (v: unknown): v is string => text(v) && !!v.trim() && !/[\r\n]/.test(v) && v !== '__proto__'
const flag = (v: unknown) => v === undefined || typeof v === 'boolean'
const label = (v: unknown) => v === undefined || name(v)
const only = (value: Record<string, unknown>, keys: string[]) =>
  Object.keys(value).every((key) => keys.includes(key))

export const isDescription = (fields: unknown): fields is Description => object(fields)

/**
 * Check a site's description once, at startup. Every message names the field.
 * A key the rules leave out is a Markdown body. Whether the file is Markdown is checked where the file is known.
 */
export function describe(fields: Description) {
  const rules = new Map<string, Described>()
  const labels = new Map<string, string>()
  const readonly = new Set<string>()
  let blocks = false
  const keys = Object.keys(fields)
  if (!keys.length) throw Error('Describe at least one field')
  for (const key of keys) {
    const field: unknown = fields[key]
    const bad = (problem: string) => Error('Field "' + key + '": ' + problem)
    if (!name(key)) throw bad('choose another name')
    if (!object(field) || !text(field.type)) throw bad('choose a type')
    if (!label(field.label)) throw bad('use a nonempty label on one line')
    if (field.edit !== undefined && field.edit !== false) throw bad('use edit: false or leave it out')
    if (text(field.label)) labels.set(key, field.label)
    if (field.edit === false) readonly.add(key)
    const common = ['type', 'label', 'edit']
    if (field.type === 'markdown') {
      if (key !== 'body' || !only(field, [...common, 'blocks']) || !flag(field.blocks))
        throw bad('markdown describes the body of a Markdown file')
      blocks = field.blocks === true
      continue
    }
    if (field.type === 'switch') {
      if (!only(field, common)) throw bad('a switch takes a label only')
      rules.set(key, { kind: 'switch' })
      continue
    }
    if (!flag(field.required)) throw bad('required is true or false')
    const required = field.required === true ? { required: true } : {}
    if (field.type === 'text') {
      if (!only(field, [...common, 'required', 'long', 'format']) || !flag(field.long) ||
        (field.format !== undefined && field.format !== 'inline' && !(field.format === 'paragraphs' && field.long === true))) throw bad('check its options')
      rules.set(key, {
        kind: 'text',
        ...(field.format && { format: field.format }),
        ...(field.long === true && { long: true }),
        ...required,
      })
    } else if (field.type === 'choice') {
      const options = field.options
      if (
        !only(field, [...common, 'required', 'options']) ||
        !array(options) ||
        !options.length ||
        !options.every(name) ||
        new Set(options).size !== options.length
      )
        throw bad('choose distinct single-line options')
      rules.set(key, { kind: 'choice', options: [...options], ...required })
    } else if (field.type === 'link') {
      if (!only(field, [...common, 'required', 'many']) || !flag(field.many)) throw bad('check its options')
      rules.set(key, field.many
        ? { kind: 'list', link: true, of: linkRow, ...required }
        : { kind: 'text', link: true, ...required })
    } else if (field.type === 'pick') {
      if (!only(field, [...common, 'required', 'from', 'many']) || !flag(field.many) || !name(field.from))
        throw bad('name the source it picks from')
      // A pick is stored as what it is: one ID as text, several as a list of them.
      rules.set(key, { kind: field.many === true ? 'list' : 'text', from: field.from, ...required })
    } else if (field.type === 'list') {
      if (!only(field, [...common, 'required', 'of'])) throw bad('check its options')
      if (field.of === undefined) {
        rules.set(key, { kind: 'list', ...required })
        continue
      }
      if (!object(field.of) || !Object.keys(field.of).length) throw bad('describe what each row holds')
      const of: Record<string, Sub> = {}
      for (const [sub, row] of Object.entries(field.of)) {
        if (
          !name(sub) ||
          !object(row) ||
          (row.type !== 'text' && row.type !== 'switch') ||
          !label(row.label) ||
          !flag(row.required) ||
          !only(row, row.type === 'text' ? ['type', 'label', 'required'] : ['type', 'label'])
        )
          throw bad('a row holds text and switches. Check "' + sub + '"')
        of[sub] = {
          kind: row.type,
          ...(text(row.label) && { label: row.label }),
          ...(row.required === true && { required: true }),
        }
      }
      rules.set(key, { kind: 'list', of, ...required })
    } else throw bad('choose text, switch, choice, list, link, pick or markdown')
  }
  return { keys, rules, labels, readonly, blocks }
}

/** The value a field has when its key is absent from the file. */
export const emptyValue = (rule: Described) =>
  rule.kind === 'switch' ? false : rule.kind === 'list' ? '[]' : ''

/** Why a form can't hold this stored text exactly. A control would drop or change these characters. */
export function unfit(rule: Described, value: string): string | undefined {
  if (/\r/.test(value)) return 'This text has characters this form can’t hold. Edit it in the file'
  if (/\n/.test(value) && !(rule.kind === 'text' && rule.long)) return 'This text has several lines. Edit it in the file'
  return undefined
}

function row(value: unknown, of: Readonly<Record<string, Sub>> | undefined): value is Row {
  if (!of) return text(value) && !/[\r\n]/.test(value)
  return (
    object(value) &&
    Object.entries(value).every(([key, v]) => {
      const sub = Object.hasOwn(of, key) ? of[key] : undefined
      if (!sub) return false
      return sub.kind === 'switch' ? typeof v === 'boolean' : text(v) && !/[\r\n]/.test(v)
    })
  )
}

/** Rows this editor understands completely: only described keys, each of its type, on one line. */
export function strictRows(value: unknown, rule: Described & { kind: 'list' }): Row[] | undefined {
  if (!array(value)) return undefined
  const rows: Row[] = []
  for (const item of value) {
    if (!row(item, rule.of)) return undefined
    rows.push(item)
  }
  return rows
}

/** What visitors may see of a list: the described keys only. Undefined when it isn't that kind of list. */
export function publicRows(value: unknown, rule: Described & { kind: 'list' }): Row[] | undefined {
  if (!array(value)) return undefined
  const rows: Row[] = []
  for (const item of value) {
    if (!rule.of) {
      if (!text(item)) return undefined
      rows.push(item)
      continue
    }
    if (!object(item)) return undefined
    const shown: Record<string, string | boolean> = {}
    for (const [key, sub] of Object.entries(rule.of)) {
      if (!Object.hasOwn(item, key)) continue
      const v = item[key]
      if (sub.kind === 'switch' ? typeof v !== 'boolean' : !text(v)) return undefined
      if (typeof v === 'boolean' || text(v)) shown[key] = v
    }
    rows.push(shown)
  }
  return rows
}

/** A list travels as text, like every other value. */
export function listRows(value: unknown, rule: Described & { kind: 'list' }): Row[] | undefined {
  if (!text(value)) return undefined
  try {
    return strictRows(parseJson(value), rule)
  } catch {
    return undefined
  }
}
export const listValue = (rows: readonly Row[]) => JSON.stringify(rows)

/** One row, read the same whatever order its keys are in. */
export const rowKey = (row: Row) =>
  text(row)
    ? JSON.stringify(row)
    : JSON.stringify(Object.entries(row).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))

/** Whether two values of a field say the same thing. Two lists do when their rows do, in order. */
export function sameValue(rule: Described | undefined, a: unknown, b: unknown) {
  if (a === b || rule?.kind !== 'list') return a === b
  const [left, right] = [listRows(a, rule), listRows(b, rule)]
  return !!left && !!right && JSON.stringify(left.map(rowKey)) === JSON.stringify(right.map(rowKey))
}

/** A list as a page receives it, from the text it travels as. Never throws. */
export function shownRows(value: unknown, rule: Described & { kind: 'list' }): Row[] {
  if (!text(value)) return []
  try {
    return publicRows(parseJson(value), rule) ?? []
  } catch {
    return []
  }
}

// A row of switches alone says something when every switch is off. A row with a place for text doesn't.
function blank(item: Row, of: Readonly<Record<string, Sub>> | undefined) {
  if (text(item)) return !item.trim()
  if (!Object.keys(item).length) return true
  if (!Object.values(of ?? {}).some((sub) => sub.kind === 'text')) return false
  return !Object.values(item).some((v) => v === true || (text(v) && !!v.trim()))
}

function lackingRow(rows: readonly Row[], rule: Described & { kind: 'list' }) {
  for (const item of rows) {
    if (text(item) || !rule.of) continue
    for (const [key, sub] of Object.entries(rule.of)) {
      const v = Object.hasOwn(item, key) ? item[key] : undefined
      if (sub.required && !(text(v) && v.trim())) return { key, label: sub.label ?? key }
    }
  }
  return undefined
}

// A visible space in a formatted field may be stored as a character reference.
function hasText(rule: Described, value: string) {
  return (rule.kind === 'text' && rule.format ? plainText(value, rule.format) : value).trim()
}

/**
 * Why a build can't publish what the file holds for this field. Only what is missing:
 * a value in a form the editor won't rewrite is still the site's to publish.
 */
export function lacking(key: string, rule: Described, value: unknown): string | undefined {
  const missing = 'Missing required field "' + key + '"'
  if (rule.kind === 'switch' || !text(value)) return undefined
  if (rule.kind !== 'list') return rule.required && !hasText(rule, value) ? missing : undefined
  const rows = shownRows(value, rule)
  // A row with nothing in it is no row: a required list needs one that says something.
  if (rule.required && rows.every((item) => blank(item, rule.of))) return missing
  const row = lackingRow(rows, rule)
  return row && 'Missing required "' + row.key + '" in a row of "' + key + '"'
}

/** A list as the server sends it: rows of the described keys, in a form the editor may or may not rewrite. */
export function isListValue(value: unknown, rule: Described & { kind: 'list' }) {
  if (!text(value)) return false
  try {
    return publicRows(parseJson(value), rule) !== undefined
  } catch {
    return false
  }
}

/** Why a proposed value can't be saved, in words for the person editing. Undefined when it can. */
export function problem(rule: Described, value: unknown, current?: unknown): string | undefined {
  if (rule.kind === 'switch') return typeof value === 'boolean' ? undefined : 'Expected on or off'
  if (!text(value)) return 'Expected text'
  if (rule.kind === 'text') {
    if (/\r/.test(value) || (!rule.long && /\n/.test(value))) return 'Use one line'
    if (rule.link && value && !validLink(value)) return 'Check the link destination'
    return rule.required && !hasText(rule, value) ? 'Required' : undefined
  }
  if (rule.kind === 'choice') {
    if (!value) return rule.required ? 'Required' : undefined
    // An option retired by the site stays as it is until someone chooses another.
    return rule.options.includes(value) || value === current ? undefined : 'Choose a current option'
  }
  const rows = listRows(value, rule)
  if (!rows) return 'Check the rows'
  if (rule.required && !rows.length) return 'Required'
  if (rows.some((item) => blank(item, rule.of))) return 'Fill in or remove the empty row'
  if (rule.link && rows.some(item => text(item) || !text(item.href) || !validLink(item.href)))
    return 'Check the link destination'
  const row = lackingRow(rows, rule)
  return row && row.label + ' is required in every row'
}

/** Whether a value on the wire is one its described field can hold. */
export const isValueOf = (rule: Described, value: unknown) =>
  rule.kind === 'switch' ? typeof value === 'boolean' : rule.kind === 'list' ? isListValue(value, rule) : text(value)

export function isDescribed(v: unknown): v is Described {
  if (!object(v)) return false
  const required = flag(v.required)
  if (v.kind === 'switch') return only(v, ['kind'])
  if (v.link !== undefined) {
    if (v.link !== true || !required) return false
    if (v.kind === 'text') return only(v, ['kind', 'required', 'link'])
    return v.kind === 'list' && only(v, ['kind', 'of', 'required', 'link']) &&
      object(v.of) && only(v.of, ['label', 'href']) &&
      object(v.of.label) && only(v.of.label, ['kind']) && v.of.label.kind === 'text' &&
      object(v.of.href) && only(v.of.href, ['kind', 'required']) && v.of.href.kind === 'text' && v.of.href.required === true
  }
  const from = v.from === undefined || name(v.from)
  if (v.kind === 'text')
    return (
      only(v, ['kind', 'long', 'format', 'required', 'from']) &&
      (v.format === undefined || (v.from === undefined && (v.format === 'inline' || (v.format === 'paragraphs' && v.long === true)))) &&
      flag(v.long) &&
      required &&
      from &&
      (v.from === undefined || v.long === undefined)
    )
  if (v.kind === 'choice')
    return (
      only(v, ['kind', 'options', 'required']) &&
      array(v.options) &&
      v.options.length > 0 &&
      v.options.every(name) &&
      new Set(v.options).size === v.options.length &&
      required
    )
  if (v.kind !== 'list' || !only(v, ['kind', 'of', 'required', 'from']) || !required || !from) return false
  if (v.from !== undefined) return v.of === undefined
  return (
    v.of === undefined ||
    (object(v.of) &&
      Object.keys(v.of).length > 0 &&
      Object.keys(v.of).every(name) &&
      Object.values(v.of).every(
        (sub) =>
          object(sub) &&
          (sub.kind === 'text' || (sub.kind === 'switch' && sub.required === undefined)) &&
          only(sub, ['kind', 'label', 'required']) &&
          label(sub.label) &&
          flag(sub.required),
      ))
  )
}

/** The sources a set of described fields picks from. */
/** What a pick was made as: its source, and one or several. The same ID is another thing in another source, and one ID's text can read as a list. */
export const pickedAs = (rule: Described | undefined) =>
  isLinkField(rule) ? 'link:' + rule.kind :
  rule && (rule.kind === 'text' || rule.kind === 'list') && rule.from !== undefined
    ? `${rule.kind === 'list' ? 'many' : 'one'}:${rule.from}`
    : undefined

export function sourcesOf(rules: Iterable<Described | undefined>) {
  const names = new Set<string>()
  for (const rule of rules) if ((rule?.kind === 'text' || rule?.kind === 'list') && rule.from) names.add(rule.from)
  return names
}

/** The IDs a pick holds: its one ID, or each of its list. */
export function picked(rule: Described, value: unknown): string[] {
  if (rule.kind === 'text') return text(value) && value ? [value] : []
  if (rule.kind !== 'list') return []
  return (listRows(value, rule) ?? []).filter(text)
}
