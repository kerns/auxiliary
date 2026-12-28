// Installed-site experiment. The editor sees a stripped upright image.
// Only the site can map that image back to a privately stored original.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { test } from 'node:test'
import { chromium, webkit } from 'playwright'
import { install } from '../site.mjs'

const sha = (bytes) => createHash('sha256').update(bytes).digest('hex')
const original = { id: 'private-frame-54', path: 'camera.jpg' }
const config = `import { auxiliary } from 'vite-plugin-auxiliary'
const keys=['shot','mark'].flatMap(id=>['Crop','Focus','Base'].map(s=>id+s))
export default ({command})=>({plugins:[auxiliary({
  pages:{'/':{file:'content/home.json',fields:['tiles'],editor:{field:'tiles'}}},
  records:{images:{label:'Media',file:'content/frames.json',fields:command==='serve'?keys:keys.filter(k=>!k.endsWith('Base')),editor:command==='serve'?{fields:keys}:undefined}}
})]})`

// A red marker off both axes. With EXIF 6 it lands right of center, above the midline.
async function camera(sharp, orientation) {
  return sharp({ create: { width: 1703, height: 1297, channels: 3, background: 'black' } })
    .composite([
      { input: { create: { width: 201, height: 177, channels: 3, background: 'red' } }, left: 467, top: 298 },
    ])
    .withMetadata({ orientation })
    .withIccProfile('p3')
    .withExif({
      IFD0: { Copyright: 'PRIVATE_NOTE' },
      IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '1/1 2/1 3/1' },
    })
    .jpeg({ quality: 95 })
    .toBuffer()
}

async function marker(sharp, bytes) {
  const { data, info } = await sharp(bytes).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  let x = 0,
    y = 0,
    count = 0
  for (let i = 0; i < info.width * info.height; i++) {
    if (data[i * 3] < 170 || data[i * 3 + 1] > 80) continue
    x += i % info.width
    y += Math.floor(i / info.width)
    count++
  }
  assert.ok(count > 100)
  return [x / count, y / count]
}

