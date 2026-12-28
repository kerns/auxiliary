import { createHash } from 'node:crypto'
import { isAbsolute } from 'node:path'
import { FsSafeError } from '@openclaw/fs-safe/errors'
import { root as openRoot } from '@openclaw/fs-safe/root'
import { checkOutput } from './photo.js'
import { operation } from './log.js'
import { Conflict } from './source.js'

import { focusInCrop, pixels, whole, type Crop, type Focal } from './framing.js'
export { previewFrame } from './framing.js'
export type { Crop, Focal } from './framing.js'
export type Format = 'jpeg' | 'png' | 'webp' | 'avif'

/** A resolved record. The site owns IDs. The path is project-relative and can change. */
export type Asset = { id: string; path: string; credit?: string }
/** The original a person framed. Store it beside the crop and focal point. */
export type Base = { asset: string; sha256: string; width: number; height: number; orientation: number }
export type Placement = { asset: string; focal?: Focal; crop?: Crop; base?: Base }

export type Original = Base & { path: string; bytes: number; format: Format }
/** default: nothing framed. unknown: framed without a base. review: needs a person. */
export type Status = 'default' | 'current' | 'unknown' | 'review'
export type Review = {
  status: Status
  reasons: ('missing-base' | 'original-changed' | 'focal-outside-crop')[]
  focal: { value: Focal; explicit: boolean }
  crop: { value: Crop; explicit: boolean }
}
export type Output = { width: number; height: number; format: Format; sha256: string; data: Buffer }

type Metadata = {
  format?: string
  compression?: string
  pages?: number
  hasAlpha?: boolean
  width?: number
  height?: number
  orientation?: number
  autoOrient?: { width: number; height: number }
  exif?: unknown
  icc?: unknown
  iptc?: unknown
  xmp?: unknown
}
interface Pipeline {
  metadata(): Promise<Metadata>
  timeout(options: { seconds: number }): Pipeline
  extract(region: { left: number; top: number; width: number; height: number }): Pipeline
  resize(options: { width: number; height: number; fit: 'fill' }): Pipeline
  toFormat(format: Format, options?: { quality?: number }): Pipeline
  toBuffer(): Promise<Buffer>
}
/** The part of the site's Sharp (0.34 or newer) used here. */
export type Sharp = (
  input: Buffer,
  options?: { autoOrient?: boolean; failOn?: 'warning'; limitInputPixels?: number },
) => Pipeline

export type MediaOptions = { sharp: Sharp; maxBytes?: number; maxPixels?: number }
export type RenderOptions = { widths: readonly number[]; format?: Format; quality?: number }

const formats: readonly Format[] = ['jpeg', 'png', 'webp', 'avif']
const supported = (format: unknown): format is Format => formats.some((value) => value === format)
const digest = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex')
const positive = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value > 0
const validId = (id: unknown): id is string =>
  typeof id === 'string' && id !== '' && id.trim() === id && !/[\r\n\0]/.test(id)

function validPath(path: unknown): path is string {
  return (
    typeof path === 'string' &&
    !isAbsolute(path) &&
    !/[\\\p{Cc}]|^[a-z]:/iu.test(path) &&
    path.split('/').every((part) => part && part !== '.' && part !== '..')
  )
}

function checkAsset({ id, path, credit }: Asset): Asset {
  if (!validId(id)) throw Error('Give the asset a permanent ID')
  if (!validPath(path)) throw Error('Use a project-relative path for the original')
  if (credit !== undefined && typeof credit !== 'string') throw Error('Expected credit as text')
  return { id, path, ...(credit !== undefined && { credit }) }
}

function numbers(value: unknown, length: number): value is number[] {
  return (
    Array.isArray(value) &&
    value.length === length &&
    [...value].every((n) => Number.isFinite(n) && n >= 0 && n <= 1)
  )
}

