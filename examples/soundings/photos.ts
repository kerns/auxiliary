import { previewCards } from './sharing/preview.js'
import { access } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { Plugin } from 'vite'
import { openMedia } from 'vite-plugin-auxiliary/media'
import sharp from 'sharp'
import { cards, renderCard } from './social.js'

// Only the client build emits files. The later prerender must find those exact candidates.
export function photos(
  assets: { id: string; key: string; src: string; width: number; height: number }[],
): Plugin {
  const name = 'virtual:soundings/photos'
  let root: string
  let build = false
  let ssr = false
  return {
    name: 'soundings-photos',
    configResolved(config) {
      root = config.root
      build = config.command === 'build'
      ssr = !!config.build.ssr
    },
    configureServer(server) {
      server.middlewares.use(previewCards(server, assets))
      server.middlewares.use(async (req, res, next) => {
        const card = cards.get(req.url?.split('?')[0] ?? '')
        if (!card || (req.method !== 'GET' && req.method !== 'HEAD')) return next()
        try {
          const image = await renderCard(root, assets, card)
          res.setHeader('Content-Type', 'image/png')
          res.setHeader('Cache-Control', 'no-store')
          res.end(image)
        } catch (error) {
          next(error)
        }
      })
    },
    async generateBundle() {
      if (ssr) return
      for (const [path, card] of cards) {
        this.emitFile({
          type: 'asset',
          fileName: path.slice(1),
          source: await renderCard(root, assets, card),
        })
      }
    },
    resolveId(id) {
      if (id === name) return '\0' + id
    },
    async load(id) {
      if (id !== '\0' + name) return
      if (!build) return 'export default {}'
      const media = openMedia(root, { sharp })
      const sets: Record<string, string> = {}
      const emitted = new Set<string>()
      for (const asset of assets) {
        if (!asset.src.startsWith('/photos/') || !asset.src.endsWith('.webp')) continue
        const widths = [640, 1280, 1920].filter((w) => w < asset.width)
        if (!widths.length) continue
        const source = { id: asset.id, path: 'public' + asset.src }
        const result = ssr
          ? await media.inspect(source)
          : await media.render(source, { asset: source.id }, { widths, format: 'webp', quality: 84 })
        const { original } = result
        if (original.width !== asset.width || original.height !== asset.height)
          throw Error('Check the dimensions of ' + asset.src)
        const path = (w: number) => 'resized/' + original.sha256 + '-' + w + '.webp'
        if ('outputs' in result) {
          for (const output of result.outputs) {
            const fileName = path(output.width)
            if (emitted.has(fileName)) continue
            emitted.add(fileName)
            this.emitFile({ type: 'asset', fileName, source: output.data })
          }
        } else {
          for (const w of widths) await access(resolve(root, 'dist/site', path(w)))
        }
        sets[asset.src] = [
          ...widths.map((w) => '/' + path(w) + ' ' + w + 'w'),
          asset.src + ' ' + asset.width + 'w',
        ].join(', ')
      }
      return 'export default ' + JSON.stringify(sets)
    },
  }
}
