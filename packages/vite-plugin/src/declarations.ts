import { object, parseJson } from './json.js'
import { readFile } from 'node:fs/promises'
import { extname, relative, resolve, sep } from 'node:path'
import { pageFields, type PageFields } from './fields.js'
import { mediaKey } from './images.js'
import { Conflict, digest, projectFile } from './source.js'
import { operation } from './log.js'
import { createSource, declarationFile as destination, writeRevision } from './writer.js'

type File = PageFields & { file: string }
type Group = PageFields & { directory: string; extension: string }
type Site = (File & { pages?: never }) | {
  pages: Record<string, File>
  records?: Record<string, File>
  collections?: Record<string, Group>
}

const quote = (key: string) => JSON.stringify(key)
const row = (fields: Map<string, string>) =>
  '{ ' + [...fields].map(([key, type]) => quote(key) + ': ' + type).join('; ') + ' }'

// Use the same descriptions as projection. Never enumerate entries or infer
// choices, field types or identifiers from saved values.
export function shape(site: Site, root: string, media: Record<string, string> | undefined) {
  function describe(source: File | Group) {
    const { keys, rules } = pageFields(source)
    const group = 'directory' in source
    const path = relative(root, resolve(root, group ? source.directory : source.file)).split(sep).join('/')
    const ext = group ? source.extension : extname(path).toLowerCase()
    const registered = group
      ? Object.keys(media ?? {}).some(file => file.startsWith(path + '/') && file.toLowerCase().endsWith('.md')) ||
        mediaKey(media, path + '/entry.md') === 'body'
      : mediaKey(media, path) === 'body'
    const partial = new Set(Object.entries(media ?? {})
      .filter(([file]) => group && file.startsWith(path + '/') && file.endsWith('.json'))
      .map(([, field]) => field))
    function type(key: string) {
      if (key === 'body' && ext === '.md') return registered ? 'AuxiliaryContent.Article' : 'string'
      if (ext === '.json') {
        if (partial.has(key)) return 'unknown'
        if (!group && mediaKey(media, path) === key) return 'AuxiliaryContent.Placement[]'
      }
      const rule = rules?.get(key)
      if (!rule) return 'unknown'
      if (rule.kind === 'switch') return 'boolean'
      if (rule.kind !== 'list') return 'string'
      if (!rule.of) return 'string[]'
      return '{ ' + Object.entries(rule.of).map(([field, sub]) =>
        quote(field) + '?: ' + (sub.kind === 'switch' ? 'boolean' : 'string')).join('; ') + ' }[]'
    }
    return { path, ext, fields: new Map(keys.map(key => [key, type(key)])) }
  }
  function rows(sources: Record<string, File | Group>) {
    return new Map(Object.entries(sources).map(([name, source]) => [name, describe(source)]))
  }
  const multi = site.pages !== undefined
  return {
    multi, pages: rows(multi ? site.pages : { '/': site }),
    records: rows(multi ? site.records ?? {} : {}),
    entries: rows(multi ? site.collections ?? {} : {}),
  }
}

// A real ShallowRef lets Vue unwrap page values in templates. Only reference
// Vue types in hosts that declare Vue, regardless of workspace hoisting.
async function hasVue(root: string) {
  try {
    const manifest = parseJson(await readFile(resolve(root, 'package.json'), 'utf8'))
    return object(manifest) && ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies'].some(key => {
      const deps = manifest[key]
      return object(deps) && typeof deps.vue === 'string'
    })
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return false
    throw error
  }
}

export type Shape = ReturnType<typeof shape>

