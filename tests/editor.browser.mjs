import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { test } from 'node:test'
import { cp, mkdtemp, readFile, rm, writeFile, symlink } from 'node:fs/promises'
import { resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { chromium } from 'playwright'
import { captureContext, install } from './site.mjs'

test('installed → live checkout → installed, with an outside edit', { timeout: 60000 }, async (t) => {
  delete process.env.AUXILIARY_DEV
  const browser = await chromium.launch()
  let server
  t.after(async () => {
    await browser.close()
    await server?.close()
  })
  const { root, file, createServer } = await install(t)
  const page = await browser.newPage({ colorScheme: 'light' })
  page.setDefaultTimeout(7000)
  page.on('pageerror', (e) => console.error(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') console.error(m.text())
  })
  const frame = page.frameLocator('iframe')
  const input = frame.locator('input')
  const button = (name) => frame.getByRole('button', { name, exact: true })
  const home = file('content/home.json')
  const original = await readFile(home, 'utf8')
  const unchanged = ['package.json', 'package-lock.json', 'vite.config.ts', 'index.html', 'main.js']
  const snapshot = () => Promise.all(unchanged.map((name) => readFile(file(name), 'utf8')))
  const baseline = await snapshot()
  let port
  async function start() {
    if (server) {
      await page.goto('about:blank')
      await server.close()
    }
    server = await createServer({
      root,
      server: { host: '127.0.0.1', port: port ?? 0, strictPort: true },
      logLevel: 'warn',
    })
    await server.listen()
    port = server.httpServer.address().port
    await page.goto('http://127.0.0.1:' + port)
    await frame.locator('input:not([readonly])').waitFor()
  }
  await writeFile(file('favicon.svg'), '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"/>')
  await start()
  await page.getByRole('button', { name: 'Auxiliary menu' }).locator('img[data-ready]').waitFor()
  assert.equal(await input.inputValue(), 'Field notes')
  const panel = page.locator('iframe')
  const settle = () =>
    panel.evaluate((el) =>
      Promise.all(el.getAnimations().map((anim) => anim.finished.catch(() => {}))).then(
        () => el.offsetHeight,
      ),
    )
  await settle()
  if (process.env.AUX_SHOTS) {
    await page.screenshot({ path: resolve(process.env.AUX_SHOTS, 'desktop.png') })
  }
  const palette = () => frame.locator('form').evaluate((el) => getComputedStyle(el).backgroundColor)
  const light = await palette()
  await page.evaluate(() => document.documentElement.classList.add('dark'))
  const dark = await palette()
  assert.notEqual(dark, light)
  await page.evaluate(() => document.documentElement.classList.remove('dark'))
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.evaluate(() => document.body.setAttribute('data-theme', 'light'))
  assert.equal(await palette(), light)
  await page.evaluate(() => document.body.removeAttribute('data-theme'))
  assert.equal(await palette(), dark)
  await checkRecovery(t, page.url())
  assert.equal(await readFile(home, 'utf8'), original)
  await input.fill('My draft')
  await page.locator('h1').filter({ hasText: 'My draft' }).waitFor()
  await input.evaluate((el) => {
    window.original = el
    el.setSelectionRange(2, 4)
  })
  // A host can opt into push. Changing layout must keep the same unsaved input.
  const badge = page.getByRole('button', { name: 'Auxiliary menu' })
  const menu = page.getByRole('dialog', { name: 'Auxiliary' })
  const pageWidth = () => page.locator('body').evaluate((body) => body.clientWidth)
  const pushed = await pageWidth()
  assert.equal(pushed, page.viewportSize().width - (await panel.boundingBox()).width)
  // Removing the opt-in during a redesign must release the page without reloading the editor.
  await page.evaluate(() => document.body.removeAttribute('data-aux-push'))
  assert.equal(await pageWidth(), page.viewportSize().width)
  await page.evaluate(() => document.body.setAttribute('data-aux-push', ''))
  for (const name of ['Overlay', 'Push']) {
    await button('Close editor').click()
    await frame.locator('.launch').waitFor()
    assert.equal(await pageWidth(), page.viewportSize().width)
    await badge.click()
    await menu.getByRole('button', { name }).click()
    await menu.getByRole('button', { name: 'Edit this page' }).click()
    await settle()
    assert.equal(await pageWidth(), name === 'Push' ? pushed : pushed + (await panel.boundingBox()).width)
  }
  await button('Close editor').click()
  await frame.locator('.launch').waitFor()
  const parked = await badge.boundingBox()
  await badge.click()
  await menu.getByRole('button', { name: 'Dock left' }).click()
  assert.deepEqual(await badge.boundingBox(), parked)
  // Losing pointer capture after a move must not send the disk back to its starting edge.
  await badge.evaluate((disk) => {
    disk.onpointermove = (event) => {
      if (event.buttons && event.clientY < 100) disk.releasePointerCapture(event.pointerId)
    }
  })
  await badge.dragTo(page.locator('body'), { targetPosition: { x: 900, y: 50 } })
  await badge.click()
  assert.ok((await badge.boundingBox()).y < 50)
  await menu.getByRole('button', { name: 'Edit this page' }).click()
  await frame.locator('[data-mode=left]').waitFor()
  await badge.click()
  await menu.waitFor()
  assert.equal(await menu.getByRole('button', { name: /^(Close editor|Edit this page)$/ }).count(), 0)
  await page.keyboard.press('Escape')
  await menu.waitFor({ state: 'hidden' })
  await button('Full screen').click()
  assert.equal(await pageWidth(), page.viewportSize().width)
  await button('Exit full screen').click()
  assert.ok(
    await input.evaluate((el) => el === window.original && el.selectionStart === 2 && el.selectionEnd === 4),
  )
  // The pointer needs to stay captured even as the iframe moves underneath it.
  async function drag(handle, dx, dy, beforeDrop) {
    await settle()
    const box = await handle.boundingBox()
    const x = box.x + box.width / 2,
      y = box.y + box.height / 2
    await page.mouse.move(x, y)
    // A long press must not open a callout, or disable text selection after release.
    const selectionAllowed = () =>
      input.evaluate((el) => el.dispatchEvent(new Event('selectstart', { bubbles: true, cancelable: true })))
    await page.mouse.down()
    assert.equal(await selectionAllowed(), false)
    await page.mouse.move(x + dx, y + dy, { steps: 8 })
    await beforeDrop?.()
    await page.mouse.up()
    assert.equal(await selectionAllowed(), true)
  }
  const grip = frame.locator('.grip')
  await drag(frame.getByRole('separator'), 100, 0)
  assert.equal((await panel.boundingBox()).width, 460)
  assert.equal((await page.locator('body').boundingBox()).x, 460)
  await drag(grip, 700, 0, async () => {
    const preview = page.locator('[data-aux-dock="right"]')
    await preview.waitFor()
    assert.equal((await preview.boundingBox()).width, 460)
    assert.equal((await panel.boundingBox()).x, 0)
    assert.equal((await page.locator('body').boundingBox()).x, 0)
  })
  await frame.locator('[data-mode=right]').waitFor()
  await settle()
  await page.setViewportSize({ width: 390, height: 844 })
  const sheet = frame.locator('[data-mode=sheet]')
  await sheet.waitFor()
  assert.equal(await settle(), 422)
  assert.equal(await pageWidth(), 390)
  if (process.env.AUX_SHOTS) await page.screenshot({ path: resolve(process.env.AUX_SHOTS, 'mobile.png') })
  // A phone can pan the visual viewport without resizing the host window.
  await input.focus()
  await page.evaluate(() => {
    // iOS Safari also subtracts the pan from innerHeight, but not the layout viewport.
    window.originalHeight = Object.getOwnPropertyDescriptor(window, 'innerHeight')
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: innerHeight - 49 })
    Object.defineProperties(visualViewport, {
      height: { configurable: true, value: 370 },
      offsetTop: { configurable: true, value: 49 },
    })
    visualViewport.dispatchEvent(new Event('resize'))
  })
  await page.waitForFunction(
    () => {
      const rect = document.querySelector('iframe').getBoundingClientRect()
      return rect.top === 49 && rect.height === 370
    },
    undefined,
    { timeout: 3000 },
  )
  assert.ok(await input.evaluate((el) => el === document.activeElement))
  await page.evaluate(() => {
    Object.defineProperty(window, 'innerHeight', window.originalHeight)
    delete window.originalHeight
    delete visualViewport.height
    delete visualViewport.offsetTop
    visualViewport.dispatchEvent(new Event('resize'))
  })
  await page.waitForFunction(() => document.querySelector('iframe').offsetHeight === 422, undefined, {
    timeout: 3000,
  })
  await drag(grip, 0, -380)
  await frame.locator('[data-mode=full]').waitFor()
  assert.equal(await settle(), 844)
  await drag(grip, 0, 360)
  await sheet.waitFor()
  await drag(grip, 0, 180)
  const back = frame.getByRole('button', { name: /^Edit/ })
  await back.waitFor()
  // Capture the clipboard call without changing the machine's clipboard.
  const copy = button('Copy context for an agent')
  const readContext = await captureContext(copy)
  await copy.click()
  await button('Context copied').waitFor()
  assert.deepEqual(await readContext(), {
    source: 'Auxiliary',
    file: 'content/home.json',
    fields: ['title'],
    unsavedChanges: true,
  })
  assert.ok(await back.isVisible())
  await badge.click()
  assert.equal(await menu.getByRole('button', { name: /Editor theme/ }).count(), 0)
  const menuCopy = menu.getByRole('button', { name: 'Copy context for an agent' })
  const readMenuContext = await captureContext(menuCopy)
  await menuCopy.click()
  await menu.getByRole('button', { name: 'Context copied' }).waitFor()
  assert.deepEqual(await readMenuContext(), await readContext())
  await page.keyboard.press('Escape')
  await menu.waitFor({ state: 'hidden' })
  if (process.env.AUX_SHOTS)
    await page.screenshot({ path: resolve(process.env.AUX_SHOTS, 'hidden.png'), animations: 'disabled' })
  // Host links follow the badge even when the editor is closed.
  const enabled = page.locator('body > iframe[data-aux-edit-buttons]')
  await enabled.waitFor({ state: 'attached' })
  await badge.click()
  const showButtons = menu.getByText('Show edit buttons', { exact: true })
  await showButtons.click()
  await enabled.waitFor({ state: 'detached' })
  await showButtons.click()
  await enabled.waitFor({ state: 'attached' })
  await menu.getByRole('button', { name: 'Hide all until reload' }).click()
  await enabled.waitFor({ state: 'detached' })
  await page.reload()
  await enabled.waitFor({ state: 'attached' })
  await back.click()
  await frame.locator('input:not([readonly])').waitFor()
  assert.equal(await input.inputValue(), 'My draft')
  await page.setViewportSize({ width: 1280, height: 800 })
  const dev = await mkdtemp(resolve('.editor-trial-'))
  t.after(() => rm(dev, { recursive: true, force: true }))
  const folder = resolve(dev, 'packages/vite-plugin/editor')
  await cp('packages/vite-plugin/editor', folder, { recursive: true })
  await cp('packages/vite-plugin/src', resolve(folder, '../src'), { recursive: true })
  await symlink(resolve('packages/vite-plugin/node_modules'), resolve(folder, '../node_modules'), 'dir')
  process.env.AUXILIARY_DEV = dev
  t.after(() => { delete process.env.AUXILIARY_DEV })
  await start()
  await input.waitFor()
  assert.equal(await frame.getByText('Local', { exact: true }).count(), 0)
  assert.equal(await input.inputValue(), 'My draft')
  await input.focus()
  await input.evaluate((el) => {
    window.original = el
    el.setSelectionRange(1, 5)
  })
  async function change(path, from, to) {
    const target = resolve(folder, path)
    await writeFile(target, (await readFile(target, 'utf8')).replace(from, to))
  }
  await change('Editor.tsx', '</Field.Label>', '</Field.Label><small>Live help</small>')
  await frame.getByText('Live help', { exact: true }).waitFor()
  const nextHeight = await input.evaluate(el => el.offsetHeight + 4)
  await change('controls.css', /--control-height: [^;]+;/, `--control-height: ${nextHeight}px;`)
  await input.evaluate(
    (el, height) =>
      new Promise((yes, no) => {
        const start = Date.now()
        function check() {
          if (el.offsetHeight === height) yes(true)
          else if (Date.now() - start > 5000) no(Error('CSS was not refreshed'))
          else requestAnimationFrame(check)
        }
        check()
      }),
    nextHeight,
  )
  assert.ok(
    await input.evaluate(
      (el) =>
        el === window.original &&
        el === document.activeElement &&
        el.selectionStart === 1 &&
        el.selectionEnd === 5,
    ),
  )
  // The next keystroke must belong to the same recovery copy after Fast Refresh.
  await input.fill('My revised draft')
  assert.equal(await readFile(home, 'utf8'), original)
  assert.deepEqual(await snapshot(), baseline)
  delete process.env.AUXILIARY_DEV
  await start()
  await frame.getByText('Title', { exact: true }).waitFor()
  assert.equal(await frame.getByText('Live help', { exact: true }).count(), 0)
  assert.equal(await input.inputValue(), 'My revised draft')
  const outside = original.replace('Field notes', 'Outside edit').replace('swifts', 'birds')
  await writeFile(home, outside)
  await page.locator('p').filter({ hasText: 'birds' }).waitFor()
  await page.locator('h1').filter({ hasText: 'My revised draft' }).waitFor()
  await frame.getByText('Changed on disk').waitFor()
  await page.reload()
  await frame.getByText('Changed on disk').waitFor()
  assert.equal(await input.inputValue(), 'My revised draft')
  assert.ok(await button('Save').isDisabled())
  await button('Keep my edit').click()
  // A malformed success must never acknowledge or clear the pending draft.
  for (const [status, body] of [[422, '{}'], [409, '<html>PRIVATE</html>'], [200, '{}'], [200, '{"revision":42}']]) {
    await page.route('**/__auxiliary/page', async (route) => {
      if (route.request().postDataJSON().action === 'save') await route.fulfill({ status, body })
      else await route.continue()
    })
    await button('Save').click()
    const alert = frame.getByRole('alert')
    await alert.waitFor()
    assert.doesNotMatch(await alert.innerText(), /PRIVATE|JSON|Unexpected token/)
    assert.equal(await input.inputValue(), 'My revised draft')
    assert.ok(await button('Save').isEnabled())
    await page.unroute('**/__auxiliary/page')
  }
  assert.equal(await readFile(home, 'utf8'), outside)
  await page.reload()
  await frame.locator('input:not([readonly])').waitFor()
  assert.equal(await input.inputValue(), 'My revised draft')
  await page.evaluate(() => (window.stillHere = true))
  const draftCopy = await input.evaluate(() => JSON.stringify(localStorage))
  await button('Save').click()
  await button('Saving').waitFor()
  await button('Saved').waitFor()
  await button('Save').waitFor()
  assert.ok(await button('Save').isDisabled())
  assert.equal(await readFile(home, 'utf8'), outside.replace('Outside edit', 'My revised draft'))
  assert.ok(await page.evaluate(() => window.stillHere))
  await page.reload()
  await frame.locator('input:not([readonly])').waitFor()
  assert.equal(await input.inputValue(), 'My revised draft')
  assert.ok(await button('Save').isDisabled())
  // Simulate losing the save response before the recovery copy was cleared.
  await input.evaluate((_, copy) => Object.assign(localStorage, JSON.parse(copy)), draftCopy)
  await page.reload()
  await frame.locator('input:not([readonly])').waitFor()
  assert.equal(await input.inputValue(), 'My revised draft')
  await frame.locator('section').waitFor({ state: 'detached' })
  assert.equal(await frame.getByRole('status').textContent(), '')
  assert.deepEqual(await snapshot(), baseline)
  assert.ok(await button('Save').isDisabled())
})

