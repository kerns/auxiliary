import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFile, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { chromium, webkit } from 'playwright'
import { install } from '../site.mjs'

test('mixed media keeps controls still and saves library labels independently of placements', async t => {
  delete process.env.AUXILIARY_DEV
  let server, browser
  t.after(async () => {
    await browser?.close()
    await server?.close()
  })
  const { root, file, createServer } = await install(t, 'soundings')
  const read = path => readFile(file(path), 'utf8')
  const manifest = 'auxiliary.images.json'
  const catalog = JSON.parse(await read(manifest))
  const sharp = createRequire(file('package.json'))('sharp')
  await sharp(file('public/prints/north-head.svg')).resize(300, 80).png().toFile(file('public/wide.png'))
  catalog.assets.push({ id: 'Wide', key: 'wide', src: '/wide.png', width: 300, height: 80, optionalDefaults: true })
  catalog.sources.push({ id: 'sound:1', kind: 'Audio', label: 'Fog signal' })
  const raw = JSON.stringify(catalog)
  await writeFile(file(manifest), raw)
  const before = JSON.parse(await read(catalog.defaults))
  const journal = await read('content/journal.json')
  server = await createServer({ root, server: { port: 0 }, logLevel: 'error' })
  await server.listen()
  const touch = !!process.env.WEBKIT
  browser = await (touch ? webkit : chromium).launch()
  const page = await browser.newPage({
    baseURL: server.resolvedUrls.local[0],
    viewport: touch ? { width: 393, height: 665 } : { width: 1200, height: 850 },
    isMobile: touch, hasTouch: touch, reducedMotion: 'reduce',
  })
  page.setDefaultTimeout(9000)
  const frame = page.frameLocator('iframe')
  const button = name => frame.getByRole('button', { name, exact: true })
  const press = name => touch ? button(name).tap() : button(name).click()
  const item = '/journal/?aux_editor=full&aux_record=images&aux_item='
  await page.goto(item + 'red-island')
  const title = frame.getByLabel('Display title')
  const credit = frame.getByLabel('Credit')
  await title.waitFor()
  const geometry = () => frame.locator('.media-heading .segments, .media-controls, .media-info input, .media-info dl')
    .evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().y))
  const initial = await geometry()
  assert.equal(initial.length, 5)
  for (const kind of ['Image', 'Live component', 'Live component', 'Video', 'Audio']) {
    await press('Next item')
    await frame.locator('.media-preview').getByRole('img', { name: kind, exact: true }).waitFor()
    assert.deepEqual(await geometry(), initial)
    assert.equal(await button('Edit').isDisabled(), kind !== 'Image')
    if (kind === 'Audio') await credit.fill('Sound studio')
    if (kind === 'Video') await title.fill('First light')
    if (await title.getAttribute('placeholder') === 'Tide table') await title.fill('Harbor clock')
  }
  await press('Save')
  await button('Saved').waitFor()
  assert.deepEqual(JSON.parse(await read(catalog.defaults)), {
    ...before,
    'media:Live:tide:Title': 'Harbor clock',
    'media:Video:sunrise:Title': 'First light',
    'media:Audio:sound:1:Credit': 'Sound studio',
  })
  await page.setViewportSize({ width: 340, height: 575 })
  await page.goto('/journal/?aux_editor=full')
  await press('Add media')
  const dialog = frame.getByRole('dialog')
  // Scrolling thumbnails must never peek between the title and the pinned search.
  const gap = await dialog.locator('.folder-toolbar').evaluate(async toolbar => {
    const body = toolbar.closest('.collection-body')
    body.scrollTop = 90
    await new Promise(resolve => requestAnimationFrame(resolve))
    if (!body.scrollTop) throw Error('Expected the media grid to scroll')
    return toolbar.getBoundingClientRect().top - body.getBoundingClientRect().top
  })
  assert.ok(Math.abs(gap) < 1, 'Gap above media search: ' + gap)
  await dialog.getByRole('searchbox').fill('Tide table')
  await dialog.getByRole('button', { name: 'Harbor clock', exact: true }).waitFor()
  assert.equal(await read(manifest), raw)
  assert.equal(await read('content/journal.json'), journal)
})
