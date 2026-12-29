import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cp, mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { chromium } from 'playwright'
import { install } from './site.mjs'

test('a drag-only hero and a sortable gallery share entries but keep independent order', async (t) => {
  let server, browser
  t.after(async () => {
    await browser?.close()
    await server?.close()
  })
  const { root, file, createServer } = await install(t)
  const template = file('node_modules/vite-plugin-auxiliary/skills/auxiliary/templates/collection')
  await cp(template, file('gallery'), { recursive: true })
  await mkdir(file('public'), { recursive: true })
  await writeFile(file('public/dunes.svg'), '<svg xmlns="http://www.w3.org/2000/svg" width="60" height="40"/>')
  await writeFile(file('content/home.json'), '{"workIds":[],"unrelated":true}')
  await writeFile(file('content/gallery.json'), '{"order":"Newest first","workIds":[]}')
  await writeFile(file('content/a1.json'), '{"title":"Dunes","date":"2026-04-04"}')
  await writeFile(file('content/a2.json'), '{"title":"Tide","date":"2026-05-04"}')
  await writeFile(file('vite.config.mjs'), `
    import { auxiliary } from 'vite-plugin-auxiliary'
    import { galleryEditor } from './gallery/editor.mjs'
    const gallery = galleryEditor(import.meta.dirname)
    // A site adds a menu option but forgets to supply the matching sequence.
    gallery.pages['/gallery'].fields.order.options.push('Oldest first')
    export default { plugins: [auxiliary({ admin: true, ...gallery })] }
  `)
  await writeFile(file('index.html'), '<!doctype html><body><main></main><script type="module" src="/demo.js"></script></body>')
  await writeFile(file('demo.js'), `
    import pages from 'virtual:aux/pages'
    import { galleryItems } from './gallery/gallery.mjs'
    function render(view) {
      document.querySelector('main').textContent = galleryItems(view, location.pathname).map(row => row.work.title).join(', ')
    }
    render(pages)
    if (import.meta.hot) import.meta.hot.accept('virtual:aux/pages', update => {
      if (update) render(update.default)
      window.dispatchEvent(new Event('auxiliary:refresh'))
    })
  `)
  server = await createServer({ root, configFile: file('vite.config.mjs'), logLevel: 'error' })
  await server.listen()
  browser = await chromium.launch()
  const page = await browser.newPage({ baseURL: server.resolvedUrls.local[0] })
  page.setDefaultTimeout(6000)
  await page.goto('/gallery?aux_editor=panel')
  const frame = page.frameLocator('iframe')
  const rows = frame.locator('.admin-row[data-entry]')
  await page.getByText('Tide, Dunes', { exact: true }).waitFor()
  await rows.first().waitFor()
  assert.deepEqual(await rows.allTextContents(), ['Tide', 'Dunes'])
  assert.equal(await rows.first().locator('img').count(), 0)
  assert.equal(await rows.last().locator('img').getAttribute('src'), '/dunes.svg')
  const mode = frame.getByRole('combobox', { name: 'Order' })
  assert.deepEqual(await mode.locator('option').allTextContents(), ['Manual', 'Newest first', 'Title A–Z'])
  const refused = await page.evaluate(async () => {
    const send = body => fetch('/__auxiliary/page', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Auxiliary': 'editor' },
      body: JSON.stringify({ page: '/gallery', ...body }),
    })
    const { id, revision } = await (await send({ action: 'read' })).json()
    const reply = await send({ action: 'save', id, revision, changes: { order: 'Oldest first' } })
    return [reply.status, (await reply.json()).message]
  })
  assert.deepEqual(refused, [422, 'This order is unavailable for Works'])
  assert.equal(await readFile(file('content/gallery.json'), 'utf8'), '{"order":"Newest first","workIds":[]}')

  // Trying Manual and leaving without moving anything must not pin the old sequence.
  await mode.selectOption('Manual')
  await page.reload()
  await frame.getByRole('button', { name: 'Reorder Dunes' }).waitFor()
  await mode.selectOption('Newest first')
  assert.ok(await frame.getByRole('button', { name: 'Save page' }).isDisabled())
  await mode.selectOption('Manual')
  // An unrelated disk edit must not turn a preview into an authored order.
  await writeFile(file('content/gallery.json'), '{"order":"Newest first","workIds":[]}\n')
  await frame.getByRole('button', { name: 'Keep my edit' }).click()
  await mode.selectOption('Title A–Z')
  await rows.first().filter({ hasText: 'Dunes' }).waitFor()
  assert.equal(await frame.locator('.sort-handle').count(), 0)
  await frame.getByRole('button', { name: 'Save page' }).click()
  await frame.getByRole('button', { name: 'Saved', exact: true }).waitFor()
  assert.equal(await readFile(file('content/gallery.json'), 'utf8'), '{"order":"Title A–Z","workIds":[]}\n')
  await mode.selectOption('Newest first')
  await rows.first().filter({ hasText: 'Tide' }).waitFor()
  for (const [row, title] of [[rows.first(), 'Tide'], [rows.last(), 'Dunes']]) {
    await row.click()
    assert.equal(await frame.locator('.entry-fields input').first().inputValue(), title)
    await row.click()
  }
  await mode.selectOption('Manual')
  await frame.getByRole('button', { name: 'Reorder Dunes' }).press('ArrowUp')
  await frame.getByRole('button', { name: 'Save page' }).click()
  await frame.getByRole('button', { name: 'Saved', exact: true }).waitFor()
  await page.getByText('Dunes, Tide', { exact: true }).waitFor()
  assert.deepEqual(JSON.parse(await readFile(file('content/gallery.json'), 'utf8')), {
    order: 'Manual', workIds: ['a1', 'a2'],
  })
  const gallery = await readFile(file('content/gallery.json'), 'utf8')
  await page.goto('/?aux_editor=panel')
  await frame.getByRole('group', { name: 'Hero' }).waitFor()
  assert.equal(await frame.getByRole('combobox').count(), 0)
  // Before the midpoint, the following row's sticky header must stay behind the grip's row.
  const grip = frame.getByRole('button', { name: 'Reorder Dunes' })
  await grip.hover()
  const box = await grip.boundingBox()
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + 22, { steps: 8 })
  const held = frame.locator('.sortable > li[data-lifted]')
  await held.waitFor()
  await held.evaluate(async row => {
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    const a = row.getBoundingClientRect()
    const b = row.nextElementSibling.getBoundingClientRect()
    const hit = document.elementFromPoint(a.left + a.width / 2, (a.bottom + b.top) / 2)
    if (a.bottom <= b.top || !row.contains(hit)) throw Error('Dragged row is behind the next row')
    if (getComputedStyle(row).filter === 'none') throw Error('Missing drag feedback')
  })
  await page.mouse.up()
  await held.waitFor({ state: 'detached' })
  assert.deepEqual(await rows.allTextContents(), ['Dunes', 'Tide'])
  await frame.getByRole('button', { name: 'Reorder Tide' }).press('ArrowUp')
  await frame.getByRole('button', { name: 'Save page' }).click()
  await page.getByText('Tide, Dunes', { exact: true }).waitFor()
  assert.equal(await readFile(file('content/home.json'), 'utf8'), '{"workIds":["a2","a1"],"unrelated":true}')
  assert.equal(await readFile(file('content/gallery.json'), 'utf8'), gallery)
  await rows.first().click()
  await frame.locator('.entry-fields input').first().fill('Low tide')
  await frame.getByRole('button', { name: 'Save entry' }).click()
  await page.getByText('Low tide, Dunes', { exact: true }).waitFor()
  await page.goto('/gallery?aux_editor=panel')
  await page.getByText('Dunes, Low tide', { exact: true }).waitFor()
  await mode.selectOption('Title A–Z')
  await frame.getByRole('button', { name: 'Save page' }).click()
  await frame.getByRole('button', { name: 'Saved', exact: true }).waitFor()
  await page.reload()
  await page.getByText('Dunes, Low tide', { exact: true }).waitFor()
  assert.equal(await mode.inputValue(), 'Title A–Z')
  assert.deepEqual(JSON.parse(await readFile(file('content/gallery.json'), 'utf8')).workIds, ['a1', 'a2'])

  // The fallback label is for the row alone. Preserve the actual text in the file.
  await frame.getByRole('button', { name: 'Edit Dunes' }).click()
  await frame.locator('.entry-fields input').first().fill('  ')
  await frame.getByRole('button', { name: 'Save entry' }).click()
  await rows.first().filter({ hasText: 'a1' }).waitFor()
  assert.equal(await readFile(file('content/a1.json'), 'utf8'), '{"title":"  ","date":"2026-04-04"}')
  await page.goto('/?aux_editor=panel')
  await frame.getByRole('button', { name: 'Edit a1' }).click()
  assert.equal(await frame.locator('.entry-fields input').first().inputValue(), '  ')
  assert.equal(await rows.count(), 2)
})

