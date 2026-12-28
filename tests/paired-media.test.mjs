import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { checkImages, checkTrash, imageRules, originals, parseCatalog } from '../packages/vite-plugin/dist/images.js'
import { openCatalog } from '../packages/vite-plugin/dist/media.js'
import { mediaForTheme } from '../packages/vite-plugin/dist/theme.js'
import { flushLog } from '../packages/vite-plugin/dist/log.js'

test('pairing or detaching a rendition keeps existing crops, references and file bytes', async t => {
  const root = await mkdtemp(join(tmpdir(), 'aux-pair-'))
  t.after(async () => {
    await flushLog()
    await rm(root, { recursive: true, force: true })
  })
  const put = (name, data) => writeFile(join(root, name), data)
  const asset = { id: 'shore', key: 'shore', width: 100, height: 50, src: '/shore.svg' }
  const alternate = { theme: 'dark', src: '/night.svg', width: 100, height: 50 }
  const catalog = openCatalog(root)
  const manifest = { assets: [asset], defaults: 'images.json', placements: { 'page.json': 'cover' } }
  const save = () => put('auxiliary.images.json', JSON.stringify(manifest))
  await mkdir(join(root, 'public'))
  await put('public/shore.svg', '<svg/>')
  await put('images.json', '{"shoreCrop":"","shoreFocus":"","shoreBase":""}')
  await save()
  const [before] = await originals(root, await imageRules(root))
  const page = { cover: 'shore', coverCrop: '0.1 0 0.9 1', coverFocus: '', coverBase: before.revision }
  const bytes = JSON.stringify(page, null, 2) + '\r\n'
  await put('page.json', bytes)
  const initial = await catalog.check()
  const uses = (await catalog.inspect('shore')).uses
  assert.deepEqual(uses, [{ file: 'page.json', key: 'cover' }])
  asset.alternate = alternate
  await save()
  await assert.rejects(catalog.check())
  await put('public/night.svg', '<svg id="night"/>')
  const paired = await catalog.check()
  const cache = new Map()
  const rules = await imageRules(root)
  const read = async () => (await originals(root, rules, cache))[0]
  const guard = () => checkImages(root, 'page.json', key => ({ value: page[key] }))
  await assert.rejects(checkTrash(root, rules, '', '{"folders":{},"filed":{},"trash":{"shore":"shore"}}'), /in use/)
  const first = await read()
  const stamp = await guard()
  assert.equal(first.revision, before.revision)
  assert.equal(mediaForTheme(first, 'light'), first)
  assert.equal(mediaForTheme(first, 'dark').src, '/night.svg')
  assert.deepEqual((await catalog.list()).items, [{ id: 'shore', src: '/shore.svg', kind: 'SVG', alternate }])
  assert.deepEqual((await catalog.inspect('shore')).uses, uses)
  await put('public/night.svg', '<svg id="other"/>')
  assert.notEqual((await read()).alternate.revision, first.alternate.revision)
  assert.notEqual(await guard(), stamp)
  assert.notEqual((await catalog.check()).snapshot, paired.snapshot)
  assert.equal((await read()).revision, before.revision)
  delete asset.alternate
  await save()
  assert.deepEqual(await catalog.check(), initial)
  assert.equal(await readFile(join(root, 'page.json'), 'utf8'), bytes)
  assert.equal(await readFile(join(root, 'public/night.svg'), 'utf8'), '<svg id="other"/>')
})

test('renditions have one theme, a distinct local path and compatible framing', () => {
  const asset = { id: 'a', key: 'a', src: '/a.png', width: 20, height: 10 }
  const alt = { theme: 'light', src: '/b.png', width: 20, height: 10 }
  const parse = (alternate, sources = []) => parseCatalog(Buffer.from(JSON.stringify({
    defaults: 'images.json', placements: {}, assets: [{ ...asset, alternate }], sources,
  })))
  for (const change of [{ width: 10 }, { src: '/a.png' }, { src: '/b.svg' }, { height: null },
    { theme: 'auto' }, { src: '/../b.png' }, { thumbnail: 'https://site.test/a.png' }, { revision: 'forged' }])
    assert.throws(() => parse({ ...alt, ...change }), /same kind and dimensions/)
  for (const kind of ['Live', 'Video', 'Audio']) {
    const source = { kind, id: 'b', label: 'Player', thumbnail: '/b.png',
      alternate: { theme: 'light', thumbnail: '/poster.jpg' } }
    assert.equal(mediaForTheme(parse(alt, [source]).sources[0], 'light').thumbnail, '/poster.jpg')
    assert.throws(() => parse(alt, [{ ...source, alternate: alt }]), /thumbnails/)
    assert.throws(() => parse(alt, [{ ...source, thumbnail: undefined }]), /thumbnails/)
  }
})

