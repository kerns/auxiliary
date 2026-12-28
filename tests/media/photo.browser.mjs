import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFile, readdir, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { chromium, webkit } from 'playwright'
import { captureContext, install } from '../site.mjs'

test('drop a local photo, crop, place, reopen and build through an installed site', async (t) => {
  if (process.env.PHOTO_LIVE) process.env.AUXILIARY_DEV = process.cwd()
  else delete process.env.AUXILIARY_DEV
  const { root, file, createServer, npm } = await install(t, 'soundings')
  const sharp = createRequire(file('package.json'))('sharp')
  const bytes = await sharp({ create: { width: 580, height: 900, channels: 3, background: 'teal' } })
    .withMetadata({ orientation: 6 })
    .withExif({
      IFD0: { Copyright: 'PRIVATE_CAMERA' },
      IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '1/1 2/1 3/1' },
    })
    .jpeg()
    .toBuffer()
  const read = (name) => readFile(file(name), 'utf8')
  const catalog = 'auxiliary.images.json'
  const photos = () =>
    readdir(file('public/photos')).catch((error) => {
      if (error.code === 'ENOENT') return []
      throw error
    })
  const baseline = await photos()
  const original = (await read(catalog)).replace(
    '"sources": [',
    '"sources": [{"id":"waves","kind":"Audio","label":"Waves"},',
  )
  await writeFile(file(catalog), original)
  await writeFile(
    file('Voyage.jsx'),
    (await read('Voyage.jsx')).replace(
      "['sunrise', Sunrise]",
      "['sunrise', Sunrise], ['waves', () => <audio controls />]",
    ),
  )
  const before = JSON.parse(original)
  const defaults = JSON.stringify({
    ...JSON.parse(await read(before.defaults)),
    mediaFolders: { folders: { coast: 'Okay Computer' }, filed: {} },
  })
  await writeFile(file(before.defaults), defaults)
  const server = await createServer({ root, server: { port: 0 }, logLevel: 'error' })
  await server.listen()
  const baseURL = server.resolvedUrls.local[0]
  const browser = await (process.env.WEBKIT ? webkit : chromium).launch()
  t.after(async () => {
    await browser.close()
    if (server.httpServer.listening) await server.close()
  })
  const page = await browser.newPage({
    baseURL,
    ...(process.env.WEBKIT && {
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    }),
  })
  page.setDefaultTimeout(7500)
  const frame = page.frameLocator('iframe')
  const button = (name) => frame.getByRole('button', { name, exact: true })
  const save = async (label = 'Save') => {
    await button(label).click()
    await button('Saved').waitFor()
  }
  const route = '/journal/last-boat/?aux_editor=full&aux_record=images&lang=da'
  await page.goto(route)
  const addImage = button('Add image')
  const reviewImage = frame.getByRole('dialog', { name: 'Add image' })
  await addImage.waitFor()
  const posted = []
  page.on('request', (req) => {
    if (req.url().endsWith('/__auxiliary/photo')) posted.push(req)
  })
  async function drop(target, types = ['image/jpeg'], events = ['dragover', 'drop'], contents = bytes) {
    return target.evaluate(
      (element, { data, types, events }) => {
        const transfer = new DataTransfer()
        for (const type of types)
          transfer.items.add(new File([new Uint8Array(data)], 'LOCAL_DROP.jpg', { type }))
        for (const name of events) {
          const event = new DragEvent(name, { bubbles: true, cancelable: true, dataTransfer: transfer })
          element.dispatchEvent(event)
          if (name !== 'dragleave' && !event.defaultPrevented) throw Error('Unhandled file ' + name)
        }
      },
      { data: [...contents], types, events },
    )
  }
  const canvas = frame.locator('main')
  // Inbox drops must stay in the browser until explicitly accepted.
  await frame.getByRole('link', { name: 'Auxiliary' }).click()
  await button('Inbox').click()
  await frame.getByText('Drop an image to review').waitFor()
  await drop(canvas)
  await reviewImage.getByText(/The full image will be public/).waitFor()
  assert.ok(await reviewImage.evaluate(dialog => dialog.matches(':modal')))
  await button('Cancel').click()
  assert.equal(posted.length, 0)
  assert.equal(await read(catalog), original)
  assert.deepEqual(await photos(), baseline)
  await button('Return to page').click()
  const coast = button('Okay Computer, 0 items')
  // A lone folder used to stretch across the whole strip and stack its icon on small screens.
  assert.ok(
    await coast.evaluate((tile) => {
      const name = tile.querySelector('.media-text')
      const icon = tile.querySelector('svg')
      const box = icon.getBoundingClientRect()
      const label = name.getBoundingClientRect()
      return (
        tile.offsetWidth < tile.closest('.chip-track').clientWidth &&
        name.scrollWidth <= name.clientWidth &&
        Math.abs(box.y + box.height / 2 - label.y - label.height / 2) < 2
      )
    }),
  )
  const hover = (target) => drop(target, undefined, ['dragenter', 'dragover'])
  const marked = frame.locator('[data-file-over]')
  const grid = frame.locator('.image-grid')
  // Scrolling the actions away must not hide the public-copy notice or upload refusal.
  const viewport = page.viewportSize()
  const scrollPastHeading = async () => {
    await page.setViewportSize({ width: 360, height: 525 })
    await canvas.evaluate(el => { el.scrollTop = el.scrollHeight })
    assert.ok(await addImage.evaluate(el =>
      el.getBoundingClientRect().bottom < el.closest('main').getBoundingClientRect().top
    ))
  }
  const resetScroll = async () => {
    await canvas.evaluate(el => { el.scrollTop = 0 })
    await page.setViewportSize(viewport)
  }
  await scrollPastHeading()
  await hover(grid)
  assert.equal(await canvas.and(marked).count(), 1)
  const hint = frame.locator('.library-actions .add-image')
  assert.deepEqual(await hint.evaluate(el => {
    const css = getComputedStyle(el, '::after')
    return [css.position, css.content]
  }), ['fixed', '"Drop to add a public copy"'])
  await resetScroll()
  await hover(coast.locator('.media-text'))
  assert.equal(await marked.count(), 1)
  assert.equal(await coast.and(marked).count(), 1)
  assert.match(await coast.evaluate((el) => getComputedStyle(el).boxShadow), /2px/)
  await drop(coast, undefined, ['dragleave'])
  assert.equal(await marked.count(), 0)
  await drop(grid, ['image/jpeg', 'image/png'])
  await frame.getByText('Choose one photo at a time').waitFor()
  await drop(coast, ['image/gif'])
  await frame.getByText('Choose a JPG, PNG, WebP or SVG').waitFor()
  assert.equal(await reviewImage.count(), 0)
  const north = button('Info for North Head')
  await north.click()
  await frame.getByLabel('Credit').fill('Still typing')
  const detail = frame.locator('.media-heading .context-token')
  const readAsset = await captureContext(detail)
  await detail.click()
  const assetContext = await readAsset()
  assert.deepEqual(assetContext.media, { id: 'North Head', key: 'north-head', kind: 'SVG' })
  assert.equal(assetContext.file, 'content/images.json')
  assert.equal(assetContext.unsavedChanges, true)
  assert.ok(assetContext.fields.includes('north-headCredit'))
  assert.ok(assetContext.fields.every(key => key.startsWith('north-head')))
  assert.ok(!JSON.stringify(assetContext).includes('Still typing'))
  await frame.getByRole('heading', { name: /North Head.*Unsaved changes/ }).waitFor()
  await drop(canvas)
  await button('Back to Media').click()
  assert.ok(await addImage.isDisabled())
  await scrollPastHeading()
  await hover(coast)
  assert.equal(await marked.count(), 0)
  const blocked = frame.getByText('Save or discard library changes first')
  await blocked.waitFor()
  assert.ok(await blocked.evaluate(el => {
    const rect = el.getBoundingClientRect()
    return rect.top >= 0 && rect.bottom <= innerHeight
  }))
  await resetScroll()
  await drop(coast)
  assert.equal(await reviewImage.count(), 0)
  await north.click()
  assert.equal(await frame.getByLabel('Credit').inputValue(), 'Still typing')
  await frame.getByLabel('Credit').fill('')
  await frame.getByTitle('Back to Media').click()
  await addImage.waitFor()
  const headers = {
    origin: new URL(baseURL).origin,
    'x-auxiliary': 'editor',
    'content-type': 'application/json',
  }
  const response = await fetch(baseURL + '__auxiliary/page', {
    method: 'POST',
    headers,
    body: JSON.stringify({ action: 'read', page: '@images' }),
  })
  const { images } = await response.json()
  const post = async (body, extra = {}) =>
    (
      await fetch(baseURL + '__auxiliary/photo', {
        method: 'POST',
        body,
        headers: {
          ...headers,
          'content-type': 'application/octet-stream',
          'x-auxiliary-public-copy': 'yes',
          'x-auxiliary-revision': images.importRevision,
          ...extra,
        },
      })
    ).status
  assert.equal(await post(bytes, { origin: 'https://other.invalid' }), 403)
  assert.equal(await post(bytes, { 'x-auxiliary-public-copy': 'no' }), 403)
  assert.equal(await post(bytes, { 'x-auxiliary': '' }), 403)
  const drawing = await read('public/prints/north-head.svg')
  assert.equal(await post(Buffer.from(drawing.replace('</svg>', '<script/></svg>'))), 422)
  assert.equal(await post(Buffer.from('<svg/>')), 422)
  assert.equal(await post(bytes.subarray(0, 100)), 422)
  const wide = await sharp({ create: { width: 16385, height: 1, channels: 3, background: 'blue' } })
    .png()
    .toBuffer()
  assert.equal(await post(wide), 422)
  assert.equal(await post(bytes, { 'x-auxiliary-revision': 'a'.repeat(64) }), 409)
  const chooser = page.waitForEvent('filechooser')
  await addImage.press('Enter')
  await (await chooser).setFiles({ name: 'PRIVATE_CAMERA.jpg', mimeType: 'image/jpeg', buffer: bytes })
  await button('Cancel').waitFor()
  assert.ok(await button('Cancel').evaluate((b) => document.activeElement === b))
  const point = await north.boundingBox()
  await page.mouse.click(point.x + point.width / 2, point.y + point.height / 2)
  await reviewImage.waitFor()
  await button('Cancel').press('Escape')
  await addImage.waitFor()
  assert.ok(await addImage.evaluate((b) => document.activeElement === b))
  await coast.click()
  await button('Folder options for Okay Computer').waitFor()
  assert.ok(
    await coast.evaluate((tile) => {
      const label = tile.querySelector('.media-text')
      return (
        label.scrollWidth <= label.clientWidth &&
        tile.querySelector('small').getBoundingClientRect().right <=
          tile.nextElementSibling.getBoundingClientRect().left
      )
    }),
  )
  // Keep the response pending to inspect the first tile in an otherwise empty folder.
  const gate = Promise.withResolvers()
  await page.route(
    '**/__auxiliary/photo',
    async (request) => {
      await gate.promise
      await request.abort()
    },
    { times: 1 },
  )
  await drop(frame.locator('.empty-media'))
  const progress = grid.locator('progress')
  await progress.waitFor()
  assert.equal(await reviewImage.count(), 0)
  await drop(canvas)
  gate.resolve()
  await frame.getByText(/Connection interrupted/).waitFor()
  assert.equal(posted.length, 1)
  assert.equal(await progress.count(), 0)
  assert.equal(await read(before.defaults), defaults)
  assert.equal(await read(catalog), original)
  assert.deepEqual(await photos(), baseline)
  // Hold back the catalog refresh. Show a preview without re-posting or opening Info.
  await page.route(
    '**/__auxiliary/photo',
    (request) => request.fulfill({ json: { key: 'photo-delayed', src: '/prints/north-head.svg' } }),
    {
      times: 1,
    },
  )
  await coast.click()
  await drop(grid)
  await grid.getByAltText('Uploaded photo').evaluate((img) => img.decode())
  await drop(canvas)
  assert.equal(posted.length, 2)
  assert.ok(await frame.getByRole('searchbox').evaluate((input) => !!input.closest('[inert]')))
  await page.goto(route)
  posted.length = 0
  const added = page.waitForResponse((res) => res.url().endsWith('/__auxiliary/photo'))
  await drop(coast.locator('.media-text'))
  assert.equal((await added).status(), 200)
  assert.equal(posted.length, 1)
  const after = await read(catalog)
  const asset = JSON.parse(after).assets.at(-1)
  assert.equal(after.replace(',\n    ' + JSON.stringify(asset), ''), original)
  assert.equal(await read(before.defaults), defaults)
  assert.deepEqual([asset.width, asset.height], [900, 580])
  for (const path of [asset.src, asset.thumbnail]) {
    const meta = await sharp(file('public' + path)).metadata()
    assert.equal(meta.format, 'webp')
    assert.ok(!meta.exif && !meta.icc && !meta.xmp && !meta.iptc && !meta.orientation)
  }
  assert.deepEqual(
    (await photos()).sort(),
    [...baseline, ...[asset.src, asset.thumbnail].map((path) => path.split('/').at(-1))].sort(),
  )
  // It can be placed immediately, before any crop or metadata has been saved.
  await button('Info for ' + asset.id).waitFor()
  assert.equal(await frame.locator('[data-media-id]').first().getAttribute('data-media-id'), asset.id)
  assert.equal(await button('Okay Computer, 1 item').getAttribute('aria-pressed'), 'true')
  await button('Info for ' + asset.id).click()
  await frame.getByLabel('Display title').waitFor()
  const destination = frame.getByRole('combobox', { name: 'Folder' })
  await destination.waitFor()
  assert.equal(await destination.inputValue(), 'coast')
  assert.equal(await read(before.defaults), defaults)
  await button('Discard').click()
  await button('Discard changes').click()
  await page.reload()
  await destination.waitFor()
  assert.equal(await destination.inputValue(), '')
  assert.equal(posted.length, 1)
  // The CLI shows the latest 100 events. Check before the two builds read all stories.
  const log = npm('exec', '--', 'aux', 'log', '--json')
  assert.ok(!log.includes('PRIVATE_CAMERA') && !log.includes('LOCAL_DROP'))
  assert.ok(
    JSON.parse(log).events.some(
      (e) => e.action === 'media.import' && e.result === 'ok' && e.channel === 'editor',
    ),
  )
  const details = page.url()
  // Delete an uploaded photo from a mixed selection, then restore it for placement.
  await page.goto(route)
  const tile = frame.locator('[data-media-id="' + asset.id + '"]')
  const unused = frame.locator('[data-media-id="North Head"]')
  const used = frame.locator('[data-media-id="Night crossing"]')
  const live = frame.locator('[data-media-id="tide"]')
  const video = frame.locator('[data-media-id="sunrise"]')
  const audio = frame.locator('[data-media-id="waves"]')
  for (const item of [tile, unused, used, live, video, audio]) {
    if (process.env.WEBKIT) await item.tap()
    else await item.press('Space')
  }
  await button('Delete').click()
  const review = frame.getByRole('dialog', { name: 'Move 4 items to Trash?' })
  await review.getByText(/1 item is in use/).waitFor()
  await review.getByText(/Live components won’t be moved/).waitFor()
  const copy = review.getByRole('button', { name: 'Copy context for an agent' })
  const readContext = await captureContext(copy)
  await copy.click()
  await review.getByRole('button', { name: 'Context copied' }).waitFor()
  const context = await readContext()
  assert.deepEqual(
    context.items.map((item) => item.id),
    ['Night crossing', 'tide'],
  )
  assert.equal(context.items[1].kind, 'Live')
  assert.ok(context.savedUses.some((use) => use.id === 'tide' && use.placement === 'tides'))
  assert.equal(context.unsavedLibraryChanges, false)
  await review.getByRole('button', { name: 'Move to Trash' }).click()
  await save()
  await page.reload()
  await button('Trash (4)').waitFor()
  assert.equal(await tile.count(), 0)
  assert.equal(await unused.count(), 0)
  assert.equal(await video.count(), 0)
  assert.equal(await audio.count(), 0)
  await page.goto('/journal/?aux_editor=full')
  await button('Add media').click()
  await frame
    .getByRole('dialog')
    .getByRole('button', { name: /Night crossing/ })
    .waitFor()
  assert.equal(
    await frame
      .getByRole('dialog')
      .getByRole('button', { name: /Waves|Rising sun/ })
      .count(),
    0,
  )
  await page.goto(route)
  await button('Trash (4)').waitFor()
  await used.waitFor()
  await live.waitFor()
  assert.deepEqual(JSON.parse(await read(before.defaults)).mediaFolders.trash, {
    [asset.id]: asset.key,
    'North Head': 'north-head',
    sunrise: 'Video:sunrise',
    waves: 'Audio:waves',
  })
  for (const [name, count] of [
    [asset.id, 4],
    ['Rising sun', 3],
    ['Waves', 2],
    ['North Head', 1],
  ]) {
    await button('Trash (' + count + ')').click()
    await button('Restore ' + name).click()
  }
  await save()
  await video.waitFor()
  await audio.waitFor()
  assert.deepEqual(JSON.parse(await read(before.defaults)), JSON.parse(defaults))
  assert.equal(await read(catalog), after)
  await page.goto('/journal/?aux_editor=full')
  await button('Add media').click()
  await frame.getByRole('dialog').getByRole('button', { name: asset.id, exact: true }).click()
  await button('Add 1').click()
  await save('Save page')
  assert.equal(JSON.parse(await read('content/journal.json')).voyage.at(-1).ref, asset.id)
  assert.equal(await read(before.defaults), defaults)
  await page.goto(details)
  await frame.getByLabel('Display title').fill('Evening light')
  await button('Edit').click()
  await button('1:1').click()
  await frame.locator('.focus-ring').press('ArrowRight')
  await save()
  const data = JSON.parse(await read(before.defaults))
  assert.ok(data[asset.key + 'Crop'] && data[asset.key + 'Focus'] && data[asset.key + 'Base'])
  await page.reload()
  await frame.locator('.focus-ring').waitFor()
  assert.equal(new URL(page.url()).searchParams.get('lang'), 'da')
  await frame.getByTitle('Back to page').click()
  await button('Replace').click()
  await button('Evening light').click()
  await frame.getByLabel('Alt text').fill('')
  await page.waitForFunction(
    (path) =>
      document.querySelector('article .print img')?.getAttribute('src') === path &&
      document.querySelector('article .print img')?.getAttribute('alt') === '',
    asset.src,
  )
  await frame.getByLabel('Alt text').fill('Green water')
  await save()
  await page.reload()
  const image = page.locator('article .print img').first()
  await image.waitFor({ state: 'attached' })
  assert.equal(await image.getAttribute('src'), asset.src)
  assert.equal(await image.getAttribute('srcset'), null)
  assert.equal(await image.getAttribute('alt'), 'Green water')
  assert.ok((await read('content/stories/last-boat.md')).includes(asset.id))
  await page.goto(route)
  await grid.waitFor()
  const snapshot = await read(catalog)
  const vectorResponse = page.waitForResponse((res) => res.url().endsWith('/__auxiliary/photo'))
  await drop(grid, ['image/svg+xml'], undefined, Buffer.from(drawing))
  assert.equal((await vectorResponse).status(), 200)
  const updated = await read(catalog)
  const vector = JSON.parse(updated).assets.at(-1)
  assert.equal(updated.replace(',\n    ' + JSON.stringify(vector), ''), snapshot)
  assert.match(vector.src, /^\/photos\/photo-[a-f0-9-]+\.svg$/)
  assert.deepEqual([vector.width, vector.height], [1000, 660])
  await button('Info for ' + vector.id).waitFor()
  const served = await page.request.get(vector.src)
  assert.match(served.headers()['content-type'], /image\/svg\+xml/)
  assert.equal(served.headers()['x-content-type-options'], 'nosniff')
  assert.match(served.headers()['content-security-policy'], /default-src 'none'; sandbox/)
  const clean = await served.text()
  assert.ok(!clean.includes('North Head'))
  // Compare rendered geometry, including the translated and rotated birds.
  assert.ok(
    await page.evaluate(async (src) => {
      const pixels = async (url) => {
        const img = new Image()
        img.src = url
        await img.decode()
        const canvas = document.createElement('canvas')
        canvas.width = 500
        canvas.height = 330
        canvas.getContext('2d').drawImage(img, 0, 0, 500, 330)
        return canvas.toDataURL()
      }
      return (await pixels(src)) === (await pixels('/prints/north-head.svg'))
    }, vector.src),
  )
  // A catalog reload must return to the same picker without saving the page.
  const journal = await read('content/journal.json')
  const article = await read('content/stories/last-boat.md')
  const picker = frame.getByRole('dialog', { name: 'Add media' })
  async function importHere(target) {
    const response = page.waitForResponse((res) => res.url().endsWith('/__auxiliary/photo'))
    await drop(target)
    assert.equal((await response).status(), 200)
    const photo = JSON.parse(await read(catalog)).assets.at(-1)
    const choice = frame.locator('[data-media-id="' + photo.id + '"]')
    await choice.waitFor({ timeout: 15000 })
    return choice
  }
  await page.goto('/journal/?aux_editor=panel')
  const intro = frame.getByLabel('Introduction', { exact: true })
  await intro.fill('A draft before upload')
  await button('Add media').click()
  const beforeDrop = posted.length
  await drop(canvas)
  assert.equal(posted.length, beforeDrop)
  await picker
    .getByLabel('Choose a photo')
    .setInputFiles({ name: 'local.jpg', mimeType: 'image/jpeg', buffer: bytes })
  await reviewImage.getByRole('button', { name: 'Add image' }).waitFor()
  await reviewImage.getByRole('button', { name: 'Cancel' }).click()
  assert.equal(posted.length, beforeDrop)
  const shelf = picker.getByRole('group', { name: 'Folders' })
  await shelf.getByRole('button', { name: /Okay Computer/ }).click()
  await picker.getByText('Empty folder').waitFor()
  await shelf.getByRole('button', { name: /Okay Computer/ }).click()
  await picker.locator('[data-media-id="tide"]').click()
  await page.route('**/__auxiliary/photo', (route) => route.fulfill({ status: 409 }), { times: 1 })
  await drop(picker.locator('.image-grid'))
  await picker.getByText(/Library changed/).waitFor()
  await picker.getByRole('button', { name: 'Add 1' }).waitFor()
  // A folder filters placement choices. It must not acquire an assignment on upload.
  const libraryBefore = await read(before.defaults)
  const folderFilter = shelf.getByRole('button', { name: /Okay Computer/ })
  await folderFilter.click()
  const imported = await importHere(folderFilter)
  assert.equal(await read(before.defaults), libraryBefore)
  assert.equal(await imported.getAttribute('aria-pressed'), 'true')
  assert.equal(await intro.inputValue(), 'A draft before upload')
  assert.equal(await read('content/journal.json'), journal)
  await button('Add 2').click()
  await save('Save page')
  const placed = JSON.parse(await read('content/journal.json'))
  assert.deepEqual(
    placed.voyage.slice(-2).map((row) => row.ref),
    ['tide', JSON.parse(await read(catalog)).assets.at(-1).id],
  )
  assert.equal(placed.intro, 'A draft before upload')
  const beforeReplace = await read('content/journal.json')
  await frame.getByRole('button', { name: /Replace Photo / }).click()
  const replacePicker = frame.getByRole('dialog', { name: 'Replace media' })
  const replacement = await importHere(replacePicker.locator('.image-grid'))
  assert.equal(await replacement.getAttribute('aria-pressed'), 'false')
  await replacePicker.getByRole('button', { name: 'Close' }).click()
  assert.equal(await read('content/journal.json'), beforeReplace)
  await page.goto('/journal/last-boat/?aux_editor=panel')
  await button('Blocks').click()
  // The import reloads the editor. Return to the second of two empty media
  // blocks, even when the first one has no corresponding Markdown yet.
  const cards = frame.locator('[data-block]')
  await cards.first().waitFor()
  const originalCount = await cards.count()
  await frame.locator('[data-add="media"]').click()
  await frame.locator('[data-add="heading"]').click()
  await frame.locator('[data-add="media"]').click()
  await frame.locator('.block-body').getByRole('button', { name: 'Add media' }).click()
  await importHere(picker.locator('.image-grid'))
  await button('Add 1').click()
  await cards.nth(originalCount + 2).getByRole('button', { name: /Edit Photo / }).waitFor()
  assert.equal(await cards.nth(originalCount + 1).getByRole('button', { name: 'Heading', exact: true }).count(), 1)
  assert.equal(await read('content/stories/last-boat.md'), article)
  await button('Discard').click()
  await button('Discard changes').click()
  await button('Replace').click()
  const beforeMiss = posted.length
  await drop(canvas)
  assert.equal(posted.length, beforeMiss)
  await importHere(frame.locator('.image-field .image-grid'))
  await button('Cancel').click()
  assert.equal(await read('content/stories/last-boat.md'), article)
  await page.goto('/admin?aux_record=site')
  await button(/^Open Graph/).click()
  const description = frame.getByRole('textbox', { name: 'Description' })
  await description.fill('Before adding a social image')
  const settings = await read('content/site.json')
  await button('Replace').click()
  const social = await importHere(frame.locator('.image-field .image-grid'))
  await social.click()
  await frame.getByRole('figure', { name: 'Sharing preview' }).locator('img[src^="/photos/"]').waitFor()
  assert.equal(await description.inputValue(), 'Before adding a social image')
  assert.equal(await read('content/site.json'), settings)
  await server.close()
  npm('run', 'build')
  assert.equal(await read('dist/site' + vector.src), clean)
  const html = await read('dist/site/journal/last-boat/index.html')
  assert.ok(html.includes(asset.src) && !html.includes('PRIVATE_CAMERA') && !html.includes('Evening light'))
  const resized = await readdir(file('dist/site/resized'))
  const candidate = resized.find((path) => path.endsWith('-640.webp') && html.includes('/resized/' + path))
  assert.ok(candidate)
  assert.equal((await sharp(file('dist/site/resized/' + candidate)).metadata()).width, 640)
  // Load the prerendered picture without a network or a development server.
  for (const deviceScaleFactor of [1, 2]) {
    const visitor = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor })
    const cover = html.match(/<article\b[\s\S]*?(<img\b[^>]+>)/)?.[1]
    assert.ok(cover?.includes('900w') && cover.includes('640w'))
    await visitor.route('**/*', async (route) => {
      const path = new URL(route.request().url()).pathname
      if (path === '/') return route.fulfill({ contentType: 'text/html', body: cover })
      if (path === asset.src || path === '/resized/' + candidate)
        return route.fulfill({ path: file('dist/site' + path) })
      return route.abort()
    })
    await visitor.goto('https://photo.invalid/')
    const chosen = await visitor.locator('img').evaluate(async (img) => {
      await img.decode()
      return new URL(img.currentSrc).pathname
    })
    assert.equal(chosen, deviceScaleFactor === 1 ? '/resized/' + candidate : asset.src)
    await visitor.close()
  }
  assert.ok(!(await read(catalog)).includes('PRIVATE_CAMERA'))
})
