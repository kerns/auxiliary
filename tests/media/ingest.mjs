// Disposable site script. Only the two rendered sizes enter the Vite tree.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  realpath,
  rename,
  rm,
  stat,
  utimes,
  writeFile,
} from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { chromium, webkit } from 'playwright'
import { install } from '../site.mjs'

// A phone held upright. Stored sideways, the upper left contains red then blue.
// Move both blocks a multiple of eight pixels to change the photo without changing its size.
async function photo(sharp, offset) {
  const block = (left, background) => ({
    input: { create: { width: 1008, height: 1512, channels: 3, background } },
    left,
    top: 0,
  })
  return sharp({ create: { width: 4032, height: 3024, channels: 3, background: 'lime' } })
    .composite([block(offset, 'red'), block(offset + 1008, 'blue')])
    .withExif({
      IFD0: { Copyright: 'PRIVATE_NOTE' },
      IFD3: {
        GPSLatitudeRef: 'N',
        GPSLatitude: '1/1 2/1 3/1',
        GPSLongitudeRef: 'W',
        GPSLongitude: '4/1 5/1 6/1',
      },
    })
    .withMetadata({ orientation: 6 })
    .jpeg({ quality: 95, chromaSubsampling: '4:4:4' })
    .toBuffer()
}

test('a private phone photo keeps its identity and upright crop across a move', async (t) => {
  delete process.env.AUXILIARY_DEV
  let server, browser
  t.after(async () => {
    await browser?.close()
    await server?.close()
  })
  const { root, file, npm, flags, createServer } = await install(t)
  npm('install', 'sharp@0.35.6', ...flags)
  await writeFile(
    file('local.mjs'),
    `
    export { default as sharp } from 'sharp'
    export { openMedia } from 'vite-plugin-auxiliary/media'
    export { openFile } from 'vite-plugin-auxiliary/files'
  `,
  )
  const { sharp, openMedia, openFile } = await import(pathToFileURL(file('local.mjs')))
  const vault = await mkdtemp(join(dirname(await realpath(root)), 'aux-private-'))
  t.after(() => rm(vault, { recursive: true, force: true }))
  const privateFile = (name) => join(vault, name)
  await mkdir(privateFile('staging'))
  await mkdir(privateFile('library'))
  const media = openMedia(vault, { sharp })

  // No filename controls a path. Test-only arguments allow cancellation and a forced collision.
  async function ingest(upload, confirm = () => true, id = randomUUID()) {
    const stage = await mkdtemp(privateFile('staging/photo-'))
    let committed = false
    try {
      const path = 'original.jpg'
      await writeFile(join(stage, path), await upload.bytes(), { flag: 'wx' })
      const { original, outputs } = await media.render(
        { id, path: 'staging/' + basename(stage) + '/' + path },
        { asset: id },
        { widths: [160] },
      )
      if (original.format !== 'jpeg') throw Error('Choose a JPEG')
      if (!(await confirm(outputs[0]))) return
      await writeFile(join(stage, 'photo.json'), JSON.stringify({ id, title: upload.name, path }), {
        flag: 'wx',
      })
      // One rename on the same filesystem exposes both files. Existing albums are nonempty.
      await rename(stage, privateFile('library/' + id))
      committed = true
      return id
    } finally {
      if (!committed) await rm(stage, { recursive: true, force: true })
    }
  }

  const bytes = await photo(sharp, 16)
  const replacement = await photo(sharp, 1024)
  assert.equal(bytes.length, replacement.length)
  const pick = (buffer) => new File([buffer], 'IMG_0001.JPG')
  const [id, other] = await Promise.all([ingest(pick(bytes)), ingest(pick(replacement))])
  assert.notEqual(id, other)
  const canceled = await ingest(pick(bytes), async ({ data }) => {
    const thumb = await sharp(data).metadata()
    assert.deepEqual([thumb.width, thumb.height, thumb.exif], [160, 213, undefined])
    return false
  })
  assert.equal(canceled, undefined)
  await assert.rejects(ingest(pick(bytes.subarray(0, bytes.length / 2))))
  await assert.rejects(ingest(pick(replacement), undefined, id), { code: /ENOTEMPTY|EEXIST/ })
  assert.deepEqual(await readdir(privateFile('staging')), [])
  assert.deepEqual((await readdir(privateFile('library'))).sort(), [id, other].sort())
  for (const [key, expected] of [
    [id, bytes],
    [other, replacement],
  ]) {
    const dir = privateFile('library/' + key)
    assert.deepEqual((await readdir(dir)).sort(), ['original.jpg', 'photo.json'])
    assert.deepEqual(await readFile(join(dir, 'original.jpg')), expected)
    assert.deepEqual(JSON.parse(await readFile(join(dir, 'photo.json'))), {
      id: key,
      title: 'IMG_0001.JPG',
      path: 'original.jpg',
    })
  }

  const folder = 'library/' + id + '/'
  const gps = execFileSync(
    'magick',
    ['identify', '-format', '%[EXIF:GPSLatitude] %[EXIF:GPSLongitude]', privateFile(folder + 'original.jpg')],
    { timeout: 5000, encoding: 'utf8' },
  )
  assert.equal(gps, '1/1,2/1,3/1 4/1,5/1,6/1')
  const record = openFile(vault, { file: folder + 'photo.json', fields: ['id', 'title', 'path'] })
  async function resolve() {
    const { data } = await record.read()
    assert.equal(data.id, id)
    return { ...data, path: folder + data.path }
  }
  const first = await resolve()
  const { base } = await media.review(first, { asset: id })
  assert.deepEqual([base.width, base.height, base.orientation], [3024, 4032, 6])
  const placement = JSON.stringify({ asset: id, base, crop: [0.5, 0, 1, 0.5], focal: [0.875, 0.125] })
  await writeFile(privateFile('cover.json'), placement)
  const before = await record.read()
  await mkdir(privateFile(folder + 'travel'))
  await rename(privateFile(first.path), privateFile(folder + 'travel/coast.jpg'))
  await assert.rejects(media.inspect(first), /Missing original/)
  await record.save({ title: 'Morning', path: 'travel/coast.jpg' }, before)
  const moved = await resolve()
  assert.equal(moved.title, 'Morning')
  assert.equal(
    await readFile(privateFile(record.path), 'utf8'),
    JSON.stringify({ id, title: 'Morning', path: 'travel/coast.jpg' }),
  )
  const cover = JSON.parse(await readFile(privateFile('cover.json')))
  assert.equal((await media.review(moved, cover)).status, 'current')
  const options = { widths: [420, 960], format: 'webp' }
  const { outputs, focal } = await media.render(moved, cover, options)
  assert.deepEqual(focal, [0.75, 0.25])
  assert.deepEqual(
    outputs.map(({ width, height }) => [width, height]),
    [
      [420, 560],
      [960, 1280],
    ],
  )
  await mkdir(file('public'), { recursive: true })
  for (const { width, data } of outputs) {
    const { exif, orientation, icc, iptc, xmp } = await sharp(data).metadata()
    assert.ok(!exif && !orientation && !icc && !iptc && !xmp && !data.includes('PRIVATE_NOTE'))
    await writeFile(file('public/' + width + '.webp'), data)
  }
  const srcset = outputs.map(({ width }) => '/' + width + '.webp ' + width + 'w').join(', ')
  await writeFile(
    file('index.html'),
    `<!doctype html><meta name="viewport" content="width=device-width">
    <body style="margin:0"><img style="display:block;width:100%" src="/420.webp" srcset="${srcset}" sizes="100vw" alt="">`,
  )
  npm('run', 'build')
  assert.deepEqual((await readdir(file('dist'))).sort(), ['420.webp', '960.webp', 'index.html'])
  for (const { width, data } of outputs) {
    assert.deepEqual(await readFile(file('dist/' + width + '.webp')), data)
  }

  server = await createServer({
    root,
    appType: 'mpa',
    server: { host: '127.0.0.1', port: 0 },
    logLevel: 'silent',
  })
  await server.listen()
  const baseURL = server.resolvedUrls.local[0]
  for (const url of [
    moved.path,
    '@fs/' + privateFile(moved.path),
    '@fs/' + privateFile(moved.path) + '?raw',
  ]) {
    const response = await fetch(new URL(url, baseURL))
    assert.ok([403, 404].includes(response.status), url)
  }
  browser = await (process.env.WEBKIT ? webkit : chromium).launch()
  for (const [width, selected] of [
    [390, 420],
    [900, 960],
  ]) {
    const page = await browser.newPage({ baseURL, viewport: { width, height: 1300 } })
    await page.goto('/')
    const img = page.locator('img')
    assert.equal(await img.evaluate((el) => new URL(el.currentSrc).pathname), '/' + selected + '.webp')
    const { data, info } = await sharp(await img.screenshot())
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true })
    // At 390px WebKit lays the image out at 520.015625px and captures 521 whole rows.
    const box = await img.boundingBox()
    assert.equal(box.width, width)
    assert.ok(Math.abs(box.height - (width * 4) / 3) < 0.1)
    const pixel = (y) => {
      const start = (info.width * Math.round(y) + info.width / 2) * 3
      return [...data.subarray(start, start + 3)].map((c) => (c > 220 ? 1 : c < 35 ? 0 : c))
    }
    assert.deepEqual(pixel(info.height / 4), [1, 0, 0])
    assert.deepEqual(pixel((info.height * 3) / 4), [0, 0, 1])
  }

  const path = privateFile(moved.path)
  assert.deepEqual(await readFile(path), bytes)
  const stamp = new Date('2026-01-01')
  await utimes(path, stamp, stamp)
  const saved = await stat(path)
  await rename(path, privateFile('saved.jpg'))
  await writeFile(path, replacement, { flag: 'wx' })
  await utimes(path, stamp, stamp)
  const changed = await stat(path)
  assert.deepEqual([changed.size, changed.mtimeMs], [saved.size, saved.mtimeMs])
  const stale = await media.review(moved, cover)
  assert.deepEqual([stale.base.width, stale.base.height, stale.reasons], [3024, 4032, ['original-changed']])
  await assert.rejects(media.render(moved, cover, options), /original-changed/)
  assert.equal(await readFile(privateFile('cover.json'), 'utf8'), placement)
  assert.deepEqual(await readFile(privateFile('saved.jpg')), bytes)
})