test('alternate approval pins the target, catalog and public files while preserving unrelated bytes', async t => {
  const root = await mkdtemp(join(tmpdir(), 'aux-alternate-'))
  t.after(async () => {
    await flushLog()
    await rm(root, { recursive: true, force: true })
  })
  const file = join(root, 'auxiliary.images.json')
  const read = () => readFile(file, 'utf8')
  const put = (name, value) => writeFile(join(root, 'public', name), value)
  await mkdir(join(root, 'public'))
  for (const name of ['a.png', 'a-thumb.png', 'b.png', 'b-thumb.png', 'c.png', 'poster.jpg'])
    await put(name, 'before')
  const asset = { id: 'a', key: 'a', src: '/a.png', width: 20, height: 10, thumbnail: '/a-thumb.png' }
  const source = { kind: 'Video', id: 'v', label: 'Film', thumbnail: '/poster.jpg' }
  const raw = '\uFEFF{\r\n  "future":9007199254740993123,\r\n  "assets":[' + JSON.stringify(asset) +
    '],\r\n  "sources":[' + JSON.stringify(source) + '],\r\n  "placements":{}, "defaults":"images.json"\r\n}\r\n'
  await writeFile(file, raw)
  const { previewAlternate, setAlternate } = openCatalog(root)
  const dark = { theme: 'dark', src: '/b.png', width: 20, height: 10, thumbnail: '/b-thumb.png' }
  const light = { ...dark, theme: 'light', src: '/c.png' }
  for (const candidate of [undefined, { ...dark, width: 10 }, { ...dark, crop: '0 0 1 1' },
    { ...dark, src: '/../x.png' }, { ...dark, src: '/missing.png' }])
    await assert.rejects(previewAlternate('a', candidate))
  await assert.rejects(previewAlternate('v', dark))
  const attach = await previewAlternate('a', dark)
  assert.equal(attach.previous, null)
  assert.deepEqual(attach.alternate, dark)
  assert.equal(await read(), raw)
  await assert.rejects(setAlternate('a', light, attach), /Pairing changed/)
  await writeFile(file, raw + ' ')
  await assert.rejects(setAlternate('a', dark, attach), { name: 'Conflict' })
  assert.equal(await read(), raw + ' ')
  await writeFile(file, raw)
  for (const name of ['a.png', 'a-thumb.png', 'b.png', 'b-thumb.png']) {
    await put(name, 'edited')
    await assert.rejects(setAlternate('a', dark, attach), /Media changed/)
    assert.equal(await read(), raw)
    await put(name, 'before')
  }
  assert.deepEqual(await setAlternate('a', dark, attach), { revision: attach.nextRevision, changed: true })
  const paired = await read()
  assert.equal(paired, raw.replace('"thumbnail":"/a-thumb.png"', '"thumbnail":"/a-thumb.png","alternate": ' + JSON.stringify(dark)))
  const same = await previewAlternate('a', { src: dark.src, ...dark })
  assert.equal((await setAlternate('a', dark, same)).changed, false)
  assert.equal(await read(), paired)
  const swap = await previewAlternate('a', light)
  assert.deepEqual(swap.previous, dark)
  await put('b.png', 'edited')
  await assert.rejects(setAlternate('a', dark, same), /Media changed/)
  await assert.rejects(setAlternate('a', light, swap), /Media changed/)
  await put('b.png', 'before')
  await setAlternate('a', light, swap)
  await rm(join(root, 'public/c.png'))
  const detach = await previewAlternate('a', null)
  assert.deepEqual(detach.previous, light)
  await setAlternate('a', null, detach)
  assert.equal(await read(), raw)
  assert.equal(await readFile(join(root, 'public/b.png'), 'utf8'), 'before')
  const poster = { theme: 'light', thumbnail: '/b.png' }
  const proposal = await previewAlternate('v', poster)
  await setAlternate('v', poster, proposal)
  assert.deepEqual((await previewAlternate('v', null)).previous, poster)
  await setAlternate('v', null, await previewAlternate('v', null))
  assert.equal(await read(), raw)
  assert.equal(await readFile(join(root, 'public/b.png'), 'utf8'), 'before')
})
