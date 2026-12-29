import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFile, writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright'
import { install } from './site.mjs'

for (const admin of [true, false]) {
  const access = admin ? 'search' : 'the standalone toolbar'
  test(`the sheet title stays a heading and shared settings open through ${access}`, async t => {
    let browser, server
    t.after(async () => { await browser?.close(); await server?.close() })
    const { root, file, createServer } = await install(t)
    const { auxiliary } = await import(pathToFileURL(file('node_modules/vite-plugin-auxiliary/dist/index.js')))
    await writeFile(file('index.html'), '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><body>Notes</body>')
    await writeFile(file('notes.json'), '{"title":"Notes"}')
    await writeFile(file('more.json'), '{"intro":"More"}')
    await writeFile(file('site.json'), '{"name":"Local"}')
    server = await createServer({
      root, configFile: false, logLevel: 'error', server: { port: 0 },
      plugins: [auxiliary({
        ...(admin && { admin: true }),
        pages: {
          '/notes': { file: 'notes.json', fields: ['title'], editor: { field: 'title' } },
          '/en/field-notes': { file: 'more.json', fields: ['intro'], editor: { field: 'intro' } },
        },
        records: {
          home: { label: 'Long shared record name', file: 'content/home.json', fields: ['title'], editor: { field: 'title' } },
          settings: { label: 'Settings', file: 'site.json', fields: ['name'], editor: { field: 'name' } },
        },
      })],
    })
    await server.listen()
    browser = await chromium.launch()
    const page = await browser.newPage({
      baseURL: server.resolvedUrls.local[0], viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true,
    })
    page.setDefaultTimeout(7500)
    const frame = page.frameLocator('iframe')
    await page.goto('/notes?aux_editor=panel')
    const title = frame.getByRole('textbox', { name: /title/i })
    const heading = frame.getByRole('heading', { name: 'Notes', exact: true })
    await title.waitFor()
    await heading.waitFor()
    assert.equal(await frame.getByRole('combobox', { name: 'Editing' }).count(), 0)
    const settings = frame.getByRole('button', { name: 'Shared settings' })
    if (admin) {
      assert.equal(await settings.count(), 0)
      await frame.getByRole('button', { name: 'Find content' }).tap()
      await frame.getByRole('combobox', { name: 'Find content' }).fill('Settings')
      await frame.getByRole('option', { name: /Settings/ }).tap()
    } else {
      await settings.tap()
      await frame.getByRole('menuitem', { name: 'Settings', exact: true }).tap()
    }
    await frame.getByRole('textbox', { name: /name/i }).waitFor()
    await frame.getByRole('button', { name: /^Back to page/ }).tap()
    const draft = 'A long working headline '.repeat(5).trim()
    await title.fill(draft)
    const renamed = frame.getByRole('heading', { name: draft, exact: true })
    await renamed.waitFor()
    assert.ok(await renamed.evaluate(el => el.getBoundingClientRect().right <= innerWidth))
    await page.reload()
    assert.equal(await title.inputValue(), draft)
    if (!admin) return
    await page.goto('/admin?aux_section=pages')
    assert.equal(await frame.locator('[data-route="/notes"] .admin-title').textContent(), 'Notes')
    assert.equal(await frame.locator('[data-route="/en/field-notes"] .admin-title').textContent(), 'En / Field notes')
  })
}

test('installed panel shares React and recovery in a non-React host and saves only the exposed value', async t => {
  delete process.env.AUXILIARY_DEV
  let browser, server
  t.after(async () => {
    await browser?.close()
    await server?.close()
  })
  const { root, file, createServer } = await install(t)
  const { auxiliary } = await import(pathToFileURL(file('node_modules/vite-plugin-auxiliary/dist/index.js')))
  await writeFile(file('index.html'), '<!doctype html><html><body>Lights</body></html>')
  const before = '{"power": 15, "private": 2.00}\n'
  await writeFile(file('light.json'), before)
  await writeFile(file('Light.tsx'), `
    import { useState } from 'react'
    export default function Light({ui:{ Slider },value,onChange}) {
      const [label] = useState('Brightness')
      return <Slider label={label} value={value.power} min={0} max={100} step={1}
        onChange={power=>onChange({power})} />
    }`)
  server = await createServer({
    root, configFile: false, logLevel: 'error', server: { port: 0 },
    plugins: [auxiliary({
      pages: { '/': {file:'content/home.json',fields:['title'],editor:{field:'title'}} },
      records: { light: {
        file: 'light.json', label: 'Light', fields: ['document'], editor: {field:'document'},
        panel: { module:'Light.tsx', project: ({power}) => ({power}) },
      } },
    })],
  })
  await server.listen()
  browser = await chromium.launch()
  const page = await browser.newPage({baseURL:server.resolvedUrls.local[0]})
  page.setDefaultTimeout(8000)
  const frame = page.frameLocator('iframe')
  await page.goto('/?aux_editor=panel&aux_record=light')
  const input = frame.getByRole('spinbutton',{name:'Brightness value'})
  await input.fill('42')
  await input.blur()
  await frame.getByRole('button',{name:'Discard', exact:true}).waitFor()
  assert.equal(await readFile(file('light.json'),'utf8'),before)
  await page.reload()
  await frame.locator('input[type=range][value="42"]').waitFor()
  assert.equal(await input.inputValue(),'42')
  await frame.getByRole('button',{name:'Save',exact:true}).click()
  await frame.getByRole('button',{name:'Saved',exact:true}).waitFor()
  assert.equal(await readFile(file('light.json'),'utf8'),before.replace('15','42'))
})

