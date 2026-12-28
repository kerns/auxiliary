import type { Format, Sharp } from './media.js'

export const photoLimit = 16 * 1024 * 1024

export async function checkOutput(sharp: Sharp, data: Buffer, width: number, height: number, format: Format) {
  const made = await sharp(data).metadata()
  const type = made.format === 'heif' && made.compression === 'av1' ? 'avif' : made.format
  if (type !== format || made.width !== width || made.height !== height)
    throw Error('Sharp returned an unexpected image')
  if (made.exif || made.icc || made.iptc || made.xmp || made.orientation)
    throw Error('Sharp kept metadata in the output')
}

// Reject other decoders (especially SVG) before asking libvips to inspect the file.
function raster(data: Buffer) {
  if (data.subarray(0, 3).equals(Buffer.from([255, 216, 255]))) return 'jpeg'
  if (data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return 'png'
  if (data.toString('latin1', 0, 4) === 'RIFF' && data.toString('latin1', 8, 12) === 'WEBP') return 'webp'
  return undefined
}

export async function preparePhoto(input: Buffer, sharp: Sharp) {
  if (!Buffer.isBuffer(input) || input.length > photoLimit) throw Error('Choose a photo up to 16 MiB')
  const bytes = Buffer.from(input)
  const format = raster(bytes)
  if (!format) {
    const { staticSvg } = await import('./static-svg.js')
    try {
      return staticSvg(bytes)
    } catch {
      throw Error('Choose a supported image or export a static SVG with simple shapes and solid colors')
    }
  }
  const decode = () => sharp(bytes, { autoOrient: true, failOn: 'warning', limitInputPixels: 50_000_000 })
  const info = await decode().metadata()
  if (info.format !== format || (info.pages ?? 1) !== 1 || !info.autoOrient)
    throw Error('Choose a still photo')
  const { width, height } = info.autoOrient
  if (Math.max(width, height) > 16384 || Math.min(width, height) < 1)
    throw Error('Check the dimensions of this photo')

  async function render(edge: number, quality: number) {
    const scale = Math.min(1, edge / Math.max(width, height))
    const scaled = (n: number) => Math.max(1, Math.round(n * scale))
    const size = { width: scaled(width), height: scaled(height) }
    const data = await decode()
      .timeout({ seconds: 15 })
      .resize({ ...size, fit: 'fill' })
      .toFormat('webp', { quality })
      .toBuffer()
    await checkOutput(sharp, data, size.width, size.height, 'webp')
    return { ...size, data }
  }
  const master = await render(3200, 90)
  const thumbnail = await render(360, 80)
  return { ...master, thumbnail: thumbnail.data, format: 'webp' as const }
}
