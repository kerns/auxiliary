import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, readFile, writeFile, mkdir, link, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { openCatalog } from '../../packages/vite-plugin/dist/media.js'
import { flushLog, recent } from '../../packages/vite-plugin/dist/log.js'

test('register one live source without rewriting neighbors or replaying a stale proposal', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'aux-register-'))
  t.after(async () => {
    await flushLog()
    await rm(root, { recursive: true, force: true })
  })
  const file = join(root, 'auxiliary.images.json')
  const catalog = openCatalog(root)
  await mkdir(join(root, 'public'))
  await writeFile(join(root, 'public/waves.svg'), '<svg/>')
  const input = { id: 'waves', label: 'Sea state', thumbnail: '/waves.svg', kind: 'Live' }
  const read = () => readFile(file, 'utf8')
  const put = (text) => writeFile(file, text)
  const before =
    '\ufeff{\r\n  "defaults":"defaults.json", "placements":{}, "future":9007199254740993123,\r\n  "assets":[{"key":"coast","id":"coast","src":"/sea.png","width":6,"height":3}]'
  const first = '{"id":"test","label":"A","kind":"Video"}'
  const tail = '\r\n}\r\n'
  const added = JSON.stringify(input)
  // A catalog with pictures allows extra keys. Never silently lose its other media on upgrade.
  for (const extra of ['', ', "sources":[]']) {
    const old = before + ', "pieces":[' + first + ']' + extra + tail
    await put(old)
    await assert.rejects(catalog.list(), /Rename "pieces" to "sources"/)
    await assert.rejects(catalog.preview(input), /Rename "pieces" to "sources"/)
    assert.equal(await read(), old)
  }
  await put(before + tail)
  const approval = await catalog.preview(input)
  for (const kind of [undefined, 'Image', 'SVG', 'Video', 'Audio']) {
    await assert.rejects(catalog.preview({ ...input, kind }), /kind Live/)
    await assert.rejects(catalog.register({ ...input, kind }, approval), /kind Live/)
  }
  assert.equal(await read(), before + tail)
  await assert.rejects(catalog.preview({ ...input, module: 'unknown.js' }), /Unsupported/)
  await assert.rejects(catalog.preview({ ...input, thumbnail: '/missing.svg' }), /thumbnail/)
  for (const [prior, after] of [
    ['', ',\r\n  "sources": [' + added + ']'],
    [', "sources":[  ]', ', "sources":[' + added + '  ]'],
    [
      ', "sources":[\r\n    ' + first + '\r\n  ]',
      ', "sources":[\r\n    ' + first + ',\r\n    ' + added + '\r\n  ]',
    ],
  ]) {
    const original = before + prior + tail
    await put(original)
    const preview = await catalog.preview(input)
    assert.equal(await read(), original)
    await assert.rejects(catalog.register({ ...input, label: 'Changed' }, preview), { name: 'Conflict' })
    assert.equal(await read(), original)
    const result = await catalog.register(input, preview)
    assert.deepEqual(result.component, input)
    assert.equal(result.revision, preview.nextRevision)
    assert.equal(await read(), before + after + tail)
    await assert.rejects(catalog.register(input, preview), { name: 'Conflict' })
    await assert.rejects(catalog.preview(input), /Duplicate/)
    await assert.rejects(catalog.preview({ ...input, id: 'coast' }), /Duplicate/)
  }
  for (const thumbnail of ['https://outside.test/asset.svg', '/../test.svg', '//outside.test/a.svg'])
    await assert.rejects(catalog.preview({ ...input, id: 'extra', thumbnail }), /thumbnail/)
  await put(before + ', "sources":[' + first.replace('Video', 'React') + ']' + tail)
  await assert.rejects(catalog.list(), /Use Live/)
  await put(before + ', "sources":[' + first.replace('Video', 'Canvas') + ']' + tail)
  await assert.rejects(catalog.check(), /Use Live/)
  await put(before + ', "sources":[],"sources":[]' + tail)
  await assert.rejects(catalog.preview(input), /Duplicate JSON/)
  await put(before + tail)
  const other = { id: 'another', label: 'Independent', kind: 'Live' }
  const [a, b] = await Promise.all([catalog.preview(input), catalog.preview(other)])
  const alias = join(root, 'alias.json')
  await link(file, alias)
  await assert.rejects(catalog.register(input, a), /unlinked/)
  await unlink(alias)
  const runs = await Promise.allSettled([catalog.register(input, a), catalog.register(other, b)])
  assert.equal(runs.filter((r) => r.status === 'fulfilled').length, 1)
  assert.equal(runs.find((r) => r.status === 'rejected').reason.name, 'Conflict')
  assert.equal((await catalog.list()).items.length, 2)
  const events = await recent(root)
  assert.ok(events.some((e) => e.action === 'media.register' && e.result === 'conflict'))
  assert.ok(!JSON.stringify(events).includes(input.label))
})
