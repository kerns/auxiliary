import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFile, writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { chromium, webkit } from 'playwright'
import { captureContext, install } from './site.mjs'

test('an edit a described field can no longer take is kept, shown and never typed over', async (t) => {
  delete process.env.AUXILIARY_DEV
  let browser, server
  t.after(async () => {
    await browser?.close()
    await server?.close()
  })
  const { root, file, createServer } = await install(t)
  const { auxiliary } = await import(pathToFileURL(file('node_modules/vite-plugin-auxiliary/dist/index.js')))
  await writeFile(file('index.html'), '<!doctype html><html><body><p>Post</p></body></html>')
  const post = file('post.md')
  const before = '---\ntitle: T\nlinks:\n  - label: A\n  - label: B\n---\n'
  await writeFile(post, before)
  const text = { type: 'text' }
  // A row with a switch opens to its fields. A row of one or two texts is edited in place.
  const on = { type: 'switch' }
  let port = 0
  // The recovery copy belongs to the address, so every restart keeps the port.
  async function start(of) {
    await server?.close()
    server = await createServer({
      root,
      configFile: false,
      plugins: [auxiliary({ pages: { '/': {
        file: 'post.md',
        fields: { title: text, byline: text, links: { type: 'list', of } },
        editor: { fields: [
          { key: 'title', width: 'half' }, { key: 'byline', width: 'half' },
          { key: 'links', expandable: true, width: 'third' },
        ] },
      } } })],
      server: { port, strictPort: port !== 0 },
      logLevel: 'error',
    })
    await server.listen()
    port = server.config.server.port || Number(new URL(server.resolvedUrls.local[0]).port)
    return server.resolvedUrls.local[0]
  }
  const address = await start({ label: text, note: text, on })
  port = Number(new URL(address).port)
  browser = await (process.env.WEBKIT ? webkit : chromium).launch()
  const page = await browser.newPage({ baseURL: address })
  page.setDefaultTimeout(5000)
  const frame = page.frameLocator('iframe')
  const button = (name) => frame.getByRole('button', { name, exact: true })
  const box = (name) => frame.getByRole('textbox', { name, exact: true })
  const save = frame.locator('button.save')
  const stored = () =>
    page.evaluate(() => JSON.stringify(Object.entries(localStorage).filter(([key]) => key.includes('recovery'))))
  const open = async () => {
    await page.goto('/?aux_editor=panel')
    await box('Title').waitFor()
  }

  await open()
  assert.ok(await frame.locator('.list-field').first().evaluate(el =>
    el.closest('[data-width]').clientWidth === el.closest('.layout-grid').clientWidth),
  'a list stacks before drag and remove leave no typing room')
  const titleBox = await box('Title').boundingBox()
  const bylineBox = await box('byline').boundingBox()
  assert.equal(titleBox.y, bylineBox.y, 'stacking a list should leave the short fields paired')
  assert.ok(bylineBox.x >= titleBox.x + titleBox.width)
  await button('Edit A').click()
  const expand = button('Expand links')
  const workspace = frame.getByRole('dialog', { name: 'links' })
  await page.setViewportSize({ width: 390, height: 844 })
  await expand.click()
  await workspace.waitFor()
  await box('note').fill('the only copy of this note')
  await box('note').press('Enter')
  await box('note').press('Control+s')
  assert.equal(await button('Smaller text').count(), 0)
  assert.equal((await workspace.boundingBox()).height, 844)
  await button('Done').click()
  await expand.waitFor()
  assert.equal(await box('note').inputValue(), 'the only copy of this note')
  assert.equal(await readFile(post, 'utf8'), before)
  await page.setViewportSize({ width: 1280, height: 850 })
  // Closing a row puts focus back on it.
  await button('Close A').press('Enter')
  assert.equal(await frame.locator(':focus').getAttribute('aria-label'), 'Edit A')
  assert.match(await stored(), /the only copy of this note/)

  // The site stops describing the note. The edit no longer fits its field.
  await page.goto('about:blank')
  await start({ label: text, on })
  await open()
  await frame.getByText('This edit no longer fits the field').waitFor()
  assert.equal(await button('Add row').count(), 0)
  assert.equal(await button('Remove A').count(), 0)
  assert.equal(await frame.getByText('None yet').count(), 0)
  assert.equal(await save.isDisabled(), true)
  // Another field can still be edited, and the stranded edit stays as it was.
  await box('Title').fill('T2')
  assert.match(await stored(), /the only copy of this note/)
  assert.equal(await save.isDisabled(), true)
  await button('Discard field edit').click()
  await frame.getByRole('alertdialog').getByRole('button', { name: 'Discard changes' }).click()
  await button('Add row').waitFor()
  await save.click()
  await frame.getByText('This edit no longer fits the field').waitFor({ state: 'detached' })
  await assert.doesNotReject(async () => {
    for (let i = 0; i < 50 && (await readFile(post, 'utf8')) === before; i++) await page.waitForTimeout(100)
  })
  assert.equal(await readFile(post, 'utf8'), before.replace('title: T', 'title: T2'))

  // A list the file now holds in a form this editor won't rewrite: the row edit can't be kept,
  // and it never takes the title edit down with it.
  await button('Edit B').click()
  await box('label').fill('B2')
  await button('Close B2').click()
  await box('Title').fill('T3')
  await writeFile(post, '---\ntitle: "T2"\nlinks:\n  - label: A # first\n  - label: B\n---\n')
  await open()
  await frame.getByText('This edit no longer fits the field').waitFor()
  assert.equal(await button('Keep my edit').isDisabled(), true)
  // A locked list still shows its rows, to read.
  await button('Show A').click()
  assert.equal(await box('label').inputValue(), 'A')
  assert.equal(await box('label').getAttribute('readonly'), '')
  await button('Discard field edit').click()
  await frame.getByRole('alertdialog').getByRole('button', { name: 'Discard changes' }).click()
  await frame.getByText('Edit this list directly in the file').waitFor()
  await button('Keep my edit').click()
  await save.click()
  const kept = '---\ntitle: "T3"\nlinks:\n  - label: A # first\n  - label: B\n---\n'
  for (let i = 0; i < 50 && (await readFile(post, 'utf8')) !== kept; i++) await page.waitForTimeout(100)
  assert.equal(await readFile(post, 'utf8'), kept)
  // The editor drops its recovery copy once it hears the save went through. Leaving before
  // that would bring the edit back below, as one made against an older file.
  for (let i = 0; i < 50 && !(await save.isDisabled()); i++) await page.waitForTimeout(100)

  // A row of one or two texts has its inputs in the row: nothing to open.
  await writeFile(post, before)
  await page.goto('about:blank')
  await start({ label: text, href: text })
  await open()
  await frame.getByRole('textbox', { name: 'label', exact: true }).first().waitFor()
  assert.equal(await button('Edit A').count(), 0)
  assert.deepEqual(await frame.getByRole('textbox', { name: 'label', exact: true }).evaluateAll((all) => all.map((i) => i.value)), ['A', 'B'])
  const href = box('href').first()
  await href.fill('/a')
  await href.press('ArrowLeft')
  const input = await href.elementHandle()
  await expand.click()
  await workspace.waitFor()
  assert.equal(await input.evaluate(el => el.isConnected && document.activeElement === el && el.selectionStart === 1), true)
  assert.ok((await workspace.boundingBox()).width > 1000)
  assert.equal((await box('label').first().boundingBox()).y, (await href.boundingBox()).y)
  // A new row takes focus in its first input, and removing it gives focus to the row before.
  await button('Add row').click()
  assert.equal(await frame.locator(':focus').getAttribute('aria-label'), 'label')
  await workspace.getByRole('alert').filter({ hasText: /Fill in or remove the empty row/ }).waitFor()
  await frame.locator(':focus').fill('C')
  await button('Remove C').click()
  assert.equal(await frame.locator(':focus').inputValue(), 'B')
  // Typing keeps the row: the handle still moves it, by keyboard.
  await button('Reorder B').press('ArrowUp')
  await button('Reorder B').press('Escape')
  await expand.waitFor()
  assert.equal(await frame.locator(':focus').getAttribute('aria-label'), 'Expand links')
  assert.equal(await readFile(post, 'utf8'), before)
  await save.click()
  const moved = '---\ntitle: T\nlinks:\n  - label: B\n  - label: A\n    href: /a\n---\n'
  for (let i = 0; i < 50 && (await readFile(post, 'utf8')) !== moved; i++) await page.waitForTimeout(100)
  assert.equal(await readFile(post, 'utf8'), moved)

  // Each row's inputs are grouped under the row's number, so two inputs named alike can be told apart.
  assert.deepEqual(
    await frame.getByRole('group').evaluateAll((all) => all.map((group) => group.getAttribute('aria-label'))),
    ['links 1', 'links 2'],
  )
  // A locked list holding text of several lines shows it as it reads, and takes no typing.
  await writeFile(post, '---\ntitle: T\nlinks:\n  - label: "first\\nsecond"\n---\n')
  await open()
  await frame.getByText('Edit this list directly in the file').waitFor()
  const locked = frame.getByRole('textbox', { name: 'label', exact: true })
  assert.equal(await locked.inputValue(), 'first\nsecond')
  assert.equal(await locked.getAttribute('readonly'), '')
  assert.equal(await button('Add row').count(), 0)
})

