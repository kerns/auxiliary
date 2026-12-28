import assert from 'node:assert/strict'
import { mkdir, readFile, readdir, rename, writeFile } from 'node:fs/promises'
import { test } from 'node:test'
import { install } from '../site.mjs'

test('withdrawal hides a story from visitors but keeps the saved selection and prose link', async t => {
  const { root, file, npm, createServer } = await install(t, 'soundings')
  const read = path => readFile(file(path), 'utf8')
  const path = 'content/stories/low-water.md'
  const original = await read(path)
  const coast = await read('content/collections/coast.json')
  const journal = await read('content/journal.json')
  const about = await read('content/about.md') + '\nFollow [**this road**](/_ref/stories/The%20causeway).\n'
  await writeFile(file('content/about.md'), about)
  await writeFile(file(path), original.replace('state: published', 'state: draft')
    .replace('A road at low water', 'PRIVATE_HEADLINE') + '\nPRIVATE_BODY\n')
  npm('run', 'build')
  for (const name of await readdir(file('dist/site'), { recursive: true })) {
    if (!/\.(html|js|xml)$/.test(name)) continue
    assert.doesNotMatch(await read('dist/site/' + name),
      /The causeway|PRIVATE_HEADLINE|PRIVATE_BODY|\/journal\/low-water|\/_ref\//, name)
  }
  assert.match(await read('dist/site/about/index.html'), /Follow <strong>this road<\/strong>\./)
  const server = await createServer({ root, server: { port: 0, hmr: false }, logLevel: 'silent' })
  try {
    await server.listen()
    const origin = new URL(server.resolvedUrls.local[0]).origin
    const editor = async page => {
      const response = await fetch(origin + '/__auxiliary/page', {
        method: 'POST',
        headers: { origin, 'Content-Type': 'application/json', 'x-auxiliary': 'editor' },
        body: JSON.stringify({ action: 'read', page }),
      })
      assert.equal(response.status, 200)
      return response.json()
    }
    const selection = await editor('/collections/coast')
    assert.deepEqual(JSON.parse(selection.values.storyIds), JSON.parse(coast).storyIds)
    const published = (await editor('/')).picks.Journal.map(item => item.id)
    assert.equal(published.includes('The causeway'), false)
    assert.deepEqual(selection.picks.Coast.map(item => item.id), published)
    assert.equal((await editor(':stories:The causeway')).values.title, 'PRIVATE_HEADLINE')
    const { default: pages } = await server.ssrLoadModule('virtual:aux/pages')
    assert.deepEqual(pages['/collections/coast'].storyIds, ['North Head', 'Stone pier'])
    assert.ok(!pages['/journal'].storyIds.includes('The causeway'))
  } finally {
    await server.close()
  }

  await rename(file(path), file('content/stories/road.md'))
  await writeFile(file('content/stories/road.md'), original)
  npm('run', 'build')
  assert.match(await read('dist/site/about/index.html'), /href="\/journal\/road\/?"><strong>this road/)
  for (const page of ['journal', 'collections/coast'])
    assert.match(await read('dist/site/' + page + '/index.html'), /A road at low water/)
  assert.equal(await read('content/collections/coast.json'), coast)
  assert.equal(await read('content/journal.json'), journal)
  assert.equal(await read('content/about.md'), about)
})

test('declared picks in records and entries include public entries with and without pages', async t => {
  const { root, file, createServer } = await install(t)
  const write = (name, value) => writeFile(file(name), JSON.stringify(value))
  await mkdir(file('birds'))
  await mkdir(file('shelves'))
  for (const id of ['tern', 'owl', 'wren'])
    await write('birds/' + id + '.json', { id, title: id, published: id !== 'owl' })
  const items = ['owl', 'lost', 'tern', 'wren']
  const files = ['menu.json', 'shelves/one.json']
  for (const path of files) await write(path, { id: 'one', items, other: items })
  await write('auxiliary.refs.json', {
    targets: { birds: { directory: 'birds', extension: '.json', published: 'published' } },
    uses: [],
    lists: files.map(file => ({ file, field: 'items', kind: 'birds', role: 'selection' })),
  })
  await writeFile(file('vite.config.ts'), `
    import { auxiliary } from 'vite-plugin-auxiliary'
    const pick = { type: 'pick', from: 'all', many: true }
    const fields = { items: pick, other: pick }
    export default { plugins: [auxiliary({
      pages: {}, sources: { all: () => [] },
      records: { menu: { file: 'menu.json', label: 'Menu', fields } },
      collections: {
        birds: { directory: 'birds', extension: '.json', fields: ['title'], routeFields: ['published'],
          route: ({ id, data }) => !data.published ? null : id === 'wren' ? 'list' : '/' + id },
        shelves: { directory: 'shelves', extension: '.json', fields, route: () => '/shelf' }
      }
    })] }`)
  const server = await createServer({ root, server: { middlewareMode: true, hmr: false }, logLevel: 'silent' })
  try {
    const load = async name => (await server.ssrLoadModule('virtual:aux/' + name)).default
    const entries = await load('entries')
    assert.deepEqual([...entries.birds], [['tern', { title: 'tern' }], ['wren', { title: 'wren' }]])
    assert.deepEqual([...(await load('links')).birds], [['tern', '/tern']])
    const pages = await load('pages')
    assert.deepEqual(Object.keys(pages).sort(), ['/shelf', '/tern'])
    for (const data of [(await load('records')).menu, pages['/shelf'], entries.shelves.get('one')]) {
      assert.deepEqual(data.items, ['tern', 'wren'])
      assert.deepEqual(data.other, items)
    }
  } finally {
    await server.close()
  }
})
