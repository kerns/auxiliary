import { draftDeclaration, existing } from './project-paths.js'
import { readFile, readdir } from 'node:fs/promises'
import { isAbsolute, resolve } from 'node:path'
import { root as openRoot } from '@openclaw/fs-safe/root'
import { openCollections, type CollectionOptions } from './collections.js'
import { array, object, parseJson, text } from './json.js'
import { operation } from './log.js'
import { Conflict, decode, digest, sourceFile } from './source.js'
import { createSource } from './writer.js'
import { imageFile } from './images.js'
import { rulesFile } from './references.js'

type Setup = { kind: 'page' | 'collection'; name: string }
const template = (name: string) => 'auxiliary/templates/' + name + '.md'

function checkName(name: string) {
  if (!text(name) || !/^[a-zA-Z][a-zA-Z0-9_-]*$/.test(name) ||
      /^(pages|constructor|prototype|con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(name))
    throw Error('Use a name starting with a letter, followed by letters, digits, underscores or hyphens. pages is reserved')
}

// This contract applies only to opted-in Markdown collections. The site's route
// function never sees drafts. The CLI has no route function or renderer.
export function draftCollection(name: string, value: unknown, route?: CollectionOptions['route']) {
  checkName(name)
  if (!object(value) || Object.keys(value).some(k => !['directory', 'draftTemplate', 'fields', 'draft'].includes(k)) ||
      value.directory !== 'content/' + name || !text(value.draftTemplate) ||
      !(value.draftTemplate === template(name) || /^content\/[a-zA-Z0-9_-]+\.md$/.test(value.draftTemplate)) ||
      value.draft !== 'draft' || !array(value.fields) || !value.fields.length ||
      !value.fields.every(text) || new Set(value.fields).size !== value.fields.length)
    throw Error('Check the Markdown draft declaration in ' + draftDeclaration(name))
  const { directory, draftTemplate, fields } = value
  return {
    directory, draftTemplate, fields, editor: { fields }, extension: '.md', routeFields: ['state'],
    draft: ({ data }) => data.state === 'draft',
    route: record => record.data.state === 'draft' ? null : route?.(record) ?? null,
  } satisfies CollectionOptions
}

function starter({ kind, name }: Setup) {
  checkName(name)
  const json = (value: unknown) => JSON.stringify(value, null, 2) + '\n'
  if (kind === 'page') {
    const file = 'content/pages/' + name + '.json'
    return {
      sources: [{ file, content: json({ title: name, intro: '' }) }],
      binding: JSON.stringify('/' + name) + ': ' + JSON.stringify({
        file, fields: ['title', 'intro'], editor: { fields: ['title', 'intro'] },
      }),
      next: 'Add the binding to pages for the site route. Render the fields in your page.',
    }
  }
  if (kind !== 'collection') throw Error('Choose a page or collection')
  const directory = 'content/' + name
  const draftTemplate = template(name)
  const file = draftDeclaration(name)
  return {
    directory,
    sources: [
      { file: directory + '/.gitkeep', content: '' },
      { file: draftTemplate, content: '---\nid: template\nstate: draft\ntitle: Untitled\n---\n' },
      { file, content: json({ directory, draftTemplate, fields: ['title', 'body'], draft: 'draft' }) },
    ],
    binding: JSON.stringify(name) + ': draftCollection(' + JSON.stringify(name) + ', definition)',
    next: "Import { draftCollection } from 'vite-plugin-auxiliary/files' and definition from './" + file +
      "' with { type: 'json' }. Add the binding to collections alongside pages and enable admin. Start with private drafts. If unclear, ask which entries should open their own page. For a public list without pages, pass ({ data }) => data.state === 'published' ? 'list' : null as the third argument. Read virtual:aux/entries.",
  }
}

// Fixed probes only. Never import config, follow links or inventory private content.
export function inspectSetup(root: string) {
  return operation(root, 'setup.inspect', undefined, async () => {
    if (!isAbsolute(root)) throw Error('Use an absolute project root')
    const found: string[] = []
    const absent: string[] = []
    const unknown: string[] = []
    const mentions: string[] = []
    const project = await openRoot(root, { symlinks: 'reject', hardlinks: 'reject', maxBytes: 256 * 1024 })
    const configs = ['js', 'mjs', 'ts', 'cjs', 'mts', 'cts'].map(ext => 'vite.config.' + ext)
    const dirs = ['src', 'content', 'content/pages', 'auxiliary/collections', 'auxiliary/templates']
    for (const file of ['package.json', ...configs, 'index.html', rulesFile, imageFile, ...dirs]) {
      try {
        if (!(await existing(root, file, dirs.includes(file)))) {
          absent.push(file)
          continue
        }
        if (file === 'package.json' || configs.includes(file)) {
          const { buffer } = await project.read(file)
          const source = new TextDecoder('utf-8', { fatal: true }).decode(buffer)
          if (file === 'package.json' && !object(parseJson(source))) {
            unknown.push(file)
            continue
          }
          if (source.includes('vite-plugin-auxiliary')) mentions.push(file)
        }
        found.push(file)
      } catch {
        unknown.push(file)
      }
    }
    return { coverage: 'partial' as const, found, absent, unknown, mentions }
  }, undefined, report => report.unknown.length ? 'rejected' : 'ok')
}

export function previewSetup(root: string, request: Setup) {
  return operation(root, 'scaffold.preview', undefined, async () => {
    if (!isAbsolute(root)) throw Error('Use an absolute project root')
    const { sources, binding, next, directory } = starter(request)
    const files = []
    for (const source of sources) {
      const path = resolve(root, source.file)
      const create = !(await existing(root, source.file))
      if (!create && !(await readFile(path)).equals(Buffer.from(source.content)))
        throw new Conflict('Keep the existing ' + source.file + '. Choose another name or integrate it manually')
      files.push({ ...source, create })
    }
    if (directory && files.some(f => f.create) && await existing(root, directory, true) &&
        (await readdir(resolve(root, directory))).some(name => name !== '.gitkeep'))
      throw new Conflict('Collection directory already in use: ' + directory)
    return { files, binding, next, nextRevision: digest(JSON.stringify(files)) }
  })
}

export async function applySetup(root: string, request: Setup, nextRevision: string) {
  const plan = await previewSetup(root, request)
  const created: string[] = []
  const pending = plan.files.filter(source => source.create)
  const stale = plan.nextRevision !== nextRevision
  if (stale || !pending.length) {
    await operation(root, 'scaffold.create', undefined, async () => {
      if (stale) throw new Conflict('Setup changed. Preview again')
    }, undefined, () => 'unchanged')
  }
  for (const { file, content } of pending) {
    await operation(root, 'scaffold.create', file, async () => {
      try {
        await createSource(root, file, content, 'scaffold.create')
        created.push(file)
      } catch (error) {
        const check = 'Check ' + [...created, file].join(', ') + ' before trying again'
        if (error instanceof Conflict)
          throw new Conflict('File already exists. ' + check + '. Preview again to resume')
        throw Error('Could not confirm setup. ' + check, { cause: error })
      }
    })
  }
  return { created, binding: plan.binding, next: plan.next }
}

async function declared(root: string, name: string) {
  checkName(name)
  const file = draftDeclaration(name)
  const path = resolve(root, file)
  if (!isAbsolute(root)) throw Error('Use an absolute project root')
  if (!(await existing(root, file))) throw Error('No draft declaration at ' + file + '. Check the collection name or use aux help add collection')
  await sourceFile(root, path, []).checkFile()
  return decode(await readFile(path), '.json')
}

type EntryReview = { id: string; nextRevision: string }
type EntryResult = { file: string; next: string }
type EntryPreview = EntryResult & EntryReview
type CreatedEntry = EntryResult & { id: string; revision: string }

/** Preview a private draft. Pass that preview back unchanged to create the file. */
export function addEntry(root: string, name: string): Promise<EntryPreview>
export function addEntry(root: string, name: string, review: EntryReview): Promise<CreatedEntry>
export async function addEntry(root: string, name: string, review?: EntryReview): Promise<EntryPreview | CreatedEntry> {
  const { site, declarationRevision } = await operation(root, 'collections.scan', undefined, async () => {
    const config = await declared(root, name)
    const group = draftCollection(name, parseJson(config.text))
    return { site: await openCollections(root, { [name]: group }), declarationRevision: config.revision }
  })
  const pin = (file: string, revision: string) => digest(JSON.stringify([declarationRevision, file, revision]))
  const next = 'Check the site binding. Restart a running Vite server to refresh entry membership. This draft needs no URL. Keep its ID if you add a page later.'
  if (review === undefined) {
    const { id, file, revision } = await site.previewCreate(name)
    return { id, file, nextRevision: pin(file, revision), next }
  }
  const { id, nextRevision } = review
  const entry = await site.create(name, undefined, {
    id,
    async confirm(file, revision) {
      if (nextRevision !== pin(file, revision) || (await declared(root, name)).revision !== declarationRevision)
        throw new Conflict('Draft inputs changed. Preview again')
    },
  })
  return { id, file: entry.store.path, revision: entry.written, next }
}
