import { chooseType } from './type-filter.mjs'
// Optional stress test. Fill an installed magazine, never a developer's own library.
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { readFile, writeFile, utimes } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { chromium, webkit } from 'playwright'
import { install } from '../site.mjs'

test('browse a large library without sending full photos or trusting stale previews', async (t) => {
  delete process.env.AUXILIARY_DEV
  let server, browser
  t.after(async () => {
    await browser?.close()
    await server?.close()
  })
  const { root, file, createServer, npm, flags } = await install(t, 'soundings')
  npm('install', 'sharp@0.35.6', ...flags)
  const sharp = createRequire(file('package.json'))('sharp')
  const count = Number(process.env.PHOTOS ?? 200)
  assert.ok(Number.isInteger(count) && count >= 30 && count <= 1000)
  const read = async (path) => JSON.parse(await readFile(file(path), 'utf8'))
  const rules = await read('auxiliary.images.json')
  // Count a known placement in addition to the cover, independent of edits to the magazine.
  const journal = 'content/journal.json'
  const voyage = [{ key: 'outbound', ref: 'Night crossing' }]
  await writeFile(file(journal), JSON.stringify({ ...(await read(journal)), voyage }))
  const defaults = await read(rules.defaults)
  const config = await readFile(file('vite.config.ts'), 'utf8')
  await writeFile(
    file('vite.config.ts'),
    config.replace(
      '{ fields: imageFields }',
      `{ fields: imageFields.filter(k => k !== 'cold-morningTitle')
      .map(k => k === 'green-capeTitle' ? { key: k, choices: ['Restricted'] } : k) }`,
    ),
  )
  for (const asset of rules.assets) {
    defaults[asset.key + 'Title'] = ''
  }
  defaults['green-capeTitle'] = 'Restricted'
  defaults['cold-morningTitle'] = 'Unregistered'
  defaults.mediaFolders = { folders: { photos: 'Photographs' }, filed: {} }
  const stamp = new Date('2026-01-01')
  // Vary aspect ratios. Each file has distinct bytes, with no private photographs.
  const width = 3000
  for (const height of [2000, 3000, 4000]) {
    const jpeg = await sharp(randomBytes(width * height * 3), { raw: { width, height, channels: 3 } })
      .jpeg({ quality: 74 })
      .toBuffer()
    const thumb = await sharp(jpeg).resize(180).webp().toBuffer()
    for (let i = height / 1000 - 2; i < count; i += 3) {
      const key = 'photo' + i
      const src = '/prints/' + key + '.jpg'
      const thumbnail = '/prints/' + key + '.webp'
      const header = Buffer.from([255, 216, 255, 254, 0, 4, i >> 8, i & 255])
      await writeFile(file('public' + src), Buffer.concat([header, jpeg.subarray(2)]))
      await utimes(file('public' + src), stamp, stamp)
      await writeFile(file('public' + thumbnail), thumb)
      rules.assets.push({ id: 'Photo ' + i, key, src, width, height, thumbnail })
      defaults.mediaFolders.filed['Photo ' + i] = 'photos'
      defaults[key + 'Title'] = ''
      for (const suffix of ['Credit', 'Crop', 'Focus', 'Base']) defaults[key + suffix] = ''
    }
  }
  await writeFile(file('auxiliary.images.json'), JSON.stringify(rules))
  await writeFile(file(rules.defaults), JSON.stringify(defaults))
  const startCheck = performance.now()
  const check = JSON.parse(npm('exec', '--', 'aux', 'doctor', '--json'))
  assert.equal(check.checks.media.status, 'ok')
  t.diagnostic(
    'doctor with ' +
      count +
      ' extra JPEGs in ' +
      Math.round(performance.now() - startCheck) +
      ' ms including process startup and consistency reread',
  )
  server = await createServer({ root, server: { port: 0, hmr: false }, logLevel: 'error' })
  await server.listen()
  const origin = new URL(server.resolvedUrls.local[0]).origin
  const action = async (body) => {
    const start = performance.now()
    const res = await fetch(origin + '/__auxiliary/page', {
      method: 'POST',
      headers: { origin, 'Content-Type': 'application/json', 'X-Auxiliary': 'editor' },
      body: JSON.stringify({ page: '@images', ...body }),
    })
    const data = await res.json()
    t.diagnostic(body.action + ' ' + res.status + ' in ' + Math.round(performance.now() - start) + ' ms')
    return { status: res.status, data }
  }
  const load = async () => {
    const { status, data } = await action({ action: 'read' })
    assert.equal(status, 200)
    return data
  }
  t.diagnostic('Synthetic JPEG count ' + count)
  const first = await load()
  const warm = await load()
  assert.deepEqual(first.images.assets, warm.images.assets)
  t.diagnostic('Node process RSS after reads ' + Math.round(process.memoryUsage().rss / 1048576) + ' MiB')
  browser = await (process.env.WEBKIT ? webkit : chromium).launch()
  const page = await browser.newPage({ viewport: { width: 360, height: 844 }, hasTouch: true })
  page.setDefaultTimeout(8000)
  const requests = new Set()
  page.on('request', (r) => {
    if (r.resourceType() === 'image') requests.add(new URL(r.url()).pathname)
  })
  const frame = page.frameLocator('iframe')
  await page.goto(origin + '/journal/last-boat/?aux_editor=panel')
  const library = frame.getByRole('button', { name: 'Media', exact: true })
  await library.waitFor()
  const start = performance.now()
  await library.click()
  const search = frame.getByRole('searchbox')
  await search.waitFor()
  t.diagnostic('Open from editor ' + Math.round(performance.now() - start) + ' ms')
  await frame.getByRole('button', { name: 'Photographs, ' + count + ' items', exact: true }).waitFor()
  const last = 'Photo ' + (count - 1)
  await search.fill(last)
  const target = frame.getByRole('button', { name: last + ' Unused' })
  await target.scrollIntoViewIfNeeded()
  await page.waitForFunction(
    () =>
      document.querySelector('iframe')?.contentDocument?.querySelector('.image-grid img')?.naturalWidth > 0,
  )
  assert.ok(requests.has('/prints/photo' + (count - 1) + '.webp'))
  assert.ok(![...requests].some((path) => path.endsWith('.jpg')))
  assert.ok(requests.size < count, 'Do not download the entire library')
  if (count > 24) {
    await search.fill('Photographs')
    await frame.getByRole('button', { name: 'Show more' }).click()
    const later = frame.locator('.item-info').nth(24)
    await frame.locator('[data-media-id]').nth(22).click()
    await frame
      .locator('[data-media-id]')
      .nth(24)
      .click({ modifiers: ['Shift'] })
    await frame.getByText('3 selected').waitFor()
    await later.click()
    await frame.getByTitle('Back to Media').click()
    assert.equal(await search.inputValue(), 'Photographs')
    assert.ok(await later.evaluate((el) => el === document.activeElement))
    await frame.getByText('3 selected').waitFor()
    await frame.locator('.item-info').first().click()
    await frame.getByTitle('Back to Media').click()
    await frame.getByText('· 1 hidden').waitFor()
    assert.equal(await frame.locator('[data-picture]').count(), 0)
    await frame.getByRole('button', { name: 'Show more' }).click()
    await frame.getByText('· 1 hidden').waitFor({ state: 'hidden' })
    await later.press('Escape')
    await frame.getByRole('button', { name: 'New folder' }).waitFor()
  }
  const press = async (name) => frame.getByRole('button', { name, exact: true }).click()
  const selectTwo = async (action = 'Move to new folder') => {
    await search.fill('Tide table')
    const component = frame.getByRole('button', { name: 'Tide table Live component' })
    await component.waitFor()
    assert.equal(await component.isDisabled(), false)
    await search.fill(last)
    await target.click()
    await search.fill('North Head')
    await frame.getByRole('button', { name: /North Head.*Unused/ }).click()
    await frame.getByText('· 1 hidden').waitFor()
    await press(action)
  }
  await selectTwo()
  await frame.getByLabel('Folder name').fill('  Proof   sheets  ')
  await press('Create and move')
  await press('Undo create')
  assert.equal(await frame.getByRole('button', { name: 'Save', exact: true }).isDisabled(), true)
  await selectTwo()
  await frame.getByLabel('Folder name').fill('  Proof   sheets  ')
  await press('Create and move')
  await page.reload()
  const group = frame.getByRole('button', { name: /Proof sheets.*2/ })
  await group.waitFor()
  assert.deepEqual(await read(rules.defaults), defaults)
  // A concurrent credit edit must not split the move, even with no watcher update.
  defaults.photo0Credit = 'Outside change'
  defaults.mediaFolders.folders.edit = 'Press'
  defaults.mediaFolders.filed['Photo 0'] = 'edit'
  await writeFile(file(rules.defaults), JSON.stringify(defaults))
  async function saveStatus() {
    const [response] = await Promise.all([
      page.waitForResponse(
        (res) => res.url().endsWith('/__auxiliary/page') && res.request().postDataJSON().action === 'save',
      ),
      press('Save'),
    ])
    return response
  }
  assert.equal((await saveStatus()).status(), 409)
  assert.deepEqual(await read(rules.defaults), defaults)
  await page.reload()
  await group.waitFor()
  await press('Keep my edit')
  const saved = await saveStatus()
  assert.equal(saved.status(), 200)
  const changes = saved.request().postDataJSON().changes
  assert.deepEqual(Object.keys(changes), ['mediaFolders'])
  const proof = JSON.parse(changes.mediaFolders).filed[last]
  assert.ok(proof)
  defaults.mediaFolders.folders[proof] = 'Proof sheets'
  defaults.mediaFolders.filed[last] = proof
  defaults.mediaFolders.filed['North Head'] = proof
  assert.deepEqual(await read(rules.defaults), defaults)
  await page.goto(origin + '/journal/last-boat/?aux_editor=full')
  const replace = frame.getByRole('button', { name: 'Replace', exact: true })
  await replace.evaluate((button) => button.scrollIntoView({ block: 'center' }))
  const position = () =>
    replace.evaluate(
      (button) => button.getBoundingClientRect().top - button.closest('main').getBoundingClientRect().top,
    )
  const top = await position()
  await replace.press('Enter')
  await group.waitFor()
  await search.fill(last)
  await press('Cancel')
  const returned = await position()
  assert.ok(Math.abs(returned - top) < 2, 'Replace moved from ' + top + ' to ' + returned)
  assert.ok(await replace.evaluate((button) => button === document.activeElement), 'Return focus to Replace')
  await library.click()
  // Undo must restore the previous draft, even when only one item had already moved.
  await search.fill(last)
  await target.click()
  await press('Move to new folder')
  await frame.getByLabel('Folder name').fill('Trips')
  await press('Create and move')
  await selectTwo('Delete')
  const blocked = frame.getByRole('dialog', { name: 'Can’t move to Trash' })
  await blocked.getByText(/Show all selected items/).waitFor()
  assert.equal(await blocked.getByRole('button', { name: 'Move to Trash' }).count(), 0)
  await press('Close')
  const trips = frame.getByRole('button', { name: /^Trips,/ })
  await trips.click()
  await press('Move 2 items to Trips')
  await press('Undo move')
  await trips.click()
  await search.fill('')
  await frame.getByRole('button', { name: /Trips.*1/ }).waitFor()
  await frame.getByRole('button', { name: /Proof sheets.*1/ }).waitFor()
  await press('Discard')
  await press('Discard changes')
  await search.fill('')
  await group.waitFor()
  const article = file('content/stories/last-boat.md')
  const story = await readFile(article)
  await chooseType(frame, 'SVG')
  await search.fill('Night crossing')
  await frame.getByRole('button', { name: 'Info for Night crossing' }).click()
  const title = frame.getByLabel('Display title')
  await title.fill('North Head')
  await frame.getByTitle('Back to Media').click()
  assert.equal(await search.inputValue(), 'Night crossing')
  assert.equal(await frame.getByRole('combobox', { name: 'Media type' }).textContent(), 'SVG')
  await frame.getByRole('button', { name: 'Info for North Head · Night crossing' }).click()
  await title.fill('   ')
  await frame.getByRole('heading', { name: /^Night crossing/ }).waitFor()
  await title.fill('By moonlight')
  await page.waitForURL(/aux_item=night-crossing/)
  await frame.getByTitle('Back to page').click()
  await press('Replace')
  await frame.getByRole('button', { name: 'Night crossing', exact: true }).waitFor()
  await press('Cancel')
  await library.click()
  // Only a label changed on disk. A recovered title draft still needs a fresh review.
  await search.waitFor()
  await search.fill('Night crossing')
  await frame.getByRole('button', { name: /By moonlight.*2 uses/ }).waitFor()
  defaults.mediaFolders.folders.edit = 'New press'
  await writeFile(file(rules.defaults), JSON.stringify(defaults))
  assert.equal((await saveStatus()).status(), 409)
  assert.deepEqual(await read(rules.defaults), defaults)
  await page.reload()
  await press('Keep my edit')
  assert.equal((await saveStatus()).status(), 200)
  await frame.getByRole('button', { name: 'Saved' }).waitFor()
  defaults['night-crossingTitle'] = 'By moonlight'
  assert.deepEqual(await read(rules.defaults), defaults)
  await page.goto(origin + '/journal/last-boat/?aux_editor=full')
  await press('Replace')
  await search.fill('Night crossing')
  assert.equal(
    await frame.getByRole('button', { name: 'By moonlight', exact: true }).getAttribute('aria-pressed'),
    'true',
  )
  assert.deepEqual(await readFile(article), story)
  for (const id of ['Green cape', 'Cold morning']) {
    await search.fill(id)
    await frame.getByRole('button', { name: id, exact: true }).waitFor()
  }
  await press('Cancel')
  // Unregistered and restricted titles remain unavailable.
  await library.click()
  await search.waitFor()
  await frame.getByRole('button', { name: 'New folder', exact: true }).waitFor()
  for (const id of ['Green cape', 'Cold morning']) {
    await search.fill(id)
    await frame.getByRole('button', { name: 'Info for ' + id }).click()
    await frame.getByRole('button', { name: 'Edit', exact: true }).waitFor()
    assert.ok(await title.isDisabled())
    assert.equal(await title.inputValue(), id)
    await frame.getByTitle('Back to Media').click()
  }
  await page.close()
  const base = await load()
  // Preserve size and mtime while changing a JPEG comment. Even a stale preview can never approve this.
  const photo = file('public/prints/photo0.jpg')
  const bytes = await readFile(photo)
  bytes[7] ^= 1
  await writeFile(photo, bytes)
  await utimes(photo, stamp, stamp)
  const original = base.images.assets.find((a) => a.key === 'photo0')
  const save = (digest) =>
    action({
      action: 'save',
      id: base.id,
      revision: base.revision,
      changes: { photo0Crop: '0 0 1 1', photo0Base: digest },
    })
  assert.equal((await save(original.revision)).status, 422)
  assert.deepEqual(await read(rules.defaults), defaults)
  const current = (await load()).images.assets.find((a) => a.key === 'photo0')
  assert.notEqual(current.revision, original.revision)
  assert.equal((await save(current.revision)).status, 200)
  assert.deepEqual(await read(rules.defaults), {
    ...defaults,
    photo0Crop: '0 0 1 1',
    photo0Base: current.revision,
  })

  // The folder filter should cost one grid, even with many small groups.
  // Search across many small groups can cost more than opening one large group.
  const snapshot = await read(rules.defaults)
  const probe = await browser.newPage({ viewport: { width: 360, height: 844 }, hasTouch: true })
  probe.setDefaultTimeout(12000)
  const panel = probe.frameLocator('iframe')
  const originals = []
  probe.on('request', (req) => {
    if (/\/prints\/photo\d+\.jpg$/.test(new URL(req.url()).pathname))
      originals.push(new URL(req.url()).pathname)
  })
  const groups = 29
  for (const loose of [count, Math.floor(count / 5), 0]) {
    const data = { ...snapshot, mediaFolders: { folders: {}, filed: {} } }
    const filed = count - loose
    for (let i = 0; i < count; i++) {
      data['photo' + i + 'Title'] = 'Archive photo ' + i
      if (i >= loose) {
        const id = 'f' + (i % groups)
        data.mediaFolders.folders[id] = 'Set ' + (i % groups)
        data.mediaFolders.filed['Photo ' + i] = id
      }
    }
    const source = JSON.stringify(data)
    await writeFile(file(rules.defaults), source)
    await probe.goto(origin + '/journal/last-boat/?aux_editor=full&aux_record=images')
    const query = panel.getByRole('searchbox')
    await query.waitFor()
    const rows = panel.locator('[data-media-id^="Photo "]')
    const initial = await rows.count()
    const start = performance.now()
    await query.fill('Archive photo')
    await panel.getByRole('button', { name: 'Show more' }).waitFor()
    await rows.nth(23).waitFor()
    const rendered = await rows.count()
    assert.equal(rendered, 24)
    assert.ok(initial <= 24)
    t.diagnostic(
      [
        loose + ' loose',
        filed + ' filed',
        initial + ' initial tiles',
        rendered + ' tiles on broad search',
        Math.round(performance.now() - start) + ' ms',
      ].join(', '),
    )
    await query.fill('Archive photo ' + (count - 1))
    const result = panel.getByRole('button', {
      name: 'Info for Archive photo ' + (count - 1),
      exact: true,
    })
    await result.waitFor()
    assert.deepEqual(originals, [], 'Browsing should load thumbnails only')
    if (filed) {
      const strip = panel.getByRole('group', { name: 'Folders', exact: true })
      const homes = strip.locator('button')
      assert.equal(await homes.count(), groups)
      assert.equal(await strip.getByRole('button', { name: /0 matches/ }).count(), groups - 1)
      const bounds = await strip.boundingBox()
      const y = bounds.y + bounds.height / 2
      // Blurring a horizontally scrolled search must not cancel the press.
      await query.press('End')
      await rows.hover({ position: { x: 23, y: 23 } })
      await probe.mouse.down()
      await query.evaluate(
        () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
      )
      await probe.mouse.move(bounds.x + bounds.width - 4, y, { steps: 8 })
      await rows.and(panel.locator('[data-carried]')).waitFor()
      await probe.waitForFunction(() => {
        const track = document
          .querySelector('iframe')
          .contentDocument.querySelector('.folder-shelf .chip-track')
        return track.scrollWidth - track.scrollLeft - track.clientWidth < 2
      })
      const target = strip.getByRole('button', { name: /0 matches/ }).last()
      const pos = await target.boundingBox()
      await probe.mouse.move(pos.x + pos.width / 2, y)
      await target.and(panel.locator('[data-over]')).waitFor()
      await probe.mouse.up()
      await panel.getByRole('button', { name: 'Undo move' }).click()
      await target.waitFor()
    }
    await result.click()
    await panel.getByTitle('Back to Media').click()
    await result.and(panel.locator(':focus')).waitFor()
    assert.equal(await rows.count(), 1)
    assert.equal(await readFile(file(rules.defaults), 'utf8'), source)
    await probe.goto('about:blank')
    // Opening the detail can request the selected full-size image.
    assert.ok(originals.every((path) => path === '/prints/photo' + (count - 1) + '.jpg'))
    originals.length = 0
  }
  await probe.close()
})