test('a crop on a stripped proxy resolves only against the private original that made it', async (t) => {
  delete process.env.AUXILIARY_DEV
  const { root, file, createServer, npm, flags } = await install(t)
  npm('install', 'sharp@0.35.6', ...flags)
  const vault = await mkdtemp(join(dirname(root), 'aux-original-'))
  let server, browser
  t.after(async () => {
    await browser?.close()
    if (server?.httpServer.listening) await server.close()
    await rm(vault, { recursive: true, force: true })
  })
  const raw = join(vault, original.path)
  const receipt = join(vault, 'source.json')
  const write = (path, data) => writeFile(file(path), typeof data === 'string' ? data : JSON.stringify(data))
  const read = async (path) => JSON.parse(await readFile(file(path)))
  await write(
    'local.mjs',
    "export {default as sharp} from 'sharp';export {openMedia,openCatalog} from 'vite-plugin-auxiliary/media'",
  )
  const { sharp, openMedia, openCatalog } = await import(pathToFileURL(file('local.mjs')))
  const media = openMedia(vault, { sharp })
  const catalog = openCatalog(root)
  const bytes = await camera(sharp, 6)
  const meta = await sharp(bytes).metadata()
  assert.ok(meta.icc && meta.exif && meta.orientation === 6)
  await writeFile(raw, bytes)
  const { base } = await media.review(original, { asset: original.id })
  const { outputs } = await media.render(original, { asset: original.id, base }, { widths: [160, 420, 960] })
  const proxy = outputs.at(-1)
  const source = {
    id: 'At sea',
    key: 'shot',
    width: proxy.width,
    height: proxy.height,
    src: '/photo/960.webp',
    thumbnail: '/photo/160.webp',
  }
  await writeFile(receipt, JSON.stringify({ base, source, hash: proxy.sha256 }), { flag: 'wx', mode: 0o600 })
  const manifest = 'auxiliary.images.json'
  const home = 'content/home.json'
  const rules = {
    defaults: 'content/frames.json',
    assets: [source, { id: 'Signal', key: 'mark', src: '/signal.svg', width: 100, height: 75 }],
    placements: {},
    collections: { [home]: 'tiles' },
  }
  await mkdir(file('public'))
  await write(
    'public/signal.svg',
    '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="75"><circle cx="40" cy="30" r="20"/></svg>',
  )
  await write(home, { tiles: [] })
  await write(
    rules.defaults,
    Object.fromEntries(['shot', 'mark'].flatMap((k) => ['Crop', 'Focus', 'Base'].map((s) => [k + s, '']))),
  )
  await write('vite.config.ts', config)
  await write('index.html', '<main></main><script type="module" src="/main.js"></script>')
  await write(
    'main.js',
    "import pages from 'virtual:aux/pages'; document.querySelector('main').textContent=JSON.stringify(pages['/'].tiles)",
  )
  // Retry a stopped intake. A preexisting file is acceptable only if its bytes match.
  const stage = join(vault, 'prepared')
  const published = file('public/photo')
  await mkdir(stage)
  async function put(folder, { width, data, sha256 }) {
    const path = join(folder, width + '.webp')
    try {
      await writeFile(path, data, { flag: 'wx' })
    } catch (e) {
      if (e.code !== 'EEXIST') throw e
    }
    if (sha(await readFile(path)) !== sha256) throw Error('Output collision')
  }
  await writeFile(join(stage, '960.webp'), 'different')
  await assert.rejects(put(stage, proxy), /collision/)
  assert.equal(await readFile(join(stage, '960.webp'), 'utf8'), 'different')
  await rm(join(stage, '960.webp'))
  for (const output of outputs) {
    await put(stage, output)
    await put(stage, output)
    await assert.rejects(readFile(file(manifest)), { code: 'ENOENT' })
    await assert.rejects(readFile(file('public' + source.src)), { code: 'ENOENT' })
  }
  await rename(stage, published)
  // After publication of the chosen public derivatives, registration may still be pending.
  await assert.rejects(readFile(file(manifest)), { code: 'ENOENT' })
  for (const output of outputs) await put(published, output)
  await writeFile(file(manifest), JSON.stringify(rules), { flag: 'wx' })
  assert.equal((await catalog.list()).items.length, 2)
  await catalog.check()
  const checkPublic = (value) => {
    const content = Buffer.from(value)
    for (const text of ['PRIVATE_NOTE', original.id, original.path, vault, base.sha256, 'source.json'])
      assert.ok(!content.includes(text), 'Private marker in public output')
  }
  checkPublic(await readFile(file(manifest)))
  for (const output of outputs) {
    checkPublic(output.data)
    const m = await sharp(output.data).metadata()
    assert.ok(!m.icc && !m.exif && !m.orientation && !m.xmp && !m.iptc)
  }
  server = await createServer({
    root,
    appType: 'mpa',
    server: { host: '127.0.0.1', port: 0, watch: null, hmr: false },
    logLevel: 'silent',
  })
  await server.listen()
  const baseURL = server.resolvedUrls.local[0]
  for (const path of [raw, receipt]) {
    for (const suffix of ['', '?raw'])
      assert.ok([403, 404].includes((await fetch(baseURL + '@fs/' + path + suffix)).status))
  }
  browser = await (process.env.WEBKIT ? webkit : chromium).launch()
  const page = await browser.newPage({ baseURL, viewport: { width: 390, height: 850 } })
  const replies = []
  page.on('response', (response) => {
    if (response.url().endsWith('/__auxiliary/page')) replies.push(response.body().then(checkPublic))
  })
  page.setDefaultTimeout(7500)
  const frame = page.frameLocator('iframe')
  const button = (name) => frame.getByRole('button', { name, exact: true })
  await page.goto('/?aux_editor=full')
  await button('Add media').click()
  for (const label of ['At sea', 'Signal']) await button(label).click()
  await button('Add 2').click()
  for (const label of ['At sea', 'Signal']) {
    await button('Crop ' + label).click()
    await button('1:1').click()
    await frame.locator('.focus-ring').press('ArrowRight')
    await button('Save crop').click()
  }
  await button('Save').click()
  await button('Saved').waitFor()
  await Promise.all(replies)
  assert.ok(replies.length >= 2)
  await server.close()
  const [photo, vector] = (await read(home)).tiles
  assert.ok(vector.frame.crop && vector.ref === 'Signal')
  assert.ok(photo.frame.focal[0] > 0.5)
  await catalog.check()
  npm('run', 'build')
  for (const path of await readdir(file('dist'), { recursive: true })) {
    if (/\.(js|html|webp|svg)$/.test(path)) checkPublic(await readFile(file('dist/' + path)))
  }
  checkPublic(npm('exec', '--', 'aux', 'log', '--json'))

  async function fromOriginal(row) {
    const saved = JSON.parse(await readFile(receipt))
    if (saved.source.id !== row.ref) throw Error('Not this photo')
    const current = (await read(manifest)).assets.find((item) => item.id === row.ref)
    if (
      current.width !== saved.source.width ||
      current.height !== saved.source.height ||
      sha(await readFile(file('public' + current.src))) !== saved.hash
    )
      throw Error('Proxy changed')
    await catalog.check()
    return media.render(
      original,
      { asset: original.id, base: saved.base, crop: row.frame.crop, focal: row.frame.focal },
      { widths: [420, 960] },
    )
  }
  await assert.rejects(fromOriginal(vector), /Not this photo/)
  const final = await fromOriginal(photo)
  assert.deepEqual(
    final.outputs.map((o) => [o.width, o.height]),
    [
      [420, 420],
      [960, 960],
    ],
  )
  async function compare(proxy, final, orientation) {
    const [x, y] = await marker(sharp, proxy.data)
    assert.equal(x > proxy.width / 2, [6, 7].includes(orientation))
    assert.equal(y > proxy.height / 2, [7, 8].includes(orientation))
    const [l, top, r, bottom] = photo.frame.crop
    for (const output of final.outputs) {
      checkPublic(output.data)
      const [u, v] = await marker(sharp, output.data)
      const expectedX = ((x / proxy.width - l) / (r - l)) * output.width
      const expectedY = ((y / proxy.height - top) / (bottom - top)) * output.height
      assert.ok(
        Math.abs(u - expectedX) < 2 && Math.abs(v - expectedY) < 2,
        'Marker drifted by two or more output pixels',
      )
    }
  }
  await compare(proxy, final, 6)
  // Hold the normalized frame fixed across rotations and reflections. Each extra
  // case is a different synthetic original with its own independently saved base.
  for (const orientation of [5, 7, 8]) {
    const sample = { id: 'rotated-' + orientation, path: 'sample.jpg' }
    await writeFile(join(vault, sample.path), await camera(sharp, orientation))
    const { base } = await media.review(sample, { asset: sample.id })
    const full = await media.render(sample, { asset: sample.id, base }, { widths: [960] })
    const cut = await media.render(
      sample,
      { asset: sample.id, base, crop: photo.frame.crop, focal: photo.frame.focal },
      { widths: [420, 960] },
    )
    await compare(full.outputs[0], cut, orientation)
  }
  await rename(raw, join(vault, 'original.jpg'))
  await assert.rejects(fromOriginal(photo), /Missing original/)
  await writeFile(raw, await camera(sharp, 7))
  await assert.rejects(fromOriginal(photo), /original-changed/)
  await writeFile(raw, bytes)
  const replacement = await sharp(proxy.data).webp({ quality: 48 }).toBuffer()
  await writeFile(file('public' + source.src), replacement)
  await assert.rejects(fromOriginal(photo), /Proxy changed/)
  await assert.rejects(catalog.check(), /Review the crop/)
  await writeFile(file('public' + source.src), proxy.data)
  await fromOriginal(photo)
})
