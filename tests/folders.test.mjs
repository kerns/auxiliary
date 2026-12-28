import { readFolders, writeFolders, home } from '../packages/vite-plugin/dist/folders.js'
// Stable media IDs are shared across kinds. Order stays with the site and its collections.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { flushLog } from '../packages/vite-plugin/dist/log.js'
import { openFile } from '../packages/vite-plugin/dist/files.js'
import { pageStore } from '../packages/vite-plugin/dist/page.js'

const ids = Array.from({ length: 500 }, (_, i) => ['photo', 'svg', 'video', 'live'][i % 4] + '-' + i)

function fixture() {
  const folders = Array.from({ length: 30 }, (_, i) => ['f' + i, 'Set ' + i])
  const filed = ids.slice(100).map((id, i) => [id, 'f' + (i % 29)])
  return { folders: Object.fromEntries(folders), filed: Object.fromEntries(filed) }
}

test('flat folders keep empty, loose and mixed media separate at 500 items', () => {
  const raw = JSON.stringify(fixture())
  const next = readFolders(raw)
  assert.equal(ids.filter((id) => !home(next, id)).length, 100)
  assert.equal(next.folders.size, 30)
  assert.equal([...next.filed.values()].includes('f29'), false)
  next.folders.set('f1', 'Coast')
  assert.equal(writeFolders(raw, next), raw.replace('"Set 1"', '"Coast"'))
  for (const id of ids.slice(0, 4)) next.filed.set(id, 'f29')
  const result = readFolders(writeFolders(raw, next))
  assert.equal(result.filed.size, 404)
  for (const id of ids.slice(0, 4)) assert.equal(home(result, id), 'Set 29')
})

test('apply a reviewed move over a rename and unrelated move without rewriting surviving bytes', () => {
  const base =
    '{\r\n  "folders":{"a":"Alpha", "b":"Beta"},\r\n  "filed":{"picture":"a", "live":"a"}, "private":9007199254740993123\r\n}'
  const next = readFolders(base)
  next.filed.set('picture', 'b')
  const current = base.replace('Beta', 'Ocean').replace('"live":"a"', '"live":"b"')
  assert.equal(writeFolders(base, next, current), current.replace('"picture":"a"', '"picture":"b"'))
  assert.throws(() => writeFolders(base, next, base.replace('"picture":"a", ', '')), /Conflicting/)
  assert.throws(() => writeFolders(base, next, base.replace(', "b":"Beta"', '')), /Unknown folder/)
  const remove = readFolders(base)
  remove.folders.delete('b')
  assert.throws(() => writeFolders(base, remove, base.replace('"live":"a"', '"live":"b"')), /Unknown folder/)
  const saved = writeFolders('', readFolders('{"folders":{"a":"Alpha"},"filed":{}}'))
  assert.equal(writeFolders(saved, readFolders('')), '')
  const cleared = writeFolders(base, readFolders(''))
  assert.ok(cleared.includes('"private":9007199254740993123'))
})

test('Trash round trips independently of folder names, removal and private metadata', () => {
  const first = readFolders('')
  first.trash.set('a', 'photo-a')
  const one = writeFolders('', first)
  assert.equal(readFolders(one).trash.get('a'), 'photo-a')
  assert.equal(writeFolders(one, readFolders('')), '')
  const base = '{"folders":{"f":"North"},"filed":{"a":"f"},"custom":9007199254740993123}'
  const index = readFolders(base)
  index.trash.set('a', 'photo-a')
  const moved = writeFolders(base, index, base.replace('North', 'South'))
  assert.ok(moved.includes('9007199254740993123'))
  assert.equal(home(readFolders(moved), 'a'), 'South')
  const next = readFolders(moved)
  next.folders.clear()
  next.filed.clear()
  const without = writeFolders(moved, next)
  assert.equal(readFolders(without).trash.get('a'), 'photo-a')
  assert.equal(home(readFolders(without), 'a'), undefined)
  assert.throws(() => writeFolders(base, index, moved.replace('photo-a', 'another')), /Conflicting/)
})

