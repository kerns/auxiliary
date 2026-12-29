import type { PublicationRequest } from './protocol.js'
import type { Destinations } from './inline-links.js'
import { createHash, randomUUID } from 'node:crypto'
import { realpath, readFile } from 'node:fs/promises'
import { resolve, isAbsolute, sep } from 'node:path'
import { acceptsChanges, checkBodyLayout, pageFields, type PageOptions, type Values } from './fields.js'
import { Refused, type Description } from './describe.js'
import { checkDraftTarget, checkLinkFields, type inspectReferences, referenceImpact, rulesRevision } from './references.js'
import { createSource } from './writer.js'
import { hiddenBlocks } from './article-blocks.js'
import { checkImages, imageRules, mediaKey, optionalFields } from './images.js'
import { decode, digest, fieldProblem, sourceFile, sources, validIdentity } from './source.js'
import { operation } from './log.js'
import { Conflict, pageStore, type PublicLists } from './page.js'

export interface CollectionOptions extends Omit<PageOptions, 'file'> {
  editor?: PageOptions['editor'] & { collection?: never }
  /** All matching files in this directory and its subdirectories belong to the collection. */
  directory: string
  extension: '.md' | '.mdx' | '.json'
  /** Existing string key. Defaults to id. */
  identity?: string
  /** Read-only inputs to the site's route function. Never projected implicitly. */
  routeFields?: readonly string[]
  /** Project-relative seed file outside collections. Enables private creation and duplication in admin. */
  draftTemplate?: string
  /** Offer explicit publication using the collection's declared text state. */
  publication?: { draft: string; trash?: string }
  /** Opt private records into admin. */
  draft?: (record: { id: string; data: Readonly<Values> }) => boolean
  /** Return a page path, 'list' for public data without a page, or null for private content. */
  route: (record: { id: string; file: string; data: Readonly<Values> }) => string | null
}

/** A collection whose fields are described. See DescribedPageOptions. */
export interface DescribedCollectionOptions extends Omit<CollectionOptions, 'fields'> {
  fields: Description
}

