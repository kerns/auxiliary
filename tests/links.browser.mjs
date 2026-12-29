import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFile, writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { chromium, webkit } from 'playwright'
import { install } from './site.mjs'

test('link fields stage changes, preserve labels and project stable addresses even without prose', async t => {
  delete process.env.AUXILIARY_DEV
  let browser, server
  t.after(async () => { await browser?.close(); await server?.close() })
  const { root, file, createServer } = await install(t)
  const { auxiliary } = await import(pathToFileURL(file('node_modules/vite-plugin-auxiliary/dist/index.js')))
  const before = '---\ntitle: Island\nlinks: []\nsite: ""\nnotes: []\n---\nKeep this.\n'
  await writeFile(file('post.md'), before)
  await writeFile(file('index.html'), `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body>
    <output></output><script>window.addEventListener('auxiliary:preview', e => {
      document.querySelector('output').textContent = JSON.stringify(e.detail.values)
    })</script></body></html>`)
  const text = { type: 'text' }
  server = await createServer({
    root, configFile: false, server: { port: 0 }, logLevel: 'error',
    plugins: [auxiliary({
      pages: { '/': { file: 'post.md', fields: {
        title: text, links: { type: 'link', many: true, label: 'Links' }, site: { type: 'link', label: 'Website' },
        notes: { type: 'list', of: { label: text, href: text } },
      } } },
      inlineLinks: { pages: [{ id: 'shore', label: 'Harbor', href: '/pier' },
        { id: 'photos', label: 'photos.example', href: '/photos' }] },
    })],
  })
  await server.listen()
  browser = await (process.env.WEBKIT ? webkit : chromium).launch()
  const page = await browser.newPage({ baseURL: server.resolvedUrls.local[0],
    ...(process.env.WEBKIT && { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }) })
  page.setDefaultTimeout(7500)
  const frame = page.frameLocator('iframe')
  const field = key => frame.locator('[data-aux-field="' + key + '"]').first()
  const button = (parent, name) => parent.getByRole('button', { name, exact: true })
  const links = field('links')
  const dialog = frame.locator('dialog.link-search')
  const search = dialog.getByRole('combobox', { name: 'Link destination' })
  const label = dialog.getByRole('textbox', { name: 'Link label' })
  const save = frame.locator('button.save')
  async function preview(expected) {
    await page.waitForFunction(expected => {
      const current = JSON.parse(document.querySelector('output').textContent || '{}')
      return Object.keys(expected).every(key => JSON.stringify(current[key]) === JSON.stringify(expected[key]))
    }, expected)
  }
  await page.goto('/?aux_editor=panel')
  await button(field('notes'), 'Add row').waitFor()
  for (const key of ['notes', 'links', 'site']) {
    await field(key).evaluate(group => {
      const add = group.querySelector('.list-add').getBoundingClientRect()
      if (Math.abs(add.left - group.getBoundingClientRect().left) > 1)
        throw Error('Empty field action should start under ' + group.dataset.auxField)
    })
  }
  await button(links, 'Add link').click()
  const position = () => dialog.evaluate(node => {
    const trigger = node.closest('[data-aux-field]').querySelector('.list-add').getBoundingClientRect()
    const box = node.getBoundingClientRect()
    return { top: box.top, gap: Math.max(box.top - trigger.bottom, trigger.top - box.bottom) }
  })
  const opened = await position()
  if (process.env.WEBKIT) assert.equal(opened.top, 12)
  else assert.ok(Math.abs(opened.gap - 8) < 1)
  await search.fill('photos.example')
  assert.match(await dialog.getByRole('option').first().innerText(), /\/photos/)
  await dialog.getByText('https://photos.example', { exact: true }).waitFor()
  await search.fill('cnn.com')
  assert.equal(await search.inputValue(), 'cnn.com')
  await dialog.getByText('https://cnn.com', { exact: true }).waitFor()
  assert.equal(await label.getAttribute('placeholder'), 'cnn.com')
  assert.equal((await position()).top, opened.top)
  for (const invalid of ['cnn..com', 'hello world.com', 'cnn.c', 'ftp://example.org', 'https://']) {
    await search.fill(invalid)
    assert.ok(await button(dialog, 'Add link').isDisabled(), invalid)
  }
  await search.fill('http://cnn.com')
  assert.equal(await label.getAttribute('placeholder'), 'cnn.com')
  await search.fill('https://')
  assert.ok(await button(dialog, 'Add link').isDisabled())
  await button(dialog, 'Cancel link').click()
  assert.ok(await save.isDisabled())
  assert.equal(await readFile(file('post.md'), 'utf8'), before)
  await button(links, 'Add link').click()
  await search.fill('Harbor')
  const option = dialog.getByRole('option').filter({ hasText: 'Harbor' })
  if (process.env.WEBKIT) await option.tap()
  else await option.click()
  const anchor = dialog.getByRole('textbox', { name: 'Anchor' })
  assert.equal(await anchor.count(), 0)
  await button(dialog, 'Add anchor').click()
  assert.ok(await anchor.evaluate(el => el.matches(':focus')))
  await anchor.fill('hours')
  await label.fill('Custom')
  await button(dialog, 'Add link').click()
  await preview({ links: [{ label: 'Custom', href: '/pier#hours' }] })
  await page.reload()
  await preview({ links: [{ label: 'Custom', href: '/pier#hours' }] })
  await save.click()
  await button(frame, 'Saved').waitFor()
  const first = await readFile(file('post.md'), 'utf8')
  assert.match(first, /\/_ref\/pages\/shore#hours/)
  assert.ok(first.endsWith('notes: []\n---\nKeep this.\n'))
  await button(links, 'Edit link').click()
  assert.equal(await anchor.inputValue(), 'hours')
  await button(dialog, 'Remove anchor').click()
  assert.equal(await anchor.count(), 0)
  await dialog.getByText('/pier', { exact: true }).waitFor()
  assert.equal(await label.inputValue(), 'Custom')
  await search.fill('mailto:hello@example.org')
  assert.equal(await button(dialog, 'Add anchor').count(), 0)
  await search.press('Escape')
  assert.ok(await save.isDisabled())
  for (const href of ['https://example.org/a?b=1#c', 'mailto:hello@example.org', '#top', '/pier']) {
    await button(links, 'Edit link').click()
    assert.equal(await label.inputValue(), 'Custom')
    await search.fill(href.replace(/^(?:mailto:|https:\/\/)/, ''))
    await button(dialog, 'Apply link').click()
    await preview({ links: [{ label: 'Custom', href }] })
  }
  await button(field('site'), 'Add link').click()
  for (const phone of ['+4512345678', 'tel: +4512345678', 'tel:+45 12 34 56 78']) {
    await search.fill(phone)
    await dialog.getByRole('option').filter({ hasText: 'tel:+4512345678' }).waitFor()
  }
  await button(dialog, 'Add link').click()
  await preview({ site: 'tel:+4512345678' })
  await button(links, 'Add link').click()
  await search.fill('cnn.com')
  await button(dialog, 'Add link').click()
  await links.getByRole('group', { name: 'cnn.com', exact: true }).waitFor()
  await preview({ links: [{ label: 'Custom', href: '/pier' }, { href: 'https://cnn.com' }] })
  await button(links, 'Remove link').last().click()
  await button(links, 'Add link').click()
  await search.fill('#top')
  await label.fill('Back')
  await button(dialog, 'Add link').click()
  await button(links, 'Reorder Back').press('ArrowUp')
  await preview({ links: [{ label: 'Back', href: '#top' }, { label: 'Custom', href: '/pier' }] })
  await save.click()
  await button(frame, 'Saved').waitFor()
  const after = await readFile(file('post.md'), 'utf8')
  assert.doesNotMatch(after, /_ref/)
  assert.match(after, /tel:\+4512345678/)
  const post = data => page.request.post('/__auxiliary/page', {
    headers: { origin: new URL(server.resolvedUrls.local[0]).origin, 'x-auxiliary': 'editor' },
    data: { page: '/', ...data },
  })
  const { id, revision } = await (await post({ action: 'read' })).json()
  const edit = { action: 'save', id, revision, changes: { site: '/_ref/pages/unknown' } }
  assert.equal((await post(edit)).status(), 409)
  assert.equal((await post({ ...edit, from: { site: 'link:text' } })).status(), 422)
  assert.equal(await readFile(file('post.md'), 'utf8'), after)

  // Safari can keep the document 40px shorter than the fixed viewport
  // after collapsing its toolbar. The keyboard must not expose the site.
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/?aux_editor=full')
  await button(links, 'Add link').click()
  await search.fill('cnn.com')
  await page.evaluate(() => {
    Object.defineProperty(document.documentElement, 'clientHeight', { configurable: true, value: 804 })
    Object.defineProperty(visualViewport, 'height', { configurable: true, value: 404 })
    visualViewport.dispatchEvent(new Event('resize'))
  })
  await page.waitForFunction(() => document.querySelector('iframe').offsetHeight === 404)
  const sheet = await page.locator('iframe').boundingBox()
  assert.equal(sheet.y, 0)
  assert.equal(await search.inputValue(), 'cnn.com')
  assert.ok(await search.evaluate(el => el === document.activeElement))
  await page.evaluate(() => {
    delete document.documentElement.clientHeight
    delete visualViewport.height
    visualViewport.dispatchEvent(new Event('resize'))
  })
  await page.waitForFunction(() => document.querySelector('iframe').offsetHeight === 844)
  await search.press('Escape')
  assert.ok(await save.isDisabled())
})

test('media destinations belong to a placement and stay cleared when the same media is added again', async t => {
  delete process.env.AUXILIARY_DEV
  let browser, server
  t.after(async () => { await browser?.close(); await server?.close() })
  const { root, file, createServer } = await install(t)
  const { auxiliary } = await import(pathToFileURL(file('node_modules/vite-plugin-auxiliary/dist/index.js')))
  await writeFile(file('index.html'), `<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1">
    <output></output><script>window.addEventListener('auxiliary:preview', e => {
      document.querySelector('output').textContent = JSON.stringify(e.detail.values.cards)
    })</script>`)
  await writeFile(file('home.json'), '{"cards":[],"other":true}')
  await writeFile(file('auxiliary.images.json'), JSON.stringify({
    assets: [], placements: {}, collections: { 'home.json': { field: 'cards', destinations: true } },
    sources: [{ id: 'sun', kind: 'Video', label: 'Sunrise' }],
  }))
  const destination = '/_ref/pages/shore'
  server = await createServer({
    root, configFile: false, server: { port: 0 }, logLevel: 'error',
    plugins: [auxiliary({
      pages: { '/': { file: 'home.json', fields: { cards: { type: 'text', long: true } } } },
      mediaDestinations: () => ({ sun: destination }),
      inlineLinks: { pages: [{ id: 'shore', label: 'Harbor', href: '/pier' }] },
    })],
  })
  await server.listen()
  browser = await (process.env.WEBKIT ? webkit : chromium).launch()
  const page = await browser.newPage({ baseURL: server.resolvedUrls.local[0],
    viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  page.setDefaultTimeout(7500)
  const frame = page.frameLocator('iframe')
  const button = name => frame.getByRole('button', { name, exact: true })
  const selectionStyle = locator => locator.evaluate(el => {
    const style = getComputedStyle(el)
    return style.webkitUserSelect || style.userSelect
  })
  const add = async () => {
    await button('Add media').click()
    // Opening a native dialog can reset selection independently of the editor frame.
    assert.equal(await selectionStyle(button('Sunrise')), 'none')
    assert.equal(await selectionStyle(frame.getByRole('searchbox')), 'text')
    await button('Sunrise').click()
    await button('Add 1').click()
  }
  const save = async () => {
    await button('Save').click()
    await button('Saved').waitFor()
    return JSON.parse(await readFile(file('home.json'), 'utf8')).cards
  }
  await page.goto('/?aux_editor=full')
  await add()
  await page.waitForFunction(() => document.querySelector('output').textContent.includes('/pier'))
  assert.equal((await save())[0].destination, destination)
  // A swipe across a two-line card must not select its path, even inside the button.
  assert.equal(await selectionStyle(frame.locator('.placement-target').first()), 'none')
  await button('Edit Sunrise').click()
  await button('Remove destination').click()
  await button('Apply').click()
  await add()
  await button('Edit Sunrise').last().click()
  await button('Edit destination').click()
  const search = frame.getByRole('combobox', { name: 'Link destination' })
  await button('Add anchor').waitFor()
  assert.equal(await frame.getByRole('textbox', { name: 'Anchor' }).count(), 0)
  await search.fill('example.org#tour')
  await button('Set destination').click()
  await button('Apply').click()
  const cards = await save()
  assert.deepEqual(cards.map(card => card.destination), [undefined, 'https://example.org#tour'])
  await page.reload()
  await button('Edit Sunrise').first().click()
  await button('Choose destination').waitFor()
  await button('Cancel').click()
  assert.ok(await frame.locator('button.save').isDisabled())
})