// A reloaded tab alone can't prove durability. Reopen the same disposable
// browser profile after closing every tab and the browser process.
async function checkRecovery(t, url) {
  const profile = await mkdtemp(resolve(tmpdir(), 'aux-browser-'))
  const launch = () => chromium.launchPersistentContext(profile)
  let context = await launch()
  t.after(async () => {
    await context.close()
    await rm(profile, { recursive: true, force: true })
  })
  const field = (page) => page.frameLocator('iframe').locator('input:not([readonly])')
  const first = context.pages()[0]
  await first.goto(url)
  await field(first).fill('First copy')
  // An opener copies sessionStorage, including the first tab's resume hint.
  async function duplicate() {
    const opened = context.waitForEvent('page')
    await first.evaluate(() => {
      window.open(location.href)
    })
    return opened
  }
  const untouched = await duplicate()
  assert.equal(await field(untouched).inputValue(), 'First copy')
  await untouched.close()
  const second = await duplicate()
  assert.equal(await field(second).inputValue(), 'First copy')
  await field(second).fill('Second copy')
  await first.reload()
  assert.equal(await field(first).inputValue(), 'First copy')
  await first.frameLocator('iframe').getByRole('button', { name: 'Discard' }).click()
  await first.frameLocator('iframe').getByRole('button', { name: 'Discard changes' }).click()
  await context.close()
  context = await launch()
  const restarted = context.pages()[0]
  await restarted.goto(url)
  assert.equal(await field(restarted).inputValue(), 'Second copy')
  await restarted.frameLocator('iframe').getByRole('button', { name: 'Discard' }).click()
  await restarted.frameLocator('iframe').getByRole('button', { name: 'Discard changes' }).click()
  await restarted.reload()
  assert.equal(await field(restarted).inputValue(), 'Field notes')
}