test('a new saved use between review and commit blocks Trash without editing the library', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'aux-trash-'))
  t.after(async () => {
    await flushLog()
    await rm(dir, { recursive: true, force: true })
  })
  const defaults = 'images.json'
  const path = join(dir, defaults)
  const story = join(dir, 'story.json')
  await mkdir(join(dir, 'public'))
  await writeFile(join(dir, 'public/a.svg'), '<svg/>')
  await writeFile(
    join(dir, 'auxiliary.images.json'),
    JSON.stringify({
      defaults,
      assets: [{ id: 'A', key: 'a', src: '/a.svg', width: 1, height: 1, optionalDefaults: true }],
      placements: { 'story.json': 'cover' },
      collections: { 'story.json': 'gallery' },
      sources: [
        { id: 'intro', kind: 'Video', label: 'Intro' },
        { id: 'map', kind: 'Live', label: 'Map' },
      ],
    }),
  )
  const original = '{"credit":"kept"}'
  await writeFile(path, original)
  await writeFile(story, '{"cover":"","gallery":[]}')
  const store = pageStore(dir, path, ['mediaFolders'])
  const { revision } = await store.read()
  const change = { mediaFolders: '{"folders":{},"filed":{},"trash":{"A":"a"}}' }
  const video = { mediaFolders: '{"folders":{},"filed":{},"trash":{"intro":"Video:intro"}}' }
  await store.preview(video, revision)
  for (const trash of [{ intro: 'Audio:intro' }, { map: 'Live:map' }]) {
    await assert.rejects(
      store.preview({ mediaFolders: JSON.stringify({ folders: {}, filed: {}, trash }) }, revision),
      /Check the items/,
    )
  }
  await assert.rejects(
    store.save(video, revision, () =>
      writeFile(story, '{"cover":"","gallery":[{"key":"clip","ref":"intro"}]}'),
    ),
    /in use/,
  )
  await store.preview(change, revision)
  await assert.rejects(
    store.save(change, revision, () => writeFile(story, '{"cover":"A","gallery":[]}')),
    /in use/,
  )
  await assert.rejects(store.preview(change, revision), /in use/)
  await writeFile(story, 'broken')
  await assert.rejects(store.preview(change, revision))
  assert.equal(await readFile(path, 'utf8'), original)
})

test('reject invalid folder edits, retain assignments to retired media for review', () => {
  const raw = '{"folders":{"a":"Alpha"},"filed":{"retired":"a"}}'
  for (const invalid of [
    '{"folders":{}, "filed":{"x":"b"}}',
    raw.replace('Alpha', ' '),
    raw.replace('"Alpha"', '"Alpha","b":"ALPHA"'),
    raw.replace('"Alpha"', '"Alpha","a":"New"'),
    raw.replace('"a"}}', '"a","retired":"a"}}'),
    raw.replace('retired', '__proto__'),
    raw.replace('Alpha', 'Alpha\n'),
    raw.replace('Alpha', 'Alpha  beta'),
    raw.replace(':{', ':{/*ignored*/'),
    raw.replace('}}', '},}'),
  ])
    assert.throws(() => readFolders(invalid))
  const next = readFolders(raw)
  next.folders.set('b', 'Beta')
  assert.equal(home(readFolders(writeFolders(raw, next)), 'retired'), 'Alpha')
})

test('existing file API preserves an unknown index, refuses duplicate keys and stale writes', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'aux-folder-trial-'))
  t.after(async () => {
    await flushLog()
    await rm(dir, { recursive: true, force: true })
  })
  const file = 'private.json'
  const path = join(dir, file)
  const index = JSON.stringify(fixture())
  const original = '{"credit":"before","unknown":9007199254740993123,"organization":' + index + '}'
  await writeFile(path, original)
  const store = openFile(dir, { file, fields: ['credit'] })
  const { revision } = await store.read()
  await store.save({ credit: 'after' }, { revision })
  await assert.rejects(store.save({ credit: 'stale' }, { revision }), { name: 'Conflict' })
  assert.equal(await readFile(path, 'utf8'), original.replace('before', 'after'))
  for (const key of ['folders', 'filed']) {
    const duplicate = original.replace('"' + key + '":{', '"' + key + '":{"dupe":1,"dupe":2,')
    await writeFile(path, duplicate)
    await assert.rejects(store.read(), /Duplicate JSON key/)
    assert.equal(await readFile(path, 'utf8'), duplicate)
  }
})
