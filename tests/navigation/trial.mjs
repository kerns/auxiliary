import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { project, site } from './site.mjs'
import { patchRows } from './rows.mjs'

const stories = [
  { id: 'North Head', slug: 'north-head', published: true },
  { id: 'Evening ferry', slug: 'last-boat', published: true },
  { id: 'The inlet', slug: 'shelter', published: false },
]
const catalog = JSON.stringify({ stories })
const lead = '{"id":"lead","page":"North Head", "label" : "Cliffs","local":{"label":"Cliffs", "n":9007199254740993}}'
const more = String.raw`{ "id": "more", "label": "Read \u006fn", "page":"North Head" }`
const url = 'https://Sea.example:443/a%2Fb?lang=da&mode=light#Tides'
const tides = JSON.stringify({ id: 'tides', label: 'Tides', url })
const menu = (a, b, c) => '{ "private":"🌊", "menu":[\r\n  ' + a + ' ,\t' + b + ',\r\n ' + c + '\r\n]}\r\n'
const source = menu(lead, more, tides)
const reorder = { order: ['more', 'tides', 'lead'] }
const relabel = { rename: { id: 'lead', label: 'The "Head"' } }

test('Two placements follow one page. Only the selected label and row positions change', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'soundings-menu-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const file = join(root, 'menu.json')
  const pages = join(root, 'stories.json')
  await writeFile(file, source)
  await writeFile(pages, catalog)
  const { open, save } = site(root)
  const before = await open()
  const moved = await save(reorder, before.revision)
  assert.equal(moved.menu, menu(more, tides, lead))
  await assert.rejects(save(relabel, before.revision), /Stale/)
  const after = await save(relabel, moved.revision)
  const renamed = lead.replace('"Cliffs"', JSON.stringify(relabel.rename.label))
  assert.deepEqual(await readFile(file), Buffer.from(menu(more, tides, renamed)))
  assert.equal(await readFile(pages, 'utf8'), catalog)
  assert.deepEqual(after.visitor.links, [
    { label: 'Read on', href: '/journal/north-head' },
    { label: 'Tides', href: url },
    { label: 'The "Head"', href: '/journal/north-head' },
  ])
  assert.deepEqual(after.visitor.paths, before.visitor.paths)
  assert.deepEqual(after.visitor.paths, ['/journal/north-head', '/journal/last-boat'])
  assert.equal(after.visitor.sitemap, before.visitor.sitemap)
  assert.match(after.visitor.sitemap, /last-boat/)
  assert.doesNotMatch(after.visitor.sitemap, /shelter|Sea\.example|private/)
  const relocated = catalog.replace('north-head', 'promontory')
  await writeFile(pages, relocated)
  await assert.rejects(save({ order: ['lead', 'more', 'tides'] }, after.revision), /Stale/)
  const reopened = await open()
  assert.equal(reopened.visitor.links[0].href, '/journal/promontory')
  assert.equal(reopened.visitor.links[2].href, '/journal/promontory')
  await writeFile(pages, relocated.replace('true', 'false'))
  await assert.rejects(save(relabel, reopened.revision), /Stale/)
  await assert.rejects(open(), /Unpublished/)
  assert.equal(await readFile(file, 'utf8'), after.menu)

  // A stale request must also preserve unrelated edits to the menu on disk.
  await writeFile(pages, catalog)
  const outside = after.menu.replace('🌊', '✏️')
  await writeFile(file, outside)
  await assert.rejects(save({ order: ['lead', 'more', 'tides'] }, after.revision), /Stale/)
  assert.equal(await readFile(file, 'utf8'), outside)
})

test('Ambiguous sources and invalid permutations fail before replacement', () => {
  for (const order of [
    ['lead', 'more'],
    ['lead', 'lead', 'more'],
    ['lead', 'more', 'other'],
    ['lead', 'more', 'tides', 'other'],
  ])
    assert.throws(() => patchRows(source, 'menu', { order }), /permutation/)
  assert.throws(() => patchRows(source, 'menu', { rename: { id: 'North Head', label: 'New' } }), /by ID/)
  assert.equal(patchRows(source, 'menu', { rename: { id: 'more', label: 'Read on' } }), source)
  assert.throws(() => project(menu(lead, lead, tides), catalog), /Duplicate id in menu/)
  assert.throws(() => project(source.replace('"lead"', '""'), catalog), /Missing id/)
  assert.throws(() => project(source.replace('"n":', '"n":2,"\\u006e":'), catalog), /Duplicate JSON key/)
  assert.throws(() => project(source.replace('"page":', '"page":"Evening ferry","page":'), catalog), /Duplicate JSON key/)
  assert.throws(() => project(source.replace('🌊"', '🌊"/* comment */'), catalog), SyntaxError)
  assert.throws(() => project(source, catalog.replace('Evening ferry', 'North Head')), /Duplicate id in stories/)
  assert.throws(() => project(source, catalog.replace('last-boat', 'north-head')), /Duplicate story route/)
})

test('Visitor links require one published page or one literal HTTP(S) URL', () => {
  const links = (target) =>
    project(JSON.stringify({ menu: [{ id: 'one', label: 'North Head', ...target }] }), catalog).links
  for (const page of ['Cliffs', '__proto__', null, ['North Head']])
    assert.throws(() => links({ page }), /Missing page/)
  assert.throws(() => links({ page: 'The inlet' }), /Unpublished page/)
  for (const target of [{}, { page: 'North Head', url }]) assert.throws(() => links(target), /one target/)
  for (const url of [
    'javascript:alert(1)', 'data:text/html,x', '//sea.example', 'https:///evil',
    'https://x\ny', 'http://user:pass@x', 'https://', null,
  ])
    assert.throws(() => links({ url }), /Invalid external URL/)
  assert.equal(links({ url: 'http://sea.example' })[0].href, 'http://sea.example')
})