// Copy what we check. The caller can reuse its record while Sharp is working.
function checkPlacement({ asset, focal, crop, base }: Placement, id: string): Placement {
  if (asset !== id) throw Error('The placement uses a different asset')
  if (focal !== undefined && !numbers(focal, 2)) throw Error('Use a focal point of [x, y] from 0 to 1')
  if (crop !== undefined && (!numbers(crop, 4) || crop[2] <= crop[0] || crop[3] <= crop[1]))
    throw Error('Use a crop of [left, top, right, bottom] from 0 to 1')
  if (
    base !== undefined &&
    (base === null ||
      !validId(base.asset) ||
      !/^[a-f0-9]{64}$/.test(base.sha256) ||
      !positive(base.width) ||
      !positive(base.height) ||
      !positive(base.orientation) ||
      base.orientation > 8)
  )
    throw Error('Check the asset, SHA-256, width, height and orientation in the framing base')
  return {
    asset,
    ...(focal && { focal: [focal[0], focal[1]] as const }),
    ...(crop && { crop: [crop[0], crop[1], crop[2], crop[3]] as const }),
    ...(base && { base: { ...base } }),
  }
}

// Report stored framing as it is. Never move it to suit another image or crop.
function review({ focal, crop, base }: Placement, original: Original): Review {
  const edges = crop ?? whole
  const { point, outside } = focusInCrop(edges, focal)
  const reasons: Review['reasons'] = []
  const framed = focal !== undefined || crop !== undefined
  if (base) {
    if (
      base.asset !== original.asset ||
      base.sha256 !== original.sha256 ||
      base.width !== original.width ||
      base.height !== original.height ||
      base.orientation !== original.orientation
    )
      reasons.push('original-changed')
  } else if (framed) reasons.push('missing-base')
  if (outside) reasons.push('focal-outside-crop')
  const status = !reasons.length
    ? base
      ? 'current'
      : 'default'
    : reasons.every((reason) => reason === 'missing-base')
      ? 'unknown'
      : 'review'
  return {
    status,
    reasons,
    focal: { value: point, explicit: focal !== undefined },
    crop: { value: edges, explicit: crop !== undefined },
  }
}

function checkRender({ widths, format = 'webp', quality }: RenderOptions) {
  if (!Array.isArray(widths) || !widths.length || widths.length > 20 || ![...widths].every(positive))
    throw Error('Choose 1 to 20 widths in whole pixels')
  if (!supported(format)) throw Error('Choose jpeg, png, webp or avif')
  if (quality !== undefined && (format === 'png' || !positive(quality) || quality > 100))
    throw Error('Use a quality from 1 to 100 with jpeg, webp or avif')
  return { widths: [...widths], format, quality }
}

/**
 * Trusted local scripts only. Reads originals and returns results in memory.
 * The site passes its own Sharp, resolves IDs and decides what to store.
 */