test('source-ordered rows follow saved dates without writing IDs or losing page edits', async t => {
  let server, browser
  t.after(async () => {
    await browser?.close()
    await server?.close()
  })
  const { root, file, createServer } = await install(t)
  const original = '{"title":"Journal","extra":true}'
  await writeFile(file('content/index.json'), original)
  await writeFile(file('content/a.json'), '{"title":"A","date":"2026-03-01"}')
  await writeFile(file('content/b.json'), '{"title":"B","date":"2026-02-01"}')
  await writeFile(file('index.html'), '<!doctype html><body></body>')
  await writeFile(file('vite.config.mjs'), `
    import { auxiliary } from 'vite-plugin-auxiliary'
    import { readFile } from 'node:fs/promises'
    const story = id => ({ file: 'content/' + id + '.json', fields: ['title', 'date'], editor: { fields: ['title', 'date'] } })
    export default { plugins: [auxiliary({
      pages: {
        '/': { file: 'content/index.json', fields: ['title'], editor: { fields: ['title'], collection: 'stories' } },
        '/a': story('a'), '/b': story('b'),
      },
      sources: { stories: async () => {
        const rows = await Promise.all(['a','b'].map(async id => {
          const data = JSON.parse(await readFile(import.meta.dirname + '/' + story(id).file, 'utf8'))
          return { id, label: data.title, date: data.date, editPage: '/' + id }
        }))
        return rows.sort((a,b) => b.date.localeCompare(a.date))
      } },
    })] }
  `)
  server = await createServer({ root, logLevel: 'error' })
  await server.listen()
  browser = await chromium.launch()
  const page = await browser.newPage({ baseURL: server.resolvedUrls.local[0], viewport: { width: 390, height: 844 }, hasTouch: true })
  page.setDefaultTimeout(7000)
  await page.goto('/?aux_editor=panel')
  const frame = page.frameLocator('iframe')
  const list = frame.getByRole('group', { name: 'Collection' })
  const rows = list.locator('[data-entry]')
  await rows.first().waitFor()
  assert.deepEqual(await rows.allTextContents(), ['A', 'B'])
  assert.equal(await list.locator('.sort-handle').count(), 0)
  assert.equal(await list.locator('.context-token').count(), 2)
  const title = frame.locator('input').first()
  await title.fill('Still editing')
  await rows.first().tap()
  const inputs = list.locator('.entry-fields input')
  await inputs.last().fill('2026-01-01')
  assert.equal((await rows.first().locator('.admin-title').boundingBox()).x, (await inputs.first().boundingBox()).x)
  await list.getByRole('button', { name: 'Save entry' }).click()
  await rows.first().filter({ hasText: 'B' }).waitFor()
  assert.equal(await title.inputValue(), 'Still editing')
  assert.equal(await readFile(file('content/index.json'), 'utf8'), original)
  assert.equal(await readFile(file('content/a.json'), 'utf8'), '{"title":"A","date":"2026-01-01"}')
})