test('several lines recovered into a field that now takes one are kept whole, to copy from', async (t) => {
  delete process.env.AUXILIARY_DEV
  let browser, server
  t.after(async () => {
    await browser?.close()
    await server?.close()
  })
  const { root, file, createServer } = await install(t)
  const { auxiliary } = await import(pathToFileURL(file('node_modules/vite-plugin-auxiliary/dist/index.js')))
  await writeFile(file('index.html'), '<!doctype html><html><body><p>Post</p></body></html>')
  const post = file('post.md')
  const before = '---\ntitle: T\nintro: One\n---\n'
  await writeFile(post, before)
  const text = { type: 'text' }
  let port = 0
  // The recovery copy belongs to the address, so every restart keeps the port.
  async function start(options) {
    await server?.close()
    server = await createServer({
      root,
      configFile: false,
      plugins: [auxiliary({ pages: { '/': { file: 'post.md', ...options } } })],
      server: { port, strictPort: port !== 0 },
      logLevel: 'error',
    })
    await server.listen()
    port = Number(new URL(server.resolvedUrls.local[0]).port)
    return server.resolvedUrls.local[0]
  }
  const address = await start({ fields: { title: text, intro: { type: 'text', long: true } } })
  browser = await chromium.launch()
  const page = await browser.newPage({ baseURL: address })
  page.setDefaultTimeout(5000)
  const frame = page.frameLocator('iframe')
  const button = (name) => frame.getByRole('button', { name, exact: true })
  const box = (name) => frame.getByRole('textbox', { name, exact: true })
  const save = frame.locator('button.save')
  const stored = () =>
    page.evaluate(() => JSON.stringify(Object.entries(localStorage).filter(([key]) => key.includes('recovery'))))
  const open = async () => {
    await page.goto('/?aux_editor=panel')
    await box('Title').waitFor()
  }
  const held = async () => {
    await frame.getByText('This edit no longer fits the field').waitFor()
    // Both lines are there to copy, and a keystroke can't take the break away.
    assert.equal(await box('intro').inputValue(), 'First\nSecond')
    assert.equal(await box('intro').getAttribute('readonly'), '')
    assert.equal(await save.isDisabled(), true)
    await box('Title').fill('T2')
    assert.match(await stored(), /First\\\\nSecond/)
    assert.equal(await save.isDisabled(), true)
  }

  await open()
  await box('intro').fill('First\nSecond')
  assert.match(await stored(), /First\\\\nSecond/)
  // The site makes the field one line. The edit was written for a field that took several.
  await page.goto('about:blank')
  await start({ fields: { title: text, intro: text } })
  await open()
  await held()
  await button('Discard field edit').click()
  await frame.getByRole('alertdialog').getByRole('button', { name: 'Discard changes' }).click()
  await save.click()
  const after = before.replace('title: T', 'title: T2')
  for (let i = 0; i < 50 && (await readFile(post, 'utf8')) !== after; i++) await page.waitForTimeout(100)
  assert.equal(await readFile(post, 'utf8'), after)

  // The same from a listed field that wrapped: it took a pasted line break, and kept it to be joined.
  await writeFile(post, before)
  await page.goto('about:blank')
  await start({ fields: ['title', 'intro'], editor: { fields: ['title', { key: 'intro', wrap: true }] } })
  await open()
  await box('intro').fill('First\nSecond')
  await button('Join lines').waitFor()
  await page.goto('about:blank')
  await start({ fields: { title: text, intro: text } })
  await open()
  await held()
  assert.equal(await readFile(post, 'utf8'), before)

  // A single-field copy has its field name in the storage key, not the value.
  await page.goto('about:blank')
  await start({ fields: { intro: text } })
  const single = await browser.newPage({ baseURL: address })
  single.setDefaultTimeout(5000)
  const editor = single.frameLocator('iframe')
  await single.goto('/?aux_editor=panel')
  await editor.getByRole('textbox', { name: 'intro' }).fill('My old introduction')
  const copy = () => single.evaluate(() => Object.entries(localStorage).find(([key]) => key.startsWith('auxiliary:recovery:')))
  const original = await copy()
  assert.match(original[1], /My old introduction/)
  await single.goto('about:blank')
  await start({ fields: { title: text } })
  await single.goto('/?aux_editor=panel')
  await editor.getByRole('button', { name: 'Unsaved changes to unavailable fields' }).click()
  await editor.getByText('My old introduction').waitFor()
  await editor.getByRole('textbox', { name: 'Title' }).fill('Replacement')
  await editor.locator('button.save').click()
  await editor.getByRole('button', { name: 'Saved', exact: true }).waitFor()
  assert.deepEqual(await copy(), original)
  assert.equal(await readFile(post, 'utf8'), before.replace('title: T', 'title: Replacement'))
})