export function openMedia(root: string, options: MediaOptions) {
  const { sharp, maxBytes = 64 * 1024 * 1024, maxPixels = 100_000_000 } = options
  if (!isAbsolute(root)) throw Error('Use an absolute project root')
  if (typeof sharp !== 'function') throw Error('Pass the Sharp installed in this site')
  if (!positive(maxBytes) || !positive(maxPixels)) throw Error('Use whole numbers for the media limits')

  async function read(path: string) {
    try {
      const project = await openRoot(root, { symlinks: 'reject', hardlinks: 'reject', maxBytes })
      return await project.readBytes(path)
    } catch (error) {
      if (!(error instanceof FsSafeError)) throw error
      // The library's messages can include absolute paths.
      if (error.code === 'not-found') throw Error('Missing original: ' + path)
      if (error.code === 'too-large') throw Error('Original is over ' + maxBytes + ' bytes: ' + path)
      throw Error('Use an unlinked original inside the project (' + error.code + '): ' + path)
    }
  }
  const decode = (bytes: Buffer) =>
    sharp(bytes, { autoOrient: true, failOn: 'warning', limitInputPixels: maxPixels })

  // Hash and decode one buffer, so an ID never describes different pixels.
  async function load({ id, path }: Asset) {
    const bytes = await read(path)
    const meta = await decode(bytes).metadata()
    const format = meta.format === 'heif' && meta.compression === 'av1' ? 'avif' : meta.format
    if (!format || !supported(format)) throw Error('Use a JPEG, PNG, WebP or AVIF original')
    if ((meta.pages ?? 1) > 1) throw Error('Animated and multi-page originals are not supported')
    if (!meta.autoOrient) throw Error('Use Sharp 0.34 or newer')
    const { width, height } = meta.autoOrient
    if (width * height > maxPixels) throw Error('Original is over ' + maxPixels + ' pixels: ' + path)
    const original: Original = {
      asset: id,
      sha256: digest(bytes),
      orientation: meta.orientation ?? 1,
      width,
      height,
      path,
      bytes: bytes.length,
      format,
    }
    return { bytes, original, alpha: meta.hasAlpha === true }
  }

  function run<T>(action: 'media.original' | 'media.review' | 'media.render', asset: Asset, work: () => Promise<T>) {
    return operation(root, action, validPath(asset?.path) ? asset.path : undefined, work)
  }

  return {
    /** Identify the current original. Credit stays apart from its identity. */
    inspect(asset: Asset) {
      return run('media.original', asset, async () => {
        const checked = checkAsset(asset)
        return {
          original: (await load(checked)).original,
          credit: checked.credit,
          metadataRevision: digest(Buffer.from(JSON.stringify({ credit: checked.credit }))),
        }
      })
    },

    /** Compare one use with the current original. Store `base` only after a person accepts the framing. */
    review(asset: Asset, placement: Placement) {
      return run('media.review', asset, async () => {
        const checked = checkAsset(asset)
        const use = checkPlacement(placement, checked.id)
        const { original } = await load(checked)
        const { sha256, width, height, orientation } = original
        const base: Base = { asset: checked.id, sha256, width, height, orientation }
        return { ...review(use, original), original, base }
      })
    },

    /** Return metadata-free images, narrowest first. Widths stop at the crop's own width. */
    render(asset: Asset, placement: Placement, options: RenderOptions) {
      return run('media.render', asset, async () => {
        const checked = checkAsset(asset)
        const use = checkPlacement(placement, checked.id)
        const { widths, format, quality } = checkRender(options)
        const { bytes, original, alpha } = await load(checked)
        const framing = review(use, original)
        if (framing.reasons.length) throw new Conflict('Review framing: ' + framing.reasons.join(', '))
        if (alpha && format === 'jpeg') throw Error('JPEG has no transparency. Choose png, webp or avif')

        const region = pixels(framing.crop.value, original)
        const { left, top } = region
        if (region.width < 1 || region.height < 1) throw Error('Crop is smaller than one pixel')
        const sizes = [...new Set(widths.map((width) => Math.min(width, region.width)))].sort((a, b) => a - b)

        const outputs: Output[] = []
        // One at a time keeps a large original from being decoded many times at once.
        for (const width of sizes) {
          const height = Math.max(1, Math.round((region.height * width) / region.width))
          const data = await decode(bytes)
            .extract(region)
            .resize({ width, height, fit: 'fill' })
            .toFormat(format, quality === undefined ? {} : { quality })
            .toBuffer()
          await checkOutput(sharp, data, width, height, format)
          outputs.push({ width, height, format, sha256: digest(data), data })
        }

        const current = await read(checked.path).catch(() => undefined)
        if (!current || digest(current) !== original.sha256)
          throw new Conflict('Original changed while rendering: ' + checked.path)

        // Where the stored point falls in these outputs, for the site's object-position.
        const [x, y] = framing.focal.value
        const focal: Focal = [
          Math.min(1, Math.max(0, (x * original.width - left) / region.width)),
          Math.min(1, Math.max(0, (y * original.height - top) / region.height)),
        ]
        return { original, focal, outputs }
      })
    },
  }
}

export { openCatalog } from './catalog.js'
