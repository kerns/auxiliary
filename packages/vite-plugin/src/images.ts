import { folderKey, readFolders } from './folders.js'
import { parseJson, object, array, text as isText } from './json.js'
import { mediaRows } from './article-media.js'
import { checkPlacements, type MediaSource } from './placements.js'
import { createHash } from 'node:crypto'
import { lstat, readFile } from 'node:fs/promises'
import { resolve, relative, sep } from 'node:path'
import { root as openRoot } from '@openclaw/fs-safe/root'
import { decode, digest, sourceFile, sources as sourceFiles } from './source.js'
import { frameKeys, mediaSourceFields, readFrame, isMediaSourceKind, validViews, validAlternateImage, validAlternatePoster, trashKeys, type AlternateImage, type ImageAsset } from './image-fields.js'
import type { Values } from './fields.js'
import { operation } from './log.js'

export const imageFile = 'auxiliary.images.json'
type Rules = {
  collections?: Record<string, string>
  sources?: MediaSource[]
  assets: (Omit<ImageAsset, 'revision' | 'alternate'> & { alternate?: AlternateImage; optionalDefaults?: true })[]
  defaults?: string
  placements: Record<string, string>
}
const path = (s: unknown): s is string =>
  typeof s === 'string' &&
  /^[a-zA-Z0-9_./-]+$/.test(s) &&
  s.split('/').every((part) => !!part && part !== '.' && part !== '..')

// Only recursive Markdown directories. Match proposed files too, before they exist.
const pattern = '/**/*.md'
function directory(key: string) {
  return key.endsWith(pattern) ? key.slice(0, -pattern.length) : undefined
}

function checkPaths(map: Record<string, unknown>) {
  const keys = Object.keys(map)
  for (const key of keys) {
    const dir = directory(key)
    if (!path(dir ?? key)) return false
    if (dir && keys.some(other => other !== key && other.startsWith(dir + '/') && other.toLowerCase().endsWith('.md')))
      throw Error('Overlapping Markdown media declarations in ' + imageFile)
  }
  return true
}

export function mediaKey(map: Record<string, string> | undefined, file: string) {
  if (!map) return
  if (Object.hasOwn(map, file)) return map[file]
  if (!file.toLowerCase().endsWith('.md')) return
  for (const key of Object.keys(map)) {
    const dir = directory(key)
    if (dir && file.startsWith(dir + '/')) return map[key]
  }
  return undefined
}

export async function imageRules(root: string) {
  const file = resolve(root, imageFile)
  if (
    !(await lstat(file).catch((error) => {
      if (error.code !== 'ENOENT') throw error
    }))
  )
    return
  await sourceFile(root, file, []).checkFile()
  return parseCatalog(await readFile(file))
}

// File keys are host data. Never look them up through Object.prototype.
function byFile(entries: Record<string, string>) {
  const result: Record<string, string> = Object.create(null)
  return Object.assign(result, entries)
}

export function parseCatalog(bytes: Buffer) {
  const { text, revision } = decode(bytes, '.json')
  const config = parseJson(text)
  // Normalize before checking path overlaps. String declarations stay required.
  const optional: Record<string, string> = Object.create(null)
  if (object(config) && object(config.placements)) {
    for (const [file, value] of Object.entries(config.placements)) {
      if (!object(value)) continue
      if (value.optional !== true || !isText(value.field) || !value.field.trim() ||
          Object.keys(value).some(k => k !== 'field' && k !== 'optional') ||
          value.field === folderKey || (value.field === 'body' && /\.mdx?$/i.test(file)))
        throw Error('Check optional image placement in ' + imageFile)
      config.placements[file] = optional[file] = value.field
    }
  }
  const destinations: Record<string, string> = Object.create(null)
  if (object(config) && object(config.collections)) {
    for (const [file, value] of Object.entries(config.collections)) {
      if (!object(value)) continue
      if (!file.endsWith('.json') || value.destinations !== true || !isText(value.field) ||
          Object.keys(value).some(key => key !== 'field' && key !== 'destinations'))
        throw Error('Check media destinations in ' + imageFile)
      config.collections[file] = destinations[file] = value.field
    }
  }
  checkCatalog(config)
  const { assets, defaults, placements, collections = {}, sources = [] } = config
  return {
    assets,
    defaults,
    placements: byFile(placements),
    optional,
    collections: byFile(collections),
    destinations,
    sources,
    revision,
  }
}