// A host renders the source. Never feed that HTML back to the editor.
test('Markdown survives browser recovery, a CLI conflict and a save', { timeout: 60000 }, async (t) => {
  const browser = await chromium.launch()
  let server
  t.after(async () => {
    await browser.close()
    await server?.close()
  })
  const { root, file, createServer, npm, flags } = await install(t)
  npm('install', 'micromark@4.0.3', ...flags)
  const path = 'content/story.md'
  const story = file(path)
  const header =
    '\uFEFF---\r\ntitle: Fog # keep\r\nfeatured: false # flag\r\nlayout: old-layout\r\nnote: private-iceberg\r\n---\r\n'
  await writeFile(story, header + 'First paragraph.\r\n')
  await writeFile(
    file('vite.config.ts'),
    `
    import { auxiliary } from 'vite-plugin-auxiliary'
    export default { plugins: [auxiliary({
      file: '${path}', fields: ['title', 'body', 'featured', 'layout'],
      editor: { fields: [{ key: 'title', label: 'Heading' }, {key:'featured',label:'Featured'},
        {key:'layout',label:'Layout',choices:['wide','small']}, 'body'] }
    })] }
  `,
  )
  await writeFile(
    file('index.html'),
    '<h1></h1><article></article><script type="module" src="/main.js"></script>',
  )
  await writeFile(
    file('main.js'),
    `
    import page from 'virtual:aux/page'
    import { micromark } from 'micromark'
    const show = values => {
      document.querySelector('h1').textContent = values.title
      document.querySelector('article').innerHTML = micromark(values.body)
    }
    show(page)
    if (import.meta.hot) {
      window.addEventListener('auxiliary:preview', ({detail}) => show(detail.values))
      import.meta.hot.accept('virtual:aux/page', update => {
        if (update) show(update.default)
        window.dispatchEvent(new Event('auxiliary:refresh'))
      })
    }
  `,
  )
  server = await createServer({ root, server: { host: '127.0.0.1', port: 0 }, logLevel: 'error' })
  await server.listen()
  const page = await browser.newPage()
  page.setDefaultTimeout(7000)
  await page.goto('http://127.0.0.1:' + server.httpServer.address().port)
  const frame = page.frameLocator('iframe')
  const button = (name) => frame.getByRole('button', { name, exact: true })
  const field = frame.getByRole('textbox', { name: 'Markdown' })
  const ready = () => frame.locator('textarea:not([readonly])').waitFor()
  await ready()
  const prose = 'Two **birds**.\n\n- [Jetty](/jetty)\n- <Gallery />\n\n'
  const heading = frame.getByRole('textbox', { name: 'Heading' })
  const toggle = frame.getByRole('switch', { name: 'Featured' })
  const layout = frame.getByRole('combobox', { name: 'Layout' })
  const dots = frame.locator('form .fields .change-dot')
  const footerDot = frame.locator('footer .review-button .change-dot')
  const description = (control) =>
    control.evaluate((el) =>
      Array.from(el.ariaDescribedByElements ?? [], (node) => node.textContent).join(' '),
    )
  assert.equal(await layout.inputValue(), 'old-layout')
  assert.equal(await dots.count(), 0)
  await toggle.click()
  assert.equal(await dots.count(), 1)
  await footerDot.waitFor()
  await toggle.click()
  await footerDot.waitFor({ state: 'hidden' })
  assert.equal(await dots.count(), 0)
  await toggle.click()
  await heading.fill('Morning 🌫')
  // A short body should grow with its text when returning from focused writing.
  const shortHeight = await field.evaluate(el => el.clientHeight)
  await field.focus()
  await field.evaluate((el) => el.setSelectionRange(0, 5))
  await button('Expand Markdown').click()
  assert.deepEqual(await field.evaluate((el) => [el.selectionStart, el.selectionEnd]), [0, 5])
  await field.fill(prose)
  await button('Done').click()
  await frame.getByRole('dialog').waitFor({ state: 'hidden' })
  assert.equal(await field.inputValue(), prose)
  assert.ok(await field.evaluate((el, short) =>
    el.clientHeight > short && el.scrollHeight <= el.clientHeight + 1, shortHeight))
  assert.equal(await dots.count(), 3)
  for (const control of [heading, field, toggle]) {
    assert.match(await description(control), /Unsaved change/)
  }
  await page.locator('h1').filter({ hasText: 'Morning 🌫' }).waitFor()
  assert.equal(
    await field.evaluate(
      () => Object.keys(localStorage).filter((k) => k.startsWith('auxiliary:recovery:')).length,
    ),
    1,
  )
  await page.locator('article li a[href="/jetty"]').waitFor()
  assert.equal((await page.locator('li').last().textContent()).trim(), '<Gallery />')
  assert.equal(await readFile(story, 'utf8'), header + 'First paragraph.\r\n')
  const cli = (...args) =>
    JSON.parse(execFileSync(file('node_modules/.bin/aux'), ['--json', '--actor', 'agent', ...args], { cwd: root }))
  const { revision } = cli('inspect', path)
  cli('set', path, 'body', 'New on disk', '--if-match', revision)
  await frame.getByText('Changed on disk').waitFor()
  await page.reload()
  await frame.getByText(/Changed in both/).waitFor()
  await frame.getByText('New on disk').waitFor()
  assert.equal(await heading.inputValue(), 'Morning 🌫')
  assert.equal(await field.inputValue(), prose)
  assert.equal(await dots.count(), 3)
  assert.ok(await button('Save').isDisabled())
  await button('Keep my edit').click()
  await button('View changes').click()
  const review = frame.getByRole('dialog', { name: 'Unsaved changes' })
  await review.getByRole('button', { name: 'Save', exact: true }).click()
  await button('Saved').waitFor()
  assert.equal(await dots.count(), 0)
  const savedHeader = header.replace('Fog', '"Morning 🌫"').replace('featured: false', 'featured: true')
  const expected = savedHeader + prose.replaceAll('\n', '\r\n')
  assert.equal(await readFile(story, 'utf8'), expected)
  await page.reload()
  await ready()
  assert.equal(await field.inputValue(), prose)
  assert.ok(await button('Save').isDisabled())
  const { events } = cli('log')
  assert.ok(events.some((e) => e.channel === 'editor' && e.actor === 'unknown' && e.action === 'save' && e.result === 'ok'))
  assert.ok(events.some((e) => e.channel === 'editor' && e.action === 'draft.started'))
  const large = 'é'.repeat(33000)
  await field.fill(large)
  await button('Save').click()
  await frame.getByText(/Too large/).waitFor()
  assert.equal(await field.inputValue(), large)
  assert.equal(await readFile(story, 'utf8'), expected)
  // Delay the response after the file write. Later keystrokes belong to a new draft.
  const reply = Promise.withResolvers()
  await page.route('**/__auxiliary/page', async (route) => {
    if (route.request().postDataJSON().action !== 'save') return route.continue()
    const response = await route.fetch()
    await reply.promise
    await route.fulfill({ response })
  })
  await field.fill('No final newline')
  await field.press('Control+s')
  await button('Saving').waitFor()
  await field.press('End')
  await field.press('!')
  reply.resolve()
  await button('Save').waitFor()
  assert.equal(await readFile(story, 'utf8'), savedHeader + 'No final newline')
  await page.reload()
  await ready()
  assert.equal(await field.inputValue(), 'No final newline!')
  assert.ok(await button('Save').isEnabled())
  await button('Discard').click()
  await button('Discard changes').click()
  assert.ok(await toggle.isChecked())
  assert.equal(await dots.count(), 0)
  await layout.selectOption('wide')
  assert.match(await description(layout), /Unsaved change/)
  await heading.fill('New title')
  await writeFile(story, savedHeader + 'Outside prose')
  await frame.getByText('Changed on disk').waitFor()
  await frame.getByText('The file changed outside your edits').waitFor()
  assert.equal(await field.inputValue(), 'Outside prose')
  await button('Keep my edit').click()
  await button('Save').click()
  await button('Saved').waitFor()
  assert.equal(
    await readFile(story, 'utf8'),
    savedHeader.replace('"Morning 🌫"', '"New title"').replace('old-layout', '"wide"') + 'Outside prose',
  )
  await writeFile(story, header + 'Mixed\r\nlines\n')
  await frame.getByText(/line endings/).waitFor()
  assert.ok(!(await field.isEditable()))
})

