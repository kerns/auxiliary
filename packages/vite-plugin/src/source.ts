export { Conflict } from './errors.js'
import { structured, type PanelOptions } from './structured.js'
import { folderKey, readFolders } from './folders.js'
import { parseJson } from './json.js'
import { placements, rejectDuplicates } from './placements.js'
import type { ResolvedField, Value } from './fields.js'
import { createHash } from 'node:crypto'
import { lstat, readFile, realpath, readdir } from 'node:fs/promises'
import { extname, isAbsolute, join, relative, sep } from 'node:path'
import { parseTree, type ParseError } from 'jsonc-parser'
import { markdownFields, type Target } from './markdown.js'
import { emptyValue, lacking, listRows, listValue, Refused, unfit, type Described, type Rules } from './describe.js'

export const digest = (value: string | Buffer) => createHash('sha256').update(value).digest('hex')

export const validIdentity = (s: unknown): s is string =>
  typeof s === 'string' && !!s && s.trim() === s && !/[\r\n\0]/.test(s)

/** Why a build can't publish this field: the file holds the wrong kind of value, or none where one is required. */
export const fieldProblem = (key: string, target: Target, rule: Described | undefined) =>
  target.problem ?? (rule && lacking(key, rule, target.value))

const directJson = 'Edit this value directly in the file'

function jsonFields(text: string, media?: string, optional?: ReadonlySet<string>, rules?: Rules) {
  // Native parse errors can quote private values in CLI output.
  const errors: ParseError[] = []
  const tree = parseTree(text, errors, { disallowComments: true, allowTrailingComma: false })
  if (errors[0]) throw Error('Invalid JSON at offset ' + errors[0].offset)
  if (tree?.type !== 'object') throw Error('Expected a JSON object')
  try {
    parseJson(text)
  } catch {
    throw Error('Invalid JSON')
  }
  rejectDuplicates(tree)
  const fields = new Map(
    (tree.children ?? []).map(({ children }) => {
      const key: unknown = children?.[0]?.value
      const node = children?.[1]
      if (typeof key !== 'string' || !node) throw Error('Invalid JSON field')
      return [key, node] as const
    }),
  )
  const field = (key: string): Target => {
    const node = fields.get(key)
    if (key === folderKey && optional?.has(key)) {
      for (const [name, old] of fields) {
        if (name.endsWith('Folder') && optional.has(name.slice(0, -6) + 'Title') && old.value !== '')
          throw Error('Move existing Folder labels to mediaFolders before organizing media')
      }
      const from = node?.offset ?? tree.offset + 1
      const to = from + (node?.length ?? 0)
      const value = text.slice(from, to)
      readFolders(value)
      return {
        ...(node ? {} : { missing: true as const }),
        value,
        from,
        to,
        encode(next: Value) {
          if (typeof next !== 'string') throw Error('Expected mediaFolders')
          readFolders(next)
          return next
        },
      }
    }
    if (!node && optional?.has(key))
      return {
        value: '',
        missing: true,
        from: tree.offset + 1,
        to: tree.offset + 1,
        encode: (value: Value) => JSON.stringify(value),
      }
    if (key === media) {
      if (node?.type !== 'array') throw Error('Expected a media array for ' + key)
      const from = node.offset,
        to = from + node.length
      return {
        value: text.slice(from, to),
        from,
        to,
        encode(value: Value) {
          if (typeof value !== 'string') throw Error('Expected media')
          placements(text.slice(from, to))
          placements(value)
          if (value !== value.trim()) throw Error('Remove whitespace around the media array')
          return value
        },
      }
    }
    const rule = rules?.get(key)
    if (rule && node) {
      // A described field that holds another kind of value is shown and left alone, like one in YAML.
      const refuse = { from: 0, to: 0, encode: () => { throw new Refused(directJson) } }
      if (rule.kind === 'list' && rule.from) {
        const from = node.offset
        const to = from + node.length
        const rows = listRows(text.slice(from, to), rule)
        if (!rows) return {
          ...refuse, value: '[]', locked: directJson, problem: 'Expected an array of IDs for "' + key + '"',
        }
        return {
          from, to, value: listValue(rows),
          encode(value: Value) {
            const next = listRows(value, rule)
            if (!next) throw new Refused('Expected an array of IDs')
            return listValue(next)
          },
        }
      }
      const stored: unknown = node.value
      const why = typeof stored === 'string' ? unfit(rule, stored) : undefined
      if (rule.kind === 'switch' ? typeof stored !== 'boolean' : typeof stored !== 'string')
        return {
          ...refuse,
          value: emptyValue(rule),
          locked: directJson,
          problem: 'Expected ' + (rule.kind === 'switch' ? 'true or false' : 'text') + ' for "' + key + '"',
        }
      if (typeof stored === 'string' && why) return { ...refuse, value: stored, locked: why }
    }
    if (node?.type === 'array')
      throw Error(
        'Unsupported array "' + key + '". For media, check the file path and field in auxiliary.images.json',
      )
    if (node?.type !== 'string' && node?.type !== 'boolean')
      throw Error('Expected text or boolean field "' + key + '"')
    const value: unknown = node.value
    if (typeof value !== 'string' && typeof value !== 'boolean') throw Error('Invalid field value')
    return {
      value,
      from: node.offset,
      to: node.offset + node.length,
      encode: (value: Value) => JSON.stringify(value),
    }
  }
  const entries = (): [string, unknown][] =>
    [...fields]
      .map<[string, unknown]>(([key, node]) => [
        key,
        key === folderKey && optional?.has(key) ? field(key).value : node.value,
      ])
      .concat(
        [...(optional ?? [])].filter((key) => !fields.has(key)).map<[string, unknown]>((key) => [key, '']),
      )
  return { field, entries, tree }
}