function checkCatalog(config: unknown): asserts config is Rules {
  if (!object(config)) throw Error('Check the local image catalog in ' + imageFile)
  if (Object.hasOwn(config, 'pieces'))
    throw Error('Rename "pieces" to "sources" in ' + imageFile + '. Keep all audio, video and live components in one array')
  const { assets, defaults, placements, collections = {}, sources = [] } = config
  if (
    !object(placements) ||
    !object(collections) ||
    !checkPaths(placements) || !checkPaths(collections) ||
    Object.entries(collections).some(
      ([file, key]) =>
        !(file.endsWith('.json') || (file.toLowerCase().endsWith('.md') && key === 'body')) ||
        file === imageFile ||
        file === defaults ||
        typeof key !== 'string' ||
        !key.trim() ||
        (isText(placements[file]) && [placements[file], ...frameKeys(placements[file])].includes(key)),
    ) ||
    !array(sources) ||
    Object.entries(placements).some(
      ([file, key]) => file === defaults || typeof key !== 'string' || !key,
    ) ||
    !array(assets) ||
    !assets.every(object) ||
    (assets.length
      ? !path(defaults) || !defaults.endsWith('.json')
      : defaults !== undefined ||
        Object.keys(placements).length > 0 ||
        !Object.keys(collections).length ||
        config.sources === undefined ||
        Object.keys(config).some(
          (key) => !['assets', 'placements', 'collections', 'sources'].includes(key),
        )) ||
    new Set(assets.map((a) => a.id)).size !== assets.length ||
    new Set(assets.map((a) => a.key)).size !== assets.length ||
    assets.some(
      ({ id, key, src, thumbnail, width, height, optionalDefaults }) =>
        (optionalDefaults !== undefined && optionalDefaults !== true) ||
        typeof id !== 'string' ||
        !id.trim() ||
        /[\r\n]/.test(id) ||
        typeof key !== 'string' ||
        !/^[a-zA-Z][a-zA-Z0-9_-]*$/.test(key) ||
        typeof src !== 'string' ||
        !src.startsWith('/') ||
        !path(src.slice(1)) ||
        (thumbnail !== undefined &&
          (typeof thumbnail !== 'string' || !thumbnail.startsWith('/') || !path(thumbnail.slice(1)))) ||
        ![width, height].every((n) => typeof n === 'number' && Number.isSafeInteger(n) && n > 0),
    )
  )
    throw Error('Check the local image catalog in ' + imageFile)
  for (const asset of assets) {
    if (!validAlternateImage(asset))
      throw Error('Use a distinct light or dark image with the same kind and dimensions for ' + asset.id)
  }
  const ids = new Set(assets.map((a) => a.id))
  for (const source of sources) {
    if (!object(source) || !isMediaSourceKind(source.kind))
      throw Error('Use Live, Video or Audio for registered media in ' + imageFile)
    if (Object.keys(source).some((key) => !['id', 'label', 'kind', 'thumbnail', 'views', 'alternate'].includes(key)))
      throw Error('Unsupported media source option in ' + imageFile)
    if (!validAlternatePoster(source)) throw Error('Check the light and dark thumbnails in ' + imageFile)
    if (!validViews(source.kind, source.views)) throw Error('Check live view IDs and labels in ' + imageFile)
    const { id, label, thumbnail } = source
    if (
      typeof id !== 'string' ||
      !id ||
      id.trim() !== id ||
      /[\r\n\0]/.test(id) ||
      typeof label !== 'string' ||
      !label.trim() ||
      /[\r\n\0]/.test(label) ||
      (thumbnail !== undefined &&
        (typeof thumbnail !== 'string' || !thumbnail.startsWith('/') || !path(thumbnail.slice(1))))
    )
      throw Error('Check the media ID, label and local thumbnail in ' + imageFile)
    if (ids.has(id)) throw Error('Duplicate media ID in ' + imageFile)
    ids.add(id)
  }
}

type Catalog = NonNullable<Awaited<ReturnType<typeof imageRules>>>
// Preview hints belong to one mounted editor. Saves and builds always read the bytes.
export type ImageCache = Map<string, { stamp: string; hash: string }>

// Preview paths are data. Never follow a link out of public or load host code.
export async function checkThumbnails(root: string, items: readonly { thumbnail?: string; alternate?: { thumbnail?: string } }[]) {
  const paths = new Set(items.flatMap(item => [item.thumbnail, item.alternate?.thumbnail]))
  paths.delete(undefined)
  if (!paths.size) return
  const project = await openRoot(root, { symlinks: 'reject', hardlinks: 'reject' })
  for (const path of paths) {
    try {
      const { handle } = await project.open('public' + path)
      await handle.close()
    } catch {
      throw Error('Expected an unlinked thumbnail in public at ' + path)
    }
  }
}