test('an installed admin with no pages or entries can start its first draft', async t => {
  let server, browser
  t.after(async () => {
    await browser?.close()
    await server?.close()
  })
  const { root, file, createServer } = await install(t)
  await writeFile(file('index.html'), '<!doctype html><title>Notes</title>')
  await mkdir(file('notes'))
  await writeFile(file('seed.json'), '{"id":"seed","title":"First note","published":false}')
  await writeFile(file('vite.config.mjs'), `
    import { auxiliary } from 'vite-plugin-auxiliary'
    export default { plugins: [auxiliary({ admin: true, pages: {}, collections: {
      notes: {
        directory: 'notes', extension: '.json', draftTemplate: 'seed.json',
        fields: ['title'], editor: { field: 'title' }, routeFields: ['published'],
        route: ({id, data}) => data.published ? '/notes/' + id : null,
        draft: ({data}) => !data.published
      }
    } })] }
  `)
  server = await createServer({ root, configFile: file('vite.config.mjs'), logLevel: 'error' })
  await server.listen()
  browser = await chromium.launch()
  const page = await browser.newPage({ baseURL: server.resolvedUrls.local[0] })
  page.setDefaultTimeout(6000)
  await page.goto('/admin')
  const frame = page.frameLocator('iframe')
  await frame.getByRole('button', { name: 'Notes' }).click()
  await frame.getByRole('button', { name: 'New entry' }).click()
  await frame.getByText('First note', { exact: true }).waitFor()
  const id = new URL(page.url()).searchParams.get('aux_id')
  assert.deepEqual(JSON.parse(await readFile(file('notes/' + id + '.json'), 'utf8')),
    { id, title: 'First note', published: false })
})

test('a host without hot acceptance keeps its tab while publication and a separate save overlap', async t => {
  let server, browser
  t.after(async () => { await browser?.close(); await server?.close() })
  const { root, file, createServer } = await install(t)
  await mkdir(file('birds'))
  await writeFile(file('birds/tern.json'), '{"id":"tern","state":"private","title":"Tern"}')
  await writeFile(file('settings.json'), '{"name":"Winter"}')
  await writeFile(file('auxiliary.refs.json'), JSON.stringify({
    targets: { birds: { directory: 'birds', extension: '.json', published: { field: 'state', equals: 'public' } } },
    uses: [],
  }))
  await writeFile(file('vite.config.ts'), `
    import { auxiliary } from 'vite-plugin-auxiliary'
    export default { plugins: [auxiliary({
      pages: {}, admin: true,
      records: { season: { file: 'settings.json', label: 'Season', fields: { name: { type: 'text' } } } },
      collections: { birds: {
        directory: 'birds', extension: '.json', routeFields: ['state'], publication: { draft: 'private' },
        fields: { title: { type: 'text' } }, draft: ({data}) => data.state === 'private',
        route: ({id,data}) => data.state === 'public' ? '/' + id : null,
      } },
    })] }`)
  await writeFile(file('main.js'), `
    import links from 'virtual:aux/links'
    import pages from 'virtual:aux/pages'
    document.querySelector('h1').textContent = pages[links.birds.get('tern')]?.title ?? 'Winter birds'`)
  server = await createServer({ root, server: { port: 0 }, logLevel: 'error' })
  await server.listen()
  browser = await chromium.launch()
  const origin = new URL(server.resolvedUrls.local[0]).origin
  const page = await browser.newPage()
  await page.goto(origin)
  await page.getByText('Winter birds').waitFor()
  const original = await page.evaluateHandle(() => document)
  const post = async (target, action, data = {}, status = 200) => {
    const reply = await fetch(origin + '/__auxiliary/page', {
      method: 'POST', headers: { origin, 'Content-Type': 'application/json', 'x-auxiliary': 'editor' },
      body: JSON.stringify({ action, page: target, ...data }),
    })
    assert.equal(reply.status, status)
    return reply.json()
  }
  const key = ':birds:tern'
  const { revision } = await post(key, 'read')
  const season = await post('@season', 'read')
  const plan = { revision, intent: 'publish' }
  const { token } = await post(key, 'publication', plan)
  const action = { ...plan, confirm: token }
  const [published] = await Promise.all([
    post(key, 'publication', action),
    post('@season', 'save', { id: season.id, revision: season.revision, changes: { name: 'Spring' } }),
    post(key, 'read'),
  ])
  await post(key, 'publication', action, 409)
  assert.equal((await post('/tern', 'read')).revision, published.revision)
  assert.equal((await post('@season', 'read')).values.name, 'Spring')
  const visit = await browser.newPage()
  await visit.goto(origin)
  await visit.getByText('Tern', { exact: true }).waitFor({ timeout: 5000 })
  assert.equal(await original.evaluate(node => node === document), true)
  assert.equal(await page.locator('h1').textContent(), 'Winter birds')
})

test('admin can restore the only entry after a restart without pages or a creation template', async t => {
  let server, browser
  t.after(async () => { await browser?.close(); await server?.close() })
  const { root, file, createServer } = await install(t)
  await writeFile(file('index.html'), '<!doctype html><title>Notes</title>')
  await mkdir(file('notes'))
  await writeFile(file('notes/one.json'), '{"id":"one","state":"trash","title":"Only note"}')
  await writeFile(file('auxiliary.refs.json'), JSON.stringify({
    targets: { notes: { directory: 'notes', extension: '.json', published: { field: 'state', equals: 'public' } } },
    uses: [],
  }))
  await writeFile(file('vite.config.ts'), `
    import { auxiliary } from 'vite-plugin-auxiliary'
    export default { plugins: [auxiliary({ admin: true, pages: {}, collections: {
      notes: {
        directory: 'notes', extension: '.json', routeFields: ['state'],
        publication: { draft: 'private', trash: 'trash' }, fields: { title: { type: 'text' } },
        route: ({id, data}) => data.state === 'public' ? '/' + id : null,
        draft: ({data}) => data.state === 'private'
      }
    } })] }`)
  server = await createServer({ root, logLevel: 'error' })
  await server.listen()
  browser = await chromium.launch()
  const page = await browser.newPage({ baseURL: server.resolvedUrls.local[0] })
  page.setDefaultTimeout(5000)
  await page.goto('/admin')
  const frame = page.frameLocator('iframe')
  await frame.getByRole('button', { name: 'Trash', exact: true }).click()
  await frame.getByRole('button', { name: 'Restore as Draft' }).click()
  await frame.getByRole('dialog').getByRole('button', { name: 'Restore' }).click()
  await frame.getByRole('button', { name: 'Publish', exact: true }).waitFor()
  assert.equal(await readFile(file('notes/one.json'), 'utf8'), '{"id":"one","state":"private","title":"Only note"}')
})

