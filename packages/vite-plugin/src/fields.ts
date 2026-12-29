import { frameKeys } from './image-fields.js'
import { object, text } from './json.js'
import { describe, isDescription, type Described, type Description, type Rules } from './describe.js'

/** Scalar values and the exact source text of declared media arrays. */
export type Value = string | boolean
export type Values = Record<string, Value>
export function fieldValue(values: Values, key: string): Value {
  const value = values[key]
  if (!Object.hasOwn(values, key) || value === undefined) throw Error('Missing field ' + key)
  return value
}

// A textarea normalizes line endings. A body with more than one convention
// must be repaired in the original file before an editor can replace it.
export const mixedEndings = (text: string) =>
  /\r(?!\n)/.test(text) || (text.includes('\r\n') && /(^|[^\r])\n/.test(text))

type FieldOptions = {
  key: string
  label?: string
  choices?: readonly string[]
  /** Name the site's fallback for an unset optional choice. */
  emptyLabel?: string
  /** Temporarily disable an optional choice without clearing its value. */
  disabledWhen?: { field: string; equals: string }
  /** Keep a plain text box and offer a native picker beside it. */
  input?: 'date' | 'color'
  /** Pair this color with the next described color for dark mode. */
  dark?: string
  /** Soft-wrap a long single-line text value in the editor. */
  wrap?: boolean
  /** Offer a full-screen workspace for a front matter list. */
  expandable?: boolean
  /** The saved IDs choose which eligible entries appear, including an empty selection. */
  curated?: boolean
  orderBy?: 'manual' | { field: string; manual: string }
}

type Width = 'full' | 'half' | 'third'

/** Markdown bodies use the entire row, including when switching to source. */
export type EditorField = FieldOptions & (
  | { blocks?: boolean; width?: 'full' }
  | { blocks?: false; width?: Width }
)

type GroupOptions = {
  /** Set false for a heading with always-visible fields. */
  collapsible?: boolean
  /** Project-relative implementation files to include in Copy context. */
  contextFiles?: readonly string[]
  label: string
} & (
  /** Preview a placement with text from this record. */
  | { card?: { image: string; description: string; title?: string }; preview?: never }
  /** Ask the site to render a PNG from these editable fields during development. */
  | { preview: { path: string; fields: readonly string[] }; card?: never }
)

export type EditorGroup = GroupOptions & { fields: readonly (string | EditorField)[] }

// Only the editor needs grouping. File operations always address individual keys.
export type ResolvedField = FieldOptions & {
  panel?: string
  blocks?: boolean
  width?: Width
  group?: { index: number } & GroupOptions
  /** The site's rule for this key, when its fields are described. */
  described?: Described
}

// The same key can be an ordinary JSON field. Only the store knows the format.
export function checkBodyLayout(fields: readonly ResolvedField[], markdown: boolean) {
  for (const field of fields) {
    if (field.blocks && !markdown) throw Error('Use blocks on a Markdown body')
    if (markdown && field.key === 'body' && field.width && field.width !== 'full')
      throw Error('Use full width for the Markdown body or omit width')
  }
}

export interface PageOptions {
  /** JSON, Markdown or MDX file relative to the Vite root. */
  file: string
  /** Public string, boolean or declared media fields. In Markdown, body selects the prose after the front matter. */
  fields: readonly string[]
  /** Edit an ordered subset of public fields on the local dev server. */
  editor?: { field: string } | {
    fields: readonly (string | EditorField | EditorGroup)[]
    /** Show editable entries in source order below the page, without storing IDs. */
    collection?: string
  }
}

/**
 * A page whose fields are described: the type of each, and whether a file may leave it out.
 * Every described field is editable unless it says edit: false, so editor only arranges them.
 * A page that lists its fields by name keeps PageOptions, and code written against it is unchanged.
 */
export interface DescribedPageOptions extends Omit<PageOptions, 'fields'> {
  fields: Description
}

/** Either way of naming a page's fields. */
export type PageFields = Pick<PageOptions | DescribedPageOptions, 'fields' | 'editor'>

function distinctStrings(value: unknown): value is string[] {
  return Array.isArray(value) && value.length > 0 && value.every(text) && new Set(value).size === value.length
}