function lineEnding(text: string, fallback: '\n' | '\r\n' = '\n'): '\n' | '\r\n' {
  const match = text.match(/\r?\n/)
  return match ? (match[0] === '\r\n' ? '\r\n' : '\n') : fallback
}

export function decode(
  bytes: Buffer,
  format: string,
  media?: string,
  optional?: ReadonlySet<string>,
  rules?: Rules,
  project?: PanelOptions['project'],
) {
  const raw = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
  const bom = raw.startsWith('\uFEFF') ? '\uFEFF' : ''
  const text = raw.slice(bom.length)
  // Give file-only readers and writers the same sparse YAML scalars as the editor.
  if (format !== '.json' && optional?.size) {
    const fields = new Map(rules)
    for (const key of optional) if (!fields.has(key)) fields.set(key, { kind: 'text' })
    rules = fields
  }
  const source =
    format === '.json'
      ? { ...jsonFields(text, media, optional, rules), others: undefined, hasFrontMatter: undefined }
      : { ...markdownFields(text, rules), tree: undefined }
  return {
    field(key: string) {
      if (project) {
        if (key !== 'document' || !source.tree) throw Error('Expected a structured JSON record')
        const target: Target = structured(text, source.tree, project)
        return target
      }
      const target = source.field(key)
      if (optional?.has(key) && target.problem) throw Error(target.problem)
      return target
    },
    entries() {
      const entries = source.entries()
      if (format !== '.json' && optional)
        for (const key of optional) if (!entries.some(([name]) => name === key)) entries.push([key, ''])
      return entries
    },
    tree: source.tree,
    others: source.others,
    hasFrontMatter: source.hasFrontMatter,
    text,
    bom,
    revision: digest(bytes),
    newline: lineEnding(text),
  }
}

export async function checkContextFiles(root: string, fields: readonly ResolvedField[]) {
  const files = new Set(fields.flatMap(field => field.group?.contextFiles ?? []))
  if (!files.size) return
  const base = await realpath(root)
  for (const file of files) {
    const path = join(base, file)
    if (await realpath(path).catch(() => undefined) !== path || !(await lstat(path)).isFile())
      throw Error('Choose an existing context file inside the project: ' + file)
  }
}

export function projectFile(root: string, file: string) {
  const path = relative(root, file)
  if (!path || isAbsolute(path) || path.split(sep).includes('..')) throw Error('Page outside project root')

  async function checkFile() {
    const info = await lstat(file)
    if (!info.isFile() || info.nlink !== 1 || (await realpath(file)) !== join(await realpath(root), path))
      throw Error('Use an unlinked file inside the project')
  }

  return { path: path.split(sep).join('/'), checkFile }
}

export function sourceFile(root: string, file: string, fields: readonly string[], rules?: Rules, project?: PanelOptions['project']) {
  const format = extname(file).toLowerCase()
  if (!['.json', '.md', '.mdx'].includes(format)) throw Error('Choose a .json, .md or .mdx page')
  // An MDX body can contain executable code. Leave it entirely to its host.
  if (format === '.mdx' && fields.includes('body')) throw Error('Only front matter is available in MDX')
  // Only reference arrays have a JSON list writer. Never flatten arbitrary rows.
  if (format === '.json' && [...(rules?.values() ?? [])].some((rule) => rule.kind === 'list' && !rule.from))
    throw Error('Describe lists in Markdown front matter. JSON files don’t take them yet')
  // Only a Markdown file has a Markdown body. In JSON, body is a key like any other.
  if (rules && fields.includes('body') && (format === '.json') !== rules.has('body'))
    throw Error(
      format === '.json'
        ? 'Field "body": markdown describes the body of a Markdown file. Describe it as text here'
        : 'Field "body": describe the body as markdown',
    )
  const { path, checkFile } = projectFile(root, file)

  async function read(media?: string, optional?: ReadonlySet<string>) {
    await checkFile()
    const source = decode(await readFile(file), format, media, optional, rules, project)
    const values: [string, Value][] = []
    const locked: Record<string, string> = {}
    const problems: string[] = []
    for (const key of fields) {
      const target = source.field(key)
      values.push([key, target.value])
      if (target.locked) locked[key] = target.locked
      const problem = fieldProblem(key, target, rules?.get(key))
      if (problem) problems.push(problem)
    }
    // From entries, so a field named __proto__ is a key of its own.
    const data: Record<string, Value> = Object.fromEntries(values)
    const newline: '\n' | '\r\n' | undefined =
      format === '.md' && typeof data.body === 'string' ? lineEnding(data.body, source.newline) : undefined
    return { data, revision: source.revision, newline, locked, problems }
  }

  return { format, path, checkFile, read }
}

// Never follow directory links. File reads also check the full path and hard-link count.
export async function* sources(root: string, dir: string, extension: string): AsyncGenerator<string> {
  const path = relative(root, dir)
  if (
    !path ||
    isAbsolute(path) ||
    path.split(sep).includes('..') ||
    (await realpath(dir)) !== join(await realpath(root), path)
  )
    throw Error('Choose an unlinked collection directory inside the project')
  for (const entry of (await readdir(dir, { withFileTypes: true })).sort((a, b) =>
    a.name < b.name ? -1 : a.name === b.name ? 0 : 1,
  )) {
    const file = join(dir, entry.name)
    if (entry.isSymbolicLink()) throw Error('Link in collection: ' + relative(root, file))
    if (entry.isDirectory()) yield* sources(root, file, extension)
    else if (extname(file).toLowerCase() === extension) yield file
  }
}