test('publish a project in a list and give it a page later without changing its identity', async t => {
  const { root, file, createServer, npm } = await install(t)
  const write = (name, value) => writeFile(file(name), typeof value === 'string' ? value : JSON.stringify(value))
  await mkdir(file('projects'))
  const selection = '{"items":["tide"]}'
  await write('work.json', selection)
  const story = 'projects/tide.md'
  const original = '---\nid: tide\ntitle: "Low Tide"\nstate: draft\n---\nKeep this.\n'
  await write(story, original)
  await write('projects/private.md', original.replace('tide', 'secret-id').replace('Low Tide', 'PRIVATE_DRAFT'))
  await write('projects/trash.md', original.replace('tide', 'old-id').replace('draft', 'trash').replace('Low Tide', 'IN_TRASH'))
  await write('auxiliary.refs.json', {
    targets: { projects: { directory: 'projects', extension: '.md', published: { field: 'state', equals: 'published' } } },
    uses: [],
    lists: [{ file: 'work.json', field: 'items', kind: 'projects', role: 'selection' }],
  })
  await write('index.html', '<main></main><script type="module" src="/main.js"></script>')
  await write('main.js', `
    import entries from 'virtual:aux/entries'
    function render(data) {
      document.querySelector('main').textContent = [...data.projects.values()].map(p => p.title).join() || 'Empty'
    }
    render(entries)
    if (import.meta.hot) import.meta.hot.accept('virtual:aux/entries', m => render(m.default))
  `)
  const configure = destination => write('vite.config.ts', `
    import { auxiliary } from 'vite-plugin-auxiliary'
    export default { plugins: [auxiliary({
      pages: { '/work': { file: 'work.json',
        fields: { items: { type: 'pick', from: 'work', many: true } },
        editor: { fields: [{ key: 'items', orderBy: 'manual' }] },
      } },
      sources: { work: () => [{ id: 'tide', label: 'Tide', editPage: ':projects:tide' }] },
      admin: true, inlineLinks: { projects: true },
      collections: { projects: {
        directory: 'projects', extension: '.md', fields: ['title'], editor: { fields: ['title'] },
        routeFields: ['state'], publication: { draft: 'draft', trash: 'trash' },
        draft: ({data}) => data.state === 'draft',
        route: ({data}) => data.state === 'published' ? ${JSON.stringify(destination)} : null,
      } },
    })] }
  `)
  let server, browser
  t.after(async () => { await browser?.close(); await server?.close() })
  const start = async destination => {
    await server?.close()
    await configure(destination)
    server = await createServer({ root, logLevel: 'error', server: { host: '127.0.0.1', port: 0 } })
    await server.listen()
    return server.resolvedUrls.local[0]
  }
  const lookup = async base => {
    const response = await fetch(new URL('/__auxiliary/page', base), {
      method: 'POST', headers: { origin: new URL(base).origin, 'Content-Type': 'application/json', 'X-Auxiliary': 'editor' },
      body: JSON.stringify({ action: 'read', page: ':projects:tide' }),
    })
    assert.equal(response.status, 200)
    return response.json()
  }
  const baseURL = await start('list')
  const { id } = await lookup(baseURL)
  const editor = await server.transformRequest('virtual:aux/editor')
  assert.match(editor.code, /\/work/)
  assert.doesNotMatch(editor.code, /secret-id|old-id|PRIVATE_DRAFT|IN_TRASH|:projects:|Low Tide/)
  browser = await chromium.launch()
  const admin = await browser.newPage({ baseURL, viewport: { width: 390, height: 844 } })
  const visitor = await browser.newPage({ baseURL })
  for (const page of [admin, visitor]) page.setDefaultTimeout(6000)
  await visitor.goto('/')
  const shown = text => visitor.getByText(text, { exact: true }).waitFor()
  await shown('Empty')
  await visitor.evaluate(() => { window.originalDocument = true })
  await admin.goto('/admin?aux_collection=projects&aux_id=tide')
  const frame = admin.frameLocator('iframe')
  const button = name => frame.getByRole('button', { name, exact: true })
  const confirm = name => frame.getByRole('dialog').getByRole('button', { name, exact: true }).click()
  const publish = async () => { await button('Publish').click(); await confirm('Publish') }
  await publish()
  await shown('Low Tide')
  const listing = await browser.newPage({ baseURL })
  listing.setDefaultTimeout(6000)
  await listing.goto('/work?aux_editor=panel')
  const panel = listing.frameLocator('iframe')
  await panel.locator('.admin-row[data-entry]').first().click()
  assert.equal(await panel.locator('.entry-fields input').first().inputValue(), 'Low Tide')
  await listing.close()
  const title = frame.getByRole('textbox').first()
  await title.fill('High Tide')
  await button('Save').click()
  await shown('High Tide')
  await button('Entry actions').click()
  await frame.getByRole('menuitem', { name: 'Unpublish' }).click()
  await confirm('Unpublish')
  await shown('Empty')
  await publish()
  await shown('High Tide')
  assert.equal(await visitor.evaluate(() => window.originalDocument), true)
  await browser.close()
  const saved = original.replace('Low Tide', 'High Tide').replace('state: draft', 'state: "published"')
  const load = async name => (await server.ssrLoadModule('virtual:aux/' + name)).default
  for (const path of [null, '/case-study', null]) {
    const base = await start(path ?? 'list')
    const entry = await lookup(base)
    assert.equal(entry.id, id)
    assert.equal(entry.values.title, 'High Tide')
    assert.deepEqual([...(await load('entries')).projects], [['tide', { title: 'High Tide' }]])
    assert.equal((await load('links')).projects.get('tide'), path ?? undefined)
    const pages = await load('pages')
    assert.deepEqual(Object.keys(pages), path ? ['/work', path] : ['/work'])
    assert.deepEqual(pages['/work'].items, ['tide'])
    assert.equal(await readFile(file('work.json'), 'utf8'), selection)
    assert.equal(await readFile(file(story), 'utf8'), saved)
  }
  await server.close()
  npm('run', 'build')
  const files = await readdir(file('dist/assets'))
  const code = (await Promise.all(files.filter(f => f.endsWith('.js')).map(f => readFile(file('dist/assets/' + f), 'utf8')))).join('')
  assert.match(code, /High Tide/)
  assert.doesNotMatch(code, /secret-id|old-id|PRIVATE_DRAFT|IN_TRASH|Keep this\./)
})

