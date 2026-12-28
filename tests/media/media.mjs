// Disposable site adapter. Bind each use to an exact ID, never a path or digest.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { lstat, readFile, readdir, realpath } from 'node:fs/promises'
import { join } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { pageStore } from '../../packages/vite-plugin/dist/page.js'

const digest = (bytes) => createHash('sha256').update(bytes).digest('hex')
const validId = (id) => typeof id === 'string' && /^[a-z0-9-]+$/.test(id)

// The existing reader checks paths, JSON syntax and duplicate keys. Bind
// nested placement data to the same checked revision until it can read objects.
async function* records(root, dir) {
  for (const name of (await readdir(join(root, dir))).sort()) {
    if (!name.endsWith('.json')) continue
    const file = join(dir, name)
    const path = join(root, file)
    const { revision } = await pageStore(root, path, []).inspect()
    const bytes = await readFile(path)
    if (digest(bytes) !== revision) throw Error('Changed while reading ' + file)
    yield { file, revision, data: JSON.parse(new TextDecoder().decode(bytes)) }
  }
}

export function identify(bytes) {
  const size = execFileSync('magick', ['identify', '-format', '%w %h %[orientation]', 'png:-'], {
    input: bytes,
    encoding: 'utf8',
  })
  const [width, height, orientation] = size.split(' ')
  return { sha256: digest(bytes), width: Number(width), height: Number(height), orientation }
}

function framing({ file, data }, original) {
  const { alt, focal = [0.5, 0.5], crop = [0, 0, 1, 1], base } = data
  const unit = (v) => Number.isFinite(v) && v >= 0 && v <= 1
  if (typeof alt !== 'string' || !Array.isArray(focal) || focal.length !== 2 || !focal.every(unit))
    throw Error('Check alt and focal in ' + file)
  if (!Array.isArray(crop) || crop.length !== 4 || !crop.every(unit) || crop[2] <= crop[0] || crop[3] <= crop[1])
    throw Error('Check crop in ' + file)
  const current = { asset: data.asset, ...original }
  const status = !base ? 'unknown' : isDeepStrictEqual(base, current) ? 'current' : 'review'
  return { focal, crop, status }
}

async function scan(root) {
  root = await realpath(root)
  const assets = new Map()
  const images = new Map()
  const uses = []
  for await (const { file, revision, data } of records(root, 'assets')) {
    const { id, path, sha256, credit } = data
    if (!validId(id) || typeof credit !== 'string' || typeof sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(sha256))
      throw Error('Check ID, credit and SHA-256 in ' + file)
    if (assets.has(id)) throw Error('Duplicate ' + id + ' in ' + assets.get(id).file + ' and ' + file)
    if (typeof path !== 'string' || !/^[a-z0-9-]+\.png$/.test(path)) throw Error('Check path in ' + file)
    const source = join(root, 'originals', path)
    const stat = await lstat(source)
    if (!stat.isFile() || stat.nlink !== 1 || (await realpath(source)) !== source)
      throw Error('Expected an unlinked original for ' + file)
    const bytes = await readFile(source)
    const original = identify(bytes)
    const metadata = { credit, revision: digest(credit) }
    assets.set(id, { file, revision, id, path, metadata, original, changed: original.sha256 !== sha256 })
    images.set(id, bytes)
  }
  for await (const use of records(root, 'uses')) {
    const { asset } = use.data
    if (!validId(asset) || !assets.has(asset)) throw Error('Missing asset ' + asset + ' in ' + use.file)
    uses.push({ ...use, resolved: framing(use, assets.get(asset).original) })
  }
  return { report: { assets: [...assets.values()], uses }, images }
}

export async function inspect(root) {
  return (await scan(root)).report
}

// Only release staged output if all inputs still match on both sides.
export async function withVerifiedMedia(root, preview, render) {
  const { report, images } = await scan(root)
  if (!isDeepStrictEqual(report, preview) || report.assets.some((a) => a.changed))
    throw Error('Media changed before rendering')
  if (report.uses.some((use) => use.resolved.status !== 'current')) throw Error('Review framing')
  const result = await render(report.uses, images)
  if (!isDeepStrictEqual(await inspect(root), preview)) throw Error('Media changed during rendering')
  return result
}