test('native pickers keep raw spelling and each color keeps its own draft and focus', async t => {
  delete process.env.AUXILIARY_DEV
  const { root, file, createServer } = await install(t)
  const { auxiliary } = await import(pathToFileURL(file('node_modules/vite-plugin-auxiliary/dist/index.js')))
  await writeFile(file('index.html'), '<!doctype html><html><body></body></html>')
  const path = file('event.json')
  const before = '{"ink":"oklch(90% 0 0)","night":"","date":"April","accent":"#112233","note":"unchanged"}\n'
  await writeFile(path, before)
  const text = { type: 'text' }
  const server = await createServer({
    root, configFile: false, logLevel: 'error', server: { port: 0 },
    plugins: [auxiliary({ admin: true, pages: { '/': {
      file: 'event.json',
      fields: { ink: { ...text, label: 'Text light', required: true }, night: { ...text, label: 'Text dark' }, date: text, accent: text },
      editor: { fields: [
        { label: 'Palette', collapsible: false, fields: [
          { key: 'ink', input: 'color', dark: 'night' }, { key: 'night', input: 'color' },
        ] },
        { label: 'Details', fields: [{ key: 'date', input: 'date', width: 'third' }, { key: 'accent', input: 'color', width: 'third' }] },
      ] },
    } } })],
  })
  const browser = await (process.env.WEBKIT ? webkit : chromium).launch()
  t.after(async () => { await browser.close(); await server.close() })
  await server.listen()
  const page = await browser.newPage({ baseURL: server.resolvedUrls.local[0], viewport: { width: 390, height: 780 }, hasTouch: true })
  page.setDefaultTimeout(6000)
  const frame = page.frameLocator('iframe')
  const box = name => frame.getByRole('textbox', { name, exact: true })
  const flip = frame.getByRole('button', { name: /^Edit (light|dark) color/ })
  const save = frame.locator('button.save')
  await page.goto('/?aux_editor=panel&aux_focus=night')
  await box('Text dark').waitFor()
  await frame.locator('[data-aux-field="night"] [data-slot=input]:focus').waitFor()
  await frame.getByRole('heading', { name: 'Palette' }).waitFor()
  await frame.getByRole('button', { name: 'Copy context for Palette' }).waitFor()
  assert.equal(await frame.getByRole('button', { name: 'Palette', exact: true }).count(), 0)
  const details = frame.getByRole('button', { name: 'Details', exact: true })
  await details.click()
  await box('date').waitFor({ state: 'hidden' })
  assert.ok(await box('Text dark').isVisible())
  await details.click()
  const clear = name => frame.getByRole('button', { name: 'Clear color for ' + name, exact: true })
  const dark = box('Text dark')
  assert.equal(await dark.getAttribute('placeholder'), 'Default')
  assert.equal(await clear('Text dark').count(), 0)
  await frame.locator('[data-aux-field="night"] .field-chip[data-empty]').waitFor()
  await flip.tap()
  assert.equal(await clear('Text light').count(), 0)
  assert.equal(await box('Text light').inputValue(), 'oklch(90% 0 0)')
  assert.equal(await box('date').inputValue(), 'April')
  assert.ok(await save.isDisabled())
  await frame.getByRole('button', { name: 'Full screen', exact: true }).click()
  await box('Text light').waitFor()
  await frame.getByRole('button', { name: 'Exit full screen' }).click()
  await box('Text light').fill('')
  await box('Text dark').waitFor()
  await box('Text light').fill('#f0')
  await flip.tap()
  const dots = frame.locator('.color-pair .change-dot:visible')
  await frame.locator('.color-pair label .change-dot:visible').waitFor()
  assert.equal(await dots.count(), 1)
  assert.equal(await box('Text dark').inputValue(), '')
  const height = () => frame.locator('.color-pair').evaluate(el => el.getBoundingClientRect().height)
  const emptyHeight = await height()
  const native = frame.locator('[data-aux-field="night"] input[type=color]')
  await dark.fill('hsl(120 100% 50%)')
  assert.equal(await dots.count(), 1)
  assert.equal(await native.inputValue(), '#00ff00')
  await dark.fill('hsla(192,122,22,1)')
  assert.equal(await native.inputValue(), '#005a70')
  await native.fill('#336699')
  assert.equal(await dark.inputValue(), 'hsl(210 50% 40%)')
  await native.fill('#abcdef')
  assert.match(await dark.inputValue(), /^hsl\(/)
  assert.equal(await native.inputValue(), '#abcdef')
  const picked = await dark.inputValue()
  assert.equal(await height(), emptyHeight)
  await flip.tap()
  assert.equal(await box('Text light').inputValue(), '#f0')
  await box('Text light').fill('oklch(90% 0 0)')
  const picker = frame.locator('input[type=date]')
  assert.equal(await picker.evaluate(el => el.tabIndex === -1 && el.form === null), true)
  const clearDate = frame.getByRole('button', { name: 'Clear date for date' })
  const day = frame.getByRole('button', { name: 'Pick date for date' })
  // Calendar and contrast stay inset. Clear is always the last action.
  async function checkField(input, action, clear) {
    const field = await input.boundingBox()
    const first = await action.boundingBox()
    const end = clear ? await clear.boundingBox() : first
    assert.equal(field.height, 44)
    assert.equal(first.height, 32)
    assert.equal(first.y - field.y, 6)
    assert.ok(Math.abs(field.x + field.width - end.x - end.width - 6) < 1)
    if (clear) {
      assert.equal(first.x + first.width, end.x, 'buttons meet without a spacer')
      await clear.scrollIntoViewIfNeeded()
      assert.ok(await clear.evaluate(button => {
        const { left, top, height } = button.getBoundingClientRect()
        const previous = button.previousElementSibling
        const at = x => document.elementFromPoint(x, top + height / 2)
        return previous.contains(at(left - 1)) && button.contains(at(left + 1))
      }), 'the native picker and clear each own their side of the seam')
    }
    const column = await input.evaluate(el => el.closest('[data-width]').getBoundingClientRect().width)
    assert.ok(Math.abs(field.width - column) < 1, 'the picker fills its column')
  }
  assert.ok((await box('date').boundingBox()).width > 240, 'a date stacks in a narrow sheet')
  await checkField(box('date'), day, clearDate)
  await checkField(box('Text light'), flip)
  await flip.press('Enter')
  assert.ok(await flip.evaluate(el => el === document.activeElement))
  await checkField(dark, flip, clear('Text dark'))
  await flip.press('Tab')
  assert.ok(await clear('Text dark').evaluate(el => el === document.activeElement))
  await flip.tap()
  await clearDate.press('Enter')
  assert.equal(await box('date').inputValue(), '')
  assert.ok(await box('date').evaluate(el => el === document.activeElement))
  assert.equal(await clearDate.count(), 0)
  await checkField(box('date'), day)
  await picker.fill('2028-02-29')
  assert.equal(await box('date').inputValue(), '2028-02-29')
  assert.equal(await readFile(path, 'utf8'), before)
  await save.click()
  await frame.locator('button.save').filter({ hasText: 'Saved' }).waitFor()
  assert.equal(await readFile(path, 'utf8'), before.replace('""', JSON.stringify(picked)).replace('April', '2028-02-29'))
  await flip.tap()
  await clear('Text dark').tap()
  assert.equal(await dark.inputValue(), '')
  assert.equal(await clear('Text dark').count(), 0)
  await frame.locator('[data-aux-field="accent"] input[type=color]').fill('#abcdef')
  assert.equal(await box('accent').inputValue(), '#abcdef')
  await box('accent').fill('hsl(210, 50%, 40%)')
  await save.click()
  await frame.locator('button.save').filter({ hasText: 'Saved' }).waitFor()
  assert.equal(await readFile(path, 'utf8'), before.replace('April', '2028-02-29').replace('#112233', 'hsl(210, 50%, 40%)'))
  await clear('accent').press('Enter')
  assert.equal(await box('accent').inputValue(), '')
  assert.ok(await box('accent').evaluate(el => el === document.activeElement))
  await save.click()
  await frame.locator('button.save').filter({ hasText: 'Saved' }).waitFor()
  assert.equal(await readFile(path, 'utf8'), before.replace('April', '2028-02-29').replace('#112233', ''))

  // The accordion leaves only a narrow inset around its sibling in admin.
  await page.goto('/admin?aux_page=%2F')
  const copy = frame.getByRole('button', { name: 'Copy context for Palette' })
  const read = await captureContext(copy)
  await copy.scrollIntoViewIfNeeded()
  assert.ok(await copy.evaluate(button => {
    const { left, right, y, height } = button.getBoundingClientRect()
    return [left - 5, right + 5].every(x => button.contains(document.elementFromPoint(x, y + height / 2)))
  }), 'both edges of the touch target remain usable')
  await copy.tap()
  const context = await read()
  assert.equal(context.group, 'Palette')
  assert.deepEqual(context.fields, ['ink', 'night'])
})