export function checkRoute(route: string) {
  if (typeof route !== 'string' || (route !== '/' && !/^\/[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*$/.test(route)))
    throw Error('Use a page path such as / or /journal/story')
}

export async function openCollections(
  root: string, definitions: Record<string, CollectionOptions | DescribedCollectionOptions>,
  references?: Awaited<ReturnType<typeof inspectReferences>>,
) {
  const project = await realpath(root)
  const groups = Object.entries(definitions).map(([name, options]) => {
    const { directory, extension, identity = 'id', routeFields = [] } = options
    if (!/^[a-zA-Z][a-zA-Z0-9_-]*$/.test(name) || !identity || !['.md', '.mdx', '.json'].includes(extension))
      throw Error('Check collection name, identity and extension')
    if (options.editor?.collection !== undefined) throw Error('Use editor.collection on a listing page')
    const keys = [identity, ...routeFields]
    if (
      typeof options.route !== 'function' ||
      !Array.isArray(routeFields) ||
      keys.some((key) => typeof key !== 'string' || !key.trim()) ||
      new Set(keys).size !== keys.length
    )
      throw Error('Provide a route function and distinct metadata keys for ' + name)
    const { keys: listed, rules, readonly, fields } = pageFields(options)
    if (references) checkLinkFields(references, { kind: name }, rules)
    checkBodyLayout(fields, extension === '.md')
    if (fields.some(({ key }) => keys.includes(key)) || (extension !== '.json' && keys.includes('body')))
      throw Error('Use read-only metadata for identity and route fields in ' + name)
    const rule = references?.groups[name]?.published
    const { draft, trash } = options.publication ?? {}
    const stateName = (value: string | undefined): value is string =>
      typeof value === 'string' && !!value.trim() && value === value.trim() && !/[\r\n\0]/.test(value)
    const publication = options.publication !== undefined && rule && typeof rule !== 'string' &&
      stateName(draft) && (trash === undefined || (stateName(trash) && trash !== draft && trash !== rule.equals)) &&
      draft !== rule.equals && options.draft && routeFields.includes(rule.field) && !listed.includes(rule.field)
      ? { ...rule, draft, trash } : undefined
    if (options.publication !== undefined && !publication)
      throw Error('Use a distinct draft state, optional distinct trash state and a declared text publication rule on a private route field for ' + name)
    return { name, options, identity, keys, fields, listed, rules, readonly, publication, dir: resolve(root, directory) }
  })

  type Group = (typeof groups)[number]
  const enabled = groups.filter(group => group.options.draftTemplate !== undefined)
  const creatable = enabled.map(group => group.name)
  const destination = (group: Group, id: string) =>
    sourceFile(root, resolve(group.dir, id + group.options.extension), group.listed, group.rules).path

  async function prepare(group: Group, id: string, path: string, copy?: Buffer) {
    const { options, identity, keys, listed, rules } = group
    const { draftTemplate, extension } = options
    if (!draftTemplate || isAbsolute(draftTemplate) || !draftTemplate.endsWith(extension) || !group.fields.length)
      throw Error('Choose a matching draft template and editable fields for ' + group.name)
    const file = resolve(root, draftTemplate)
    const seed = sourceFile(root, file, keys)
    await seed.checkFile()
    const images = await imageRules(root)
    if (groups.some(g => file.startsWith(g.dir + sep)) ||
        mediaKey(images?.collections, seed.path) || mediaKey(images?.placements, seed.path))
      throw Error('Keep draft templates outside collections and media declarations')
    const template = await readFile(file)
    const defaults = decode(template, extension)
    const original = copy ? decode(copy, extension) : defaults
    const edits = keys.map(key => {
      const field = original.field(key)
      const value = key === identity ? id : defaults.field(key).value
      if (field.locked || typeof value !== typeof field.value) throw Error('Check draft metadata: ' + key)
      return { from: field.from, to: field.to, text: value === field.value ? undefined : field.encode(value) }
    })
    let text = original.text
    for (const edit of edits.sort((a, b) => b.from - a.from))
      if (edit.text !== undefined) text = text.slice(0, edit.from) + edit.text + text.slice(edit.to)
    const content = original.bom + text
    const bytes = Buffer.from(content)
    const meta = decode(bytes, extension)
    const data = Object.freeze(Object.fromEntries(keys.slice(1).map(key => [key, meta.field(key).value])))
    if (meta.field(identity).value !== id || options.route({ id, file: path, data }) !== null ||
        options.draft?.({ id, data }) !== true)
      throw Error('The template must produce a private, editable draft for ' + group.name)
    if (group.publication && data[group.publication.field] !== group.publication.draft)
      throw Error('Check template draft state for ' + group.name)
    await checkDraftTarget(root, path, identity, meta.field)
    const media = mediaKey(images?.collections, path)
    const { field } = decode(bytes, extension, media, optionalFields(images, path), rules)
    for (const key of listed) {
      const problem = fieldProblem(key, field(key), rules?.get(key))
      if (problem) throw Error(problem)
    }
    const values = Object.fromEntries(group.fields.map(({ key }) => [key, field(key).value]))
    if (!acceptsChanges(group.fields, extension === '.md', values, media))
      throw Error('Check draft fields for ' + group.name)
    if (extension === '.md') hiddenBlocks(String(field('body').value))
    await checkImages(root, path, field, images ?? null)
    return content
  }
  for (const group of enabled) {
    const id = randomUUID()
    if (groups.some(other => other !== group && (group.dir === other.dir || group.dir.startsWith(other.dir + sep)) &&
        group.options.extension === other.options.extension))
      throw Error('Overlapping draft directories')
    await prepare(group, id, destination(group, id))
  }

  type Override = { path: string; changes: Values }
  const scan = (next?: Override) =>
    operation(root, 'collections.scan', undefined, () => scanFiles(next), rows => rows.length)
  async function scanFiles(next?: Override) {
    const entries = []
    const owners = new Set<string>()
    const routes = new Map<string, string>()
    for (const group of groups) {
      const { name, options, identity, keys, dir } = group
      const ids = new Map<string, string>()
      for await (const file of sources(root, dir, options.extension)) {
        const source = sourceFile(root, file, keys)
        const path = source.path
        if (owners.has(path)) throw Error('Overlapping collections at ' + path)
        owners.add(path)
        const { data, revision } = await source.read().catch((error) => {
          throw Error(path + ': ' + error.message)
        })
        const id = data[identity]
        if (!validIdentity(id))
          throw Error('Expected a permanent string ' + identity + ' in ' + path)
        if (ids.has(id)) throw new Conflict('Duplicate ' + name + ' ID in ' + ids.get(id) + ' and ' + path)
        ids.set(id, path)
        delete data[identity]
        if (next?.path === path) Object.assign(data, next.changes)
        const destination = options.route({ id, file: path, data: Object.freeze(data) })
        const visible = destination !== null
        const route = destination === 'list' ? null : destination
        if (route !== null) {
          checkRoute(route)
          const other = routes.get(route.toLowerCase())
          if (other) throw new Conflict('Duplicate route in ' + other + ' and ' + path)
          routes.set(route.toLowerCase(), path)
        }
        const draft = (route === null || !!group.publication) && options.draft?.({ id, data }) === true
        const rule = group.publication
        const trashed = !!rule?.trash && data[rule.field] === rule.trash
        if (rule) {
          const state = data[rule.field]
          if ((!trashed && state !== rule.draft && state !== rule.equals) ||
              visible !== (state === rule.equals) || draft !== (state === rule.draft))
            throw Error('Check publication state and route in ' + path)
        } else if (draft && visible) throw Error('A draft cannot be public in ' + path)
        entries.push({ group, path, id, route, visible, revision, draft, trashed })
      }
    }
    return entries
  }

  const initial = await scan()
  const shape = (entries: typeof initial) =>
    JSON.stringify(entries.map(({ group, path, id, route, visible, draft, trashed }) => [group.name, path, id, route, visible, draft, trashed]))
  let expected = shape(initial)
  const paths = initial.map(({ path }) => path)
  async function verify() {
    const current = await scan().catch((error) => {
      if (error instanceof Conflict) throw error
      throw new Conflict('Check collection files and restart Vite')
    })
    if (shape(current) !== expected)
      throw new Conflict('Collection membership or routes changed. Restart Vite')
    return current
  }

  async function read(source: ReturnType<typeof pageStore>) {
    try {
      return await source.read()
    } catch (error) {
      // A moved file can disappear before we reach the membership check.
      await verify()
      throw error
    }
  }

  function publicLinks(rows: typeof initial) {
    const result = Object.fromEntries(groups.map(({ name }) => [name, new Map<string, string>()]))
    for (const { group, id, route } of rows) if (route !== null) result[group.name]?.set(id, route)
    return result
  }
  const links = publicLinks(initial)
  const publicIds = Object.fromEntries(groups.map(({ name }) => [name, new Set<string>()]))
  for (const { group, id, visible } of initial) if (visible) publicIds[group.name]?.add(id)
  function register({ group, path, id, route, visible, draft, trashed }: (typeof initial)[number]) {
    if (!visible && !draft && !trashed) return []
    const source = pageStore(root, resolve(root, path), group.listed, group.rules, group.readonly)
    const check = async (revision: string) => {
      if ((await verify()).find(row => row.path === path)?.revision !== revision) throw new Conflict('File changed: ' + path)
    }
    const store = {
      path: source.path,
      markdown: source.markdown,
      pathId: source.id,
      id: createHash('sha256')
        .update(JSON.stringify([project, group.name, id]))
        .digest('hex'),
      async read() {
        const record = await read(source)
        await check(record.revision)
        return record
      },
      async save(changes: Values, revision: string, guard?: () => Promise<void>) {
        if (trashed) throw new Refused('Restore this entry before editing it')
        await check(revision)
        // The last membership check belongs before replacement. Once written,
        // a subsequent change belongs to the next read.
        return source.save(changes, revision, async () => {
          await guard?.()
          await check(revision)
        })
      },
    }
    return [{ route, visible, kind: group.name, id, trashed, trashable: !!group.publication?.trash, publishable: !!group.publication,
      fields: group.fields, store, source, key: ':' + group.name + ':' + id, draft }]
  }
  const editable = initial.flatMap(register)
  let creating = false
  function previewCreate(name: string) {
    const group = enabled.find(g => g.name === name)
    const id = randomUUID()
    const path = group && destination(group, id)
    return operation(root, 'collections.preview', path, async () => {
      if (!group || !path) throw Error('Choose a collection that allows drafts')
      const content = await prepare(group, id, path)
      if ((await verify()).some(row => row.group === group && row.id === id)) throw new Conflict()
      return { id, file: path, revision: digest(content) }
    })
  }
  async function create(name: string, copy?: { key: string; revision: string },
    review?: { id: string; confirm: (path: string, revision: string) => Promise<void> }) {
    const group = enabled.find(g => g.name === name)
    const id = review === undefined ? randomUUID() : review.id
    const valid = typeof id === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(id)
    const path = valid && group ? destination(group, id) : undefined
    return operation(root, 'collections.create', path, async () => {
      if (!valid) throw Error('Use the entry ID from the preview')
      if (!group || !path) throw Error('Choose a collection that allows drafts')
      if (creating) throw new Conflict('Another draft is being created. Try again')
      creating = true
      try {
        let bytes: Buffer | undefined
        const original = copy && editable.find(e => e.key === copy.key)
        if (copy) {
          if (original?.trashed) throw new Refused('Restore this entry before duplicating it')
          if (!original || !copy.key.startsWith(':' + name + ':')) throw new Conflict()
          const file = resolve(root, original.store.path)
          await sourceFile(root, file, []).checkFile()
          bytes = await readFile(file)
          if (digest(bytes) !== copy.revision) throw new Conflict()
        }
        const content = await prepare(group, id, path, bytes)
        const before = await verify()
        if (before.some(row => row.group === group && row.id === id) ||
            (copy && before.find(row => row.path === original?.store.path)?.revision !== copy.revision))
          throw new Conflict()
        await review?.confirm(path, digest(content))
        await createSource(root, path, content, 'collections.create')
        // No other membership change can ride along with this one.
        const current = await scan().catch(() => undefined)
        const added = current?.find(row => row.path === path)
        if (!current || !added || added.id !== id || added.group !== group || !added.draft ||
            added.revision !== digest(content) || shape(current.filter(row => row !== added)) !== expected)
          throw new Conflict('Draft written. Check collection files and restart Vite')
        const [entry] = register(added)
        if (!entry) throw new Conflict()
        expected = shape(current)
        paths.push(path)
        editable.push(entry)
        return { ...entry, written: added.revision }
      } finally {
        creating = false
      }
    })
  }

  const pages = editable.flatMap((entry) => (entry.route === null ? [] : [{ ...entry, route: entry.route }]))

  const published = editable.filter(entry => entry.visible)
  // Both visitor modules use the same field projection and revision check.
  async function projectRows<T extends (typeof editable)[number]>(
    rows: T[], dev: boolean, destinations?: Destinations, lists?: PublicLists,
  ) {
    const records = await Promise.all(rows.map(({ source }) => source.project(dev, destinations, lists)))
    const revisions = new Map((await verify()).map(row => [row.path, row.revision]))
    return rows.map((row, i) => {
      const record = records[i]
      if (!record || revisions.get(row.source.path) !== record.revision)
        throw new Conflict('Collection changed while loading')
      return [row, record.data] as const
    })
  }
  async function projectPages(dev = false, destinations?: Destinations, lists?: PublicLists) {
    return (await projectRows(pages, dev, destinations, lists)).map(([row, data]) => [row.route, data] as const)
  }
  async function projectEntries(dev = false, destinations?: Destinations, lists?: PublicLists) {
    const result = Object.fromEntries(groups.map(({ name }) => [name, new Map<string, Record<string, unknown>>()]))
    for (const [{ kind, id }, data] of await projectRows(published, dev, destinations, lists))
      result[kind]?.set(id, data)
    return result
  }

  // A build stops on a described file that lacks a required value, whether or not the site imports the data.
  const checkDescribed = (destinations?: Destinations) =>
    Promise.all(published.filter(({ source }) => source.described || (destinations && source.markdown))
      .map(({ source }) => source.project(false, destinations)))

  async function publication(
    key: string, request: PublicationRequest,
    validate: (routes: typeof links) => Destinations | undefined,
  ) {
    const entry = editable.find(item => item.key === key)
    const path = entry?.store.path
    const { intent, revision, confirm } = request
    const action = intent === 'trash' ? 'collections.trash' : intent === 'restore' ? 'collections.restore' : 'collections.publish'
    return operation(root, confirm ? action : 'collections.preview', path, async () => {
      if (!entry || !path || !entry.publishable || !references) throw new Refused('Choose a publishable entry')
      const current = await verify()
      const row = current.find(item => item.path === path)
      const rule = row?.group.publication
      const publish = intent === 'publish'
      if (!row || !rule || row.revision !== revision ||
          (intent === 'restore' ? !row.trashed :
            intent === 'trash' ? !(row.draft || row.visible) :
            intent === 'unpublish' ? !row.visible : !row.draft))
        throw new Conflict('Entry changed. Check its publication status again')
      const { id, group } = row
      const value = publish ? rule.equals : intent === 'trash' ? rule.trash : rule.draft
      if (!value) throw new Refused('Trash is unavailable for this collection')
      const changes = { [rule.field]: value }
      const state = pageStore(root, resolve(root, path), { publication: rule.field })
      const check = async () => {
        if (await rulesRevision(root) !== references.rulesRevision) throw new Conflict('Rules changed. Restart Vite')
        const proposed = await scan({ path, changes })
        const next = proposed.find(item => item.path === path)
        if (!next || next.revision !== revision || next.group !== group || next.id !== id ||
            shape(proposed.map(item => item === next ? row : item)) !== expected ||
            next.visible !== publish) throw new Conflict('Collection changed. Check the entry again')
        const destinations = validate(publicLinks(proposed))
        if (publish) {
          const checked = await entry.source.check()
          const projected = await entry.source.project(false, destinations)
          if (checked.revision !== revision || projected.revision !== revision) throw new Conflict()
        }
        const report = await referenceImpact(root, group.name, id)
        const target = report.targets[0]
        if (report.targets.length !== 1 || !target || target.file !== path || target.revision !== revision ||
            target.eligible !== row.visible || await rulesRevision(root) !== references.rulesRevision)
          throw new Conflict('Entry changed. Check uses again')
        const route = next.route ?? row.route
        return { report, route, membership: shape(proposed) }
      }
      const { report, route, membership } = await check()
      if (!report.complete || (!publish && report.uses.length)) {
        if (confirm) throw new Conflict('Check uses again')
        return { report, route, token: null }
      }
      const pins = await state.preview(changes, revision)
      if (pins.referenceRevision !== report.revision) throw new Conflict('References changed. Check uses again')
      const token = digest(JSON.stringify([key, path, intent, route, revision, pins.nextRevision,
        report.impactRevision, membership]))
      if (!confirm) return { report, route, token }
      if (token !== confirm) throw new Conflict('Files changed. Check uses again')
      const written = await state.save(changes, revision, async () => {
        const fresh = await check()
        if (fresh.membership !== membership || fresh.report.impactRevision !== report.impactRevision)
          throw new Conflict('Files changed. Check uses again')
      }, pins)
      return { report, route, token, written, membership, path, publicChange: publish || row.visible }
    })
  }
  return { pages, editable, links, publicIds, paths, creatable, previewCreate, create, verify, projectPages, projectEntries, checkDescribed,
    live: groups.some(g => g.publication), publication, membership: () => expected }
}
