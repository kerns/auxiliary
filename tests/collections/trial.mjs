// Only the installed package's public API. The site owns the ID reference and how to render it.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdir, readFile, readdir, rename, rm, symlink, writeFile } from 'node:fs/promises'
import { chromium, webkit } from 'playwright'
import { install } from '../site.mjs'

const config = `import { auxiliary } from 'vite-plugin-auxiliary'
export default {
  plugins: [auxiliary({
    pages: { '/': {file:'content/guide.json', fields:['featured']} },
    collections: {
      birds: {
        directory: 'content/birds', extension: '.mdx',
        routeFields: ['slug', 'published'],
        route: ({ data }) => data.published === true ? '/birds/' + data.slug : null,
        fields: ['name'], editor: { field: 'name' },
      }
    }
  })]
}`

const main = `import links from 'virtual:aux/links'
import pages from 'virtual:aux/pages'
const route = links.birds.get(pages['/'].featured)
const link = document.createElement('a')
link.href = route
link.textContent = pages[route].name
document.querySelector('h1').replaceChildren(link)`

test('a public collection follows a moved MDX entry and rejects an ambiguous save', async (t) => {
  delete process.env.AUXILIARY_DEV
  let browser, server, port
  t.after(async () => {
    await browser?.close()
    await server?.close()
  })
  const { root, file, createServer, npm, flags } = await install(t)
  const original = file('content/birds/swift.mdx')
  const moved = file('content/birds/islands/returning.mdx')
  const copy = file('content/birds/copy.mdx')
  const index = file('content/guide.json')
  const reference = '{"featured":"bird-17"}'
  const source =
    '\uFEFF---\r\nid: bird-17\r\nslug: swift\r\npublished: true\r\nname: Swift # label\r\ntags: [wild, summer]\r\nprivate: hidden-note\r\n---\r\n\r\nexport const data = sideEffect()\r\n<Specimen x={1} />'
  await mkdir(file('content/birds/islands'), { recursive: true })
  await writeFile(index, reference)
  await writeFile(original, source)
  const fixed = `import { auxiliary } from 'vite-plugin-auxiliary'
    export default { plugins: [auxiliary({pages: {
      '/birds/swift': { file: 'content/birds/swift.mdx', fields: ['name'], editor: {field: 'name'} }
    }})] }`
  await writeFile(file('vite.config.ts'), fixed)
  await writeFile(file('main.js'), '')
  const create = () =>
    createServer({
      root,
      server: { host: '127.0.0.1', port: port ?? 0, strictPort: true, watch: null, hmr: false },
      logLevel: 'silent',
    })
  await writeFile(file('vite.config.ts'), fixed.replace('pages:', "admin:'/birds/swift', pages:"))
  await assert.rejects(create, /Admin path already in use/)
  await writeFile(
    file('vite.config.ts'),
    fixed.replace('plugins:', "base:'/sub/', plugins:").replace('pages:', 'admin:true, pages:'),
  )
  await assert.rejects(create, /root base/)
  await writeFile(file('vite.config.ts'), fixed)
  const start = async () => {
    server = await create()
    await server.listen()
    port = server.httpServer.address().port
    return server.resolvedUrls.local[0]
  }
  const stop = async () => {
    await page.goto('about:blank')
    await server.close()
    server = undefined
  }
  browser = await (process.env.WEBKIT ? webkit : chromium).launch()
  const page = await browser.newPage()
  page.setDefaultTimeout(5000)
  const frame = page.frameLocator('iframe')
  const field = frame.getByRole('textbox', { name: 'Name' })
  const origin = new URL(await start()).origin
  const post = (route, action = 'read', body = {}) =>
    page.request.post(origin + '/__auxiliary/page', {
      headers: { origin, 'x-auxiliary': 'editor' },
      data: { page: route, action, ...body },
    })
  // A fixed page can leave a draft at the same path under a different identity.
  await page.goto(origin + '/birds/swift')
  await field.fill('Earlier path draft')
  await frame.getByRole('button', { name: 'Discard' }).waitFor()
  await stop()
  await writeFile(file('vite.config.ts'), config)
  await writeFile(file('main.js'), main)
  await start()
  await page.goto(origin)
  await page.getByRole('link', { name: 'Swift' }).click()
  await frame.getByText('Earlier edits at this file path').click()
  await frame.getByText('Earlier path draft').waitFor()
  assert.equal(await field.inputValue(), 'Swift')
  await field.fill('My draft')
  await frame.getByRole('button', { name: 'Discard' }).waitFor()
  const old = await (await post('/birds/swift')).json()
  const edit = { id: old.id, revision: old.revision, changes: { name: 'Wrong' } }
  await writeFile(copy, source.replace('published: true', 'published: false'))
  const blocked = await post('/birds/swift', 'save', edit)
  assert.equal(blocked.status(), 409)
  const diagnostic = (await blocked.json()).message
  assert.match(diagnostic, /copy\.mdx/)
  assert.match(diagnostic, /swift\.mdx/)
  assert.equal((await post('/birds/swift')).status(), 409)
  assert.equal(await readFile(original, 'utf8'), source)
  await rm(copy)
  await rename(original, moved)
  const missing = await post('/birds/swift')
  assert.equal(missing.status(), 409)
  assert.match((await missing.json()).message, /Restart Vite/)
  const changed = source.replace('slug: swift', 'slug: returning').replace('name: Swift', 'name: External')
  await writeFile(moved, changed)
  assert.equal((await post('/birds/swift', 'save', edit)).status(), 409)
  await stop()
  await start()
  await page.goto(origin)
  const link = page.getByRole('link', { name: 'External' })
  assert.equal(await link.getAttribute('href'), '/birds/returning')
  await link.click()
  const keep = frame.getByRole('button', { name: 'Keep my edit' })
  await keep.waitFor()
  assert.equal(await field.inputValue(), 'My draft')
  assert.equal(await readFile(moved, 'utf8'), changed)
  const current = await (await post('/birds/returning')).json()
  assert.equal(current.id, old.id)
  assert.notEqual(current.revision, old.revision)
  for (const key of ['body', 'slug', 'published', 'id']) {
    assert.equal(
      (
        await post('/birds/returning', 'save', {
          ...edit,
          revision: current.revision,
          changes: { [key]: 'Oops' },
        })
      ).status(),
      400,
    )
  }
  await keep.click()
  await frame.getByRole('button', { name: 'Save', exact: true }).click()
  await frame.getByRole('button', { name: 'Saved', exact: true }).waitFor()
  await stop()
  assert.equal(await readFile(moved, 'utf8'), changed.replace('name: External', 'name: "My draft"'))
  assert.equal(await readFile(index, 'utf8'), reference)
  const hidden = source
    .replace('bird-17', 'secret-21')
    .replace('true', 'false')
    .replace('Swift', 'Secret bird')
  await writeFile(copy, hidden)
  npm('ci', ...flags)
  npm('run', 'build')
  const assets = await readdir(file('dist/assets'))
  const output = (
    await Promise.all(assets.map((name) => readFile(file('dist/assets/' + name), 'utf8')))
  ).join('')
  assert.match(output, /\/birds\/returning/)
  assert.doesNotMatch(output, /secret-21|Secret bird|hidden-note|sideEffect|Specimen|__auxiliary/)
  for (const [invalid, error] of [
    [source, /Duplicate birds ID/],
    [source.replace('bird-17', 'bird-18').replace('slug: swift', 'slug: Returning'), /Duplicate route/],
    [source.replace('bird-17', '42'), /copy\.mdx: .*"id"/],
    [source.replace('id: bird-17', 'id: first\r\nid: second'), /YAML/],
  ]) {
    await writeFile(copy, invalid)
    await assert.rejects(create, error)
  }
  await rm(copy)
  await symlink(file('content'), file('content/birds/loop'), 'dir')
  await assert.rejects(create, /Link in collection/)
})