test('one file shares its draft only on the chosen HTML documents', async t => {
  let browser, server
  t.after(async () => { await browser?.close(); await server?.close() })
  const { root, file, createServer } = await install(t)
  const original = '{"title":"First"}'
  await writeFile(file('home.json'), original)
  for (const name of ['index', 'stories', 'about']) {
    await writeFile(file(name + '.html'), '<!doctype html><body><h1>Home</h1></body>')
  }
  await writeFile(file('vite.config.ts'), `
    import { auxiliary } from 'vite-plugin-auxiliary'
    export default { plugins: [auxiliary({
      file: 'home.json', fields: { title: { type: 'text' } },
      editorPaths: ['/', '/index.html', '/stories.html', '/extra/']
    })] }
  `)
  await writeFile(file('mount.js'), "import { mountEditor } from 'virtual:aux/editor'; mountEditor()")
  server = await createServer({ root, logLevel: 'error', server: { host: '127.0.0.1', port: 0 } })
  await server.listen()
  browser = await chromium.launch()
  const context = await browser.newContext({ baseURL: server.resolvedUrls.local[0] })
  const page = await context.newPage()
  page.setDefaultTimeout(6000)
  const frame = page.frameLocator('iframe')
  const title = frame.getByRole('textbox').first()
  const save = frame.getByRole('button', { name: 'Save', exact: true })
  const manual = () => page.addScriptTag({ type: 'module', url: '/mount.js' })
  for (const path of ['/about.html?aux_editor=panel', '/stories', '/missing']) {
    await page.goto(path)
    assert.equal(await page.locator('iframe').count(), 0)
    await manual()
    assert.equal(await page.locator('iframe').count(), 0)
  }
  await page.goto('/?aux_editor=panel')
  await title.fill('Shared edit')
  await frame.getByText('Unsaved', { exact: true }).first().waitFor()
  for (const path of ['/index.html', '/stories.html']) {
    await page.goto(path + '?aux_editor=panel#heading')
    await title.waitFor()
    assert.equal(await title.inputValue(), 'Shared edit')
  }
  assert.equal(await readFile(file('home.json'), 'utf8'), original)
  await page.evaluate(() => history.pushState(null, '', '/stories.html/'))
  await save.click()
  await frame.getByText(/Return to the original page/).waitFor()
  assert.equal(await readFile(file('home.json'), 'utf8'), original)
  await page.route('**/extra/**', route => route.fulfill({ contentType: 'text/html', body: '<body></body>' }))
  await page.goto('/extra/?aux_editor=panel')
  await manual()
  await title.waitFor()
  assert.equal(await title.inputValue(), 'Shared edit')
  await save.click()
  await frame.getByText('Unsaved', { exact: true }).first().waitFor({ state: 'hidden' })
  assert.equal(await readFile(file('home.json'), 'utf8'), '{"title":"Shared edit"}')

  // Playwright normally disables the back/forward cache. Keep the old document
  // alive across a second document's save and replay the two persisted events.
  const transition = type => frame.locator('body').evaluate((_, type) =>
    window.dispatchEvent(new PageTransitionEvent(type, { persisted: true })), type)
  await title.fill('Leaving home')
  await frame.getByText('Unsaved', { exact: true }).first().waitFor()
  await transition('pagehide')
  const next = await context.newPage()
  await next.goto('/stories.html?aux_editor=panel')
  const other = next.frameLocator('iframe')
  const input = other.getByRole('textbox').first()
  await input.waitFor({ timeout: 6000 })
  assert.equal(await input.inputValue(), 'Leaving home')
  await input.fill('Saved elsewhere')
  await other.getByRole('button', { name: 'Save', exact: true }).click()
  await other.getByText('Unsaved', { exact: true }).first().waitFor({ state: 'hidden', timeout: 6000 })
  assert.equal(await readFile(file('home.json'), 'utf8'), '{"title":"Saved elsewhere"}')
  assert.equal(await next.evaluate(() =>
    Object.keys(localStorage).some(key => key.startsWith('auxiliary:recovery:'))), false)
  // Undo the last save by hand. This is a new draft even though it matches
  // the old document's cached file. Make the read slower than local recovery.
  await input.fill('Shared edit')
  await other.getByText('Unsaved', { exact: true }).first().waitFor()
  await next.close()
  await page.route('**/__auxiliary/page', async route => {
    if (route.request().postDataJSON().action === 'read') await new Promise(resolve => setTimeout(resolve, 200))
    await route.continue()
  })
  await transition('pageshow')
  await page.waitForFunction(() =>
    document.querySelector('iframe').contentDocument.querySelector('input')?.value === 'Shared edit')
  await frame.getByText('Unsaved', { exact: true }).first().waitFor()
  assert.equal(await save.isEnabled(), true)
  await title.fill('Edit after Back')
  await save.click()
  await frame.getByText('Unsaved', { exact: true }).first().waitFor({ state: 'hidden' })
  assert.equal(await readFile(file('home.json'), 'utf8'), '{"title":"Edit after Back"}')
})

