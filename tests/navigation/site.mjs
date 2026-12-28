import { createHash, randomUUID } from 'node:crypto'
import { lstat, readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { storyPath } from '../../examples/soundings/catalog.js'
import { patchRows, readRows } from './rows.mjs'

const require = createRequire(new URL('../../packages/vite-plugin/package.json', import.meta.url))
const { acquireFileLock } = require('@openclaw/fs-safe/file-lock')
const { replaceFileAtomic } = require('@openclaw/fs-safe/atomic')

function external(url) {
  if (
    typeof url !== 'string' ||
    !/^https?:\/\/[^/]/i.test(url) ||
    /[\s\p{Cc}\\]/u.test(url) ||
    !URL.canParse(url)
  )
    throw Error('Invalid external URL')
  const target = new URL(url)
  if (target.username || target.password) throw Error('Invalid external URL')
  return url
}

// Soundings chooses which stories have routes, including ones absent from the menu.
export function project(menu, catalog) {
  const routes = new Map()
  for (const { id, slug, published } of readRows(catalog, 'stories')) {
    if (typeof published !== 'boolean' || typeof slug !== 'string' || !/^[a-z0-9-]+$/.test(slug))
      throw Error('Invalid story')
    routes.set(id, published ? storyPath(slug) : null)
  }
  const paths = [...routes.values()].filter(Boolean)
  if (new Set(paths).size !== paths.length) throw Error('Duplicate story route')
  const sitemap = paths.map((path) => '<url><loc>https://soundings.example' + path + '</loc></url>').join('')
  const links = readRows(menu, 'menu').map((item) => {
    const { id, page, label, url } = item
    if (typeof label !== 'string' || !label.trim()) throw Error('Missing label for ' + id)
    if (Object.hasOwn(item, 'page') === Object.hasOwn(item, 'url')) throw Error('Choose one target for ' + id)
    if (Object.hasOwn(item, 'url')) return { label, href: external(url) }
    if (!routes.has(page)) throw Error('Missing page for ' + id)
    if (!routes.get(page)) throw Error('Unpublished page for ' + id)
    return { label, href: routes.get(page) }
  })
  return {
    paths,
    sitemap: '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' + sitemap + '</urlset>',
    links,
  }
}

// Only two fixed files in a private temporary directory. Pin both to the
// opened revision, since a page can disappear while the menu stays unchanged.
export function site(root) {
  const file = join(root, 'menu.json')
  async function read(path) {
    const info = await lstat(path)
    if (!info.isFile() || info.nlink !== 1) throw Error('Expected unlinked file')
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(await readFile(path))
  }

  async function open(expected) {
    const catalog = await read(join(root, 'stories.json'))
    const menu = await read(file)
    const revision = createHash('sha256').update(catalog).update('\0').update(menu).digest('hex')
    if (expected !== undefined && expected !== revision) throw Error('Stale menu or stories')
    return { menu, catalog, revision, visitor: project(menu, catalog) }
  }

  async function save(change, revision) {
    if (!revision) throw Error('Missing revision')
    const lock = await acquireFileLock(file, {
      payload: () => ({ pid: process.pid }),
      reentrantOwner: randomUUID(),
      timeoutMs: 1500,
    })
    try {
      const current = await open(revision)
      const content = patchRows(current.menu, 'menu', change)
      if (content === current.menu) return current
      project(content, current.catalog)
      await replaceFileAtomic({
        filePath: file,
        content,
        dirMode: 'preserve',
        preserveExistingMode: true,
        syncTempFile: true,
        syncParentDir: true,
        destinationHardlinks: 'reject',
        beforeRename: async () => {
          if (!(await lock.verifyStillHeld())) throw Error('Lost lock')
          await open(revision)
        },
      })
      const after = await open()
      if (after.menu !== content || after.catalog !== current.catalog) throw Error('Changed after save')
      return after
    } finally {
      await lock.release()
    }
  }
  return { open, save }
}
