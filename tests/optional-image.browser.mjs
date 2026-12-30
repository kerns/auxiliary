import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { test } from 'node:test'
import { chromium, webkit } from 'playwright'
import { groupedSoundings } from './site.mjs'

test('uploading a cover reopens the right entry without choosing or saving it', async t => {
  delete process.env.AUXILIARY_DEV
  let server, browser
  t.after(async () => {
    await browser?.close()
    await server?.close()
  })
  const { root, file, createServer } = await groupedSoundings(t)
  const manifest = file('auxiliary.images.json')
  const catalog = async () => JSON.parse(await readFile(manifest, 'utf8'))
  const rules = await catalog()
  rules.placements['content/stories/**/*.md'] = { field: 'cover', optional: true }
  await writeFile(manifest, JSON.stringify(rules))
  // Allow the native picker to select any catalog picture, including new imports.
  const config = file('vite.config.ts')
  await writeFile(config, (await readFile(config, 'utf8')).replace(', choices: images.assets.map(({ id }) => id)', ''))
  const story = file('content/stories/last-boat.md')
  const original = await readFile(story, 'utf8')
  server = await createServer({ root, server: { port: 0 }, logLevel: 'error' })
  await server.listen()
  browser = await (process.env.WEBKIT ? webkit : chromium).launch()
  const page = await browser.newPage({ baseURL: server.resolvedUrls.local[0], viewport: { width: 390, height: 844 }, hasTouch: true })
  page.setDefaultTimeout(15000)
  await page.goto('/collections/islands/?aux_editor=panel')
  const frame = page.frameLocator('iframe')
  const row = frame.locator('.entry-fields')
  const button = name => row.getByRole('button', { name, exact: true })
  await frame.getByRole('button', { name: 'Edit A crossing at dusk' }).click()
  await button('Remove image').click()
  await button('Choose image').click()
  // The compact sheet scrolls search past Details. Full screen pins it below both headings.
  const checkPicker = async (sticky) => {
    const result = await row.locator('.image-field .folder-toolbar').evaluate(async toolbar => {
      const view = toolbar.closest('main')
      const entry = toolbar.closest('.settings-group').querySelector(':scope > header')
      const section = toolbar.closest('.field-section').querySelector('.section-bar')
      const input = toolbar.querySelector('input[type=search]')
      const box = el => el.getBoundingClientRect()
      const hit = el => {
        const { x, y, width, height } = box(el)
        return el.contains(document.elementFromPoint(x + width / 2, y + height / 2))
      }
      view.scrollTop += box(input).top - box(view).top - entry.offsetHeight - 10
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      return {
        headers: hit(entry) && hit(section),
        pinned: getComputedStyle(toolbar).position === 'sticky',
        search: Math.abs(box(toolbar).top - box(section).bottom) <= 1 && hit(input),
      }
    })
    assert.deepEqual(result, { headers: true, pinned: sticky, search: sticky })
  }
  await checkPicker(false)
  await frame.getByRole('button', { name: 'Full screen', exact: true }).click()
  await frame.getByRole('button', { name: 'Exit full screen' }).waitFor()
  await checkPicker(true)
  await frame.getByRole('button', { name: 'Exit full screen' }).click()
  await button('Cancel').click()
  await button('Choose image').click()
  const response = page.waitForResponse(r => r.url().endsWith('/__auxiliary/photo'))
  await row.locator('.image-field').getByLabel('Choose a photo').setInputFiles({
    name: 'cover.svg', mimeType: 'image/svg+xml',
    buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="60" height="40"><rect width="60" height="40" fill="#226688"/></svg>'),
  })
  await frame.getByRole('dialog', { name: 'Add image' }).getByRole('button', { name: 'Add image' }).click()
  assert.equal((await response).status(), 200)
  const added = (await catalog()).assets.at(-1)
  const choice = row.locator('[data-media-id="' + added.id + '"]')
  await choice.waitFor()
  assert.equal(await row.getByLabel('Headline').inputValue(), 'A crossing at dusk')
  assert.equal(await readFile(story, 'utf8'), original)
  await choice.click()
  await button('Remove image').waitFor()
  assert.equal(await readFile(story, 'utf8'), original)
  await button('Save entry').click()
  await button('Entry saved').waitFor()
  const result = await readFile(story, 'utf8')
  assert.ok(result.includes(added.id))
  assert.equal(result.split('---\n').at(-1), original.split('---\n').at(-1))
})