test('a component record opens from its pick and the Components menu without losing either draft', async t => {
  delete process.env.AUXILIARY_DEV
  let browser, server
  t.after(async () => {
    await browser?.close()
    await server?.close()
  })
  const { root, file, createServer } = await install(t)
  const { auxiliary } = await import(pathToFileURL(file('node_modules/vite-plugin-auxiliary/dist/index.js')))
  await writeFile(file('index.html'), '<!doctype html><html><body>Lights</body></html>')
  await writeFile(file('content/lamp.json'), '{"title": "Hall", "part": "lamp"}\n')
  await writeFile(file('light.json'), '{"power": 15}\n')
  // A power over 90 stands for a draft that no longer fits the panel.
  await writeFile(file('Light.tsx'), `
    export default function Light({ui:{ Slider, Button },value,onChange}) {
      if (value.power > 90) throw Error('Too bright')
      return <><Slider label="Brightness" value={value.power} min={0} max={100} step={1}
        onChange={power=>onChange({power})} /><Button onClick={()=>onChange({power:95})}>Overload</Button></>
    }`)
  server = await createServer({
    root, configFile: false, logLevel: 'error', server: { port: 0 },
    plugins: [auxiliary({
      admin: true,
      sources: { parts: () => [{ id: 'lamp', label: 'Lamp' }, { id: 'fan', label: 'Fan' }] },
      pages: { '/': { file: 'content/lamp.json', fields: {
        title: { type: 'text' }, part: { type: 'pick', from: 'parts' },
      }, editor: { fields: ['title', 'part'] } } },
      records: { light: {
        file: 'light.json', label: 'Hall light', menu: 'Components', fields: ['document'], editor: { field: 'document' },
        panel: { module: 'Light.tsx', project: ({power}) => ({power}), pick: { from: 'parts', id: 'lamp' } },
      } },
    })],
  })
  await server.listen()
  browser = await chromium.launch()
  const page = await browser.newPage({
    baseURL: server.resolvedUrls.local[0], viewport: { width: 393, height: 852 }, hasTouch: true,
  })
  page.setDefaultTimeout(8000)
  const frame = page.frameLocator('iframe')
  await page.goto('/?aux_editor=panel')
  const title = frame.getByRole('textbox', { name: /title/i })
  await title.fill('Landing')
  const pencil = frame.getByRole('button', { name: 'Edit Hall light' })
  // Both the field and the shell should follow one spacing setting without resizing buttons.
  const spacing = await pencil.evaluate(button => {
    const root = button.ownerDocument
    const header = root.querySelector('.shell > header > nav')
    const measure = () => [
      button.nextElementSibling.getBoundingClientRect().left - button.getBoundingClientRect().right,
      getComputedStyle(header).columnGap,
      button.offsetWidth,
    ]
    const original = measure()
    root.documentElement.style.setProperty('--button-group-gap', '7px')
    const changed = measure()
    root.documentElement.style.removeProperty('--button-group-gap')
    return [original, changed]
  })
  assert.deepEqual(spacing, [[0, '0px', 32], [7, '7px', 32]])
  await pencil.tap()
  const input = frame.getByRole('spinbutton', { name: 'Brightness value' })
  await input.fill('42')
  await input.blur()
  await frame.getByRole('button', { name: /^Back to page/ }).tap()
  assert.equal(await title.inputValue(), 'Landing')
  await frame.getByRole('button', { name: 'Remove Lamp' }).tap()
  await pencil.waitFor({ state: 'detached' })

  await page.setViewportSize({ width: 1200, height: 800 })
  await page.goto('/admin')
  const menu = frame.getByRole('button', { name: 'Components', exact: true })
  await menu.click()
  assert.equal(await frame.getByRole('group', { name: 'Sections' }).getByText('Hall light').count(), 0)
  await frame.getByRole('menuitem', { name: /Hall light/ }).click()
  await frame.getByRole('heading', { name: 'Hall light' }).waitFor()
  assert.equal(await input.inputValue(), '42')
  await frame.getByRole('button', { name: 'Components: Hall light' }).waitFor()

  // Discard must bring back a panel that failed on its draft.
  await frame.getByRole('button', { name: 'Overload' }).click()
  await frame.getByText('Cannot display this panel').waitFor()
  await frame.getByRole('button', { name: 'Discard', exact: true }).click()
  await frame.getByRole('button', { name: 'Discard changes', exact: true }).click()
  await frame.locator('input[type=range][value="15"]').waitFor()
  assert.equal(await readFile(file('light.json'), 'utf8'), '{"power": 15}\n')
})