test('a host serving its own document mounts once and refuses a stale page save', async t => {
  const { root, file, createServer, npm } = await install(t)
  const original = '{"title":"First"}'
  await writeFile(file('home.json'), original)
  await writeFile(file('index.html'), '<script type="module" src="/main.js"></script>')
  await writeFile(file('main.js'), `
    import { mountEditor } from 'virtual:aux/editor'
    window.stopEditor = mountEditor()
    mountEditor()()
  `)
  await writeFile(file('vite.config.ts'), `
    import { auxiliary } from 'vite-plugin-auxiliary'
    export default { plugins: [auxiliary({
      pages: { '/work': { file: 'home.json', fields: { title: { type: 'text' } } } },
      admin: true,
    })] }
  `)
  const server = await createServer({ root, logLevel: 'error', server: { host: '127.0.0.1', port: 0 } })
  let browser
  t.after(async () => { await browser?.close(); await server.close() })
  // Simulate SSR HTML without Vite's normal transformIndexHtml injection.
  await server.listen()
  const ssr = await server.ssrLoadModule('virtual:aux/editor')
  ssr.mountEditor()()
  browser = await chromium.launch()
  const page = await browser.newPage({ baseURL: server.resolvedUrls.local[0] })
  page.setDefaultTimeout(5000)
  await page.route('**/*', route => route.request().isNavigationRequest() && route.request().frame() === page.mainFrame()
    ? route.fulfill({ contentType: 'text/html', body: '<style>body{margin:0}#app{margin:0}</style><body><main id="app" data-aux-push></main><script type="module" src="/main.js"></script>' })
    : route.continue())
  await page.goto('/other')
  assert.equal(await page.locator('iframe').count(), 0)
  await page.goto('/work/?aux_editor=panel')
  const panel = page.frameLocator('iframe')
  const title = panel.getByRole('textbox').first()
  await title.fill('Unsaved')
  const width = () => page.locator('#app').evaluate(el => el.clientWidth)
  assert.equal(await width(), page.viewportSize().width - (await page.locator('iframe').boundingBox()).width)
  await page.evaluate(() => history.pushState(null, '', '/other'))
  await panel.getByRole('button', { name: 'Save', exact: true }).click()
  await panel.getByText(/Return to the original page/).waitFor()
  assert.equal(await readFile(file('home.json'), 'utf8'), original)
  await page.evaluate(() => window.stopEditor())
  assert.equal(await width(), page.viewportSize().width)
  assert.equal(await page.locator('style').filter({ hasText: 'data-aux-push' }).count(), 0)
  assert.equal(await page.locator('iframe').count(), 0)
  assert.equal(await page.evaluate(() => document.documentElement.style.getPropertyValue('--aux-right')), '')
  await page.goto('/work?aux_editor=panel')
  await title.waitFor()
  assert.equal(await title.inputValue(), 'Unsaved')
  await page.evaluate(() => history.replaceState(null, '', '/work/'))
  await panel.getByRole('button', { name: 'Save', exact: true }).click()
  await panel.getByRole('button', { name: 'Save', exact: true, disabled: true }).waitFor()
  assert.equal(await readFile(file('home.json'), 'utf8'), '{"title":"Unsaved"}')
  await browser.close()
  await server.close()
  npm('run', 'build')
  for (const name of await readdir(file('dist/assets'))) {
    assert.doesNotMatch(await readFile(file('dist/assets/' + name), 'utf8'), /__auxiliary|data-aux-|First|\/work/)
  }
})

test('a confirmed route cannot save an inline draft from the previous host', async t => {
  let browser, server
  t.after(async () => { await browser?.close(); await server?.close() })
  const { root, file, createServer } = await install(t)
  const original = '{"title":"Dunes","date":"2026-03-04"}'
  await cp(file('node_modules/vite-plugin-auxiliary/skills/auxiliary/templates/collection'), file('gallery'), { recursive: true })
  await writeFile(file('content/home.json'), '{"workIds":[]}')
  await writeFile(file('content/gallery.json'), '{"order":"Manual","workIds":["a1","a2"]}')
  await writeFile(file('content/a1.json'), original)
  await writeFile(file('content/a2.json'), '{"title":"Tide","date":"2026-05-04"}')
  await writeFile(file('vite.config.mjs'), `
    import { auxiliary } from 'vite-plugin-auxiliary'
    import { galleryEditor } from './gallery/editor.mjs'
    export default { plugins: [auxiliary({ admin: true, editorMount: 'manual', ...galleryEditor(import.meta.dirname) })] }
  `)
  await writeFile(file('index.html'), '<body><script type="module" src="/main.js"></script></body>')
  await writeFile(file('main.js'), `
    import { mountEditor } from 'virtual:aux/editor'
    window.mount = () => mountEditor((accept, canLeave) => {
      window.go = href => { history.pushState({}, '', href); accept(href) }
      window.canLeave = canLeave
      window.accept = accept
      return () => { window.stopped = true }
    })
    try { mountEditor(() => { throw Error('router unavailable') }) }
    catch (error) { window.startError = error.message }
    window.stopEditor = window.mount()
    mountEditor(() => { throw Error('duplicate owner') })()
  `)
  server = await createServer({ root, configFile: file('vite.config.mjs'), logLevel: 'error', server: { host: '127.0.0.1', port: 0 } })
  await server.listen()
  browser = await chromium.launch()
  const page = await browser.newPage({ baseURL: server.resolvedUrls.local[0] })
  page.setDefaultTimeout(6000)
  const html = async path => (await page.request.get(path)).text()
  assert.doesNotMatch(await html('/gallery?aux_editor=panel'), /__auxiliary|data-aux-/)
  assert.match(await html('/admin'), /data-aux-page="\/admin"/)
  const writes = []
  page.on('request', r => {
    if (r.url().endsWith('/__auxiliary/page') && r.postDataJSON()?.action === 'save') writes.push(r.postDataJSON().page)
  })
  await page.goto('/gallery?aux_editor=panel')
  assert.equal(await page.evaluate(() => window.startError), 'router unavailable')
  const panel = page.frameLocator('iframe')
  await panel.locator('.admin-row[data-entry]').first().click()
  const input = panel.locator('.entry-fields input').first()
  await input.fill('My draft')
  // Hold delivery after the router and frame have advanced, before React switches sessions.
  await page.evaluate(() => {
    const send = window.dispatchEvent.bind(window)
    window.dispatchEvent = e => e.type === 'auxiliary:location' ? true : send(e)
    window.go('/')
    window.dispatchEvent = send
    window.accept('/gallery')
  })
  assert.equal(await page.locator('iframe').getAttribute('data-aux-document'), '/')
  await input.fill('Wrong page')
  await panel.getByRole('button', { name: 'Save entry' }).click()
  await panel.getByText(/Return to the original page/).first().waitFor()
  assert.deepEqual(writes, [])
  assert.equal(await readFile(file('content/a1.json'), 'utf8'), original)
  await page.evaluate(() => window.go('/gallery?aux_editor=panel'))
  assert.equal(await input.inputValue(), 'My draft')
  // A root remount with no usable recovery storage must keep the original frame.
  await input.evaluate(() => {
    window.restore = Storage.prototype.setItem
    Storage.prototype.setItem = () => { throw Error('Storage full') }
  })
  await input.fill('Only copy')
  await panel.getByText(/Recovery unavailable/).first().waitFor()
  await page.evaluate(() => {
    window.stopEditor()
    window.stopEditor = window.mount()
  })
  assert.equal(await input.inputValue(), 'Only copy')
  assert.equal(await page.evaluate(() => window.canLeave('/')), false)
  await input.evaluate(() => { Storage.prototype.setItem = window.restore })
  await input.fill('Recovered draft')
  await page.evaluate(() => window.stopEditor())
  assert.equal(await page.evaluate(() => window.stopped), true)
  assert.equal(await page.locator('iframe').count(), 0)
})

