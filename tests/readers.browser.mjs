import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { chromium } from 'playwright'
import { install } from './site.mjs'

test('installed Solid 2 and Vue readers follow preview and release subscriptions with their owner', async t => {
  let browser, server
  t.after(async () => { await browser?.close(); await server?.close() })
  const { root, file, createServer, npm } = await install(t)
  npm('install', 'solid-js@2.0.6', 'vue@3.5.48', '--ignore-scripts', '--no-audit', '--no-fund')
  const config = file('vite.config.ts')
  await writeFile(config, (await readFile(config, 'utf8')).replace('auxiliary({', 'auxiliary({ types: true,'))
  await writeFile(file('index.html'), '<!doctype html><body><main></main><script type="module" src="/readers.js"></script>')
  await writeFile(file('readers.js'), `
    import { createRoot } from 'solid-js'
    import { page } from 'virtual:aux/solid'
    import { createApp, effectScope, h } from 'vue'
    import { usePage } from 'virtual:aux/vue'
    const active = new Set()
    for (const name of ['addEventListener', 'removeEventListener']) {
      const original = window[name].bind(window)
      window[name] = (type, handler, ...rest) => {
        if (type === 'auxiliary:preview') active[name === 'addEventListener' ? 'add' : 'delete'](handler)
        original(type, handler, ...rest)
      }
    }
    window.listeners = () => active.size
    window.mount = () => {
      let dispose
      const solid = createRoot(stop => { dispose = stop; return page('/') })
      const app = createApp({ setup() {
        // A nested scope may end before mount or during the initial preview request.
        const early = effectScope()
        early.run(() => usePage('/'))
        early.stop()
        const during = effectScope()
        during.run(() => usePage('/'))
        window.addEventListener('auxiliary:refresh', () => during.stop(), { once: true })
        const home = usePage('/')
        return () => h('h1', home.value.title)
      } })
      app.mount('main')
      window.solid = () => solid().title
      return () => { dispose(); app.unmount() }
    }
    window.mount()()
    window.stopReaders = window.mount()
  `)
  server = await createServer({ root, server: { port: 0 }, logLevel: 'error' })
  await server.listen()
  const types = await readFile(file('src/auxiliary.generated.d.ts'), 'utf8')
  assert.match(types, /declare module 'virtual:aux\/vue'[\s\S]*?ShallowRef<AuxiliaryContent.Pages\[K\]>/)
  browser = await chromium.launch()
  const page = await browser.newPage()
  page.setDefaultTimeout(7500)
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto(server.resolvedUrls.local[0] + '?aux_editor=panel')
  const title = page.frameLocator('iframe').getByRole('textbox').first()
  await title.fill('Unsaved headline')
  await page.waitForFunction(() => window.solid?.() === 'Unsaved headline' &&
    document.querySelector('h1')?.innerText === 'Unsaved headline')
  assert.equal(await page.evaluate(() => window.listeners()), 2)
  await page.evaluate(() => window.stopReaders())
  assert.equal(await page.evaluate(() => window.listeners()), 0)
  await title.fill('Later edit')
  await page.evaluate(() => { window.stopReaders = window.mount() })
  await page.waitForFunction(() => window.solid?.() === 'Later edit' &&
    document.querySelector('h1')?.innerText === 'Later edit')
  assert.deepEqual(errors, [])
})