// Only copy locators. A preview receives the explicitly named subset of this record.
export function validGroupOptions(group: Record<string, unknown>, keys: readonly string[]) {
  if (group.collapsible !== undefined && typeof group.collapsible !== 'boolean') return false
  const { contextFiles, preview } = group
  if (contextFiles !== undefined && (!distinctStrings(contextFiles) ||
    !contextFiles.every(path => !/[:\\?#\x00-\x1f]/.test(path) &&
      path.split('/').every(part => !!part.trim() && part !== '.' && part !== '..')))) return false
  return preview === undefined || (group.card === undefined && object(preview) &&
    Object.keys(preview).every(k => k === 'path' || k === 'fields') &&
    text(preview.path) && !/^\/__auxiliary(?:\/|$)/i.test(preview.path) &&
    /^\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]+$/.test(preview.path) &&
    distinctStrings(preview.fields) && preview.fields.every(key => keys.includes(key)))
}

// Config and wire both describe the same placement. The title can live in
// another group, but all values must come from this one editing session.
export function validCards(fields: readonly ResolvedField[], values?: Values, placement?: string) {
  for (const { group } of fields) {
    const card = group?.card
    if (!group || card === undefined) continue
    if (
      !object(card) ||
      !text(card.image) ||
      !text(card.description) ||
      (card.title !== undefined && (!text(card.title) || !fields.some((f) => f.key === card.title)))
    )
      return false
    const keys = [card.image, ...frameKeys(card.image), card.description]
    const members = fields.filter((f) => f.group?.index === group.index)
    if (
      !keys.every((key) => members.some((f) => f.key === key)) ||
      members.some(
        ({ group: g }) =>
          g?.card?.image !== card.image ||
          g.card.description !== card.description ||
          g.card.title !== card.title,
      )
    )
      return false
    if (card.title !== undefined) keys.push(card.title)
    if (
      new Set(keys).size !== keys.length ||
      (values && (placement !== card.image || !keys.every((key) => text(values[key]))))
    )
      return false
  }
  return true
}

// Read editor hints only after resolving descriptions. A picker never changes the file rule.
export function validPickers(fields: readonly ResolvedField[], values?: Values) {
  return fields.every(({ key, input, dark, width, group, choices, wrap, described }, i) => {
    if (dark !== undefined) {
      const next = fields[i + 1]
      if (!described || input !== 'color' || !text(dark) || dark === key ||
        !next?.described || next.key !== dark || next.input !== 'color' || next.dark !== undefined ||
        next.group?.index !== group?.index || next.width !== width) return false
    }
    if (input === undefined) return true
    if ((input !== 'date' && input !== 'color') || key === 'body' || choices || wrap) return false
    if (described && (described.kind !== 'text' || described.format || described.long || described.link || described.from)) return false
    if (values && typeof values[key] !== 'string') return false
    return true
  })
}

function checkPickers(fields: readonly ResolvedField[]) {
  if (!validPickers(fields)) throw Error('Use date or color on single-line text. Pair adjacent described colors of the same width in one group')
}

const names = (fields: PageFields['fields']): fields is readonly string[] => Array.isArray(fields)

