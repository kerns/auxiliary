import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { auxiliary } from '../packages/vite-plugin/dist/index.js'
import { flushLog } from '../packages/vite-plugin/dist/log.js'
import { inspectReferences, referenceImpact } from '../packages/vite-plugin/dist/references.js'

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'aux-link-fields-'))
  t.after(async () => {
    await flushLog()
    await rm(root, { recursive: true, force: true })
  })
  const write = (file, value) => writeFile(join(root, file), value)
  const declare = linkFields => write('auxiliary.refs.json', JSON.stringify({
    targets: { birds: { directory: 'birds', extension: '.md', published: 'visible' } },
    uses: [],
    linkFields,
  }))
  await mkdir(join(root, 'birds'))
  await write('birds/tit.md', '---\nid: tit\nvisible: true\n---\n')
  await write('home.json', '{"visit":"/_ref/birds/tit#song"}')
  return { root, write, declare }
}

const home = { file: 'home.json', field: 'visit' }
const links = { kind: 'birds', field: 'links', many: true }

test('link fields report private sources and row positions without counting literals or label text', async t => {
  const { root, write, declare } = await fixture(t)
  await declare([home, links])
  const file = 'birds/owl.md'
  const source = `---
id: owl
visible: false
links:
  - href: /_ref/birds/tit#song
    label: Song
  - href: /birds/tit
    label: /_ref/birds/tit
  - href: /_ref/birds/tit
    custom: kept
---
`
  await write(file, source)
  const impact = () => referenceImpact(root, 'birds', 'tit')
  const result = await impact()
  assert.equal(result.complete, true)
  assert.deepEqual(result.mentions, [
    { file: 'home.json', field: 'visit', role: 'link', hidden: false, excluded: false },
    ...[0, 2].map(index => ({ file, index, field: 'links', role: 'link', hidden: false, excluded: true })),
  ])
  await write('home.json', '{"visit":""}')
  const changed = await impact()
  assert.equal(changed.complete, true)
  assert.notEqual(changed.impactRevision, result.impactRevision)
  assert.deepEqual(changed.mentions, result.mentions.slice(1))
  await write(file, source.replace('tit#song', '%ZZ'))
  assert.deepEqual((await impact()).incomplete, [file + ' → links'])
})

test('registration checks link declarations against the public field descriptions, including read-only fields', async t => {
  const { root, declare } = await fixture(t)
  const configure = () => auxiliary({
    pages: { '/': { file: 'home.json', fields: { visit: { type: 'link', edit: false } } } },
    collections: {
      birds: {
        directory: 'birds', extension: '.md', route: () => '/tit',
        fields: { links: { type: 'link', many: true } },
      },
    },
    inlineLinks: { birds: true },
  }).configResolved({ root, command: 'build', publicDir: '' })
  await declare([home, links])
  await configure()
  await declare([links])
  await assert.rejects(configure(), /linkFields.*home.json/)
  await declare([home, { ...links, many: false }])
  await assert.rejects(configure(), /linkFields.*birds/)
  await declare([home, links, { kind: 'birds', field: 'retired' }])
  await assert.rejects(configure(), /linkFields.*birds/)
  for (const bad of [home, { ...links, kind: 'other' }, { ...links, field: 'body' },
    { file: 'birds/tit.md', field: 'links' }, { file: '../other.json', field: 'url' }]) {
    await declare([home, links, bad])
    await assert.rejects(inspectReferences(root), /auxiliary.refs.json/)
  }
})

test('media destinations track the specific card and only opted-in collections expose links', async t => {
  const { root, write, declare } = await fixture(t)
  await declare([])
  const catalog = collections => write('auxiliary.images.json', JSON.stringify({
    collections, assets: [], placements: {}, sources: [{ id: 'sun', kind: 'Video', label: 'Sunrise' }],
  }))
  const destination = '/_ref/birds/tit#song'
  const cards = [{ key: 'a', ref: 'sun' }, { key: 'b', ref: 'sun', destination }]
  await write('home.json', JSON.stringify({ cards }))
  await catalog({ 'home.json': { field: 'cards', destinations: true } })
  const { pageStore } = await import('../packages/vite-plugin/dist/page.js')
  const store = pageStore(root, join(root, 'home.json'), ['cards'])
  const links = { '/_ref/birds/tit': { label: 'Tit', href: '/birds/new-slug' } }
  assert.equal((await store.project(false, links)).data.cards[1].destination, '/birds/new-slug#song')
  assert.equal((await store.project(false, {})).data.cards[1].destination, undefined)
  const impact = await referenceImpact(root, 'birds', 'tit')
  assert.deepEqual(impact.mentions, [
    { file: 'home.json', field: 'cards', index: 1, role: 'link', hidden: false, excluded: false },
  ])
  await assert.rejects(store.preview({ cards: JSON.stringify([{ ...cards[0], destination: 'javascript:bad' }]) }))
  await catalog({ 'home.json': 'cards' })
  assert.equal((await store.project(false, links)).data.cards[1].destination, undefined)
  await assert.rejects(store.check(), /Enable destinations/)
})
