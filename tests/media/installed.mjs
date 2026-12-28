// A site installs the packed plugin, adds its own Sharp and uses the public media API.
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { link, mkdir, readFile, readdir, rename, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { install } from '../site.mjs'

test('two uses share an original through a credit edit, a move and a replacement', async (t) => {
  const { root, file, npm, flags } = await install(t)
  // Import from inside the site, so Node resolves the packed public subpath.
  const load = async (name, source) => {
    await writeFile(file(name), source)
    return import(pathToFileURL(file(name)))
  }
  const { openMedia } = await load('media.mjs', "export { openMedia } from 'vite-plugin-auxiliary/media'\n")
  assert.throws(() => openMedia(root, {}), /Pass the Sharp/)
  npm('install', 'sharp@0.35.6', ...flags)
  const { sharp } = await load('sharp.mjs', "export { default as sharp } from 'sharp'\n")
  const media = openMedia(root, { sharp })

  // Stored sideways. Upright it is 40 × 80, red above blue.
  const half = (background) => ({ create: { width: 40, height: 40, channels: 3, background } })
  const photo = (left, right) =>
    sharp({ create: { width: 80, height: 40, channels: 3, background: left } })
      .composite([{ input: half(right), left: 40, top: 0 }])
      .withExif({ IFD0: { Copyright: 'PRIVATE_NOTE' } })
      .withMetadata({ orientation: 6 })
      .jpeg({ quality: 100, chromaSubsampling: '4:4:4' })
      .toBuffer()
  const bytes = await photo('red', 'blue')
  assert.equal((await sharp(bytes).metadata()).orientation, 6)
  await mkdir(file('originals'))
  await writeFile(file('originals/sky.jpg'), bytes)
  const asset = { id: 'sunset', path: 'originals/sky.jpg', credit: 'Editor' }

  const { inspectReferences, openFile } = await load(
    'files.mjs',
    "export * from 'vite-plugin-auxiliary/files'",
  )
  await mkdir(file('assets'))
  const saveJSON = (name, value) => writeFile(file(name), JSON.stringify(value))
  await saveJSON('assets/photo.json', asset)
  const uses = ['cover.json', 'inset.json'].map((file) => ({ file, field: 'asset', kind: 'images' }))
  await saveJSON('auxiliary.refs.json', {
    targets: { images: { directory: 'assets', extension: '.json' } },
    uses,
  })
  const resolveAsset = async () => {
    const report = await inspectReferences(root)
    assert.deepEqual(report.diagnostics, [])
    const [target] = report.targets
    assert.deepEqual(
      report.uses.map((u) => u.target),
      [target.file, target.file],
    )
    const record = openFile(root, { file: target.file, fields: ['id', 'path', 'credit'] })
    const { revision, data } = await record.read()
    assert.equal(revision, target.revision)
    return data
  }
  const { original, credit, metadataRevision } = await media.inspect(asset)
  assert.equal(credit, 'Editor')
  assert.deepEqual([original.width, original.height, original.format], [40, 80, 'jpeg'])

  // Unset and explicitly centered look alike, but only one is a person's choice.
  const unset = await media.review(asset, { asset: 'sunset' })
  assert.equal(unset.status, 'default')
  assert.deepEqual(unset.focal, { value: [0.5, 0.5], explicit: false })
  const centered = await media.review(asset, { asset: 'sunset', focal: [0.5, 0.5] })
  assert.equal(centered.status, 'unknown')
  assert.deepEqual(centered.focal, { value: [0.5, 0.5], explicit: true })

  const { base } = unset
  const cover = { asset: 'sunset', crop: [0, 0, 1, 0.5], focal: [0.25, 0.25], base }
  const inset = { asset: 'sunset', crop: [0, 0.5, 1, 1], focal: [0.5, 0.75], base }
  assert.equal(base.orientation, 6)
  const corner = await media.review(asset, { asset: 'sunset', crop: [0, 0, 0.2, 0.2], base })
  assert.equal(corner.status, 'current')
  assert.deepEqual(corner.focal, { value: [0.1, 0.1], explicit: false })
  const saved = structuredClone([cover, inset])
  await saveJSON('cover.json', cover)
  await saveJSON('inset.json', inset)
  const options = { widths: [400, 20, 10, 20], format: 'png' }
  const show = async (record) => [
    await media.render(record, cover, options),
    await media.render(record, inset, options),
  ]
  const before = await show(await resolveAsset())
  const [top, bottom] = before
  // The crop is 40 wide. 400 stops there, and a repeated width is made once.
  assert.deepEqual(
    top.outputs.map(({ width, height }) => [width, height]),
    [
      [10, 10],
      [20, 20],
      [40, 40],
    ],
  )
  assert.deepEqual(top.focal, [0.25, 0.5])
  assert.deepEqual(bottom.focal, [0.5, 0.5])
  const color = async ({ outputs }) => {
    const { channels } = await sharp(outputs[0].data).stats()
    return channels.slice(0, 3).map(({ mean }) => (mean > 200 ? 1 : mean < 50 ? 0 : mean))
  }
  assert.deepEqual(await color(top), [1, 0, 0])
  assert.deepEqual(await color(bottom), [0, 0, 1])
  for (const { data } of top.outputs) {
    const { exif, orientation } = await sharp(data).metadata()
    assert.deepEqual([exif, orientation], [undefined, undefined])
    assert.ok(!data.includes('PRIVATE_NOTE'))
  }
  for (const format of ['jpeg', 'webp', 'avif']) {
    const { outputs } = await media.render(asset, cover, { widths: [20], format, quality: 70 })
    assert.equal(outputs[0].format, format)
  }

  // Neither a credit nor a path is part of the identity.
  const metadata = openFile(root, { file: 'assets/photo.json', fields: ['credit', 'path'] })
  await metadata.save({ credit: 'Artist' }, await metadata.read())
  const corrected = await resolveAsset()
  assert.equal(corrected.credit, 'Artist')
  const updated = await media.inspect(corrected)
  assert.deepEqual(updated.original, original)
  assert.notEqual(updated.metadataRevision, metadataRevision)
  assert.equal((await media.review(corrected, cover)).status, 'current')
  await rename(file('originals/sky.jpg'), file('originals/dusk.jpg'))
  await assert.rejects(media.inspect(asset), /Missing original: originals\/sky.jpg/)
  await metadata.save({ path: 'originals/dusk.jpg' }, await metadata.read())
  await rename(file('assets/photo.json'), file('assets/cloud.json'))
  const moved = await resolveAsset()
  assert.equal((await media.inspect(moved)).metadataRevision, updated.metadataRevision)
  const after = await show(moved)
  assert.deepEqual(
    after.map(({ outputs }) => outputs),
    before.map(({ outputs }) => outputs),
  )

  // Ambiguous or unsafe inputs stop before any pixels are made.
  await assert.rejects(media.render({ ...moved, id: 'other' }, cover, options), /different asset/)
  await assert.rejects(media.review(moved, { ...cover, crop: [0, 0, 1.1, 1] }), /Use a crop/)
  await assert.rejects(media.review(moved, { ...cover, focal: [0.5] }), /Use a focal point/)
  const outside = { ...cover, focal: [0.5, 0.9] }
  const flagged = await media.review(moved, outside)
  assert.deepEqual([flagged.status, flagged.reasons], ['review', ['focal-outside-crop']])
  assert.deepEqual(flagged.focal.value, outside.focal)
  await assert.rejects(media.render(moved, outside, options), /Review framing/)
  for (const path of ['../dusk.jpg', file('originals/dusk.jpg'), 'originals/../originals/dusk.jpg'])
    await assert.rejects(media.inspect({ ...moved, path }), /project-relative/)
  await symlink(file('originals/dusk.jpg'), file('originals/symbolic.jpg'))
  await assert.rejects(media.inspect({ ...moved, path: 'originals/symbolic.jpg' }), /unlinked original/)
  await symlink(file('originals'), file('alias'))
  await assert.rejects(media.inspect({ ...moved, path: 'alias/dusk.jpg' }), /unlinked original/)
  await symlink(tmpdir(), file('away'))
  await assert.rejects(media.inspect({ ...moved, path: 'away/dusk.jpg' }), /unlinked original|Missing/)
  await link(file('originals/dusk.jpg'), file('originals/hard.jpg'))
  await assert.rejects(media.inspect(moved), /unlinked original/)
  for (const name of ['originals/hard.jpg', 'originals/symbolic.jpg', 'alias', 'away']) await rm(file(name))
  await assert.rejects(openMedia(root, { sharp, maxBytes: 100 }).inspect(moved), /over 100 bytes/)
  await assert.rejects(openMedia(root, { sharp, maxPixels: 100 }).inspect(moved), /pixel/)
  await writeFile(file('drawing.svg'), '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"/>')
  await assert.rejects(media.inspect({ ...moved, path: 'drawing.svg' }), /Use a JPEG/)

  // Nothing above wrote to the original or beside it.
  assert.deepEqual(await readFile(file('originals/dusk.jpg')), bytes)
  assert.deepEqual(await readdir(file('originals')), ['dusk.jpg'])

  // A same-size replacement lands after the original was read. Release nothing.
  const replacement = await photo('lime', 'black')
  const racing = openMedia(root, {
    sharp: (...args) => {
      writeFileSync(file('originals/dusk.jpg'), replacement)
      return sharp(...args)
    },
  })
  await assert.rejects(racing.render(moved, cover, options), /changed while rendering/)
  const stale = await media.review(moved, cover)
  assert.deepEqual([stale.status, stale.reasons], ['review', ['original-changed']])
  assert.deepEqual([stale.crop.value, stale.focal.value], [cover.crop, cover.focal])
  await assert.rejects(media.render(moved, inset, options), /original-changed/)
  // Accepting one use leaves the other waiting.
  const accepted = { ...cover, base: stale.base }
  assert.deepEqual(await color(await media.render(moved, accepted, options)), [0, 1, 0])
  assert.equal((await media.review(moved, inset)).status, 'review')
  assert.deepEqual([cover, inset], saved)
})
