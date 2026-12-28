import type { IncomingMessage } from 'node:http'
import type { Connect, ViteDevServer } from 'vite'
import { sections } from '../catalog.js'
import { renderSharing, settings } from '../social.js'
import { cardFor, isSection } from './cards.js'

const base = '/preview-sharing/'
const sectionFields = ['title', 'sharing'] as const
const storyFields = [...sectionFields, 'collection', 'cover'] as const
export const previewFor = (name: string) => ({
  path: base + name,
  fields: name === 'story' ? storyFields : sectionFields,
})

function hasFields<K extends string>(data: unknown, keys: readonly K[]): data is Record<K, string> {
  return !!data && typeof data === 'object' && !Array.isArray(data) &&
    Object.keys(data).length === keys.length && keys.every(key => Object.hasOwn(data, key)) &&
    Object.values(data).every(value => typeof value === 'string' && value.length <= 512)
}

async function proposedCard(root: string, name: string, req: IncomingMessage) {
  const chunks: Buffer[] = []
  let length = 0
  for await (const chunk of req) {
    length += chunk.length
    if (length > 8192) throw Error()
    chunks.push(chunk)
  }
  const data: unknown = JSON.parse(Buffer.concat(chunks).toString())
  if (isSection(name) && hasFields(data, sectionFields)) {
    const path = sections[name]
    return cardFor({ [path]: data }, path)
  }
  if (name !== 'story' || !hasFields(data, storyFields) || !isSection(data.collection) || !data.sharing) throw Error()
  const { collection } = data
  const path = sections[collection]
  const section = await settings(root, path.slice(1) + '.json')
  if (typeof section.sharing !== 'string') throw Error()
  return cardFor({
    [path]: { title: collection, sharing: section.sharing },
    '/journal/preview': data,
  }, '/journal/preview')
}

function isPageMap(data: unknown): data is Parameters<typeof cardFor>[0] {
  return !!data && typeof data === 'object' && !Array.isArray(data) &&
    Object.values(data).every((page: unknown) => !!page && typeof page === 'object' &&
      'title' in page && typeof page.title === 'string' &&
      (!('sharing' in page) || typeof page.sharing === 'string') &&
      (!('collection' in page) || typeof page.collection === 'string') &&
      (!('cover' in page) || typeof page.cover === 'string'))
}

export function previewCards(server: ViteDevServer, assets: Parameters<typeof renderSharing>[1]): Connect.NextHandleFunction {
  const { root } = server.config
  let active = 0
  return async (req, res, next) => {
    const url = req.url ?? ''
    const preview = url.startsWith(base)
    if (!preview && !/^\/social\/(collections|journal)(?:\/[\w-]+)+\.png$/.test(url)) return next()
    const host = req.headers.host ?? ''
    const local = /^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/.test(host)
    const origin = (local && !server.config.server.https ? 'http://' : 'https://') + host
    res.setHeader('Cache-Control', 'no-store')
    if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress ?? '') ||
      (!local && process.env.AUXILIARY_PREVIEW_ORIGIN !== origin) ||
      (preview ? req.method !== 'POST' || req.headers.origin !== origin ||
        req.headers['content-type'] !== 'application/json' || req.headers['x-auxiliary'] !== 'editor'
        : req.method !== 'GET' && req.method !== 'HEAD')) return res.writeHead(403).end()
    if (active >= 4) return res.writeHead(429).end()
    active++
    try {
      async function publishedCard() {
        const pages: unknown = (await server.ssrLoadModule('virtual:aux/pages')).default
        if (!isPageMap(pages)) throw Error()
        const path = url.slice('/social'.length, -'.png'.length)
        if (!Object.hasOwn(pages, path)) return
        const card = cardFor(pages, path)
        return card.src === url ? card : undefined
      }
      const card = preview ? await proposedCard(root, url.slice(base.length), req) : await publishedCard()
      if (!card) return res.writeHead(404).end()
      if (card.issue) return res.writeHead(422).end()
      const png = await renderSharing(root, assets, card)
      res.writeHead(200, { 'Content-Type': 'image/png' }).end(png)
    } catch {
      res.writeHead(422).end()
    } finally {
      active--
    }
  }
}
