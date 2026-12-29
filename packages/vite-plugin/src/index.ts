import type { PanelOptions } from './structured.js'
import { readFile } from 'node:fs/promises'
import { declarationFile, declarations, shape, verifyDeclarations, writeDeclarations } from './declarations.js'
import { liveModule, reader } from './live.js'
import { linkTargets, reserved, type InlineLinks } from './inline-links.js'
export type { InlineLinks } from './inline-links.js'
import { isSourceMetadata } from './image-fields.js'
export { mediaSourceFields } from './image-fields.js'
import { imageFile, imageRules, mediaKey, verifyImages } from './images.js'
import { checkBodyLayout, pageFields, type DescribedPageOptions, type PageOptions } from './fields.js'
export type { DescribedPageOptions, EditorField, EditorGroup, PageOptions, Values } from './fields.js'
export type { Description, FieldDescription, RowField } from './describe.js'
import { existsSync, realpathSync } from 'node:fs'
import { resolve, sep } from 'node:path'
import { loadConfigFromFile, normalizePath, type Plugin, type PluginOption, type ResolvedConfig, type ViteDevServer } from 'vite'
import { checkRoute, openCollections, type CollectionOptions, type DescribedCollectionOptions } from './collections.js'
export type { CollectionOptions, DescribedCollectionOptions } from './collections.js'
import { checkLinkFields, inspectReferences, hasRules, rulesFile, ReferenceProblem } from './references.js'
import { checkContextFiles, Conflict, digest } from './source.js'
import { Refused } from './describe.js'
import { operation, record, flushLog, withCaller } from './log.js'
import { pageStore } from './page.js'
import { pushLayout } from './push.js'
import { mountEditor, type EditorPage, type EditorView } from './server.js'
import { sourcesOf, validName, type Rules } from './describe.js'
import { checkSources, type PickSources } from './picks.js'
export type { PickItem, PickSource, PickSources } from './picks.js'

// Reserve the dock before the host renders. This temporary rule expires when
// the iframe loads, even if the editor bundle fails to start.
const reservePanel = `(() => {
  const frame = document.currentScript.previousElementSibling
  if (!frame?.hasAttribute('data-aux-page')) return
  try {
    const mode = new URLSearchParams(location.search).get('aux_editor')
    if (mode === 'closed') return
    const full = mode === 'full'
    const { side, width, push } = JSON.parse(localStorage.getItem('auxiliary:panel') || '{}')
    const left = side === 'left'
    const mobile = !full && innerWidth < 680
    const size = mobile || full ? '100%' : 'clamp(360px,' + (Number.isFinite(width) ? width : 360) + 'px,100vw - 240px)'
    const early = document.createElement('style')
    const edge = left ? 'left' : 'right'
    const reserve = !full && !mobile && push !== false
    const layout = reserve && (${pushLayout})(document, edge)
    early.textContent = (reserve ? ':root{--aux-' + edge + ':' + size + '}' + (layout?.rule || '') : '') +
      'iframe[data-aux-page]{pointer-events:none;background:light-dark(#fff,#1b1b1b);' +
      'width:' + size + '!important;height:' + (mobile ? '50%' : '100%') + '!important;' +
      (mobile ? 'border-radius:20px 20px 0 0' : left ? 'left:0;right:auto!important' : '') + '}'
    frame.addEventListener('load', () => early.remove(), { once: true })
    document.head.append(early)
  } catch {}
})()`

// Hosts that render their own HTML can mount after hydration. The early
// layout reservation in transformIndexHtml only applies before first paint.
async function editorModule(paths: string[] | null, attrs: Record<string, string>, manual: boolean, editorPaths?: readonly string[]) {
  const host = await readFile(new URL('./editor-host.js', import.meta.url), 'utf8')
  return host + `
    const editor = editorHost(...${JSON.stringify([paths, attrs, manual, editorPaths])})
    export const mountEditor = editor.mountEditor
    if (import.meta.hot) import.meta.hot.on('auxiliary:routes', editor.routes)
  `
}

