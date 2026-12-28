import { chooseType, availableTypes } from './type-filter.mjs'
// Feed the exact list from the in-memory study through the two disposable consumers.
import assert from 'node:assert/strict'
import { chromium, webkit } from 'playwright'

export async function selection(baseURL) {
  const browser = await (process.env.WEBKIT ? webkit : chromium).launch()
  try {
    const page = await browser.newPage({
      baseURL,
      viewport: { width: 360, height: 800 },
      reducedMotion: 'reduce',
    })
    page.setDefaultTimeout(5000)
    await page.goto('/studio/sketches/sequence')
    const button = (name, root = page) => root.getByRole('button', { name, exact: true })
    const dialog = page.getByRole('dialog')
    await button('View data').click()
    const value = async () => JSON.parse(await page.locator('.sequence pre').innerText())
    const original = await value()
    await button('Pictures only').click()
    await button('Add media').click()
    await dialog.getByRole('searchbox').fill('Tide')
    await dialog.getByText('No matching media').waitFor()
    assert.ok(!(await availableTypes(dialog)).includes('Live'))
    await button('Cancel', dialog).click()
    await button('Mixed media').click()
    assert.deepEqual(await value(), original)
    await button('Remove North head').click()
    await button('Add media').click()
    await chooseType(dialog, 'Video')
    await button('Sunrise', dialog).click()
    await chooseType(dialog, 'SVG')
    await button('Night crossing', dialog).click()
    await button('Add 2', dialog).click()
    await button('Reorder Sunrise').press('ArrowUp')
    await button('Crop Night crossing').last().click()
    await button('3:4', dialog).click()
    await button('Save crop', dialog).click()
    await button('Edit Night crossing').last().click()
    await dialog.getByLabel('Caption').fill('The last ferry')
    await dialog.getByLabel('Alt text').fill('A sail under the moon')
    await button('Apply', dialog).click()
    await button('Edit Green cape').click()
    await dialog.getByRole('switch', { name: 'Decorative' }).click()
    await button('Apply', dialog).click()
    const result = await value()
    assert.deepEqual(
      result.map((item) => item.ref),
      ['night-crossing', 'tide', 'sunrise', 'green-cape', 'night-crossing'],
    )
    assert.equal(new Set(result.map((item) => item.key)).size, result.length)
    assert.equal(result[0].frame, undefined)
    assert.ok(result[4].frame.crop[0] > 0)
    await button('Crop Night crossing').last().click()
    await button('Use library framing', dialog).click()
    const inherited = await value()
    assert.equal(inherited[4].frame, undefined)
    assert.equal(inherited[4].caption, 'The last ferry')
    assert.deepEqual(inherited[0], result[0])
    await button('Undo').click()
    assert.deepEqual(await value(), result)
    await button('Stack').click()
    assert.deepEqual(await value(), result)
    await page.reload()
    await button('View data').click()
    assert.deepEqual(await value(), original)
    return JSON.stringify(result)
  } finally {
    await browser.close()
  }
}