/** One reading of a page's fields for the store, the server and the editor. */
export function pageFields(page: PageFields): {
  keys: readonly string[]
  rules?: Rules
  /** Described fields marked edit: false. */
  readonly?: ReadonlySet<string>
  fields: ResolvedField[]
} {
  if (names(page.fields)) {
    const fields = editorFields({ fields: page.fields, editor: page.editor })
    if (fields.some((field) => field.orderBy)) throw Error('Use orderBy on a described multi-pick')
    checkPickers(fields)
    return { keys: page.fields, fields }
  }
  if (!isDescription(page.fields)) throw Error('List the fields or describe them')
  const { keys, rules, labels, readonly, blocks } = describe(page.fields)
  const editable = keys.filter((key) => !readonly.has(key))
  let arranged: ResolvedField[] = editable.map((key) => ({ key }))
  if (page.editor) {
    if ('field' in page.editor) throw Error('Mark the other fields edit: false instead of choosing one to edit')
    arranged = editorFields({ fields: keys, editor: page.editor }, editable)
    for (const { key, label, choices, wrap, blocks } of arranged) {
      if (label !== undefined || choices || wrap !== undefined || blocks !== undefined)
        throw Error('Describe "' + key + '" in fields. The editor only arranges it')
      if (readonly.has(key)) throw Error('"' + key + '" is edit: false. Leave it out of the editor')
    }
    // The arrangement never decides what can be edited. Unplaced fields follow in the order described.
    const placed = new Set(arranged.map(({ key }) => key))
    arranged.push(...editable.filter((key) => !placed.has(key)).map((key) => ({ key })))
  }
  const fields = arranged.map((field): ResolvedField => {
    const rule = rules.get(field.key)
    if (field.emptyLabel !== undefined &&
      (rule?.kind !== 'choice' || rule.required || rule.options.includes(field.emptyLabel)))
      throw Error('Use a distinct emptyLabel on an optional choice: ' + field.key)
    if (field.disabledWhen) {
      const { field: source, equals } = field.disabledWhen
      const selector = rules.get(source)
      if (rule?.kind !== 'choice' || rule.required || source === field.key || readonly.has(source) ||
        arranged.some(item => item.key === source && item.disabledWhen) ||
        !(selector?.kind === 'choice' ? selector.options.includes(equals) :
          selector?.kind === 'text' && selector.from && !selector.required && equals === ''))
        throw Error('Use disabledWhen on an optional choice with another choice or an empty pick: ' + field.key)
    }
    if (field.expandable && (rule?.kind !== 'list' || rule.from || field.key === 'body'))
      throw Error('Use expandable on an ordinary front matter list: ' + field.key)
    if (field.orderBy) {
      if (rule?.kind !== 'list' || !rule.from)
        throw Error('Use orderBy on a described multi-pick: ' + field.key)
      if (field.orderBy !== 'manual') {
        const { field: selector, manual } = field.orderBy
        const choice = rules.get(selector)
        if (choice?.kind !== 'choice' || readonly.has(selector) || !choice.options.includes(manual))
          throw Error('Choose an editable order field and its manual option for ' + field.key)
      }
    }
    const label = labels.get(field.key)
    return {
      ...field,
      ...(label !== undefined && { label }),
      ...(rule?.kind === 'choice' && { choices: rule.options }),
      ...(field.key === 'body' && blocks && { blocks }),
      ...(rule && { described: rule }),
    }
  })
  checkPickers(fields)
  return { keys, rules, readonly, fields }
}

