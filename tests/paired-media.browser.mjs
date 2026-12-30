import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { chromium, webkit } from 'playwright'
import { install } from './site.mjs'

test('the theme switch previews a pair without selecting, navigating or changing a crop', async t => {
  delete process.env.AUXILIARY_DEV
  let server, browser
  t.after(async () => {
    await browser?.close()
    await server?.close()
  })
  const { root, file, createServer } = await install(t, 'soundings')
  const manifest = file('auxiliary.images.json')
  const catalog = JSON.parse(await readFile(manifest, 'utf8'))
  const north = catalog.assets.find(item => item.key === 'north-head')
  const svg = await readFile(file('public' + north.src), 'utf8')
  await writeFile(file('public/night.svg'), svg.replaceAll('#102f39', '#aaccff'))
  await writeFile(file('pair.mjs'), "export { openCatalog } from 'vite-plugin-auxiliary/media'")
  const { openCatalog } = await import(pathToFileURL(file('pair.mjs')))
  const media = openCatalog(root)
  const attach = async (id, alternate) => {
    const preview = await media.previewAlternate(id, alternate)
    await media.setAlternate(id, alternate, preview)
  }
  await attach(north.id, { theme: 'dark', src: '/night.svg', width: north.width, height: north.height })
  await attach('tide', { theme: 'light', thumbnail: '/night.svg' })
  server = await createServer({ root, server: { port: 0, hmr: false }, logLevel: 'error' })
  await server.listen()
  const mobile = !!process.env.WEBKIT
  browser = await (mobile ? webkit : chromium).launch()
  const page = await browser.newPage({
    baseURL: server.resolvedUrls.local[0],
    ...(mobile && { isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 } }),
  })
  page.setDefaultTimeout(8000)
  const frame = page.frameLocator('iframe')
  const button = name => frame.getByRole('button', { name, exact: true })
  const press = name => mobile ? button(name).tap() : button(name).click()
  const tile = frame.locator('[data-media-id="North Head"]')
  const flip = () => press('Preview dark version of North Head')
  // The magazine follows the OS until the visitor chooses an override.
  await page.emulateMedia({ colorScheme: 'light' })
  await page.goto('/?aux_editor=closed')
  const theme = name => page.locator('footer').getByRole('button', { name: 'Magazine theme, ' + name })
  const cycle = name => mobile ? theme(name).tap() : theme(name).click()
  const checkPicture = dark => page.waitForFunction(dark => {
    const img = document.querySelector('main .print img')
    return img?.naturalWidth && img.currentSrc.endsWith('/prints/cold-morning' + (dark ? '-dark' : '') + '.svg')
      && getComputedStyle(document.documentElement).backgroundColor === (dark ? 'rgb(19, 37, 44)' : 'rgb(248, 245, 235)')
  }, dark)
  await checkPicture(false)
  await cycle('Auto')
  await checkPicture(true)
  await page.locator('.cover').click()
  await page.locator('article').waitFor()
  await checkPicture(true)
  await page.reload()
  await checkPicture(true)
  await cycle('Dark')
  await checkPicture(false)
  await cycle('Light')
  await theme('Auto').waitFor()
  await page.emulateMedia({ colorScheme: 'dark' })
  await checkPicture(true)
  // Auto must visibly switch the paper on a dark device, too.
  await cycle('Auto')
  await checkPicture(false)
  await cycle('Light')
  await checkPicture(true)
  await cycle('Dark')
  await theme('Auto').waitFor()
  await page.emulateMedia({ colorScheme: 'light' })
  await checkPicture(false)

  // A light editor on a dark magazine still edits the visible version.
  await cycle('Auto')
  await checkPicture(true)
  await page.evaluate(() => localStorage.setItem('auxiliary:appearance', 'Light'))
  await page.goto('/?aux_editor=panel&aux_record=site')
  await frame.locator('html[data-theme="light"]').waitFor()
  const color = mode => frame.getByRole('textbox', { name: 'Accent color · ' + mode })
  await color('Dark').waitFor()
  // Editing a swatch must not pin that mode after the user goes back to the site.
  await color('Dark').focus()
  await page.evaluate(() => {
    document.querySelector('footer button').focus()
    document.documentElement.dataset.theme = 'light'
  })
  await color('Light').waitFor()
  await page.evaluate(() => { document.documentElement.dataset.theme = 'dark' })
  await color('Dark').waitFor()
  await frame.getByRole('button', { name: /^Edit light color/ }).click()
  await color('Light').waitFor()
  await page.reload()
  await color('Dark').waitFor()
  await page.goto('/?aux_editor=panel&aux_record=site&aux_focus=accent')
  await color('Light').waitFor()

  const library = '/journal/last-boat/?aux_editor=full&aux_record=images'
  await page.goto(library)
  await tile.locator('img[src^="/night.svg?v="]').waitFor()
  await frame.locator('[data-media-id="tide"] img[src="/tide.svg"]').waitFor()
  await press('Preview light version of North Head')
  await tile.locator('img[src^="/prints/north-head.svg"]').waitFor()
  await press('Info for North Head')
  await frame.locator('.media-preview img[src^="/night.svg?v="]').waitFor()
  await page.goto('/journal/last-boat/?aux_editor=full&aux_focus=cover')
  await tile.locator('img[src^="/night.svg?v="]').waitFor()
  await button('Cancel').waitFor()

  // Standalone admin has no magazine preview. Use its own chosen theme.
  await page.evaluate(() => {
    localStorage.removeItem('soundings-theme')
    localStorage.setItem('auxiliary:appearance', 'Dark')
  })
  await page.goto('/admin?aux_record=images')
  await tile.locator('img[src^="/night.svg?v="]').waitFor()
  await page.goto('/admin?aux_record=site')
  await frame.getByRole('heading', { name: 'Open Graph' }).waitFor()
  await frame.getByRole('figure', { name: 'Sharing preview' }).waitFor()
  assert.equal(await frame.locator('.fields > .settings-group, .fields > .field-section').count(), 0)
  await color('Dark').waitFor()
  await page.evaluate(() => localStorage.removeItem('auxiliary:appearance'))
  await page.goto('/journal/?aux_editor=full')
  await frame.locator('.placement-label img[src="/night.svg"]').waitFor()
  await page.goto(library)
  await press('Preview dark version of Cold morning')
  await frame.locator('[data-media-id="Cold morning"] img[src^="/prints/cold-morning-dark.svg"]').waitFor()
  await theme('Auto').waitFor()
  await tile.waitFor()
  const url = page.url()
  const toggle = button('Preview dark version of North Head')
  if (mobile) {
    // At the minimum tile width the two invisible touch areas must still be separate.
    const gap = await toggle.evaluate(el => {
      const tile = el.closest('.library-item')
      tile.style.width = '94px'
      const copy = tile.querySelector('.context-token')
      const top = copy.getBoundingClientRect().top + parseFloat(getComputedStyle(copy, '::after').top)
      const bottom = el.getBoundingClientRect().bottom - parseFloat(getComputedStyle(el, '::after').bottom)
      tile.style.removeProperty('width')
      return top - bottom
    })
    assert.ok(gap >= 0, 'The theme switch overlaps Copy context')
  }
  await toggle.scrollIntoViewIfNeeded()
  const box = await toggle.boundingBox()
  assert.ok(box.width <= 24 && box.height <= 24)
  // The finger can land just beyond the visible disc without picking the tile.
  if (mobile) await page.touchscreen.tap(box.x + box.width + 5, box.y + box.height / 2)
  else await flip()
  await tile.locator('img[src^="/night.svg?v="]').waitFor()
  assert.equal(page.url(), url)
  assert.equal(await tile.count(), 1)
  // Leave the editor open across a file replacement. With Vite reloads disabled,
  // the normal ten-second editor refresh must pick up the new bytes by itself.
  const first = await tile.locator('img').getAttribute('src')
  await writeFile(file('public/night.svg'), svg.replaceAll('#102f39', '#112233'))
  await tile.locator('img[src^="/night.svg?v="]:not([src="' + first + '"])').waitFor({ timeout: 24000 })
  await frame.locator('[data-media-id="tide"] img[src="/night.svg"]').waitFor()
  await press('Preview dark version of Tide table')
  await frame.locator('[data-media-id="tide"] img[src="/tide.svg"]').waitFor()
  await press('Info for North Head')
  await press('Edit')
  await press('1:1')
  const crop = frame.locator('.ReactCrop__crop-selection')
  await crop.waitFor()
  const before = await crop.getAttribute('style')
  assert.ok(before)
  await flip()
  await frame.locator('.framing .source img[src^="/night.svg?v="]').waitFor()
  assert.equal(await crop.getAttribute('style'), before)
  await press('Preview light version of North Head')
  assert.equal(await crop.getAttribute('style'), before)
  await page.goto('/journal/last-boat/?aux_editor=full&aux_focus=cover')
  await flip()
  await tile.locator('img[src^="/night.svg?v="]').waitFor()
  await button('Cancel').waitFor()
  await tile.click()
  await button('Replace').waitFor()
})
