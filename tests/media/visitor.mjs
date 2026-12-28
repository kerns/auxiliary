import assert from 'node:assert/strict'
import { test } from 'node:test'
import { copyFile, readFile, readdir, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { chromium, webkit } from 'playwright'
import { selection } from './selection.mjs'
import { throughDraft } from './draft.mjs'
import { resolveMedia } from './coast.mjs'
import { install } from '../site.mjs'

test('one list in a prerendered magazine, with and without JavaScript', async (t) => {
  delete process.env.AUXILIARY_DEV
  let browser, server
  t.after(async () => {
    await browser?.close()
    await server?.close()
  })
  const { root, file, npm, flags } = await install(t, 'soundings')
  npm('install', 'embla-carousel-react@8.6.0', 'sharp@0.35.6', ...flags)
  const local = createRequire(file('package.json'))
  const { preview } = await import(pathToFileURL(local.resolve('vite')))
  const read = (name) => readFile(file(name), 'utf8')
  const write = (name, value) => writeFile(file(name), value)
  const src = 'public/prints/night-crossing.svg'
  const original = await read(src)
  for (const name of ['Collection.jsx', 'collection.css', 'coast.mjs'])
    await copyFile(new URL(name, import.meta.url), file(name))
  await copyFile('packages/vite-plugin/studio/samples/rising.mp4', file('public/rising.mp4'))
  await local('sharp')(file('public/prints/green-cape.svg')).resize(1200, 630).jpeg().toFile(file('public/cape.jpg'))
  const catalog = JSON.parse(await read('auxiliary.images.json'))
  catalog.assets.push({ id: 'Cape', key: 'cape', src: '/cape.jpg', width: 1200, height: 630 })
  const defaults = JSON.parse(await read(catalog.defaults))
  for (const suffix of ['Credit', 'Crop', 'Focus', 'Base']) defaults['cape' + suffix] = ''
  for (const asset of catalog.assets) {
    defaults[asset.key + 'Title'] = 'PRIVATE_PROOF_TITLE'
  }
  defaults.mediaFolders = { folders: { secret: 'PRIVATE_PROOF_FOLDER' }, filed: { Cape: 'secret' } }
  await write(catalog.defaults, JSON.stringify(defaults))
  await write('auxiliary.images.json', JSON.stringify(catalog))
  assert.equal(await readFile('packages/vite-plugin/studio/samples/night-crossing.svg', 'utf8'), original)
  const input = process.env.STUDIO_URL
    ? await selection(process.env.STUDIO_URL)
    : JSON.stringify([
        { key: 'a', ref: 'night-crossing' },
        { key: 'b', ref: 'tide' },
        { key: 'c', ref: 'sunrise' },
        { key: 'd', ref: 'green-cape', decorative: true },
        {
          key: 'e',
          ref: 'night-crossing',
          frame: { crop: [0.2525, 0, 0.7475, 1], focal: [0.72, 0.26] },
          alt: 'A sail under the moon',
          caption: 'The last ferry',
        },
      ])
  const source = process.env.STUDIO_URL ? await throughDraft(t, '[]', '[]', input) : input
  assert.equal(source, input)
  const list = JSON.parse(source)
  assert.throws(() => resolveMedia(list, true), /Unavailable media/)
  assert.throws(() => resolveMedia([{ ...list[1], frame: list[4].frame }]), /Picture settings/)
  assert.throws(() => resolveMedia([{ key: 'gone', ref: 'missing' }]), /Unavailable media at gone/)
  assert.throws(() => resolveMedia([list[0], list[0]]), /placement keys/)
  assert.equal(resolveMedia([list[0], list[4]], true).length, 2)
  await write('media.json', source)
  await write(
    'Issue.jsx',
    `import Collection from './Collection.jsx'
import items from './media.json'
import { ImageDefaults } from './Picture.jsx'
import { useState } from 'react'
function FieldNotes() {
  const [layout, show] = useState('Carousel')
  const [trim, setTrim] = useState(false)
  const defaults = trim
    ? { 'night-crossingCrop': '0.25 0.25 0.75 0.75' }
    : { 'night-crossingFocus': '0.72 0.26' }
  return <ImageDefaults.Provider value={defaults}>
    <button onClick={() => setTrim(!trim)}>Change library crop</button>
    {['Grid', 'Stack', 'Carousel'].map((v) => <button key={v} onClick={() => show(v)}>{v}</button>)}
    <Collection items={items} layout={layout} />
    <Collection items={trim ? [{ ...items[0], frame: {} }] : items.slice(0, 1)} layout="Carousel" />
  </ImageDefaults.Provider>
}
` + (await read('Issue.jsx')).replace('<Picture story={story} />', '<FieldNotes />'),
  )
  npm('run', 'build')
  for (const path of await readdir(file('dist'), { recursive: true })) {
    if (/\.(?:js|html|json)$/.test(path)) {
      const body = await read('dist/' + path)
      assert.ok(!/PRIVATE_PROOF_|collection-dialog|Unsaved data|throughDraft/.test(body), path)
    }
  }
  const path = '/journal/north-head/'
  const html = await read('dist/site' + path + 'index.html')
  assert.ok(html.includes('class="strip"') && !html.includes('__auxiliary'))
  server = await preview({
    configFile: false,
    root,
    build: { outDir: 'dist/site' },
    preview: { host: '127.0.0.1', port: 0 },
    logLevel: 'error',
  })
  browser = await (process.env.WEBKIT ? webkit : chromium).launch()
  const baseURL = server.resolvedUrls.local[0]
  const viewport = { width: 390, height: 844 }
  const staticPage = await browser.newPage({ baseURL, javaScriptEnabled: false, viewport })
  await staticPage.goto(path)
  assert.equal(await staticPage.locator('.strip > div:not([inert])').count(), 5)
  assert.equal(await staticPage.locator('.steps').count(), 0)
  assert.ok(
    await staticPage
      .locator('.window')
      .evaluate((e) => e.scrollWidth > e.clientWidth && getComputedStyle(e).overflowX === 'auto'),
  )
  await staticPage.close()
  const page = await browser.newPage({ baseURL, viewport, hasTouch: true })
  page.setDefaultTimeout(5000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.goto(path)
  const press = (name) => page.getByRole('button', { name, exact: true }).click()
  const region = page.locator('.voyage').first()
  const view = region.locator('.window')
  async function selected(n) {
    await region.locator('[aria-current=true][aria-label="Slide ' + n + '"]').waitFor()
    assert.equal(await region.locator('[inert]').count(), 4)
    await page.waitForFunction(
      (index) => {
        const strip = document.querySelector('.strip')
        return (
          Math.abs(
            strip.children[index].getBoundingClientRect().left -
              strip.parentElement.getBoundingClientRect().left,
          ) < 0.3
        )
      },
      n - 1,
      { timeout: 5000 },
    )
  }
  await selected(1)
  assert.equal(await page.locator('.window').count(), 1)
  const images = region.locator('img')
  assert.deepEqual(await images.evaluateAll((els) => els.map((el) => el.loading)), ['eager', 'lazy', 'lazy'])
  assert.equal(await images.nth(1).getAttribute('alt'), '')
  assert.equal(await images.last().getAttribute('alt'), 'A sail under the moon')
  assert.equal(await region.locator('small').innerText(), 'The last ferry')
  async function geometry(trim = false) {
    // Measure the frame boxes without forcing offscreen lazy images to decode.
    await page.waitForFunction(
      () =>
        [...document.querySelectorAll('.voyage img')].every(
          (img) => img.closest('[inert]') || img.naturalWidth > 0,
        ),
      undefined,
      { timeout: 5000 },
    )
    const [library, jpeg, custom, alone] = await page.locator('.voyage img').evaluateAll((els) =>
      els.map((e) => {
        const { width, height, x, y } = e.getBoundingClientRect()
        const box = e.parentElement.getBoundingClientRect()
        return [width, height, x - box.x, y - box.y]
      }),
    )
    if (trim) {
      // The standalone placement explicitly shows the entire original.
      assert.ok(Math.abs(library[0] - 2 * alone[0]) < 0.2)
    } else {
      assert.ok(library.every((v, i) => Math.abs(v - alone[i]) < 0.2))
      assert.ok(custom[0] > library[0] * 1.4)
    }
    assert.ok(jpeg[0] > 0 && jpeg[1] > 0)
    return custom
  }
  await view.scrollIntoViewIfNeeded()
  const before = await geometry()
  await press('Change library crop')
  const after = await geometry(true)
  assert.ok(before.every((v, i) => Math.abs(v - after[i]) < 0.2))
  await press('Change library crop')
  await geometry()
  await view.press('ArrowRight')
  await selected(2)
  async function dragInside(locator) {
    const { x, y, width, height } = await locator.boundingBox()
    await page.mouse.move(x + width * 0.8, y + height * 0.35)
    await page.mouse.down()
    await page.mouse.move(x + width * 0.1, y + height * 0.35, { steps: 14 })
    await page.mouse.up()
  }
  await dragInside(region.locator('canvas'))
  await selected(2)
  await press('Text only')
  assert.equal(await region.locator('canvas').count(), 0)
  const slider = region.getByRole('slider')
  await slider.press('ArrowRight')
  assert.equal(await slider.inputValue(), '9')
  await selected(2)
  await press('Show chart')
  await region.locator('canvas').waitFor()
  assert.equal(await slider.inputValue(), '9')
  await press('Slide 3')
  await selected(3)
  const video = region.locator('video')
  await dragInside(video)
  await selected(3)
  const playable = await video.evaluate((v) => v.canPlayType('video/mp4; codecs="avc1.42E01E"'))
  if (playable) await video.evaluate((v) => v.play())
  else t.diagnostic('Codec unavailable, skipped playback')
  await press('Slide 4')
  await selected(4)
  await page.waitForFunction(
    () => document.querySelector('.strip img[src="/cape.jpg"]').naturalWidth === 1200,
    undefined,
    { timeout: 5000 },
  )
  await press('Slide 5')
  await selected(5)
  await page.waitForFunction(
    () => document.querySelector('.strip > div:last-child img').naturalWidth > 0,
    undefined,
    { timeout: 5000 },
  )
  await press('Slide 4')
  await selected(4)
  assert.ok(await video.evaluate((v) => v.paused))
  await page.setViewportSize({ width: 1120, height: 820 })
  await selected(4)
  await geometry()
  await press('Slide 1')
  await selected(1)
  await view.scrollIntoViewIfNeeded()
  const box = await view.boundingBox()
  await page.mouse.move(box.x + box.width * 0.8, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * 0.2, box.y + box.height / 2, { steps: 20 })
  await page.mouse.up()
  await selected(2)
  assert.equal(new URL(page.url()).hash, '')
  await press('Slide 1')
  await selected(1)
  const link = region.getByRole('link', { name: 'Night crossing', exact: true })
  await link.focus()
  await region.locator('[inert] a').evaluate((other) => other.focus())
  assert.ok(await link.evaluate((node) => node === document.activeElement))
  await link.tap()
  await page.waitForURL(/#islands$/)
  for (const layout of ['Grid', 'Stack']) {
    await press(layout)
    await region.locator('img').first().waitFor()
    assert.equal(await region.locator('[inert]').count(), 0)
    assert.equal(await region.locator('[role="group"]').count(), 5)
    assert.equal(await region.locator('.window').count(), 0)
    const frame = await region.locator('.print').first().boundingBox()
    if (layout === 'Grid') assert.equal(frame.width, frame.height)
    else await geometry()
  }
  await press('Carousel')
  await selected(1)
  assert.equal(await read(src), original)
  assert.equal(await read('media.json'), source)
  assert.deepEqual(errors, [])
})
