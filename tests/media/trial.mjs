import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { copyFile, mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { identify, inspect, withVerifiedMedia } from './media.mjs'

const gradient = (size, colors) =>
  execFileSync('magick', ['-size', size, 'gradient:' + colors, 'png:-'])

// This site's two views display the crop and place a marker at the focal point.
function render(uses, images) {
  return uses.map(({ data, resolved }) => {
    const { width, height } = data.base
    const [left, top, right, bottom] = resolved.crop.map((v, i) => Math.round(v * (i % 2 ? height : width)))
    const [x, y] = resolved.focal
    const geometry = `${right - left}x${bottom - top}+${left}+${top}`
    const pixels = execFileSync('magick', ['png:-', '-crop', geometry, '-depth', '8', 'rgb:-'], {
      input: images.get(data.asset),
    })
    return { alt: data.alt, marker: [x * width - left, y * height - top], pixels }
  })
}

test('two pages share an original through a move, a correction and a replacement', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'media-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const file = (name) => join(root, name)
  const put = (name, data) => writeFile(file(name), JSON.stringify(data, null, 2) + '\n')
  for (const dir of ['assets', 'originals', 'uses']) await mkdir(file(dir))
  const bytes = gradient('80x40', 'red-blue')
  const base = { asset: 'sunset', ...identify(bytes) }
  const asset = { id: base.asset, path: 'sky.png', sha256: base.sha256, credit: 'Editor' }
  const cover = { asset: asset.id, alt: 'Horizon', base, focal: [0.5, 0.5], crop: [0, 0, 1, 0.75] }
  const inset = { asset: asset.id, alt: 'Last light', base, crop: [0, 0.25, 1, 1] }
  await writeFile(file('originals/sky.png'), bytes)
  await put('assets/photo.json', asset)
  await put('uses/cover.json', cover)
  await put('uses/inset.json', { asset: asset.id, alt: 'Sky' })
  const unframed = (await inspect(root)).uses[1]
  assert.equal(unframed.resolved.status, 'unknown')
  assert.deepEqual(unframed.resolved.crop, [0, 0, 1, 1])
  await put('uses/inset.json', { ...inset, crop: [0, 0, 1.1, 1] })
  await assert.rejects(inspect(root), /Check crop.*inset.json/)
  await put('uses/inset.json', inset)
  const before = await inspect(root)
  const show = (preview) => withVerifiedMedia(root, preview, render)
  assert.equal(before.uses[1].data.focal, undefined)
  assert.deepEqual(before.uses[1].resolved.focal, before.uses[0].data.focal)
  const [first, second] = await show(before)
  assert.notDeepEqual(first.pixels, second.pixels)
  await put('uses/inset.json', { ...inset, focal: [0.25, 0.75], crop: [0, 0.5, 0.5, 1] })
  const changed = await inspect(root)
  const [same, detail] = await show(changed)
  assert.deepEqual(same, first)
  assert.equal(detail.alt, 'Last light')
  assert.deepEqual(detail.marker, [20, 10])
  assert.equal(detail.pixels.length, 40 * 20 * 3)
  assert.deepEqual(changed.uses[0], before.uses[0])
  assert.deepEqual(changed.assets, before.assets)

  await copyFile(file('assets/photo.json'), file('assets/copy.json'))
  await assert.rejects(inspect(root), /Duplicate sunset.*copy.json.*photo.json/)
  await rm(file('assets/copy.json'))
  await put('assets/photo.json', { ...asset, id: 'other' })
  await assert.rejects(inspect(root), /Missing asset sunset.*cover.json/)
  await put('assets/photo.json', { ...asset, credit: 'Artist' })
  const corrected = await inspect(root)
  assert.equal(corrected.assets[0].metadata.credit, 'Artist')
  assert.notEqual(corrected.assets[0].metadata.revision, changed.assets[0].metadata.revision)
  assert.deepEqual(corrected.uses, changed.uses)
  await assert.rejects(show(changed), /before rendering/)

  const moved = file('originals/dusk.png')
  await rename(file('originals/sky.png'), moved)
  await assert.rejects(inspect(root), /ENOENT.*sky.png/)
  const mapping = { ...asset, credit: 'Artist', path: 'dusk.png' }
  await put('assets/photo.json', mapping)
  const relinked = await inspect(root)
  assert.deepEqual(relinked.assets[0].metadata, corrected.assets[0].metadata)
  assert.deepEqual(relinked.uses, corrected.uses)
  assert.deepEqual(await show(relinked), [first, detail])

  // Even an image with unchanged dimensions can make both crops stale.
  await assert.rejects(withVerifiedMedia(root, relinked, async (...args) => {
    const staged = render(...args)
    await writeFile(moved, gradient('80x40', 'green-black'))
    return staged
  }), /during rendering/)
  const drift = await inspect(root)
  assert.equal(drift.assets[0].changed, true)
  assert.deepEqual(drift.uses.map((u) => u.resolved.status), ['review', 'review'])
  await assert.rejects(show(drift), /before rendering/)
  const replacement = gradient('40x80', 'white-blue')
  await writeFile(moved, replacement)
  await put('assets/photo.json', { ...mapping, sha256: identify(replacement).sha256 })
  const replaced = await inspect(root)
  assert.equal(replaced.assets[0].changed, false)
  assert.deepEqual(replaced.uses.map((u) => u.resolved.status), ['review', 'review'])
  await assert.rejects(show(replaced), /Review framing/)
  assert.deepEqual(await readFile(moved), replacement)
})
