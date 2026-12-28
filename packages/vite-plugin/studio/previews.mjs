import { chromium } from 'playwright'
import { studies } from './registry.ts'
import { resolve } from 'node:path'
import { mkdir } from 'node:fs/promises'

const cards = resolve(import.meta.dirname, 'cards')
await mkdir(cards, { recursive: true })
const browser = await chromium.launch()
try {
  for (const study of studies) {
    const page = await browser.newPage({
      viewport: { width: 864, height: 540 },
      reducedMotion: 'reduce',
      colorScheme: 'light',
    })
    page.setDefaultTimeout(7500)
    /** @type {Error[]} */
    const errors = []
    page.on('pageerror', (error) => errors.push(error))
    await page.goto('http://127.0.0.1:3032/studio/sketches/' + study.slug + '?bare=true')
    if (study.slug === 'sections')
      await page.frameLocator('iframe').locator('.section-head').first().waitFor()
    else if (study.slug === 'blocks')
      await page.frameLocator('iframe').locator('[data-block]').first().waitFor()
    else if (study.slug === 'shell') await page.frameLocator('iframe').locator('input').first().waitFor()
    else await page.locator('.study').waitFor()
    /** @param {string} name */
    const press = (name) => page.getByRole('button', { name, exact: true }).click()
    if (study.slug === 'designer') {
      await press('Arrange')
      await press('Layout for Title')
      await page.locator('.layout-options').waitFor()
    }
    if (study.slug === 'paint') {
      await press('Background color')
      await page.locator('.fill-popup').waitFor()
    }
    if (study.slug === 'writing') {
      await page.locator('.tiptap strong').selectText()
      await page.getByRole('button', { name: 'Bold', exact: true }).waitFor()
    }
    if (study.slug === 'library') {
      await page.locator('[data-folder="Coast"]').click()
      await page.locator('[data-picture="0"]').click()
      await page.locator('.detail h2').waitFor()
    }
    await page.screenshot({
      path: resolve(cards, study.slug + '.png'),
      animations: 'disabled',
      style: '.studio-return, [data-aux-badge]{display:none!important}',
    })
    if (errors.length) throw errors[0]
    await page.close()
    console.log(study.title)
  }
} finally {
  await browser.close()
}
