import { availableTypes } from './media/type-filter.mjs'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { spawnSync } from 'node:child_process'
import { readFile, writeFile, readdir } from 'node:fs/promises'
import { chromium, webkit } from 'playwright'
import { groupedSoundings, install } from './site.mjs'

test('prepare a library image, reuse it and reframe one article in the installed editor', async (t) => {
  delete process.env.AUXILIARY_DEV
  let server, browser
  t.after(async () => {
    await browser?.close()
    if (server?.httpServer.listening) await server.close()
  })
  const { root, file, createServer, npm } = await groupedSoundings(t)
  browser = await (process.env.WEBKIT ? webkit : chromium).launch()
  server = await createServer({ root, server: { port: 0 }, logLevel: 'error' })
  await server.listen()
  const page = await browser.newPage({
    baseURL: server.resolvedUrls.local[0],
    ...(process.env.WEBKIT && { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }),
  })
  page.setDefaultTimeout(6500)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const frame = page.frameLocator('iframe')
  const button = (name) => frame.getByRole('button', { name, exact: true })
  const save = async () => {
    await button('Save').click()
    await button('Saved').waitFor()
  }
  const address = () =>
    Object.fromEntries([...new URL(page.url()).searchParams].filter(([key]) => key.startsWith('aux_')))
  const library = { aux_editor: 'full', aux_record: 'images' }
  const north = { ...library, aux_item: 'north-head' }
  const story = file('content/stories/last-boat.md')
  const read = (path) => readFile(path, 'utf8')
  const before = await read(story)
  const original = file('public/prints/north-head.svg')
  const bytes = await read(original)
  // Scroll the focal point and a resize grip under Details. The header must still receive taps.
  await page.goto('/journal/last-boat/?aux_editor=panel&aux_focus=cover&aux_tab=edit')
  const crop = frame.locator('.framing .source')
  await crop.locator('.focus-ring').waitFor()
  const hits = await crop.evaluate((source) => {
    const view = source.closest('main')
    const bar = source.closest('.field-section').querySelector('.section-bar')
    return ['.focus-ring', '.ReactCrop__drag-handle.ord-e'].map(selector => {
      const handle = source.querySelector(selector)
      const rect = handle.getBoundingClientRect()
      view.scrollTop += rect.top + rect.height / 2 - view.getBoundingClientRect().top - bar.offsetHeight / 2
      const { x, y, width, height } = handle.getBoundingClientRect()
      return bar.contains(document.elementFromPoint(x + width / 2, y + height / 2))
    })
  })
  assert.deepEqual(hits, [true, true])
  const details = button('Details')
  await details.click()
  await crop.waitFor({ state: 'hidden' })
  await details.click()
  await crop.waitFor()
  assert.equal(await button('Adjust for this use').getAttribute('aria-pressed'), 'true')
  await page.goto('/journal/last-boat/?aux_editor=full&lang=da')
  await button('Media').click()
  const heading = frame.getByRole('heading', { name: 'Media', exact: true })
  await heading.waitFor()
  const backToPage = frame.getByRole('button', { name: /^Back to page/ })
  const hostTitle = await page.title()
  // Soundings keeps this link in the form. Only the compact sheet header shortens it to Back.
  assert.equal((await backToPage.innerText()).trim(), hostTitle)
  assert.equal(await heading.evaluate((h) => !!h.closest('button')), false)
  const mediaType = frame.getByRole('combobox', { name: 'Media type' })
  await mediaType.waitFor()
  const types = await availableTypes(frame)
  assert.ok(types.includes('SVG') && types.includes('Live'))
  const order = ['All', 'Image', 'Video', 'Audio', 'SVG', 'Live']
  assert.deepEqual(
    types,
    order.filter((type) => types.includes(type)),
  )
  const search = frame.getByRole('searchbox')
  // Sample both controls in the same frame while the editor opens.
  const [box, menu] = await frame
    .locator('.media-filters')
    .evaluate((row) =>
      ['input[type=search]', '[role=combobox]'].map((tag) =>
        row.querySelector(tag).getBoundingClientRect().toJSON(),
      ),
    )
  assert.equal(menu.y, box.y)
  assert.equal(menu.height, box.height)
  assert.ok(Math.abs(menu.x - box.x - box.width) < 2)
  await search.press('Tab')
  assert.ok(
    await mediaType.evaluate(
      (el) => document.activeElement === el && getComputedStyle(el).outlineStyle !== 'none',
    ),
  )
  await mediaType.press('Enter')
  await frame.getByRole('option', { name: 'Live' }).waitFor()
  await page.keyboard.press('l')
  await page.keyboard.press('Enter')
  await button('Info for Tide table').click()
  await frame.getByTitle('Back to Media').waitFor()
  assert.deepEqual(address(), { ...library, aux_item: 'source:tide' })
  await page.reload()
  await frame.getByTitle('Back to Media').waitFor()
  assert.ok(await button('Edit').isDisabled())
  await frame.getByTitle('Back to Media').click()
  await frame.getByRole('button', { name: /North Head.*Unused/ }).waitFor()
  assert.deepEqual(address(), library)
  await button('Info for North Head').click()
  await frame.getByRole('heading', { name: 'North Head' }).waitFor()
  assert.equal((await button('Back to Media').innerText()).trim(), 'Media')
  await frame.getByText('north-head.svg').waitFor()
  const info = frame.locator('.media-info dl')
  await info.getByText('SVG', { exact: true }).waitFor()
  await info.getByText('Full image', { exact: true }).waitFor()
  assert.equal(await info.getByText('1000 × 660').count(), 0)
  assert.deepEqual(address(), north)
  await frame.getByLabel('Credit').fill('Soundings artist')
  await button('Edit').click()
  await page.waitForURL(/aux_tab=edit/)
  assert.deepEqual(address(), { ...north, aux_tab: 'edit' })
  await button('Exit full screen').click()
  await page.waitForURL(/aux_editor=panel/)
  assert.deepEqual(address(), { ...north, aux_editor: 'panel', aux_tab: 'edit' })
  await button('Full screen').click()
  await page.waitForURL(/aux_editor=full/)
  await button('Metadata').click()
  await page.waitForURL((url) => !url.searchParams.has('aux_tab'))
  assert.deepEqual(address(), north)
  assert.equal(await frame.getByLabel('Credit').inputValue(), 'Soundings artist')
  await button('Edit').click()
  await button('1:1').click()
  await frame.locator('.focus-ring').press('ArrowRight')
  await page.reload()
  await frame.locator('.framing').waitFor()
  await save()
  let defaults = await read(file('content/images.json'))
  const metadata = JSON.parse(defaults)
  assert.equal(metadata['north-headCredit'], 'Soundings artist')
  assert.ok(metadata['north-headCrop'] && metadata['north-headFocus'])
  assert.equal(await read(story), before)
  await frame.getByTitle('Back to page').click()
  const headline = frame.getByRole('textbox', { name: 'Headline' })
  const title = await headline.inputValue()
  await headline.fill('Still typing')
  await button('Replace').click()
  await button('Cancel').waitFor()
  assert.ok(!(await availableTypes(frame)).includes('Live'))
  await page.waitForURL(/aux_focus=cover/)
  assert.deepEqual(address(), { aux_editor: 'full', aux_focus: 'cover' })
  await page.reload()
  await button('Cancel').press('Escape')
  await button('Replace').waitFor()
  assert.ok(await button('Replace').evaluate((b) => document.activeElement === b))
  const returned = new URL(page.url()).searchParams
  assert.equal(returned.get('aux_focus'), null)
  assert.equal(returned.get('aux_editor'), 'full')
  assert.equal(returned.get('lang'), 'da')
  assert.equal(await headline.inputValue(), 'Still typing')
  await headline.fill(title)
  await button('Replace').click()
  await button('Cancel').waitFor()
  assert.ok(!(await availableTypes(frame)).includes('Live'))
  await frame.getByRole('button', { name: 'North Head' }).click()
  const image = page.locator('article .print img').first()
  await page.locator('article .print img[src*="north-head"]').waitFor({ state: 'attached' })
  const coverLabel = frame.locator('.image-bar .media-name')
  assert.equal((await coverLabel.innerText()).trim(), 'Illustration')
  assert.equal(await coverLabel.getAttribute('title'), 'North Head')
  await button('Adjust for this use').click()
  await page.waitForURL(/aux_tab=edit/)
  assert.deepEqual(address(), { aux_editor: 'full', aux_focus: 'cover', aux_tab: 'edit' })
  assert.equal(new URL(page.url()).searchParams.get('lang'), 'da')
  let style = await image.getAttribute('style')
  assert.equal(await button('Use library defaults').count(), 0)
  await save()
  const linked = await read(story)
  assert.ok(
    linked.includes('North Head') && linked.includes('coverCrop: ""') && linked.includes('coverBase: ""'),
  )
  // One change in the library should reach a story without touching its file.
  await button('Media').click()
  await frame.getByRole('button', { name: /North Head.*1 use/ }).waitFor()
  await button('Info for North Head').click()
  await button('Edit').click()
  await frame.locator('.focus-ring').press('ArrowRight')
  await page.waitForFunction(
    (old) => document.querySelector('article .print img')?.getAttribute('style') !== old,
    style,
    { timeout: 3500 },
  )
  style = await image.getAttribute('style')
  await save()
  defaults = await read(file('content/images.json'))
  assert.equal(await read(story), linked)
  await frame.getByTitle('Back to page').click()
  await frame.locator('.image-bar').waitFor()
  if (!(await frame.locator('.framing').count())) await button('Adjust for this use').click()
  await button('3:4').click()
  await frame.locator('.focus-ring').press('ArrowDown')
  await frame.getByRole('textbox', { name: 'Alt text', exact: true }).fill('A lighthouse on the coast')
  await frame.getByRole('textbox', { name: 'Caption', exact: true }).fill('At the headland')
  await page.waitForFunction(
    (style) => document.querySelector('article .print img')?.getAttribute('style') !== style,
    style,
    { timeout: 3500 },
  )
  assert.notEqual(await image.getAttribute('style'), style)
  await save()
  const saved = await read(story)
  assert.ok(saved.includes('North Head') && saved.includes(metadata['north-headBase']))
  assert.ok(!saved.includes(metadata['north-headCrop']))
  assert.equal(saved.split('---\n').at(-1), before.split('---\n').at(-1))
  assert.equal(await read(original), bytes)
  assert.equal(await read(file('content/images.json')), defaults)
  await page.reload()
  await frame.locator('.framing').waitFor()
  await button('Use library defaults').click()
  await page.waitForFunction(
    (style) => document.querySelector('article .print img')?.getAttribute('style') === style,
    style,
    { timeout: 3500 },
  )
  assert.equal(await image.getAttribute('style'), style)
  await button('Discard').click()
  await button('Discard changes').click()
  await button('Media').click()
  await frame.getByRole('button', { name: /North Head.*1 use/ }).waitFor()
  await button('Info for North Head').click()
  await button('/journal/last-boat').click()
  await frame.locator('.framing').waitFor()
  // A malformed or ambiguous target must never open another item or a field.
  const path = '/journal/last-boat/?aux_editor=full&aux_record=images'
  for (const extra of [
    '&aux_item=north-head&aux_item=night-crossing',
    '&aux_tab=edit',
    '&aux_item=north-head&aux_focus=cover',
  ]) {
    await page.goto(path + extra)
    await button('Info for North Head').waitFor()
    assert.equal(await frame.locator('.framing').count(), 0)
  }
  await page.goto(path + '&aux_item=north-head&aux_tab=unknown&lang=da#issue')
  await frame.getByLabel('Credit').waitFor()
  await button('Edit').click()
  await frame.locator('.framing').waitFor()
  assert.deepEqual(address(), { ...north, aux_tab: 'edit' })
  assert.equal(new URL(page.url()).hash, '#issue')
  await button('Back to Media').click()
  await button('Info for Night crossing').waitFor()
  assert.deepEqual(address(), library)
  assert.equal(new URL(page.url()).searchParams.get('lang'), 'da')
  // Let the same editor own history directly, without the site's router handling its event.
  await page.evaluate(() => {
    window.addEventListener('auxiliary:navigate', (event) => event.stopImmediatePropagation(), true)
  })
  await button('Info for Night crossing').click()
  await button('Edit').click()
  await frame.locator('.framing').waitFor()
  assert.deepEqual(address(), { ...library, aux_item: 'night-crossing', aux_tab: 'edit' })
  await button('Metadata').click()
  await frame.getByLabel('Credit').waitFor()
  assert.deepEqual(address(), { ...library, aux_item: 'night-crossing' })
  await button('Back to Media').click()
  await button('Info for Night crossing').waitFor()
  assert.deepEqual(address(), library)
  assert.equal(new URL(page.url()).hash, '#issue')
  assert.deepEqual(errors, [])
  await server.close()
  npm('run', 'build')
  const html = await read(file('dist/site/journal/last-boat/index.html'))
  assert.match(html, /A lighthouse on the coast/)
  assert.match(html, /At the headland/)
  assert.doesNotMatch(html, /__auxiliary|ReactCrop/)
  for (const asset of await readdir(file('dist/site/assets'))) {
    assert.doesNotMatch(
      await read(file('dist/site/assets/' + asset)),
      /Soundings artist|coverBase|ReactCrop|__auxiliary/,
    )
  }
  const reject = (args, reason) => {
    const attempt = spawnSync('npm', args, { cwd: root, encoding: 'utf8' })
    assert.notEqual(attempt.status, 0)
    assert.match(attempt.stderr, reason)
  }
  reject(['exec', '--', 'aux', 'set', 'content/stories/last-boat.md', 'coverFocus', '0 0', '--dry-run'], /Check crop/)
  await writeFile(original, bytes + '\n')
  reject(['exec', '--', 'aux', 'check', 'content/stories/last-boat.md'], /original changed/)
  reject(['run', 'build'], /original changed/)
  assert.equal(await read(story), saved)
})

