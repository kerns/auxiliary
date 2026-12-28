import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import { openFile } from '../packages/vite-plugin/dist/files.js'
import { checkTrash, imageRules, originals, parseCatalog, verifyImages } from '../packages/vite-plugin/dist/images.js'
import { flushLog } from '../packages/vite-plugin/dist/log.js'
import { openCatalog } from '../packages/vite-plugin/dist/media.js'

test('optional covers stay separate from article media, including without Vite field rules', async t => {
  const root = await mkdtemp(join(tmpdir(), 'aux-cover-'))
  t.after(async () => {
    await flushLog()
    await rm(root, { recursive: true, force: true })
  })
  const optional = { field: 'cover', optional: true }
  const manifest = {
    assets: [{ id: 'one', key: 'one', width: 10, height: 20, src: '/one.svg' }],
    defaults: 'images.json',
    placements: { 'articles/**/*.md': optional, 'page.json': optional },
    collections: { 'articles/**/*.md': 'body' },
  }
  const write = (file, data) => writeFile(join(root, file), data)
  await mkdir(join(root, 'public'))
  await mkdir(join(root, 'articles'))
  await write('public/one.svg', '<svg/>')
  await write('images.json', '{"oneCrop":"","oneFocus":"","oneBase":""}')
  await write('auxiliary.images.json', JSON.stringify(manifest))
  const files = {
    'articles/post.md': '---\r\n# Keep this\r\ntitle: Test\r\n---\r\n## Copy\r\n',
    'page.json': '{\r\n  "title": "Test", "other": 9007199254740993123\r\n}',
  }
  for (const [file, text] of Object.entries(files)) await write(file, text)
  const rules = await imageRules(root)
  const [image] = await originals(root, rules)
  const trash = () => checkTrash(root, rules, '', '{"folders":{},"filed":{},"trash":{"one":"one"}}')
  const uses = async () => {
    const report = await openCatalog(root).inspect('one')
    assert.ok(report.complete)
    return report.uses
  }
  await verifyImages(root)
  await trash()
  const clear = { cover: '', coverBase: '', coverCrop: '', coverFocus: '' }
  for (const [file, text] of Object.entries(files)) {
    const store = openFile(root, { file, fields: Object.keys(clear) })
    assert.deepEqual((await store.read()).data, clear)
    const set = async changes => store.save(changes, { revision: (await store.read()).revision })
    await assert.rejects(set({ cover: 'unknown' }), /Unknown image/)
    await assert.rejects(set({ coverFocus: '0 0' }), /Clear framing/)
    await set({ cover: 'one' })
    await set({ coverCrop: '0 0 1 0.5', coverBase: image.revision })
    await verifyImages(root)
    await assert.rejects(set({ cover: '' }), /Clear framing/)
    assert.deepEqual(await uses(), [{ file, key: 'cover' }])
    await assert.rejects(trash(), /in use/)
    await set(clear)
    assert.deepEqual(await uses(), [])
    assert.equal(await readFile(join(root, file), 'utf8'), text)
  }
  const cli = resolve('packages/vite-plugin/cli.mjs')
  const preview = JSON.parse(execFileSync(process.execPath, [cli, 'set', 'articles/post.md', 'cover', 'one',
    '--actor', 'agent', '--dry-run', '--json'], { cwd: root }))
  assert.ok(preview.nextRevision && preview.revision !== preview.nextRevision)
  for (const value of [{ ...optional, extra: true }, { field: 'body', optional: true }, { ...optional, optional: 'yes' }]) {
    const placements = { 'articles/**/*.md': value }
    assert.throws(() => parseCatalog(Buffer.from(JSON.stringify({ ...manifest, placements }))))
  }
  await write('auxiliary.images.json', JSON.stringify({ ...manifest, placements: { 'page.json': 'cover' } }))
  await write('page.json', JSON.stringify(clear))
  await assert.rejects(verifyImages(root), /Unknown image/)
})