export async function mediaHasher(root: string, preview?: ImageCache) {
  const maxBytes = 64 * 1024 * 1024
  const project = await openRoot(root, { symlinks: 'reject', hardlinks: 'reject', maxBytes })
  return async function hash(src: string) {
    const { handle } = await project.open('public' + src)
    try {
      const stamp = async () => {
        const { dev, ino, size, mtimeNs, ctimeNs } = await handle.stat({ bigint: true })
        return [dev, ino, size, mtimeNs, ctimeNs].join(':')
      }
      const before = await stamp()
      const cached = preview?.get(src)
      if (cached?.stamp === before) return cached.hash
      const sum = createHash('sha256')
      const stream = handle.createReadStream({ autoClose: false, highWaterMark: 256 * 1024, end: maxBytes })
      for await (const chunk of stream) sum.update(chunk)
      if (stream.bytesRead > maxBytes || before !== (await stamp()))
        throw Error('Image changed or exceeds 64 MiB')
      const hash = sum.digest('hex')
      preview?.set(src, { stamp: before, hash })
      return hash
    } finally {
      await handle.close()
    }
  }
}

export async function originals(root: string, rules: Catalog, preview?: ImageCache) {
  if (!rules.assets.length) return []
  const hash = await mediaHasher(root, preview)
  // Bound open files and in-flight buffers even for large catalogs.
  const result: ImageAsset[] = []
  for (let i = 0; i < rules.assets.length; i += 4) {
    const batch = await Promise.all(
      rules.assets.slice(i, i + 4).map(async (asset) => {
        const { key, id, src, thumbnail, width, height } = asset
        const revision = digest(JSON.stringify([id, width, height, await hash(src)]))
        const alt = asset.alternate
        const alternate = alt && {
          ...alt,
          revision: digest(JSON.stringify([await hash(alt.src), alt.thumbnail && await hash(alt.thumbnail)])),
        }
        return { key, id, src, ...(thumbnail && { thumbnail }), width, height, revision, ...(alternate && { alternate }) }
      }),
    )
    result.push(...batch)
  }
  return result
}

// Title and folder are sparse editorial metadata. Sites opt in by exposing the fields.
// Imported pictures also need no framing defaults until the first edit.
export function optionalFields(rules: Catalog | undefined, file: string) {
  if (!rules) return
  if (mediaKey(rules.optional, file)) return new Set(imageKeys(rules, file))
  if (file !== rules.defaults) return
  return new Set([
    folderKey,
    ...rules.sources.flatMap(mediaSourceFields),
    ...rules.assets.flatMap(({ key, optionalDefaults }) => [
      key + 'Title',
      ...(optionalDefaults ? [...frameKeys(key), key + 'Credit'] : []),
    ]),
  ])
}

export function imageKeys(rules: Catalog, file: string) {
  if (file === rules.defaults) return rules.assets.flatMap((a) => frameKeys(a.key))
  const key = mediaKey(rules.placements, file)
  return key ? [key, ...frameKeys(key)] : []
}

export function validateFrames(rules: Catalog, file: string, assets: ImageAsset[], values: Values) {
  if (file === rules.defaults) {
    if (values[folderKey] !== undefined) readFolders(values[folderKey])
    for (const asset of assets) readFrame(values, asset.key, asset)
  } else {
    const key = mediaKey(rules.placements, file)
    if (!key) throw Error('Missing image placement in ' + file)
    if (values[key] === '' && mediaKey(rules.optional, file)) {
      if (frameKeys(key).some(k => values[k] !== '')) throw Error('Clear framing for empty ' + key)
      return
    }
    const asset = assets.find((a) => a.id === values[key])
    if (!asset) throw Error('Unknown image for ' + key)
    readFrame(values, key, asset)
  }
}