test('a picture that changed in both places gives way whole, never without its crop', { timeout: 60000 }, async (t) => {
  delete process.env.AUXILIARY_DEV
  let server, browser
  t.after(async () => {
    await browser?.close()
    await server?.close()
  })
  const { root, file, createServer } = await install(t, 'soundings')
  server = await createServer({ root, logLevel: 'error' })
  await server.listen()
  browser = await chromium.launch()
  const page = await browser.newPage({ baseURL: server.resolvedUrls.local[0] })
  page.setDefaultTimeout(10000)
  const frame = page.frameLocator('iframe')
  const button = (name) => frame.getByRole('button', { name, exact: true })
  const story = file('content/stories/last-boat.md')
  const before = await readFile(story, 'utf8')
  await page.goto('/journal/last-boat/?aux_editor=full')
  await frame.getByRole('textbox', { name: 'Headline' }).fill('Both changes')
  await button('Replace').click()
  await button('North Head').click()
  await button('Adjust for this use').click()
  await button('3:4').click()
  await frame.locator('.focus-ring').press('ArrowDown')
  await writeFile(story, before.replace('cover: Night crossing', 'cover: Low water'))
  await page.evaluate(() => dispatchEvent(new Event('auxiliary:refresh')))
  await button('Keep my edit').waitFor()
  await frame.getByText('Changed in both').first().waitFor()
  // A crop belongs to its picture. Nothing here lets the picture go back to the file's and leave the crop.
  assert.equal(await button('Use the file’s version').count(), 0)
  await button('Keep my edit').click()
  await frame.locator('button.save').click()
  const saved = async () => {
    const text = await readFile(story, 'utf8')
    return /^title: "?Both changes"?$/m.test(text) && /^cover: "?North Head"?$/m.test(text) && /^coverCrop: "?0\.2525 /m.test(text)
  }
  for (let i = 0; i < 50 && !(await saved()); i++) await page.waitForTimeout(100)
  assert.equal(await saved(), true)
})
