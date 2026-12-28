import type { cardFor } from './sharing/cards.js'
import { folio } from './sharing/folio.js'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import sharp from 'sharp'
import { previewFrame } from 'vite-plugin-auxiliary/media'
import { illustrations, socialPath } from './catalog.js'

export const cards = new Map<string, string>(
  [...illustrations, 'default'].map((name) => [socialPath(name), name]),
)
type Picture = { id: string; key: string; src: string; width: number; height: number }
const object = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

export async function settings(root: string, file: string) {
  const values: unknown = JSON.parse(await readFile(join(root, 'content', file), 'utf8'))
  if (!object(values)) throw Error('Check ' + file)
  return values
}

// The catalog checks the original and the saved coordinates at build time.
function coordinates(value: unknown, length: number) {
  if (typeof value !== 'string') throw Error('Check the Open Graph frame')
  const numbers = value.trim().split(/\s+/).map(Number)
  if (numbers.length !== length || !numbers.every((n) => n >= 0 && n <= 1))
    throw Error('Check the Open Graph frame')
  return numbers
}

async function sharedImage(root: string, assets: Picture[]) {
  const site = await settings(root, 'site.json')
  const defaults = await settings(root, 'images.json')
  const asset = assets.find((a) => a.id === site.socialImage)
  const folders = defaults.mediaFolders
  if (!asset || (object(folders) && object(folders.trash) && folders.trash[asset.id] === asset.key))
    throw Error('Check the Open Graph image in Site settings')

  const custom = site.socialImageCrop || site.socialImageFocus
  const values = custom ? site : defaults
  const key = custom ? 'socialImage' : asset.key
  const crop = values[key + 'Crop']
  const focus = values[key + 'Focus']
  const [l, t, r, b] = crop ? coordinates(crop, 4) : [0, 0, 1, 1]
  const [x, y] = focus ? coordinates(focus, 2) : [(l + r) / 2, (t + b) / 2]
  if (l >= r || t >= b || x < l || x > r || y < t || y > b) throw Error('Check the Open Graph frame')
  return { asset, frame: { crop: [l, t, r, b] as const, focal: [x, y] as const } }
}

// A story photo never becomes a sharing image unless the editor chooses it explicitly.
export async function renderCard(root: string, assets: Picture[], name: string) {
  const { asset, frame } =
    name === 'default'
      ? await sharedImage(root, assets)
      : { asset: assets.find((a) => a.id === name && a.src === '/prints/' + a.key + '.svg'), frame: {} }
  if (!asset || !/^\/(prints|photos)\/[\w-]+\.(svg|webp)$/.test(asset.src))
    throw Error('Check the image source for ' + name)
  const [l, t, r, b] = previewFrame(asset, frame, 1200 / 630)
  const source = sharp(join(root, 'public', asset.src), asset.src.endsWith('.svg') ? { density: 144 } : {})
  const { width, height } = await source.metadata()
  const left = Math.round(l * width)
  const top = Math.round(t * height)
  return source
    .extract({ left, top, width: Math.round(r * width) - left, height: Math.round(b * height) - top })
    .resize(1200, 630, { fit: 'cover' })
    .png()
    .toBuffer()
}

export async function renderSharing(root: string, assets: Picture[], card: ReturnType<typeof cardFor>) {
  const art = await renderCard(root, assets, card.cover)
  return card.folio ? folio(root, art, card.folio) : art
}