test('Page follows editor can keep a listing in place while previewing and saving different entries', async t => {
  let browser, server
  t.after(async () => { await browser?.close(); await server?.close() })
  const { root, file, createServer } = await install(t)
  for (const title of ['Home', 'First', 'Second', 'Site']) await writeFile(file(title + '.json'), JSON.stringify({ title }))
  await writeFile(file('vite.config.mjs'), `
    import { auxiliary } from 'vite-plugin-auxiliary'
    const page = name => ({ file: name + '.json', fields: { title: { type: 'text' } } })
    export default { plugins: [auxiliary({ editorMount: 'manual', pages: {
      '/': page('Home'), '/first': page('First'), '/second': page('Second'),
    }, records: { site: { ...page('Site'), label: 'Site settings' } } })] }
  `)
  await writeFile(file('index.html'), `<!doctype html><body style="height:3000px;padding-top:700px">
    <a data-aux-edit href="/first?aux_editor=panel"><span>Edit first</span></a>
    <a data-aux-edit href="/second?aux_editor=panel">Edit second</a>
    <a href="/first?aux_editor=panel">Read first</a>
    <output></output><script type="module" src="/main.js"></script>
  </body>`)
  await writeFile(file('main.js'), `
    import { mountEditor } from 'virtual:aux/editor'
    mountEditor((accept, canLeave) => {
      window.canLeave = canLeave
      window.addEventListener('auxiliary:navigate', event => {
        event.preventDefault()
        const { href } = event.detail
        if (!canLeave(href)) return
        history.replaceState(history.state, '', href)
        accept(href)
      })
      return () => {}
    })
    window.addEventListener('auxiliary:preview', ({ detail }) => {
      if (detail.parentPage === location.pathname)
        document.querySelector('output').textContent = detail.page + ' ' + detail.values.title
    })
  `)
  server = await createServer({ root, configFile: file('vite.config.mjs'), logLevel: 'error', server: { host: '127.0.0.1', port: 0 } })
  await server.listen()
  browser = await chromium.launch()
  const page = await browser.newPage({ baseURL: server.resolvedUrls.local[0] })
  page.setDefaultTimeout(6000)
  await page.goto('/?view=grid&aux_editor=panel#here')
  const panel = page.frameLocator('iframe')
  const badge = page.getByRole('button', { name: 'Auxiliary menu' })
  const follow = page.getByRole('switch', { name: 'Page follows editor' })
  const first = page.getByText('Edit first', { exact: true })
  const second = page.getByText('Edit second', { exact: true })
  await badge.click()
  assert.equal(await follow.getAttribute('aria-checked'), 'true')
  await follow.click()
  await page.keyboard.press('Escape')
  await page.evaluate(() => scrollTo(0, 500))
  await first.click()
  const field = panel.getByRole('textbox').first()
  await panel.locator('input[value="First"]').waitFor()
  await field.fill('First draft')
  await page.getByText('/first First draft', { exact: true }).waitFor()
  // The host keeps the original return position in history through panel replacements.
  await page.evaluate(() => {
    history.replaceState({ auxOrigin: { href: location.href, top: 0, y: 200 } }, '')
  })
  // A detour through a shared record must return to the entry, not the listing.
  await panel.getByRole('button', { name: 'Site settings', exact: true }).click()
  await panel.locator('input[value="Site"]').waitFor()
  await panel.getByRole('button', { name: 'Back to page' }).click()
  await panel.locator('input[value="First draft"]').waitFor()
  await field.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  assert.equal(await page.evaluate(() => scrollY), 500)
  await second.click()
  await panel.locator('input[value="Second"]').waitFor()
  assert.equal(await page.evaluate(() => scrollY), 500)
  const url = new URL(page.url())
  assert.equal(url.pathname, '/')
  assert.equal(url.searchParams.get('view'), 'grid')
  assert.equal(url.hash, '#here')
  await panel.getByRole('button', { name: 'Full screen', exact: true }).click()
  await panel.getByRole('button', { name: 'Exit full screen' }).click()
  await field.fill('Second saved')
  await panel.getByRole('button', { name: 'Save', exact: true }).click()
  await panel.getByRole('button', { name: 'Save', exact: true, disabled: true }).waitFor()
  assert.equal(await readFile(file('Second.json'), 'utf8'), '{"title":"Second saved"}')
  assert.equal(await readFile(file('First.json'), 'utf8'), '{"title":"First"}')
  assert.equal(await readFile(file('Home.json'), 'utf8'), '{"title":"Home"}')
  await first.click()
  await panel.locator('input[value="First draft"]').waitFor()
  await field.evaluate(() => { window.restore = Storage.prototype.setItem; Storage.prototype.setItem = () => { throw Error('Storage full') } })
  await field.fill('Only copy')
  await panel.getByText(/Recovery unavailable/).first().waitFor()
  await second.click()
  assert.equal(await page.evaluate(() => window.canLeave('/?aux_editor=panel')), false)
  assert.equal(await field.inputValue(), 'Only copy')
  await field.evaluate(() => { Storage.prototype.setItem = window.restore })
  await field.fill('First draft')
  await panel.getByText(/Recovery unavailable/).first().waitFor({ state: 'hidden' })
  await page.reload()
  await panel.locator('input[value="First draft"]').waitFor()
  await second.click()
  await panel.locator('input[value="Second saved"]').waitFor()
  await panel.getByRole('button', { name: 'Close editor' }).click()
  await page.waitForURL(url => !url.searchParams.has('aux_edit'))
  await page.getByText('Read first').click()
  await page.waitForURL('**/first?aux_editor=panel')
  await badge.click()
  assert.equal(await follow.getAttribute('aria-checked'), 'false')
  await follow.click()
  await page.keyboard.press('Escape')
  await second.click()
  await page.waitForURL('**/second?aux_editor=panel')
})