// File API, CLI and editor all check the proposed complete group before writing.
export async function checkImages(
  root: string,
  file: string,
  field: (name: string) => { value: string | boolean },
  snapshot?: Catalog | null,
) {
  const rules = snapshot === undefined ? await imageRules(root) : snapshot
  if (!rules) return
  if (file === imageFile) throw Error('Edit the image catalog directly')
  const keys = imageKeys(rules, file)
  if (file === rules.defaults) keys.push(folderKey)
  const media = mediaKey(rules.collections, file)
  if (!keys.length && !media) return rules.revision
  const rows = media ? mediaRows(String(field(media).value), file.toLowerCase().endsWith('.md')) : []
  const data = Object.fromEntries(keys.map((key) => [key, field(key).value]))
  // Only open originals used by this page.
  const cover = mediaKey(rules.placements, file)
  const selected = cover && data[cover]
  const scope =
    file === rules.defaults
      ? rules
      : {
          ...rules,
          assets: rules.assets.filter((a) => a.id === selected || rows.some((row) => row.ref === a.id)),
        }
  const assets = await originals(root, scope)
  if (keys.length) validateFrames(rules, file, assets, data)
  checkPlacements(rows, assets, rules.sources, !!rules.destinations[file])
  return digest(rules.revision + JSON.stringify(assets))
}

export async function readImageRevision(root: string) {
  const rules = await imageRules(root)
  if (!rules) return
  return scanCatalog(root, rules)
}

export function verifyImages(root: string) {
  return operation(root, 'images.check', imageFile, () => readImageRevision(root))
}

// The browser maps files to routes. The CLI keeps the source paths.
export function mediaUses(
  rules: Catalog,
  file: string,
  data: Values,
  use?: (id: string, key: string, placement?: string, view?: string) => void,
) {
  const cover = mediaKey(rules.placements, file)
  const media = mediaKey(rules.collections, file)
  if (cover) {
    if (typeof data[cover] !== 'string') throw Error('Expected a cover ID in ' + file)
    if (data[cover] !== '') use?.(data[cover], cover)
  }
  if (!media) return []
  if (typeof data[media] !== 'string') throw Error('Expected a media collection in ' + file)
  const rows = mediaRows(data[media], file.toLowerCase().endsWith('.md'))
  for (const row of rows) use?.(row.ref, media, row.key, row.view)
  return rows
}

// Impact inspection reads only placement data. A missing original or invalid crop
// must not prevent finding the files that would need a repair.
export async function mediaFiles(root: string, rules: Catalog) {
  const files = new Set<string>()
  for (const key of new Set([...Object.keys(rules.placements), ...Object.keys(rules.collections)])) {
    const dir = directory(key)
    if (!dir) files.add(key)
    else for await (const file of sourceFiles(root, resolve(root, dir), '.md'))
      files.add(relative(root, file).split(sep).join('/'))
  }
  return files
}

export async function readMediaFile(root: string, rules: Catalog, file: string, inspect = false) {
  const media = mediaKey(rules.collections, file)
  const cover = mediaKey(rules.placements, file)
  const keys = inspect ? (cover ? [cover] : []) : imageKeys(rules, file)
  if (file === rules.defaults && !inspect) keys.push(folderKey)
  const source = await sourceFile(root, resolve(root, file), media ? [...keys, media] : keys).read(
    media,
    optionalFields(rules, file),
  )
  return { ...source, keys }
}

// Recheck new Trash requests against saved placements at preview and commit.
// Existing references always resolve, including host-specific uses outside the catalog.
export async function checkTrash(root: string, rules: Catalog, before: unknown, after: unknown) {
  const saved = readFolders(before).trash
  const keys = trashKeys(rules)
  const added = new Set<string>()
  for (const [id, key] of readFolders(after).trash) {
    if (saved.get(id) === key) continue
    if (keys.get(id) !== key) throw Error('Check the items being moved to Trash')
    added.add(id)
  }
  if (!added.size) return
  for (const file of await mediaFiles(root, rules)) {
    const { data } = await readMediaFile(root, rules, file, true)
    mediaUses(rules, file, data, (id) => {
      if (added.has(id)) throw Error('An item being moved to Trash is in use')
    })
  }
}

export async function scanCatalog(root: string, rules: Catalog) {
  await checkThumbnails(root, [...rules.assets, ...rules.sources])
  const assets = await originals(root, rules)
  const revisions = [rules.revision, ...assets.flatMap(a => a.alternate ? [a.revision, a.alternate.revision] : [a.revision])]
  const files = await mediaFiles(root, rules)
  if (rules.defaults) files.add(rules.defaults)
  for (const file of files) {
    const { data, revision, keys } = await readMediaFile(root, rules, file)
    if (keys.length) validateFrames(rules, file, assets, data)
    const rows = mediaUses(rules, file, data)
    checkPlacements(rows, assets, rules.sources, !!rules.destinations[file])
    revisions.push(revision)
  }
  return digest(JSON.stringify(revisions))
}