export function editorFields(page: { fields: readonly string[]; editor?: PageOptions['editor'] }, editable?: readonly string[]) {
  const editor = page.editor
  if (!editor) return []
  const fields: ResolvedField[] = []
  function add(field: string | EditorField, group?: ResolvedField['group']) {
    if (!field || (typeof field !== 'string' && (typeof field !== 'object' || 'fields' in field)))
      throw Error('Use a field name or field options. Groups cannot be nested')
    if (typeof field !== 'string' && 'format' in field) throw Error('Describe inline text in fields')
    const disabledWhen = typeof field === 'string' ? undefined : field.disabledWhen
    if (disabledWhen !== undefined && (!editable || !object(disabledWhen) || !text(disabledWhen.field) || !text(disabledWhen.equals)))
      throw Error('Use a field and equals with disabledWhen')
    const { key, label, emptyLabel, choices, width, input, dark, wrap, blocks, orderBy, curated, expandable } = typeof field === 'string' ? { key: field } : field
    if (emptyLabel !== undefined && (!editable || !text(emptyLabel) || !emptyLabel.trim() || /[\r\n]/.test(emptyLabel)))
      throw Error('Use a nonempty single-line emptyLabel on a described choice')
    if (typeof key !== 'string' || (label !== undefined && (typeof label !== 'string' || !label.trim())))
      throw Error('Use a field key and a nonempty label')
    if (width !== undefined && !['full', 'half', 'third'].includes(width))
      throw Error('Choose full, half or third for ' + key)
    if (wrap !== undefined && (typeof wrap !== 'boolean' || (wrap && choices)))
      throw Error('Use wrap only on text fields without choices')
    if (blocks !== undefined && (typeof blocks !== 'boolean' || key !== 'body' || wrap || choices))
      throw Error('Use blocks on a Markdown body')
    if (expandable !== undefined && (typeof expandable !== 'boolean' || (expandable && !editable)))
      throw Error('Use a boolean expandable option on a described list: ' + key)
    if (curated !== undefined && (typeof curated !== 'boolean' || !orderBy))
      throw Error('Use a boolean curated option with orderBy on a multi-pick')
    fields.push({
      key,
      ...(dark !== undefined && { dark }),
      ...(input !== undefined && { input }),
      ...(curated && { curated }),
      ...(expandable && { expandable }),
      ...(emptyLabel !== undefined && { emptyLabel }),
      ...(disabledWhen && { disabledWhen: { field: disabledWhen.field, equals: disabledWhen.equals } }),
      ...(label !== undefined && { label }),
      ...(choices && { choices }),
      ...(orderBy && { orderBy }),
      ...(width && { width }),
      ...(wrap !== undefined && { wrap }),
      ...(blocks !== undefined && { blocks }),
      ...(group && { group }),
    })
  }
  if ('field' in editor && 'fields' in editor) throw Error('Choose field or fields')
  const entries = 'field' in editor ? [editor.field] : editor.fields
  if (!Array.isArray(entries)) throw Error('Supply a list of editor fields')
  entries.forEach((item, index) => {
    if (item && typeof item === 'object' && 'fields' in item) {
      const { label, fields } = item
      if (
        'key' in item ||
        typeof label !== 'string' ||
        !label.trim() ||
        !Array.isArray(fields) ||
        !fields.length
      )
        throw Error('Each editor group needs a label and at least one field')
      if (item.card !== undefined && item.preview !== undefined)
        throw Error('Choose either card or preview for ' + label)
      const group: ResolvedField['group'] = item.preview !== undefined
        ? { index, label, preview: item.preview }
        : { index, label }
      if (item.collapsible !== undefined) group.collapsible = item.collapsible
      if (item.contextFiles !== undefined) group.contextFiles = item.contextFiles
      if (item.card !== undefined && group.preview === undefined) {
        if (!object(item.card)) throw Error('Supply an image and description for the card in ' + label)
        const { image, description, title } = item.card
        group.card = { image, description, ...(title !== undefined && { title }) }
      }
      for (const field of fields) add(field, group)
    } else add(item)
  })
  if (
    !fields.length ||
    fields.some(({ key }) => !page.fields.includes(key)) ||
    new Set(fields.map(({ key }) => key)).size !== fields.length
  )
    throw Error('Choose distinct public fields to edit')
  for (const { key, choices } of fields) {
    if (
      choices !== undefined &&
      (!Array.isArray(choices) ||
        !choices.length ||
        choices.some((v) => typeof v !== 'string' || /[\r\n]/.test(v)) ||
        new Set(choices).size !== choices.length)
    )
      throw Error('Choose distinct single-line options for ' + key)
  }
  const keys = editable ?? fields.map(f => f.key)
  for (const { group } of fields)
    if (group && !validGroupOptions(group, keys)) {
      if (group.collapsible !== undefined && typeof group.collapsible !== 'boolean')
        throw Error('Use true or false for collapsible in ' + group.label)
      throw Error('Use project-relative contextFiles and a local preview path with editable fields for ' + group.label)
    }
  if (!validCards(fields))
    throw Error(
      'A card needs an image placement with framing fields and a description in the same group. Choose a title from the same record',
    )
  return fields
}

// Site editing is narrower than raw file access. Check every key before handing
// the whole patch to the file store for revision, type and source checks.
export function acceptsChanges(
  fields: readonly ResolvedField[],
  markdown: boolean,
  changes: unknown,
  media?: string,
): changes is Values {
  if (!changes || typeof changes !== 'object' || Array.isArray(changes)) return false
  const entries = Object.entries(changes)
  if (!entries.length || entries.length > fields.length) return false
  const editable = new Map(fields.map((field) => [field.key, field]))
  return entries.every(([key, value]) => {
    const field = editable.get(key)
    if (!field) return false
    // The file store checks a described value against its rule and the file, and says why it refuses.
    if (field.described) return typeof value === (field.described.kind === 'switch' ? 'boolean' : 'string')
    if (key === media) return typeof value === 'string'
    if (field.choices) return typeof value === 'string' && field.choices.includes(value)
    return (
      typeof value === 'boolean' ||
      (typeof value === 'string' && ((markdown && key === 'body') || !/[\r\n]/.test(value)))
    )
  })
}