type SingleEditor = {
  editorMount?: never
  /** Exact URL pathnames that show this file’s editor. Defaults to all HTML pages. */
  editorPaths?: readonly string[]
  pages?: never
  records?: never
  collections?: never
}

type Options = { types?: boolean; mediaDestinations?: import('./server.js').MediaDestinations } & (
  | ((PageOptions | DescribedPageOptions) & SingleEditor & { sources?: PickSources })
  | {
      /** Reserve a development-only path. True selects /admin. */
      admin?: true | string
      /** Public site origin for the admin's Open on link. */
      publicOrigin?: string
      /** Use manual when the app mounts the editor at its router root. Admin always mounts automatically. */
      editorMount?: 'auto' | 'manual'
      inlineLinks?: InlineLinks
      pages: Record<string, PageOptions | DescribedPageOptions>
      collections?: Record<string, CollectionOptions | DescribedCollectionOptions>
      records?: Record<string, (PageOptions | DescribedPageOptions) & { label: string; panel?: PanelOptions; menu?: string }>
      /** Opt in to local photo import with the site's Sharp. Read the catalog in your Vite config. */
      photoImport?: { sharp: import('./media.js').Sharp }
      /** What a pick field chooses from: for each name, a function that returns the items there are now. */
      sources?: PickSources
      file?: never
      editorPaths?: never
    }
)

// A site that lists every field by name, exactly as before fields could be described: it has no
// picks, so it names no sources, and a property of its own called `sources` is none of ours.
// It is the last signature of `auxiliary`, so a type a site derives from the function's
// parameters still reads `fields` as a list of names.
type ListedOptions = { types?: boolean } & (
  | (PageOptions & SingleEditor)
  | {
      /** Reserve a development-only path. True selects /admin. */
      admin?: true | string
      /** Public site origin for the admin's Open on link. */
      publicOrigin?: string
      /** Use manual when the app mounts the editor at its router root. Admin always mounts automatically. */
      editorMount?: 'auto' | 'manual'
      inlineLinks?: InlineLinks
      pages: Record<string, PageOptions>
      collections?: Record<string, CollectionOptions>
      records?: Record<string, PageOptions & { label: string; panel?: PanelOptions; menu?: string }>
      /** Opt in to local photo import with the site's Sharp. Read the catalog in your Vite config. */
      photoImport?: { sharp: import('./media.js').Sharp }
      file?: never
      editorPaths?: never
    }
)

// Read definitions only. Running a second resolved config here would start
// framework plugins again and re-enter this hook.
async function productionShape(config: ResolvedConfig) {
  if (!config.configFile) throw Error('Use a Vite configuration file for types: true')
  const loaded = await loadConfigFromFile({ command: 'build', mode: 'production', isSsrBuild: false },
    config.configFile, config.root, config.logLevel, config.logger, config.inlineConfig.configLoader)
  const matches: Plugin<{ [schema]?: ReadShape }>[] = []
  async function collect(options: PluginOption[]) {
    for (const option of options) {
      const plugin = await option
      if (Array.isArray(plugin)) await collect(plugin)
      else if (plugin && plugin.name === 'vite-plugin-auxiliary') matches.push(plugin)
    }
  }
  await collect(loaded?.config.plugins ?? [])
  const read = matches[0]?.api?.[schema]
  if (matches.length !== 1 || !read)
    throw Error('Use one Auxiliary plugin with types: true in development and production')
  return read
}

const schema = Symbol.for('vite-plugin-auxiliary:public-shape')
type ReadShape = (root: string, media: Record<string, string> | undefined) => ReturnType<typeof shape>

function checkLibrary(keys: readonly string[], assets: { key: string }[]) {
  if (keys.some(isSourceMetadata)) throw Error('Keep media source titles and credits out of the visitor build')
  if (keys.includes('mediaFolders') || assets.some(({ key }) => keys.includes(key + 'Title')))
    throw Error('Keep editorial image titles and folders out of the visitor build')
}

// A writer waits for earlier readers. Later requests wait for that writer, even if it fails.
function membershipGate() {
  let writer = Promise.resolve()
  const readers = new Set<Promise<void>>()
  return async (exclusive: boolean) => {
    const ready = exclusive ? Promise.all([writer, ...readers]) : writer
    let finish = () => {}
    const done = new Promise<void>(resolve => { finish = resolve })
    if (exclusive) writer = done
    else readers.add(done)
    await ready
    return () => {
      readers.delete(done)
      finish()
    }
  }
}

