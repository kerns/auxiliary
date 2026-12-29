import { operationFailure } from './errors.js'
import { fallbackName } from './page-name.js'
import { placements } from './placements.js'
import { checkReferences, reserved, resolveReference, checkLinkField, checkLinks, linkIdentity, type Destinations } from './inline-links.js'
import type { openCollections } from './collections.js'
import { folderKey, readFolders } from './folders.js'
import { openCatalog } from './catalog.js'
import { photoLimit } from './photo.js'
import type { Sharp } from './media.js'
import { parseJson } from './json.js'
import { mediaFiles, mediaKey, mediaUses, imageRules, originals, imageKeys, type ImageCache } from './images.js'
import { mediaSourceFields, trashKeys, type ImageView } from './image-fields.js'
import { acceptsChanges, fieldValue, type ResolvedField } from './fields.js'
import { isLinkField, pickedAs, Refused, type Described } from './describe.js'
import { missingOrder, openPicks, readPicks, unpickable, usesOrder, type PickSources } from './picks.js'

const pickedFrom = (described: Described | undefined) =>
  described && (described.kind === 'text' || described.kind === 'list') ? described.from : undefined
import { readFile, readdir } from 'node:fs/promises'
import { isAbsolute, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { ViteDevServer } from 'vite'
import { Conflict, type pageStore } from './page.js'

import { rulesRevision, referenceImpact, type inspectReferences } from './references.js'
import { isMessage, type Impact, type AdminRow, type LocatedPage, type RecordState } from './protocol.js'
import { operation, record, withCaller } from './log.js'

const base = '/__auxiliary/ui/'
const loopback = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1'])
export type EditorPage = {
  collection?: string
  panel?: import('./structured.js').PanelOptions
  store: Pick<ReturnType<typeof pageStore>, 'path' | 'id' | 'markdown' | 'read' | 'save'> & {
    pathId?: string
  }
  label?: string | undefined
  /** The admin submenu that holds this record. */
  menu?: string
  target?: string
  publishable?: boolean
  trashable?: boolean
  trashed?: boolean
  draft?: boolean
  source?: ReturnType<typeof pageStore>
  fields: readonly ResolvedField[]
}

export type EditorView = {
  pages: Map<string | undefined, EditorPage>
  trash: Map<string, EditorPage>
  targets: Map<string, EditorPage>
  routes: Map<EditorPage, string>
  entries: Awaited<ReturnType<typeof openCollections>> | undefined
  references: Awaited<ReturnType<typeof inspectReferences>> | undefined
  destinations: Destinations | undefined
}

export type MediaDestinations = (
  file: string,
  entries: Readonly<Record<string, ReadonlyMap<string, Record<string, unknown>>>>,
) => Record<string, string>
type Site = {
  mediaDestinations?: MediaDestinations | undefined
  current: () => EditorView
  enter: (exclusive: boolean) => Promise<() => void>
  validate: (links: Record<string, Map<string, string>>) => Destinations | undefined
  refresh: (membership: string, written?: { path: string; revision: string; publicChange: boolean }) => Promise<() => void>
}

function impact(report: Awaited<ReturnType<typeof referenceImpact>>, view: EditorView): Impact {
  const sources = new Map([...view.pages.values(), ...view.trash.values()].map(entry => [entry.store.path, entry]))
  const source = (file: string) => sources.get(file)?.store.id ?? file
  return {
    locations: [
      ...report.uses.map(({ file, field }) => ({
        role: 'required' as const, source: source(file), private: false, hidden: false,
        label: sources.get(file)?.fields.find(item => item.key === field)?.label,
      })),
      ...report.mentions.map(use => ({
        role: use.role, source: source(use.file), private: use.excluded,
        hidden: use.role === 'link' && use.hidden,
        ...(use.role === 'link' && 'field' in use && {
          label: sources.get(use.file)?.fields.find(item => item.key === use.field)?.label,
        }),
      })),
    ],
    complete: report.complete,
  }
}

export async function mountEditor(
  server: ViteDevServer, site: Site, sharp?: Sharp, admin?: string, sources?: PickSources,
) {
  if (server.config.base !== '/') throw Error('Auxiliary editor currently needs a root base')
  if (sharp && server.config.publicDir !== resolve(server.config.root, 'public'))
    throw Error('Photo import requires public/ at the project root')
  const checkout = process.env.AUXILIARY_DEV
  // Vite may split shared controls into additional chunks. Serve only files
  // present in the packaged UI directory, never paths provided by a client.
  const assets = new Map([['', ['index.html', 'text/html']]])
  if (!checkout) {
    for (const name of await readdir(new URL('./ui/', import.meta.url))) {
      if (/^[\w-]+\.(js|css)$/.test(name))
        assets.set(name, [name, name.endsWith('.css') ? 'text/css' : 'text/javascript'])
    }
  }
  let live: ViteDevServer | undefined
  if (checkout) {
    if (!isAbsolute(checkout)) throw Error('AUXILIARY_DEV needs an absolute Auxiliary checkout path')
    const entry = pathToFileURL(resolve(checkout, 'packages/vite-plugin/editor/live.mjs'))
    live = await (await import(entry.href)).serveEditor(server, base)
    server.config.logger.info('Auxiliary editor source: ' + checkout)
  }

  let catalog = await imageRules(server.config.root)
  // The host's field declarations are fixed for this Vite session. Appending
  // a component is safe. A removed or redefined source requires reloading the site.
  async function currentCatalog() {
    const current = await imageRules(server.config.root)
    if (current?.revision === catalog?.revision) return current
    if (current && catalog && current.sources.length >= catalog.sources.length) {
      const prior = {
        ...current,
        revision: catalog.revision,
        sources: current.sources.slice(0, catalog.sources.length),
      }
      if (JSON.stringify(prior) === JSON.stringify(catalog)) {
        catalog = current
        return current
      }
    }
    throw new Conflict('Media catalog changed. Restart Vite')
  }
  async function checkRules() {
    await currentCatalog()
    if (site.current().references?.rulesRevision !== (await rulesRevision(server.config.root)))
      throw new Conflict('Reference rules changed. Restart Vite')
  }
  const previewHashes: ImageCache = new Map()
  const imageRecord = [...site.current().pages.values()].find((p) => p.store.path === catalog?.defaults)
  const editable = new Set(imageRecord?.fields.filter((f) => !f.choices).map((f) => f.key))
  const titleKeys = catalog?.assets.map((a) => a.key + 'Title').filter((key) => editable.has(key)) ?? []
  const sourceTitles = catalog?.sources.map(source => mediaSourceFields(source)[0]).filter(key => editable.has(key)) ?? []
  const folders = editable.has(folderKey)
  async function images({ store, fields }: EditorPage): Promise<ImageView | undefined> {
    const file = store.path
    const catalog = await currentCatalog()
    if (!catalog) return
    const placement = mediaKey(catalog.placements, file)
    const required = imageKeys(catalog, file)
    const media = mediaKey(catalog.collections, file)
    const collection = fields.find((f) => f.key === media)?.key
    const complete = required.length > 0 && required.every((key) => fields.some((f) => f.key === key))
    if (!collection && !complete) return
    const library = imageRecord
    if (
      catalog.defaults &&
      (!library ||
        !imageKeys(catalog, catalog.defaults).every((key) => library.fields.some((f) => f.key === key)))
    )
      throw Error('Register the library record and framing fields')
    const assets = await originals(server.config.root, catalog, previewHashes)
    let incompleteUses = false
    const uses: ImageView['uses'] = []
    if (file === catalog.defaults) {
      const unchecked = await mediaFiles(server.config.root, catalog)
      const { pages, trash } = site.current()
      for (const [page, p] of [...pages, ...trash]) {
        const key = mediaKey(catalog.placements, p.store.path)
        const group = mediaKey(catalog.collections, p.store.path)
        if (
          !page ||
          (!page.startsWith('/') && !p.target && !p.label) ||
          !p.fields.some((f) => f.key === key || f.key === group)
        )
          continue
        try {
          const { data } = await p.store.read()
          mediaUses(catalog, p.store.path, data, (id, key, placement) => {
            if (!p.fields.some((f) => f.key === key)) {
              incompleteUses = true
              return
            }
            uses.push({
              id,
              page,
              ...(p.trashed ? { trashed: true } : admin && p.target && { target: p.target }),
              key,
              ...(placement && { placement }),
            })
          })
          unchecked.delete(p.store.path)
        } catch {
          // One malformed source must not prevent access to other pictures.
          incompleteUses = true
          record(server.config.root, 'media.uses', p.store.path, 'rejected')
        }
      }
      // A declared file may have no route or editor (for example an unpublished story).
      if (unchecked.size) incompleteUses = true
    }
    const defaults: ImageView['defaults'] = {}
    if (library && catalog.defaults && file !== catalog.defaults) {
      const { data } = await library.store.read()
      for (const key of [
        ...imageKeys(catalog, catalog.defaults),
        ...titleKeys,
        ...(collection ? sourceTitles : []),
        ...(folders ? [folderKey] : []),
      ]) {
        const value = data[key]
        if (value === undefined) throw Error('Missing image metadata')
        defaults[key] = value
      }
    }
    // Only public entries can be suggested. A suggestion seeds a new card once.
    const suggested: Record<string, string> = Object.create(null)
    const linked = collection && catalog.destinations[file] === collection
    if (linked && site.mediaDestinations) {
      const { entries, destinations: links } = site.current()
      const published = await entries?.projectEntries(true, links) ?? {}
      for (const [ref, target] of Object.entries(site.mediaDestinations(file, published))) {
        if (typeof target === 'string' && resolveReference(target, links)) suggested[ref] = target
      }
    }
    return {
      ...(linked && { destinations: suggested }),
      assets,
      ...(sharp && imageRecord && { importRevision: catalog.revision }),
      ...(collection && { collection }),
      ...((collection || file === catalog.defaults) && { sources: catalog.sources }),
      folders,
      ...(complete &&
        file !== catalog.defaults &&
        placement && { key: placement, ...(mediaKey(catalog.optional, file) && { optional: true as const }) }),
      defaults,
      uses,
      ...(incompleteUses && { incompleteUses }),
    }
  }

  // Count saved, available items without loading originals or scanning placements.
  async function mediaCount() {
    if (!catalog || !imageRecord) return
    const total = catalog.assets.length + catalog.sources.length
    if (!folders) return total
    const { data } = await imageRecord.store.read()
    const { trash } = readFolders(data[folderKey])
    const keys = trashKeys(catalog)
    let count = total
    for (const [id, key] of trash) if (keys.get(id) === key) count--
    return count
  }

  function identityOf(entry: EditorPage) {
    if (!entry.target?.startsWith(':')) return
    const end = entry.target.indexOf(':', 1)
    if (end < 2) return
    const kind = entry.target.slice(1, end)
    return { kind, id: entry.target.slice(end + 1) }
  }

  function declared(entry: EditorPage) {
    const identity = identityOf(entry)
    const { references } = site.current()
    return identity && references && Object.hasOwn(references.groups, identity.kind) ? identity : undefined
  }

  async function list(current: EditorPage | undefined) {
    const { pages, trash, routes, entries } = site.current()
    return operation(
      server.config.root,
      'admin.list',
      undefined,
      async () => {
        const rows: AdminRow[] = []
        for (const [key, entry] of [...pages, ...trash]) {
          const route = entry.target ?? key ?? '/'
          const path = routes.get(entry)
          const fields = entry.fields.map((f) => f.key)
          let title = entry.label
          let trashRevision: string | undefined
          if (entry.trashed || (!title && fields.includes('title'))) {
            const { data, revision } = await (entry.source ?? entry.store).read()
            if (entry.trashed) trashRevision = revision
            if (typeof data.title === 'string') title = data.title.trim()
          }
          // A broken library must not block navigation to unrelated pages.
          const count = entry === imageRecord ? await mediaCount().catch(() => undefined) : undefined
          rows.push({
            route,
            ...(trashRevision && { trashRevision }),
            ...(entry.trashable && !entry.trashed && { trashable: true }),
            ...(entry.publishable && !entry.trashed && { publishable: true }),
            ...(declared(entry) && { impact: true }),
            ...(count !== undefined && { count }),
            id: entry.store.id, file: entry.store.path, entry: identityOf(entry),
            current: entry === current,
            fields,
            ...(path && { path }),
            ...(entry.menu && { menu: entry.menu }),
            title: title || fallbackName(route),
            draft: !!entry.draft,
          })
        }
        await entries?.verify()
        return rows
      },
      (rows) => rows.length,
    )
  }

  // Labels belong to the editor. Reuse titles until the corresponding file changes.
  const titles = new Map<string, { revision: string; title: string }>()
  async function linkChoices() {
    const { pages, entries, destinations } = site.current()
    if (!destinations || !entries) return destinations
    const revisions = new Map((await entries.verify()).map(row => [row.path, row.revision]))
    const result = { ...destinations }
    for (const [ref, item] of Object.entries(destinations)) {
      const { kind } = linkIdentity(ref)
      if (!Object.hasOwn(entries.links, kind)) continue
      const entry = pages.get(item.href)
      if (!entry?.source || !entry.fields.some(field => field.key === 'title')) continue
      const { path } = entry.source
      let cached = titles.get(path)
      if (!cached || cached.revision !== revisions.get(path)) {
        const source = await entry.source.read().catch(() => undefined)
        const title = source?.data.title
        if (!source || typeof title !== 'string' || !title.trim()) continue
        cached = { revision: source.revision, title: title.trim() }
        titles.set(path, cached)
      }
      result[ref] = { ...item, label: cached.title }
    }
    return result
  }

  let importing = false
  server.middlewares.use(async (req, res, next) => {
    const path = req.url?.split('?')[0] ?? ''
    if (sharp && /^\/photos\/photo-[a-f0-9-]{36}\.svg$/.test(path)) {
      res.setHeader('X-Content-Type-Options', 'nosniff')
      res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox")
    }
    const direct = admin && (path === admin || path === admin + '/')
    if (!direct && !path.startsWith('/__auxiliary/')) return next()
    return withCaller('editor', 'unknown', async () => {
      const host = req.headers.host ?? ''
      const local = /^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/.test(host)
      const preview = process.env.AUXILIARY_PREVIEW_ORIGIN
      const origin = (server.config.server.https ? 'https://' : 'http://') + host
      function send(status: number, data: unknown = {}) {
        if (status >= 400) record(server.config.root, `http.${status}`, undefined, 'rejected')
        res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(data))
      }
      res.setHeader('Cache-Control', 'no-store')
      res.setHeader('X-Frame-Options', 'SAMEORIGIN')
      if (!loopback.has(req.socket.remoteAddress ?? '') || (!local && preview !== 'https://' + host))
        return send(403)
      // A direct visit must work even when the visitor app cannot render this path.
      if (direct) {
        if (req.method !== 'GET') return send(405)
        try {
          const html = await server.transformIndexHtml(
            path,
            '<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><title>Auxiliary</title></head><body></body></html>',
          )
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(html)
        } catch (error) {
          next(error)
        }
        return
      }
      const panelKey = /^\/__auxiliary\/panels\/([a-zA-Z][\w-]*)\.js$/.exec(path)?.[1]
      if (panelKey) {
        const panel = site.current().pages.get('@' + panelKey)?.panel
        if (!panel || req.method !== 'GET') return send(404)
        try {
          const { panelModule } = await import('./panel-module.js')
          const code = await panelModule(server.config.root, panel.module)
          res.writeHead(200, { 'Content-Type': 'text/javascript', 'Cross-Origin-Resource-Policy': 'same-origin' }).end(code)
        } catch { send(500) }
        return
      }
      if (path.startsWith(base)) {
        if (live) return live.middlewares(req, res, () => send(404))
        const asset = assets.get(path.slice(base.length))
        if (!asset || req.method !== 'GET') return send(404)
        try {
          const bytes = await readFile(new URL('./ui/' + asset[0], import.meta.url))
          res.writeHead(200, { 'Content-Type': asset[1] }).end(bytes)
        } catch {
          send(500)
        }
        return
      }
      const photo = path === '/__auxiliary/photo'
      if (!photo && path !== '/__auxiliary/page') return send(404)
      if (
        req.method !== 'POST' ||
        req.headers.origin !== (local ? origin : preview) ||
        req.headers['content-type'] !== (photo ? 'application/octet-stream' : 'application/json') ||
        req.headers['x-auxiliary'] !== 'editor'
      )
        return send(403)
      if (photo) {
        if (!sharp || !imageRecord || req.headers['x-auxiliary-public-copy'] !== 'yes') return send(403)
        if (importing) return send(429)
        importing = true
      }
      let release: (() => void) | undefined
      let notify: (() => void) | undefined
      try {
        const limit = photo ? photoLimit : 65536
        if (Number(req.headers['content-length']) > limit) return send(413)
        const chunks: Buffer[] = []
        let size = 0
        for await (const chunk of req) {
          size += chunk.length
          if (size > limit) return send(413)
          chunks.push(chunk)
        }
        if (photo && sharp) {
          const revision = req.headers['x-auxiliary-revision']
          if (typeof revision !== 'string') return send(400)
          const { key, src } = await openCatalog(server.config.root).importPhoto(
            { bytes: Buffer.concat(chunks), publicCopy: true, revision },
            sharp,
          )
          return send(200, { key, src })
        }
        const body: unknown = parseJson(Buffer.concat(chunks).toString())
        if (!isMessage(body)) return send(400)
        release = await site.enter(body.action === 'create' || (body.action === 'publication' && !!body.confirm))
        const { pages, trash, targets, routes, entries, destinations } = site.current()
        if (body.action === 'create') {
          if (!admin || !entries) return send(404)
          await checkRules()
          const { key, fields, store, source, draft } = await entries.create(body.collection, body.copy)
          if (entries.live) notify = await site.refresh(entries.membership())
          else {
            const entry = { target: key, fields, store, source, draft }
            pages.set(key, entry)
            targets.set(key, entry)
          }
          return send(200, { key })
        }
        const removed = body.page ? trash.get(body.page) : undefined
        const page = removed ?? pages.get(body.page) ?? (body.page ? targets.get(body.page) : undefined)
        if (body.action === 'list') return admin ? send(200, await list(page)) : send(404)
        if (removed && !(body.action === 'publication' && body.intent === 'restore') && body.action !== 'draft')
          return send(422, { message: 'This entry is in Trash. Restore it before editing.' })
        if (!page)
          return body.page?.startsWith(':')
            ? send(422, { message: 'This record is no longer available' })
            : send(400)
        const { fields, store } = page
        if (body.action === 'publication') {
          if (!admin || !entries || !page.publishable || !page.target || page.target !== body.page) return send(404)
          await checkRules()
          const result = await entries.publication(page.target, body, site.validate)
          if (result.written) {
            notify = await site.refresh(result.membership, {
              path: result.path, revision: result.written, publicChange: result.publicChange,
            })
            return send(200, { revision: result.written })
          }
          return send(200, { ...impact(result.report, site.current()), route: result.route, token: result.token })
        }
        if (body.action === 'impact') {
          const identity = declared(page)
          if (!admin || !entries || !identity || page.target !== body.page) return send(404)
          await checkRules()
          const report = await referenceImpact(server.config.root, identity.kind, identity.id)
          if (report.targets.length !== 1 || report.targets[0]?.file !== store.path ||
              report.targets[0].eligible !== !page.draft)
            throw new Conflict('Entry changed. Check uses again')
          const view = site.current()
          const result = impact(report, view)
          // A saved order can omit entries the site's accordion includes automatically.
          // Only the running site knows those members. Keep refs and write checks file-based.
          if (!page.draft) {
            const byPath = new Map([...pages.values()].map(entry => [entry.store.path, entry]))
            const lists = (view.references?.lists ?? []).flatMap(rule => {
              if (rule.kind !== identity.kind || rule.role !== 'order') return []
              const entry = byPath.get(rule.file)
              const field = entry?.fields.find(item => item.key === rule.field)
              const from = pickedFrom(field?.described)
              if (!entry || !field?.orderBy || field.curated || !from) return []
              if (report.mentions.some(use => use.role === 'order' && use.file === rule.file && use.field === rule.field)) return []
              return [{ entry, field, from }]
            })
            const { picks, broken } = await openPicks(sources, lists.map(({ field }) => field.described))
            if (Object.keys(broken).length) result.complete = false
            for (const { entry, field, from } of lists) {
              if (picks[from]?.some(item => item.id === identity.id))
                result.locations.push({ source: entry.store.id, role: 'order', label: field.label || 'Automatic',
                  private: !!entry.draft, hidden: false })
            }
          }
          await checkRules()
          await entries.verify()
          return send(200, result)
        }
        if (body.action === 'draft') {
          record(server.config.root, `draft.${body.event}`, store.path, 'observed')
          return send(200)
        }
        const prose = (key: string) => key === 'body' && store.markdown
        const mediaField = store.path === catalog?.defaults ? folderKey : mediaKey(catalog?.collections, store.path)
        const linked = catalog?.destinations[store.path]
        if (body.action === 'read') {
          const { data, revision, newline, locked } = await store.read()
          // A library that can't be read closes its own fields, with the reason. The rest stay open.
          const collection = page.collection
          const opened = collection || fields.some(({ described }) => pickedFrom(described))
            ? await openPicks(sources, fields.map(({ described }) => described), collection)
            : undefined
          const shut = { ...locked }
          // Identify recoverable entries without reading their files or listing the whole site.
          const entryPages = new Map<string, LocatedPage>()
          for (const items of Object.values(opened?.picks ?? {})) {
            for (const item of items) {
              const route = item.editPage
              if (!route) continue
              const target = pages.get(route) ?? targets.get(route)
              if (!target || target === page || target.draft) delete item.editPage
              else if (!entryPages.has(route)) entryPages.set(route, {
                file: target.store.path, entry: identityOf(target),
                route, current: false, id: target.store.id, fields: target.fields.map(field => field.key),
              })
            }
          }
          for (const { key, described } of fields) {
            const why = opened?.broken[pickedFrom(described) ?? '']
            if (why && !Object.hasOwn(shut, key)) shut[key] = why
          }
          for (const { group } of fields) {
            const title = group?.card?.title
            if (title !== undefined && typeof data[title] !== 'string') return send(422)
          }
          if (
            fields.some(
              ({ key, choices, input, wrap, group, described }) =>
                ((choices || input || wrap || group?.card?.description === key) && (prose(key) || typeof data[key] !== 'string')) ||
                // A described field says itself whether it may hold several lines.
                (!prose(key) && key !== mediaField && !described && /[\r\n]/.test(String(data[key]))),
            )
          )
            return send(422)
          return send(200, {
            ...(opened && { panels: Array.from(pages).flatMap(([route, target]) =>
              route?.startsWith('@') && target.panel?.pick ? [{ record: route.slice(1), ...target.panel.pick }] : []) }),
            id: store.id,
            entry: identityOf(page),
            ...(admin && { target: page.target ?? body.page, route: routes.get(page) }),
            pathId: store.pathId,
            ...(entryPages.size && { entryPages: [...entryPages.values()] }),
            draftPages:
              !admin && body.includePages
                ? Array.from(pages, ([route, entry]) => ({
                    route: route ?? '/',
                    current: entry === page,
                    id: entry.store.id,
                    fields: entry.fields.map(({ key }) => key),
                  }))
                : undefined,
            path: store.path,
            images: await images(page),
            ...(destinations && fields.some(({ key, described }) => key === linked || prose(key) || isLinkField(described)) && { links: await linkChoices() }),
            ...(collection && { collection }),
            ...(opened && { picks: opened.picks, orders: opened.orders }),
            fields,
            ...(Object.keys(shut).length > 0 && { locked: shut }),
            revision,
            values: Object.fromEntries(fields.map(({ key }) => [key, fieldValue(data, key)])),
            newline: fields.some(({ key }) => prose(key)) ? newline : undefined,
          } satisfies RecordState)
        }
        if (
          body.id !== store.id ||
          !acceptsChanges(fields, store.markdown, body.changes, mediaField)
        )
          return send(400)
        await checkRules()
        // An editor left open across a restart may know a field as it was. The same ID is another
        // thing in another library, and one ID's text reads as several where the field now takes
        // several. So each edit says what it was made as, and a field that is no longer that,
        // or no longer a pick at all, refuses it.
        for (const key of Object.keys(body.changes)) {
          const made = body.from && Object.hasOwn(body.from, key) ? body.from[key] : undefined
          if (made !== pickedAs(fields.find((field) => field.key === key)?.described))
            throw new Conflict('This field changed. Reload the page')
        }
        const articleChanged = store.markdown && destinations && typeof body.changes.body === 'string'
        const mediaChanged = linked && Object.hasOwn(body.changes, linked)
        const linkFields = fields.filter(f => isLinkField(f.described) && Object.hasOwn(body.changes, f.key))
        if (articleChanged || mediaChanged || linkFields.length) {
          const stored = await store.read()
          if (stored.revision !== body.revision) throw new Conflict()
          if (mediaChanged && linked) {
            const refs = (value: unknown) => placements(String(value), 'read')
              .flatMap(row => row.destination && reserved(row.destination) ? [row.destination] : [])
            checkReferences(refs(stored.data[linked]), refs(body.changes[linked]), destinations)
          }
          if (articleChanged && destinations) checkLinks(String(stored.data.body), String(body.changes.body), destinations)
          for (const { key, described } of linkFields)
            if (isLinkField(described)) checkLinkField(described, stored.data[key], body.changes[key], destinations)
        }
        const changes = Object.entries(body.changes)
        const chosen = fields.filter(field =>
          pickedFrom(field.described) && (Object.hasOwn(body.changes, field.key) ||
            changes.some(([key, value]) => usesOrder(field, key, value))),
        )
        if (chosen.length) {
          // Only what the file holds may stay without being in its source, and only the file this
          // save was made against: another revision's IDs say nothing about this one. So the file
          // is read after its sources, however long they take. The sources read are the ones
          // being changed. Another field's library is not this save's business.
          // A save against a file that has since changed is a conflict, whatever it picks and
          // whatever its libraries answer.
          if ((await store.read()).revision !== body.revision) throw new Conflict()
          const { picks, orders } = await readPicks(sources, chosen.map(({ described }) => described))
          const { data, revision } = await store.read()
          if (revision !== body.revision) throw new Conflict()
          for (const [key, value] of changes) {
            const issue = typeof value === 'string' && missingOrder(chosen, key, value, orders)
            if (issue) throw new Refused(issue)
          }
          const why = unpickable(chosen, body.changes, data, picks)
          if (why) throw new Refused(why)
        }
        const revision = await store.save(body.changes, body.revision, async () => {
          await checkRules()
          // Collection saves already verify membership immediately before writing.
          if ((articleChanged || mediaChanged || linkFields.length) && !page.source) await entries?.verify()
        })
        send(200, { revision })
      } catch (error) {
        const failure = operationFailure(error)
        if (failure) send(failure.code === 'conflict' ? 409 : 422, { code: failure.code, message: failure.message })
        else if (error instanceof Refused) send(422, { message: error.message })
        else send(422)
      } finally {
        release?.()
        notify?.()
        if (photo) importing = false
      }
    })
  })
  return live ? () => live.close() : undefined
}