export async function declarations(root: string, build: Shape, dev: Shape) {
  if (build.multi !== dev.multi) throw Error('Use the same page setup for development and production')
  for (const section of ['pages', 'records', 'entries'] as const) {
    for (const [name, source] of build[section]) {
      const current = dev[section].get(name)
      const error = 'Development and production disagree on ' + section + ' ' + name
      if (!current || source.path !== current.path || source.ext !== current.ext) throw Error(error)
      for (const [key, type] of source.fields)
        if (!current.fields.has(key) || (type !== 'unknown' && current.fields.get(key) !== type))
          throw Error(error + ' field ' + key)
    }
  }

  const fixed = (group: Shape['pages']) => row(new Map([...group].map(([key, source]) => [key, row(source.fields)])))
  const maps = (links: boolean) => row(new Map([...build.entries].map(([key, source]) =>
    [key, 'ReadonlyMap<string, ' + (links ? 'string' : row(source.fields)) + '>'])))
  const dynamic = build.entries.size
    ? ' & Record<string, Fixed[keyof Fixed] | Entry | undefined>' : ''
  const data = (id: string, type: string) =>
    `declare module 'virtual:aux/${id}' { const data: AuxiliaryContent.${type}; export default data }\n`
  return `declare namespace AuxiliaryContent {
  type Placement = {
    key: string; ref: string; view?: string; destination?: string; caption?: string; alt?: string; decorative?: boolean
    frame?: { crop?: readonly [number, number, number, number]; focal?: readonly [number, number] }
  }
  type Article = string | ({ markdown: string } | { media: Placement[] })[]
  type Fixed = ${fixed(build.pages)}
  type Records = ${fixed(build.records)}
  type Entries = ${maps(false)}
  type Links = ${maps(true)}
  type Entry = keyof Entries extends never ? never : Entries[keyof Entries] extends ReadonlyMap<string, infer E> ? E : never
  type Pages = Fixed${dynamic}
}
` + (build.multi ? data('pages', 'Pages') + data('records', 'Records') : data('page', "Fixed['/']")) +
    (build.entries.size ? data('entries', 'Entries') + data('links', 'Links') : '') +
    (await hasVue(root) ? `declare module 'virtual:aux/vue' {
  export const routes: string[]
  export function usePage<K extends keyof AuxiliaryContent.Pages>(path: K): Readonly<import('vue').ShallowRef<AuxiliaryContent.Pages[K]>>
}
` : '') +
    `declare module 'virtual:aux/editor' {
  export function mountEditor(subscribe?: (accept: (href: string) => void, canLeave: (href: string) => boolean) => () => void): () => void
}
declare module 'virtual:aux/react' {
  export const routes: string[]
  export function ContentProvider<T>(props: { path: string; record?: keyof AuxiliaryContent.Records | undefined; children: T }): T
  export function useContent(): {
    pages: AuxiliaryContent.Pages; saved: AuxiliaryContent.Pages
    records: AuxiliaryContent.Records; links: AuxiliaryContent.Links
  }
  export function usePage<K extends keyof AuxiliaryContent.Pages>(path: K): AuxiliaryContent.Pages[K]
  export function useRecord<K extends keyof AuxiliaryContent.Records>(key: K): AuxiliaryContent.Records[K]
}
declare module 'virtual:aux/svelte' {
  export const routes: string[]
  export function page<K extends keyof AuxiliaryContent.Pages>(path: K): {
    subscribe(run: (value: AuxiliaryContent.Pages[K]) => void): () => void
  }
}
declare module 'virtual:aux/solid' {
  export const routes: string[]
  export function page<K extends keyof AuxiliaryContent.Pages>(path: K): () => AuxiliaryContent.Pages[K]
}
`
}

export { destination as declarationFile }
const generated = (body: string) => '// Generated by Auxiliary ' + digest(body) + '\n' + body

async function existing(root: string) {
  const file = resolve(root, destination)
  try {
    await projectFile(root, file).checkFile()
    return await readFile(file)
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return undefined
    throw error
  }
}

// A config may depend on the process environment. Check the actual production
// projection before emitting code even if the earlier type check succeeded.
export async function verifyDeclarations(root: string, build: Shape) {
  const original = await existing(root)
  if (original && !original.equals(Buffer.from(generated(await declarations(root, build, build)))))
    throw Error('Production fields differ from ' + destination + '. Check local edits or plugin updates, rerun the site check and use Vite command or mode for field selection.')
}

export async function writeDeclarations(root: string, prepare: () => Promise<string>) {
  return operation(root, 'types.generate', destination, async () => {
    const file = resolve(root, destination)
    const content = generated(await prepare())
    const original = await existing(root)
    if (!original) {
      try {
        await createSource(root, destination, content, 'types.generate')
        return true
      } catch (error) {
        // A parallel check may have installed the same declaration first.
        if (error instanceof Conflict && (await existing(root))?.equals(Buffer.from(content))) return false
        throw error
      }
    }
    if (original.equals(Buffer.from(content))) return false
    const text = original.toString('utf8')
    if (!original.equals(Buffer.from(generated(text.slice(text.indexOf('\n') + 1)))))
      throw Error('Move your edits out of ' + destination + ' before regenerating. Check formatting and line endings.')
    await writeRevision(root, file, digest(original), async () => ({ content }))
    return true
  }, undefined, changed => changed ? 'ok' : 'unchanged')
}