function singleEditorPaths(paths: readonly string[] | undefined, multi: boolean) {
  if (paths === undefined) return
  if (multi) throw Error('Use editorPaths only with a single file. A pages map already sets the editing routes')
  if (!Array.isArray(paths) || !paths.length || new Set(paths).size !== paths.length)
    throw Error('Give editorPaths a nonempty list of distinct URL paths')
  for (const path of paths) {
    if (typeof path !== 'string' || !path.startsWith('/') || path.includes('//') ||
      /^\/__auxiliary(?:\/|$)|\\|%2f|%5c|%(?![\da-f]{2})/i.test(path) ||
      new URL(path, 'http://localhost').pathname !== path)
      throw Error('Use exact editorPaths such as / or /index.html without queries or fragments')
  }
  return [...paths]
}

export function auxiliary(options: Options): Plugin
export function auxiliary(options: ListedOptions): Plugin
export function auxiliary(options: Options): Plugin {
  const multi = options.pages !== undefined
  const manual = options.editorMount === 'manual'
  if (options.editorMount !== undefined && (!multi || (!manual && options.editorMount !== 'auto')))
    throw Error("Use editorMount 'auto' or 'manual' with pages")
  const editorPaths = singleEditorPaths(options.editorPaths, multi)
  const admin =
    multi && options.admin !== undefined ? (options.admin === true ? '/admin' : options.admin) : undefined
  if (admin !== undefined) {
    checkRoute(admin)
    if (admin === '/' || /^\/__auxiliary(?:\/|$)/i.test(admin)) throw Error('Choose a separate admin path')
  }
  let publicOrigin: string | undefined
  if ('publicOrigin' in options && options.publicOrigin !== undefined) {
    const value = options.publicOrigin
    if (!admin || typeof value !== 'string' || !/^https?:\/\/[^\s/@?#\\]+\/?$/i.test(value) || !URL.canParse(value))
      throw Error('Use publicOrigin with admin and a site origin such as https://example.com')
    publicOrigin = new URL(value).origin
  }
  if (multi && 'file' in options) throw Error('Choose a page or a map of pages')
  if (!multi && (options.records || options.collections))
    throw Error('Use records and collections with a map of pages')
  const name = multi ? 'virtual:aux/pages' : 'virtual:aux/page'
  const id = '\0' + name
  const stores = new Map<string, ReturnType<typeof pageStore>>()
  const records = new Map<string, ReturnType<typeof pageStore>>()
  const labels = new Map<string, string>()
  const recordId = '\0virtual:aux/records'
  const entriesId = '\0virtual:aux/entries'
  const linksId = '\0virtual:aux/links'
  const editors = new Map<string | undefined, EditorPage>()
  const files = new Set<string>()
  const pageRules = new Map<string, Rules | undefined>()
  const editorId = '\0virtual:aux/editor'
  const modules = [id, recordId, linksId, entriesId, editorId]
  let view: EditorView
  const live = Object.values(options.collections ?? {}).some(group => group.publication)
  const enter = live ? membershipGate() : async () => () => {}
  const accepted = new Map<string, { revision: string; seen: Set<string> }>()
  let dev = false
  let rootDir: string
  let imagePaths: string[] = []
  let imageRevision: string | undefined
  let library: string | undefined
  let closeEditor: (() => Promise<void>) | undefined
  // The site's sources, read from its options only when a pick names one.
  let sources: PickSources | undefined

  function frameAttributes(publicDir: string, catalog: EditorView['entries']) {
    // Only offer paths Vite can serve. Don't probe missing files from every browser.
    const icon = ['favicon.svg', 'favicon.ico', 'favicon.png', 'apple-touch-icon.png'].find(
      (name) => (publicDir && existsSync(resolve(publicDir, name))) || existsSync(resolve(rootDir, name)),
    )
    return {
      title: 'Auxiliary',
      src: '/__auxiliary/ui/',
      ...(admin && { 'data-aux-admin': admin }),
      ...(publicOrigin && { 'data-aux-public-origin': publicOrigin }),
      ...(admin && catalog?.creatable.length && { 'data-aux-create': catalog.creatable.join(' ') }),
      ...(admin && multi && options.photoImport && library && { 'data-aux-inbox': library }),
      ...(library && labels.has(library) && { 'data-aux-library': library }),
      ...(labels.size && { 'data-aux-records': encodeURIComponent(JSON.stringify([...labels])) }),
      ...(icon && { 'data-aux-icon': '/' + icon }),
      style: 'position:fixed;z-index:2147483646;right:0;bottom:0;border:0;width:0;height:0',
    }
  }

  function validate(links: Record<string, Map<string, string>>) {
    const fixed = new Set([...stores.keys()].map(path => path.toLowerCase()))
    for (const group of Object.values(links)) for (const route of group.values()) {
      if (fixed.has(route.toLowerCase())) throw new Refused('Page already registered: ' + route)
      if (route.toLowerCase() === admin?.toLowerCase()) throw new Refused('Admin path already in use: ' + route)
      if (live && /^\/__auxiliary(?:\/|$)/i.test(route)) throw new Refused('Choose another page path')
      if (multi && options.inlineLinks && reserved(route)) throw new Refused('Reserve /_ref for inline links')
    }
    return multi && options.inlineLinks !== undefined ? linkTargets(options.inlineLinks, links) : undefined
  }

  async function registration(publicDir: string): Promise<EditorView> {
    const references = (await hasRules(rootDir)) ? await inspectReferences(rootDir) : undefined
    const entries = options.collections && (await openCollections(rootDir, options.collections, references))
    const pages = new Map(editors)
    const trash = new Map<string, EditorPage>()
    if (entries) {
      for (const path of entries.paths) {
        if (files.has(realpathSync.native(resolve(rootDir, path)))) throw Error('File already registered: ' + path)
      }
      for (const { route, store, fields, source, key, draft, publishable, trashable, trashed } of entries.editable) {
        if (!fields.length || !dev || (!route && !admin)) continue
        const entry = { store, fields, source, target: key, draft, publishable, trashable, trashed }
        if (trashed) trash.set(key, entry)
        else pages.set(route ?? key, entry)
      }
    }
    const destinations = validate(entries?.links ?? {})
    if (destinations && (
      [admin ?? '', ...stores.keys()].some(reserved) ||
      [rootDir, publicDir].some(dir => dir && (existsSync(dir + '/_ref') || existsSync(dir + '/_ref.html')))
    )) throw Error('Reserve /_ref for inline links or remove inlineLinks')
    if (references) {
      for (const [file, rules] of pageRules) checkLinkFields(references, { file }, rules)
      for (const [kind, group] of Object.entries(references.groups)) {
        if (!options.collections || !Object.hasOwn(options.collections, kind)) continue
        const collection = options.collections[kind]
        const ids = entries?.publicIds[kind]
        if (
          !collection || !ids ||
          resolve(rootDir, group.directory) !== resolve(rootDir, collection.directory) ||
          group.extension !== collection.extension ||
          (group.identity ?? 'id') !== (collection.identity ?? 'id') ||
          references.targets.some(t => t.kind === kind && t.eligible !== ids.has(t.id))
        ) throw Error('Reference rules disagree with collection ' + kind)
      }
    }
    const targets = new Map<string, EditorPage>()
    const routes = new Map<EditorPage, string>()
    for (const [route, entry] of pages) {
      if (admin && entry.target) targets.set(entry.target, entry)
      if (route?.startsWith('/')) routes.set(entry, route)
    }
    return { entries, references, pages, trash, targets, routes, destinations }
  }

  async function refresh(server: ViteDevServer, membership: string, written?: { path: string; revision: string; publicChange: boolean }) {
    try {
      const next = await registration(server.config.publicDir)
      if (!next.entries || next.entries.membership() !== membership ||
          next.references?.rulesRevision !== view.references?.rulesRevision) throw new Conflict()
      if (written) {
        const { path, revision } = written
        const row = (await next.entries.verify()).find(item => item.path === path)
        if (row?.revision !== revision || next.references?.targets.find(t => t.file === path)?.revision !== revision)
          throw new Conflict()
        const file = realpathSync.native(resolve(rootDir, path))
        const event = { revision, seen: new Set<string>() }
        accepted.set(file, event)
        setTimeout(() => { if (accepted.get(file) === event) accepted.delete(file) }, 2000).unref()
        if (written.publicChange) for (const env of Object.values(server.environments)) {
          for (const id of modules) {
            const node = env.moduleGraph.getModuleById(id)
            if (node) env.moduleGraph.invalidateModule(node)
          }
        }
      }
      view = next
    } catch {
      throw new Conflict('File written. Check collection files and restart Vite before continuing')
    }
    return () => {
      if (!written?.publicChange) return
      // Publication consumes its watcher event. Refresh affected SSR runners
      // after swapping the view, including workers with a separate module cache.
      for (const env of Object.values(server.environments)) {
        if (env.config.consumer === 'server' && modules.some(id => id !== editorId && env.moduleGraph.getModuleById(id)))
          env.hot.send({ type: 'full-reload' })
      }
      const client = server.environments.client
      client.hot.send('auxiliary:routes', [...view.routes.values()])
      for (const id of modules) {
        if (id === editorId) continue
        const node = client.moduleGraph.getModuleById(id)
        if (node?.importers.size && [...node.importers].every(parent => parent.acceptedHmrDeps.has(node)))
          void client.reloadModule(node).catch(() => server.config.logger.warn('Refresh the page to see the new entries'))
      }
    }
  }

  let prepareTypes = false
  let generate: (() => Promise<boolean>) | undefined
  const contentShape: ReadShape = (root, media) => shape(options, root, media)
  function generator(config: ResolvedConfig) {
    let read: ReadShape | undefined
    return () => writeDeclarations(config.root, async () => {
      read ??= await productionShape(config)
      const images = await imageRules(config.root)
      const build = read(config.root, images?.collections)
      if (images?.defaults)
        for (const { path, fields } of build.records.values())
          if (path === images.defaults) checkLibrary([...fields.keys()], images.assets)
      return declarations(config.root, build, contentShape(config.root, images?.collections))
    })
  }

  return {
    name: 'vite-plugin-auxiliary',
    ...(options.types === true && { api: { [schema]: contentShape } }),
    config(_, env) {
      prepareTypes = options.types === true && env.command === 'serve' && !env.isPreview && env.mode !== 'test' && !process.env.VITEST
    },
    async configResolved(config) {
      dev = config.command === 'serve'
      rootDir = config.root
      return withCaller('vite', 'system', async () => {
        await operation(rootDir, `${config.command}.configure`, undefined, async () => {
          stores.clear()
          editors.clear()
          records.clear()
          labels.clear()
          files.clear()
          pageRules.clear()
          const picking = new Set<string>()
          function register(key: string, page: PageOptions | DescribedPageOptions, label?: string, panel?: PanelOptions, menu?: string) {
            const file = normalizePath(resolve(config.root, page.file))
            if (multi) {
              // On case-insensitive macOS volumes, native realpath returns the on-disk spelling.
              const path = realpathSync.native(file)
              if (files.has(path)) throw Error('A file can only belong to one page')
              files.add(path)
            }
            const { keys, rules, readonly, fields } = pageFields(page)
            for (const name of sourcesOf(rules?.values() ?? [])) picking.add(name)
            const collection = page.editor && 'collection' in page.editor ? page.editor.collection : undefined
            if (collection !== undefined) {
              if (!multi || label || !fields.length || !validName(collection))
                throw Error('Use editor.collection with a named source on an editable listing page')
              picking.add(collection)
            }
            if (panel) {
              if (rules || !file.endsWith('.json') || keys.length !== 1 || keys[0] !== 'document' ||
                !fields[0] || fields.length !== 1 || typeof panel.project !== 'function')
                throw Error('Use a JSON record with one editable document field and a projection')
              fields[0] = { key: 'document', panel: key, ...(label && { label }) }
            }
            const store = pageStore(config.root, file, keys, rules, readonly, panel?.project)
            pageRules.set(store.path, rules)
            const target = label ? '@' + key : key
            const destination = label ? records : stores
            destination.set(key, store)
            checkBodyLayout(fields, store.markdown)
            if (fields.length && config.command === 'serve') {
              editors.set(multi ? target : undefined, { store, fields, label, ...(collection && { collection }), ...(panel && { panel }), ...(menu && { menu }) })
              if (label) labels.set(key, label)
            }
          }
          for (const [route, page] of Object.entries(options.pages ?? { '/': options })) {
            checkRoute(route)
            register(route, page)
          }
          for (const [key, record] of Object.entries(options.records ?? {})) {
            if (
              !/^[a-zA-Z][a-zA-Z0-9_-]*$/.test(key) ||
              typeof record.label !== 'string' ||
              !record.label.trim()
            )
              throw Error('Use a record key such as site and a nonempty label')
            if (record.menu !== undefined && (typeof record.menu !== 'string' || !record.menu.trim()))
              throw Error('Use a nonempty menu name such as Components')
            register(key, record, record.label, record.panel, record.menu?.trim())
          }
          const images = await imageRules(rootDir)
          for (const { fields, store } of editors.values()) {
            await checkContextFiles(rootDir, fields)
            for (const { group } of fields)
              if (group?.card && mediaKey(images?.placements, store.path) !== group.card.image)
                throw Error('Register the card image placement for ' + store.path + ' in ' + imageFile)
          }
          imagePaths = images
            ? [...images.assets, ...images.sources].flatMap(item => {
                const paths = [item.thumbnail, item.alternate?.thumbnail]
                if ('src' in item) paths.push(item.src, item.alternate?.src)
                return paths.filter((path): path is string => !!path).map(path => 'public' + path)
              })
            : []
          library = [...records].find(([, store]) => store.path === images?.defaults)?.[0]
          if (images && config.command === 'build') {
            const listed = library ? options.records?.[library]?.fields : undefined
            const projection = listed && (Array.isArray(listed) ? listed : Object.keys(listed))
            if (projection) checkLibrary(projection, images.assets)
            imageRevision = await verifyImages(rootDir)
          }
          if (config.publicDir) {
            if (options.types === true && resolve(rootDir, declarationFile).startsWith(config.publicDir + sep))
              throw Error('Keep ' + declarationFile + ' outside the public directory')
            for (const group of Object.values(options.collections ?? {})) {
              if (!group.publication && !group.draftTemplate) continue
              if ([group.directory, group.draftTemplate].some(file =>
                file && (resolve(rootDir, file) + sep).startsWith(config.publicDir + sep)))
                throw Error('Keep draft files outside the public directory')
            }
          }
          for (const collection of Object.values(options.collections ?? {})) {
            const { fields, rules } = pageFields(collection)
            if (dev) await checkContextFiles(rootDir, fields)
            if (dev && collection.publication && (!admin || !fields.length))
              throw Error('Publication requires admin and editable entry fields')
            for (const name of sourcesOf(rules?.values() ?? [])) picking.add(name)
          }
          // Only a pick reads a source. A site without one may keep a `sources` of its own on the
          // object it passes: it is never read, not even to hand it on.
          sources = undefined
          if (picking.size) {
            const given = options.sources
            checkSources(given, picking)
            sources = given
          }
          view = await registration(config.publicDir)
          const problem = view.references?.diagnostics[0]
          if (problem) {
            const error = new ReferenceProblem(problem)
            if (!dev) throw error
            config.logger.warn(error.message)
          }
          if (!stores.size && !view.entries) throw Error('Choose at least one page')
          if (options.types === true && !dev)
            await verifyDeclarations(rootDir, contentShape(rootDir, images?.collections))
        })
        generate = prepareTypes ? generator(config) : undefined
        await generate?.()
      }).catch(async error => {
        // A failed config check can terminate Node before the log timer runs.
        await flushLog()
        throw error
      })
    },
    async hotUpdate({ file, modules: changed, type, read }) {
      if (!view.entries?.live || type === 'delete' || !changed.length) return
      const release = await enter(false)
      try {
        if (!accepted.size || !existsSync(file)) return
        const path = realpathSync.native(file)
        const event = accepted.get(path)
        if (!event) return
        if (digest(await read()) !== event.revision) {
          accepted.delete(path)
          return
        }
        // One notification per environment and spelling for the same atomic replacement.
        const key = this.environment.name + ':' + file
        if (event.seen.has(key)) return
        event.seen.add(key)
        return changed.filter(node => !modules.includes(node.id ?? '') &&
          !(node.importers.size && [...node.importers].every(parent => modules.includes(parent.id ?? ''))))
      } finally { release() }
    },
    async configureServer(server) {
      const { entries: catalog, references, pages } = view
      if (admin) {
        const path = admin.toLowerCase()
        if (
          [...stores.keys(), ...(catalog?.pages.map((p) => p.route) ?? [])].some(
            (route) => route.toLowerCase() === path,
          ) ||
          [rootDir, server.config.publicDir].some(
            (dir) => dir && (existsSync(dir + admin) || existsSync(dir + admin + '.html')),
          )
        )
          throw Error('Admin path already in use: ' + admin + '. Choose another admin path')
      }
      const watched = new Map(
        [...stores.values(), ...records.values()].map(({ path }) => [
          normalizePath(resolve(rootDir, path)),
          path,
        ]),
      )
      for (const path of catalog?.paths ?? []) watched.set(normalizePath(resolve(rootDir, path)), path)
      for (const path of [
        rulesFile,
        imageFile,
        ...imagePaths,
        ...(references?.targets.map((t) => t.file) ?? []),
        ...(references?.uses.map((u) => u.file) ?? []),
      ])
        watched.set(normalizePath(resolve(rootDir, path)), path)
      const groups = [...Object.values(options.collections ?? {}), ...Object.values(references?.groups ?? {})]
      const directories = groups.map((group) => ({
        prefix: normalizePath(resolve(rootDir, group.directory)) + '/',
        extension: group.extension,
      }))
      let pending = Promise.resolve()
      server.watcher.on('all', (event, file) => {
        if (event !== 'change' && event !== 'add' && event !== 'unlink') return
        const absolute = normalizePath(file)
        const path =
          watched.get(absolute) ??
          (directories.some(
            (d) => absolute.startsWith(d.prefix) && absolute.toLowerCase().endsWith(d.extension),
          )
            ? absolute.slice(normalizePath(rootDir).length + 1)
            : undefined)
        if (path === imageFile && generate)
          pending = pending.then(async () => { if (generate) await withCaller('vite', 'system', generate) })
            .catch(error => server.config.logger.error('Check Auxiliary types. ' + error.message))
        if (path) withCaller('vite', 'unknown', () => record(rootDir, `file.${event}`, path, 'observed'))
      })
      if (pages.size || view.trash.size || (admin && catalog?.creatable.length))
        closeEditor = await mountEditor(server, {
          current: () => view, enter, validate,
          mediaDestinations: options.mediaDestinations,
          refresh: (membership, written) => refresh(server, membership, written),
        }, multi ? options.photoImport?.sharp : undefined, admin, sources)
    },
    async generateBundle() {
      const { entries: catalog, references, destinations } = view
      return withCaller('vite', 'system', async () => {
        await operation(rootDir, 'build.verify', undefined, async () => {
          if (imageRevision !== (await verifyImages(rootDir)))
            throw new Conflict('Images changed during build')
          await catalog?.verify()
          // A described file is checked whether or not the site imports its data.
          for (const store of [...stores.values(), ...records.values()])
            if (store.described || (destinations && store.markdown)) await store.project(false, destinations)
          await catalog?.checkDescribed(destinations)
          const current = (await hasRules(rootDir)) ? await inspectReferences(rootDir) : undefined
          if (current?.diagnostics[0]) throw new ReferenceProblem(current.diagnostics[0])
          if (current?.revision !== references?.revision)
            throw new Conflict('References changed during build')
        })
      })
    },
    async closeBundle() {
      await closeEditor?.()
      await flushLog()
    },
    async transformIndexHtml(_html, { server, originalUrl, path }) {
      if (!server) return
      const release = await enter(false)
      const { pages: editors, entries: catalog } = view
      release()
      const pathname = (originalUrl ?? path).split(/[?#]/, 1)[0] ?? ''
      if (editorPaths && !editorPaths.includes(pathname)) return
      const route = multi ? (pathname === '/' ? '/' : pathname.replace(/\/$/, '')) : undefined
      if (manual && route !== admin) return
      if ((!editors.has(route) && !(admin && route === admin)) || (multi && pathname.includes('//'))) return
      return [
        {
          tag: 'iframe',
          attrs: {
            ...frameAttributes(server.config.publicDir, catalog),
            ...(route && { 'data-aux-page': route }),
            ...(editorPaths && { 'data-aux-path': pathname }),
          },
          injectTo: 'body',
        },
        ...(multi ? [{ tag: 'script', children: reservePanel, injectTo: 'body' as const }] : []),
      ]
    },
    resolveId(source) {
      if (reader(source)) return '\0' + source
      if (source === 'virtual:aux/editor') return editorId
      if (source === name) return id
      if (multi && source === 'virtual:aux/records') return recordId
      if (view.entries && source === 'virtual:aux/entries') return entriesId
      if (view.entries && source === 'virtual:aux/links') return linksId
      return undefined
    },
    async load(source, loadOptions) {
      const framework = source.startsWith('\0') && reader(source.slice(1))
      if (framework)
        return liveModule(framework, dev, this.environment.config.consumer === 'client' && !loadOptions?.ssr, multi, !!view.entries)
      if (!modules.includes(source)) return
      if (source === editorId) {
        if (!dev || loadOptions?.ssr || this.environment.config.consumer !== 'client')
          return 'export function mountEditor() { return () => {} }'
        const release = await enter(false)
        const { routes, pages, entries } = view
        release()
        // Only actual page URLs. The admin middleware supplies its own document.
        const paths = multi ? [...routes.values()] : pages.has(undefined) ? null : []
        return editorModule(paths, frameAttributes(this.environment.config.publicDir, entries), manual, editorPaths)
      }
      const release = await enter(false)
      const { entries: catalog, references, destinations } = view
      return withCaller('vite', 'system', async () => {
        let dependsOnEntries = source === id || !!destinations
        function publicList(file: string, field: string) {
          const rule = references?.lists.find(list => list.file === file && list.field === field)
          if (!rule || !catalog || !Object.hasOwn(catalog.publicIds, rule.kind)) return undefined
          dependsOnEntries = true
          return catalog.publicIds[rule.kind]
        }
        if ((source === linksId || source === entriesId) && catalog) {
          if (source === entriesId || catalog.live)
            for (const path of catalog.paths) this.addWatchFile(resolve(rootDir, path))
          if (source === linksId) await catalog.verify()
          const maps = source === linksId ? catalog.links : await catalog.projectEntries(dev, destinations, publicList)
          const data = Object.entries(maps).map(([name, values]) => [name, [...values]])
          return 'export default Object.fromEntries(JSON.parse(' + JSON.stringify(JSON.stringify(data)) +
            ').map(([name, rows]) => [name, new Map(rows)]))'
        }
        if (source !== id && source !== recordId) return
        const pages = await Promise.all(
          Array.from(source === recordId ? records : stores, async ([route, store]) => {
            this.addWatchFile(resolve(rootDir, store.path))
            return [route, (await store.project(dev, destinations, publicList)).data] as const
          }),
        )
        if (catalog && dependsOnEntries)
          for (const path of catalog.paths) this.addWatchFile(resolve(rootDir, path))
        if (source === recordId && dependsOnEntries) await catalog?.verify()
        if (source === id && catalog) {
          pages.push(...(await catalog.projectPages(dev, destinations, publicList)))
        }
        const first = pages[0]
        if (!multi && !first) throw Error('Missing page')
        const data = multi ? Object.fromEntries(pages) : first?.[1]
        return 'export default JSON.parse(' + JSON.stringify(JSON.stringify(data)) + ')'
      }).finally(release)
    },
  }
}
