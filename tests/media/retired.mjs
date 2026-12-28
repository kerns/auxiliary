import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { test } from 'node:test'
import { chromium, webkit } from 'playwright'
import { install } from '../site.mjs'

test('retiring a credit leaves the whole earlier draft available after another save', async (t) => {
  delete process.env.AUXILIARY_DEV
  const { root, file, createServer } = await install(t, 'soundings')
  const config = file('vite.config.ts')
  const source = await readFile(config, 'utf8')
  const record = file('content/images.json')
  const original = await readFile(record, 'utf8')
  const browser = await (process.env.WEBKIT ? webkit : chromium).launch()
  let server
  t.after(async () => {
    await browser.close()
    if (server?.httpServer.listening) await server.close()
  })
  const page = await browser.newPage({ viewport: { width: 375, height: 812 } })
  page.setDefaultTimeout(5000)
  async function start(retired) {
    const port = server?.httpServer.address().port ?? 0
    await server?.close()
    await writeFile(
      config,
      retired
        ? source.replace(
            '{ fields: imageFields }',
            "{ fields: imageFields.filter(key => key !== 'north-headCredit') }",
          )
        : source,
    )
    server = await createServer({ root, server: { port, strictPort: true, hmr: false }, logLevel: 'error' })
    await server.listen()
    await page.goto(server.resolvedUrls.local[0] + '?aux_editor=full&aux_record=images')
  }
  const copies = () =>
    page.evaluate(() => Object.entries(localStorage).filter(([k]) => k.startsWith('auxiliary:recovery:')))
  const frame = page.frameLocator('iframe')
  const button = (name) => frame.getByRole('button', { name, exact: typeof name === 'string' })
  const credit = frame.getByLabel('Credit', { exact: true })
  const a = 'Retired <b>name</b>'
  const b = 'Keep this second credit'
  const other = 'Different photographer'
  await start(false)
  await button('Info for North Head').click()
  await credit.fill(a)
  await frame.getByTitle('Back to Media').click()
  await button('Info for Night crossing').click()
  await credit.fill(b)
  const before = await copies()
  assert.equal(before.length, 1)
  assert.deepEqual(JSON.parse(before[0][1]).value, { 'north-headCredit': a, 'night-crossingCredit': b })
  await start(true)
  await button('Info for Night crossing').click()
  assert.equal(await credit.inputValue(), '')
  assert.ok(await button('Save').isDisabled())
  await frame.getByTitle('Back to Media').click()
  await button('Info for Green cape').click()
  await credit.fill(other)
  assert.equal((await copies()).length, 2)
  await button('Save').click()
  await button('Saved').waitFor()
  const after = original.replace('"green-capeCredit": ""', '"green-capeCredit": "' + other + '"')
  assert.equal(await readFile(record, 'utf8'), after)
  assert.deepEqual(await copies(), before)
  await page.reload()
  await credit.waitFor()
  assert.deepEqual(await copies(), before)
  await button('Unsaved changes to unavailable fields').click()
  await frame.getByText(a, { exact: true }).waitFor()
  await frame.getByText(b, { exact: true }).waitFor()
  assert.equal(await frame.locator('.conflict b').count(), 0)
  assert.deepEqual(await copies(), before)
  await start(false)
  await frame.getByText('Changed on disk').waitFor()
  await button('Keep my edit').click()
  for (const [name, value] of [
    ['Info for North Head', a],
    ['Info for Night crossing', b],
    ['Info for Green cape', other],
  ]) {
    await button(name).click()
    assert.equal(await credit.inputValue(), value)
    await frame.getByTitle('Back to Media').click()
  }
  assert.equal(await readFile(record, 'utf8'), after)
  assert.equal(await button('Unsaved changes to unavailable fields').count(), 0)
})