test('installed magazine keeps two tabs, saves and recovered fields on their own pages', { timeout: 60000 }, async (t) => {
  const browser = await chromium.launch()
  let server
  t.after(async () => {
    await browser.close()
    await server?.close()
  })
  const { root, file, createServer } = await install(t, 'soundings')
  server = await createServer({ root, server: { port: 0 }, logLevel: 'error' })
  await server.listen()
  const baseURL = server.resolvedUrls.local[0]
  const context = await browser.newContext({ baseURL })
  context.setDefaultTimeout(6000)
  async function visit(path) {
    const page = await context.newPage()
    await page.goto(path)
    const editor = page.frameLocator('iframe')
    const title = editor.getByRole('textbox', { name: 'Headline' })
    await title.waitFor()
    return { page, editor, title }
  }
  const first = await visit('/journal/north-head/?read=1&read=2&editor=site&aux_other=x#start')
  const other = await visit('/journal/last-boat/')
  const notice = first.editor.getByRole('button', { name: 'Review unsaved changes' })
  assert.equal(await notice.count(), 0)
  const original = await readFile(file('content/stories/north-head.md'), 'utf8')
  await first.title.fill('Still writing')
  await first.page.getByRole('heading', { name: 'Still writing' }).waitFor()
  // Saving with a closed group must include its marked edits and preserve the rest of the file.
  const second = file('content/stories/last-boat.md')
  const before = await readFile(second, 'utf8')
  await other.title.fill('The late boat')
  await other.editor.getByRole('textbox', { name: 'Byline' }).fill('June North')
  const summary = other.editor.getByRole('textbox', { name: 'Summary' })
  await summary.fill('The last\nboat')
  await other.editor.getByText('Use one line').waitFor()
  assert.ok(await other.editor.getByRole('button', { name: 'Save', exact: true }).isDisabled())
  // When validation pins Story open, Copy context takes the chevron's place.
  const storyBar = other.editor.locator('.section-bar').filter({ hasText: 'Story' })
  assert.ok(await storyBar.locator('.field-heading').isDisabled())
  const center = (control) => control.evaluate(el => {
    const box = el.getBoundingClientRect()
    return box.x + box.width / 2
  })
  const end = await center(storyBar.locator('.context-token'))
  await other.editor.getByRole('button', { name: 'Join lines' }).click()
  assert.ok(Math.abs(end - await center(storyBar.locator('.field-heading svg'))) < 1)
  const details = other.editor.getByRole('button', { name: /^Details/ })
  await details.click()
  await other.editor.getByRole('button', { name: 'Details Unsaved changes' }).waitFor()
  // Updating the story also refreshes its label in the link picker. The same saved
  // revision must still show Saved after that response.
  const refreshed = other.page.waitForResponse(async response =>
    response.url().endsWith('/__auxiliary/page') && response.request().postDataJSON().action === 'read' &&
    (await response.json()).links?.['/_ref/stories/Evening%20ferry']?.label === 'The late boat')
  await other.editor.getByRole('button', { name: 'Save', exact: true }).click()
  await refreshed
  await other.editor.getByRole('button', { name: 'Saved', exact: true }).waitFor()
  assert.equal(await other.editor.locator('.entry-heading[data-unsaved]').count(), 0)
  assert.equal(
    await readFile(second, 'utf8'),
    before
      .replace(/^title: .+$/m, 'title: "The late boat"')
      .replace(/^intro: .+$/m, 'intro: "The last boat"')
      .replace(/^author: .+$/m, 'author: "June North"'),
  )
  assert.equal(await details.getAttribute('aria-expanded'), 'false')
  assert.equal(await readFile(file('content/stories/north-head.md'), 'utf8'), original)
  // Reload a focused draft without taking over the site's query or copying prose to the URL.
  await first.editor.getByRole('button', { name: 'Markdown', exact: true }).click()
  await first.editor.getByRole('button', { name: 'Expand Markdown' }).click()
  await first.page.waitForURL(/aux_focus=body/)
  const url = new URL(first.page.url())
  assert.deepEqual(url.searchParams.getAll('read'), ['1', '2'])
  assert.equal(url.searchParams.get('editor'), 'site')
  assert.equal(url.searchParams.get('aux_other'), 'x')
  assert.equal(url.hash, '#start')
  assert.ok(!url.href.includes('Still'))
  await first.page.reload()
  await first.editor.getByRole('button', { name: 'Done' }).click()
  await first.page.waitForURL((url) => !url.searchParams.has('aux_focus'))
  // The recovered draft is visible at the title, even far down the sheet.
  await notice.waitFor()
  const token = first.editor.getByRole('button', { name: 'Copy context for Still writing', exact: true })
  const readEntry = await captureContext(token)
  await token.click()
  const entryContext = await readEntry()
  assert.equal(entryContext.file, 'content/stories/north-head.md')
  assert.ok(entryContext.fields.includes('title') && entryContext.fields.includes('body'))
  assert.equal(entryContext.unsavedChanges, true)
  assert.doesNotMatch(JSON.stringify(entryContext), /Still writing/)
  await notice.evaluate(button => {
    const main = button.closest('main')
    main.scrollTop = main.scrollHeight
    const heading = button.closest('.entry-heading').getBoundingClientRect()
    if (main.scrollTop < 50 || Math.abs(heading.top - main.getBoundingClientRect().top) > 1)
      throw Error('The unsaved entry notice must stay above the scrolling fields')
  })
  await notice.click()
  const diff = first.editor.getByRole('dialog', { name: 'Unsaved changes' })
  await diff.getByRole('region', { name: 'Changed fields' }).waitFor()
  await diff.getByRole('button', { name: 'Patch' }).click()
  await diff.getByRole('button', { name: 'Close changes' }).click()
  await first.editor.getByRole('button', { name: 'View changes', exact: true }).click()
  await diff.locator('[aria-pressed=true]').filter({ hasText: 'Patch' }).waitFor()
  await diff.getByRole('button', { name: 'Close changes' }).click()
  const journal = first.page.getByRole('navigation').getByText('Journal')
  assert.equal(await journal.getAttribute('href'), '/journal/?aux_editor=panel')
  const shell = await first.editor.locator('form').elementHandle()
  await journal.click()
  const intro = first.editor.getByRole('textbox', { name: 'Introduction' })
  await intro.waitFor()
  assert.equal(await notice.count(), 0)
  assert.ok(await shell.evaluate((form) => form.isConnected))

  // The badge switches the whole preview without changing the open form or its recovery copy.
  const menuButton = first.page.getByRole('button', { name: 'Auxiliary menu' })
  const preview = first.page.getByRole('group', { name: 'Preview', exact: true })
  const draftHeadline = first.page.locator('h3').filter({ hasText: 'Still writing' })
  await draftHeadline.first().waitFor()
  await menuButton.click()
  await preview.getByRole('button', { name: 'Saved' }).click()
  await first.page.locator('h3').filter({ hasText: 'The long way north' }).first().waitFor()
  assert.equal(await draftHeadline.count(), 0)
  await preview.getByRole('button', { name: 'Drafts' }).click()
  await draftHeadline.first().waitFor()
  await first.page.keyboard.press('Escape')
  assert.equal(await readFile(file('content/stories/north-head.md'), 'utf8'), original)

  // A blocked Back briefly exposes the wrong pathname before the router restores it.
  await intro.evaluate(() => {
    const write = Storage.prototype.setItem
    Storage.prototype.setItem = function (key, value) {
      if (key.startsWith('auxiliary:recovery:')) throw new Error('Storage full')
      write.call(this, key, value)
    }
  })
  await intro.fill('Only in memory')
  await first.editor.getByRole('alert').waitFor()
  await first.page.goBack()
  await first.page.waitForURL('**/journal/?aux_editor=panel')
  assert.equal(await intro.inputValue(), 'Only in memory')
  await first.editor.getByRole('button', { name: 'Discard' }).click()
  await first.editor.getByRole('button', { name: 'Discard changes' }).click()
  await first.page.goBack()
  await first.page.getByRole('heading', { name: 'Still writing' }).waitFor()
  assert.equal(await first.title.inputValue(), 'Still writing')
  // A second tab must not take over a live draft. Once free, the disk can resume it.
  await other.editor.getByRole('button', { name: 'Close editor' }).click()
  await other.editor.locator('.launch').waitFor()
  const badge = other.page.getByRole('button', { name: 'Auxiliary menu' })
  // Moving the disk off a link must not start a native drag of the link underneath.
  const link = other.page.getByRole('navigation', { name: 'Magazine' }).getByText('Collections')
  await badge.dragTo(link)
  const { width, height } = other.page.viewportSize()
  await badge.dragTo(other.page.locator('body'), { targetPosition: { x: width * 0.85, y: height * 0.15 } })
  await badge.click()
  const corner = await badge.boundingBox()
  assert.ok(corner.y < 30 && width - corner.x - corner.width < 30)
  const drafts = other.page.getByRole('group', { name: 'Unsaved changes in this browser' })
  await badge.locator('.change-dot').waitFor()
  assert.ok(await drafts.getByRole('button', { name: /North head.*In another tab/ }).isDisabled())
  assert.equal(await other.editor.locator('.launch .change-dot').count(), 0)
  await badge.click()
  await first.page.close()
  await badge.click()
  await drafts.getByRole('button', { name: 'North head' }).click()
  await other.title.waitFor()
  await other.page.getByRole('heading', { name: 'Still writing' }).waitFor()
  assert.equal(await other.title.inputValue(), 'Still writing')
  const post = (data) =>
    context.request.post('/__auxiliary/page', {
      headers: { origin: new URL(baseURL).origin, 'x-auxiliary': 'editor' },
      data,
    })
  const a = await (await post({ action: 'read', page: '/journal/north-head' })).json()
  const b = await (await post({ action: 'read', page: '/journal/last-boat' })).json()
  assert.ok(a.id && b.id && a.id !== b.id)
  const wrong = await post({
    action: 'save',
    page: '/journal/north-head',
    id: b.id,
    revision: a.revision,
    changes: { title: 'Wrong page' },
  })
  assert.equal(wrong.status(), 400)
  assert.equal(await readFile(file('content/stories/north-head.md'), 'utf8'), original)
  assert.equal((await post({ action: 'read' })).status(), 400)
  assert.equal((await post({ action: 'read', page: '/missing' })).status(), 400)

  const journey = await context.newPage()
  const frame = journey.frameLocator('iframe')
  const button = (name) => frame.getByRole('button', { name, exact: true })
  const lists = []
  journey.on('request', (request) => {
    if (request.url().endsWith('/__auxiliary/page') && request.postDataJSON()?.action === 'list')
      lists.push(request)
  })
  const start = '/journal/?read=1&read=2&aux_editor=panel#start'
  await journey.goto(start)
  const entry = frame.getByRole('link', { name: 'Auxiliary' })
  await entry.waitFor()
  assert.equal(lists.length, 0)
  const form = await frame.locator('form').elementHandle()
  const journalTitle = frame.getByRole('textbox', { name: 'Title', exact: true })
  await journalTitle.evaluate((input) => {
    input.focus()
    input.setSelectionRange(1, 4)
  })
  // Searching from the sheet is lazy. Canceling keeps the selection and URL.
  const finder = frame.getByRole('combobox', { name: 'Find content' })
  const panelBox = await journey.locator('iframe').boundingBox()
  await journey.keyboard.press('Control+k')
  await finder.fill('Outer harbor')
  assert.deepEqual(await journey.locator('iframe').boundingBox(), panelBox)
  assert.equal(await journey.locator('#issue').evaluate((node) => node.inert), false)
  await frame.getByRole('option', { name: /Outer harbor.*Draft.*Stories/ }).waitFor()
  await finder.press('Escape')
  await frame.locator('[data-aux-field="title"] input:focus').waitFor()
  assert.deepEqual(await journalTitle.evaluate((input) => [input.selectionStart, input.selectionEnd]), [1, 4])
  assert.equal(journey.url(), new URL(start, baseURL).href)
  assert.ok(lists.length > 0)
  await journey.evaluate(() => window.scrollTo(0, 125))
  await entry.click()
  await journey.waitForURL(/\/admin\/?\?/)
  assert.equal(new URL(journey.url()).searchParams.get('aux_focus'), 'title')
  const theme = frame.getByRole('button', { name: /^Editor theme/ })
  await journey.evaluate(() => { document.documentElement.dataset.theme = 'dark' })
  await frame.locator('html[data-theme="dark"]').waitFor()
  await theme.click()
  await frame.locator('html[data-theme="light"]').waitFor()
  assert.equal(await journey.evaluate(() => document.documentElement.dataset.theme), 'dark')
  await theme.press('Enter')
  await frame.locator('html[data-theme="dark"]').waitFor()
  await journey.evaluate(() => { delete document.documentElement.dataset.theme })
  const returnToPage = button('Return to page')
  const atRightEdge = () =>
    returnToPage.evaluate((button) => {
      const header = button.closest('header').getBoundingClientRect()
      const box = button.getBoundingClientRect()
      return box.right <= header.right && header.right - box.right <= 14
    })
  assert.ok(await atRightEdge())
  assert.equal(await returnToPage.innerText(), 'Return to page')
  // A long document opens in place. Its title and actions stay in reach
  // while scrolling and collapsing it returns focus to the same row.
  const articleRow = frame.getByRole('button', { name: /\/journal\/low-water/ })
  assert.equal(await articleRow.count(), 0)
  assert.equal(await button('Stories').getAttribute('aria-description'), '7')
  await button('Stories').click()
  await articleRow.click()
  assert.equal(new URL(journey.url()).searchParams.get('aux_id'), 'The causeway')
  await frame.getByRole('textbox', { name: 'Summary' }).waitFor()
  const main = frame.locator('main')
  await main.evaluate(async (view) => {
    const doc = view.querySelector('.editor-document')
    const limit = performance.now() + 3000
    while (Math.abs(doc.getBoundingClientRect().top - view.getBoundingClientRect().top) > 1) {
      if (performance.now() > limit) throw Error('Open document did not reach the top')
      await new Promise(requestAnimationFrame)
    }
    const section = doc.querySelector('.fields > .field-section')
    const bounds = section.getBoundingClientRect()
    const title = doc.querySelector('header').getBoundingClientRect()
    const gap = bounds.top - title.bottom
    view.scrollTop += 80
    const pinned = section.querySelector('.field-heading').getBoundingClientRect()
    if (gap <= 0 || Math.abs(gap - (bounds.left - title.left - 1)) > 1)
      throw Error('The section should be inset before scrolling')
    if (Math.abs(pinned.top - title.bottom - gap) > 1)
      throw Error('The section lost its inset when pinned')
  })
  const viewport = await main.boundingBox()
  const heading = await articleRow.boundingBox()
  const actions = await frame.locator('footer').boundingBox()
  assert.ok(Math.abs(heading.y - viewport.y) < 1)
  assert.ok(Math.abs(actions.y + actions.height - viewport.y - viewport.height) < 1)
  // The secondary actions belong in the same pinned footer as Save.
  const footer = frame.locator('.editor-document footer')
  const more = footer.getByRole('button', { name: 'Entry actions' })
  const discard = footer.getByRole('button', { name: 'Discard', exact: true })
  assert.ok(await discard.isDisabled())
  assert.ok((await more.boundingBox()).x < (await discard.boundingBox()).x)
  await more.press('Enter')
  const menu = frame.getByRole('menu', { name: 'Entry actions' })
  await menu.getByRole('menuitem', { name: 'Unpublish' }).waitFor()
  assert.equal(await menu.getByRole('menuitem', { name: /^Open on/ }).count(), 0)
  await menu.press('Escape')
  await more.evaluate(button => {
    if (button !== document.activeElement) throw Error('Return focus to the entry menu')
  })
  // Scroll a block behind the pinned toolbar. Its text must not show through above Save.
  await frame.locator('.block-strip').waitFor()
  await main.evaluate((view) => {
    const list = view.querySelector('.article-blocks .block-list')
    view.scrollTop += list.getBoundingClientRect().top - view.getBoundingClientRect().bottom + 150
    const strip = view.querySelector('.block-strip').getBoundingClientRect()
    const footer = view.querySelector('footer').getBoundingClientRect()
    const field = list.closest('.article-field').getBoundingClientRect()
    if (field.left <= footer.left || Math.abs(strip.left - field.left - 1) > 1 ||
        Math.abs(field.right - strip.right - 1) > 1 || Math.abs(footer.top - strip.bottom) > 1)
      throw Error('The block toolbar must stay inside the article and pin above Save')
  })
  await articleRow.click()
  await frame.locator('.admin-row[aria-expanded=false]:focus').waitFor()
  assert.ok(await articleRow.evaluate((row) => row === document.activeElement))
  const story = frame.getByRole('button', { name: /^Outer harbor/ })
  await story.click()
  const headline = frame.getByRole('textbox', { name: 'Headline' })
  await headline.evaluate(() => {
    const write = Storage.prototype.setItem
    Storage.prototype.setItem = function (key, value) {
      if (key.startsWith('auxiliary:recovery:')) {
        Storage.prototype.setItem = write
        throw Error('Storage full')
      }
      write.call(this, key, value)
    }
  })
  await headline.fill('Still here')
  await frame.getByRole('alert').waitFor()
  const blocked = journey.url()
  await journey.goBack()
  await journey.waitForURL(blocked)
  assert.equal(await headline.inputValue(), 'Still here')
  await headline.fill('Still in this browser')
  await frame.locator('header .admin-draft').waitFor()
  await frame.locator('[aria-current=page] .change-dot').waitFor()
  const unsaved = button('Unsaved').locator('.admin-count')
  await unsaved.waitFor()
  assert.equal(await unsaved.evaluate((badge) => getComputedStyle(badge).backgroundColor),
    await frame.locator('[aria-current=page] .change-dot').evaluate((dot) => getComputedStyle(dot).backgroundColor))
  // The number follows the actual fill, even for custom colors in the same theme.
  assert.deepEqual(await unsaved.evaluate((badge) => {
    const ink = ['#fff000', '#332255'].map((color) => {
      badge.style.setProperty('--unsaved', color)
      return getComputedStyle(badge).color
    })
    badge.style.removeProperty('--unsaved')
    return ink
  }), ['rgb(0, 0, 0)', 'rgb(255, 255, 255)'])
  assert.ok(await form.evaluate((node) => node.isConnected))
  await journey.goBack()
  await story.locator('.change-dot').waitFor()
  await journey.goForward()
  await button('Discard').waitFor()
  assert.equal(await headline.inputValue(), 'Still in this browser')
  await headline.press('Meta+k')
  await finder.fill('Site settings')
  await finder.press('Enter')
  await button('Footer').click()
  await frame.getByLabel('Footer link').waitFor()
  assert.ok(!journey.url().includes('settings'))
  assert.ok(await atRightEdge())
  await returnToPage.click()
  await journey.waitForURL(new URL(start, baseURL).href)
  await frame.getByRole('textbox', { name: 'Introduction', exact: true }).waitFor()
  await frame.locator('[data-aux-field="title"] input:focus').waitFor()
  assert.deepEqual(
    await journalTitle.evaluate((input) => [input.selectionStart, input.selectionEnd]),
    [1, 4],
  )
  assert.equal(await journey.evaluate(() => window.scrollY), 125)
  assert.ok(await form.evaluate((node) => node.isConnected))

  // A mismatched frame paints an opaque rectangle around Edit or the rounded sheet.
  const frameScheme = () => journey.locator('iframe').evaluate((node) => getComputedStyle(node).colorScheme)
  await frame.locator('html[data-theme="dark"]').waitFor()
  assert.equal(await frameScheme(), 'dark')
  await journey.locator('auxiliary-badge[data-theme="light"]').waitFor({ state: 'attached' })
  await button('Close editor').click()
  const launch = button('Edit')
  await launch.waitFor()
  await frame.locator('html[data-theme="light"]').waitFor({ state: 'attached' })
  assert.equal(await frameScheme(), 'light')
  await launch.click()
  await frame.locator('html[data-theme="dark"]').waitFor()

  // Return to page creates a new history entry. Back in the sheet still means this page.
  await button('Media').click()
  const backToPage = frame.getByRole('button', { name: /^Back to page/ })
  await backToPage.waitFor()
  await entry.click()
  await returnToPage.click()
  await backToPage.click()
  await journey.waitForURL(new URL(start, baseURL).href)
  await journalTitle.waitFor()

  // A sheet search follows a public path, edits shared records in place and
  // only leaves the site for the unrouted draft.
  await journey.setViewportSize({ width: 390, height: 800 })
  await button('Find content').click()
  await finder.fill('/journal/last-boat')
  const phoneBox = await journey.locator('iframe').boundingBox()
  assert.ok(phoneBox.height <= 401)
  await finder.press('Enter')
  await journey.waitForURL(/\/journal\/last-boat\/?\?aux_editor=panel/)
  await headline.waitFor()
  await button('Find content').click()
  await finder.fill('Site settings')
  await finder.press('Enter')
  await frame.getByRole('textbox', { name: 'Site name', exact: true }).waitFor()
  assert.equal(new URL(journey.url()).searchParams.get('aux_record'), 'site')
  assert.ok(new URL(journey.url()).pathname.startsWith('/journal/last-boat'))
  await button('Find content').click()
  await finder.fill('Outer harbor')
  await finder.press('Enter')
  await journey.waitForURL(/\/admin\/?\?.*aux_id=outer-harbor/)
  await headline.waitFor()
  assert.equal(await headline.inputValue(), 'Still in this browser')

  // Keep the accessible destination while giving its label's space to the tabs.
  assert.ok(await atRightEdge())
  assert.equal(await returnToPage.innerText(), '')
  assert.equal((await returnToPage.boundingBox()).width, (await theme.boundingBox()).width)
  await returnToPage.click()
  await journey.waitForURL(/\/journal\/last-boat\/?\?.*aux_record=site/)

  // A direct visit has no site router. Toggling must keep the nav, the row,
  // and Back/Forward alive without navigating either document.
  await journey.goto('/admin')
  const row = button('Collections /collections')
  await row.waitFor()
  await frame.locator('html[data-theme="dark"]').waitFor()
  await theme.click()
  await frame.getByRole('button', { name: /^Editor theme · Auto/ }).waitFor()
  await frame.locator('html[data-theme="light"]').waitFor()
  await journey.setViewportSize({ width: 2000, height: 800 })
  const sections = frame.getByRole('group', { name: 'Sections', exact: true })
  await sections.evaluate((view) => {
    const row = view.querySelector('.chip-row').getBoundingClientRect()
    if (Math.abs(row.left + row.right - innerWidth) > 2 || view.scrollWidth > view.clientWidth)
      throw Error('Wide admin sections should center on the window without scrolling')
  })
  await journey.setViewportSize({ width: 504, height: 540 })
  await sections.evaluate((view) => {
    const tools = view.closest('header').querySelector('.find-button')
    if (view.scrollWidth <= view.clientWidth || getComputedStyle(view).maskImage === 'none' ||
        view.getBoundingClientRect().right > tools.getBoundingClientRect().left)
      throw Error('Narrow sections need a masked scrolling strip beside the fixed controls')
  })
  const nav = await button('Inbox').elementHandle()
  const bar = await row.elementHandle()
  const startBox = await nav.boundingBox()
  await row.click()
  await journalTitle.waitFor()
  const address = journey.url()
  assert.equal(new URL(address).searchParams.get('aux_page'), '/collections')
  await frame.locator('.admin-scrollbar').waitFor()
  await journalTitle.evaluate((input) => {
    const card = input.closest('[data-admin-item]')
    const view = card.closest('main')
    const bounds = card.getBoundingClientRect()
    const nav = document.querySelector('.admin-nav').getBoundingClientRect()
    if (bounds.left > 12 || innerWidth - bounds.right > 12 || view.scrollWidth > view.clientWidth)
      throw Error('A narrow admin should use the available width without a scrollbar gutter')
    if (view.getBoundingClientRect().top - nav.bottom < 16)
      throw Error('The card needs space below the navigation')
    const paper = getComputedStyle(input.closest('.shell')).backgroundColor
    if (getComputedStyle(card).backgroundColor === paper || getComputedStyle(input).backgroundColor !== paper)
      throw Error('The field should stand out from the card body')
  })
  await row.click()
  await journey.waitForURL(new URL('/admin', baseURL).href)
  assert.ok(await bar.evaluate((node) => node.isConnected && node === document.activeElement))
  assert.deepEqual(await nav.boundingBox(), startBox)
  await journey.goBack()
  await journalTitle.waitFor()
  await journey.evaluate(() => {
    window.addEventListener('auxiliary:before-navigate', (event) => event.preventDefault(), { once: true })
  })
  await journey.goForward()
  await journey.waitForURL(address)
  assert.ok(await journalTitle.isVisible())
  await journey.goForward()
  await journey.waitForURL(new URL('/admin', baseURL).href)
  assert.ok(await nav.evaluate((node) => node.isConnected))

  // A rejected review must never advance to (or write) another record.
  const review = await browser.newPage({ baseURL, viewport: { width: 390, height: 800 } })
  review.setDefaultTimeout(6000)
  const editor = review.frameLocator('iframe')
  const dialog = editor.getByRole('dialog', { name: 'Unsaved changes' })
  const paths = ['collections', 'journal']
  for (const path of paths) {
    await review.goto('/' + path + '/?aux_editor=panel')
    await editor.getByRole('textbox', { name: 'Title', exact: true }).fill('Reviewed ' + path)
  }
  await review.goto('/admin')
  await editor.getByRole('button', { name: 'Unsaved', exact: true }).click()
  await editor.getByRole('button', { name: 'Review changes' }).click()
  const next = dialog.getByRole('button', { name: 'Save and continue' })
  const current = await dialog.locator('.file-path').innerText()
  await dialog.getByRole('button', { name: 'Patch' }).click()
  await dialog.locator('.patch-line').first().waitFor()
  const release = Promise.withResolvers()
  let writes = 0
  await review.route('**/__auxiliary/page', async route => {
    if (route.request().postDataJSON().action === 'save' && ++writes === 1) {
      await release.promise
      return route.fulfill({ status: 409, json: { message: 'Revision mismatch' } })
    }
    await route.continue()
  })
  await next.click()
  await dialog.getByRole('button', { name: 'Saving' }).waitFor()
  await review.keyboard.press('Escape')
  release.resolve()
  await dialog.getByRole('alert').filter({ hasText: 'Revision mismatch' }).waitFor()
  assert.equal(await dialog.locator('.file-path').innerText(), current)
  await next.click()
  await dialog.locator('.file-path').filter({ hasNotText: current }).waitFor()
  assert.equal(writes, 2)
  await next.click()
  await editor.getByText('No unsaved changes').waitFor()
  assert.equal(writes, 3)
  for (const path of paths)
    assert.equal(JSON.parse(await readFile(file('content/' + path + '.json'), 'utf8')).title, 'Reviewed ' + path)

  // Discard in a review clears only the displayed recovery copy, even in a queue.
  for (const path of paths) {
    await review.goto('/' + path + '/?aux_editor=panel')
    await editor.getByRole('textbox', { name: 'Title', exact: true }).fill('Unfinished ' + path)
  }
  await review.goto('/admin?aux_section=changes')
  await editor.getByRole('button', { name: 'Review changes' }).click()
  const shown = await dialog.locator('.file-path').innerText()
  await dialog.getByRole('button', { name: 'Discard', exact: true }).click()
  const confirmation = editor.getByRole('alertdialog')
  assert.equal(await confirmation.locator('p strong').innerText(), shown)
  await confirmation.getByRole('button', { name: 'Discard changes' }).click()
  await dialog.waitFor({ state: 'detached' })
  for (const path of paths) {
    await review.goto('/' + path + '/?aux_editor=panel')
    const name = 'content/' + path + '.json'
    const title = editor.getByRole('textbox', { name: 'Title', exact: true })
    if (name !== shown) await editor.getByRole('button', { name: 'Discard', exact: true }).waitFor()
    assert.equal(await title.inputValue(), (name === shown ? 'Reviewed ' : 'Unfinished ') + path)
    assert.equal(JSON.parse(await readFile(file(name), 'utf8')).title, 'Reviewed ' + path)
  }
  assert.equal(writes, 3)
})