test('automatic injection refuses edits and saves after an unconfirmed navigation', async t => {
  let browser, server
  t.after(async () => { await browser?.close(); await server?.close() })
  const { root, file, createServer } = await install(t)
  const original = '{"title":"First"}'
  await writeFile(file('home.json'), original)
  await writeFile(file('site.json'), original)
  await writeFile(file('about.json'), '{"title":"About"}')
  await writeFile(file('index.html'), '<body><script type="module" src="/main.js"></script></body>')
  await writeFile(file('main.js'), `
    import { mountEditor } from 'virtual:aux/editor'
    try { mountEditor(() => () => {}) } catch (e) { window.mountError = e.message }
  `)
  await writeFile(file('vite.config.mjs'), `
    import { auxiliary } from 'vite-plugin-auxiliary'
    export default { plugins: [auxiliary({ pages: {
      '/': { file: 'home.json', fields: { title: { type: 'text' } } },
      '/about': { file: 'about.json', fields: { title: { type: 'text' } } },
    }, records: { site: { file: 'site.json', label: 'Site settings', fields: { title: { type: 'text' } } } } })] }
  `)
  server = await createServer({ root, configFile: file('vite.config.mjs'), logLevel: 'error', server: { host: '127.0.0.1', port: 0 } })
  await server.listen()
  browser = await chromium.launch()
  const page = await browser.newPage({ baseURL: server.resolvedUrls.local[0] })
  page.setDefaultTimeout(6000)
  const writes = []
  page.on('request', r => {
    if (r.url().endsWith('/__auxiliary/page') && r.postDataJSON()?.action === 'save') writes.push(r.postDataJSON().page)
  })
  await page.goto('/?aux_editor=panel')
  assert.match(await page.evaluate(() => window.mountError), /editorMount.*manual/)
  const panel = page.frameLocator('iframe')
  const field = panel.getByRole('textbox').first()
  // A site without admin still needs the shared-record shortcut.
  await panel.getByRole('button', { name: 'Site settings', exact: true }).click()
  await panel.getByRole('button', { name: 'Back to page' }).click()
  await field.fill('Home draft')
  const recovery = () => page.evaluate(() => JSON.stringify(localStorage))
  const before = await recovery()
  assert.match(before, /Home draft/)
  await page.evaluate(() => history.pushState({}, '', '/about'))
  // View changes must not turn a pending address into an accepted destination.
  await panel.getByRole('button', { name: 'Full screen', exact: true }).click()
  assert.equal(new URL(page.url()).search, '')
  assert.equal(await field.inputValue(), 'Home draft')
  await field.fill('About draft')
  await panel.getByRole('button', { name: 'Save', exact: true }).click()
  await panel.getByText(/Return to the original page/).first().waitFor()
  assert.deepEqual(writes, [])
  assert.equal(await recovery(), before)
  assert.equal(await readFile(file('home.json'), 'utf8'), original)
  await page.evaluate(() => history.replaceState({}, '', '/?aux_editor=panel#here'))
  await panel.getByRole('button', { name: 'Save', exact: true }).click()
  await panel.getByRole('button', { name: 'Save', exact: true, disabled: true }).waitFor()
  assert.deepEqual(writes, ['/'])
  assert.equal(await readFile(file('home.json'), 'utf8'), '{"title":"Home draft"}')
})

test('desktop Push reserves one wrapper before iframe load and releases it on failed startup', async t => {
  let browser, server
  t.after(async () => { await browser?.close(); await server?.close() })
  const { root, file, createServer } = await install(t)
  await writeFile(file('home.json'), '{"title":"First"}')
  await writeFile(file('vite.config.mjs'), `
    import { auxiliary } from 'vite-plugin-auxiliary'
    export default { plugins: [auxiliary({ pages: {
      '/': { file: 'home.json', fields: { title: { type: 'text' } } }
    } })] }
  `)
  await writeFile(file('index.html'), `
    <style>body { margin: 0 }</style>
    <body data-aux-push><main></main>
      <script>
        if (location.search.includes('custom')) {
          document.documentElement.style.setProperty('--aux-push', '1')
          document.querySelector('main').style.marginRight = 'var(--aux-right, 0px)'
        }
        if (location.search.includes('duplicate')) document.querySelector('main').setAttribute('data-aux-push', '')
      </script>
    </body>
  `)
  server = await createServer({ root, logLevel: 'error', server: { host: '127.0.0.1', port: 0 } })
  await server.listen()
  browser = await chromium.launch()
  const page = await browser.newPage({ baseURL: server.resolvedUrls.local[0] })
  const width = () => page.locator('main').evaluate(el => el.clientWidth)
  const full = page.viewportSize().width
  for (const mode of ['marker', 'custom', 'duplicate']) {
    const ready = Promise.withResolvers()
    await page.route('**/__auxiliary/ui/', async route => {
      await ready.promise
      await route.fulfill({ contentType: 'text/html', body: '<body></body>' })
    }, { times: 1 })
    try {
      await page.goto('/?aux_editor=panel&case=' + mode, { waitUntil: 'domcontentloaded' })
      assert.equal(await width(), mode === 'duplicate' ? full : full - 360, mode)
    } finally {
      ready.resolve()
    }
    await page.waitForLoadState()
    assert.equal(await width(), full)
    if (mode === 'marker') continue
    await page.reload()
    await page.frameLocator('iframe').getByRole('textbox').first().waitFor()
    assert.equal(await width(), mode === 'duplicate' ? full : full - 360, mode)
  }
})
