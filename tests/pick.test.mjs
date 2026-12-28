import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, isDescribed, Refused } from '../packages/vite-plugin/dist/describe.js'
import { pageFields } from '../packages/vite-plugin/dist/fields.js'
import { openFile } from '../packages/vite-plugin/dist/files.js'
import { pageStore } from '../packages/vite-plugin/dist/page.js'
import { flushLog } from '../packages/vite-plugin/dist/log.js'
import { checkSources, isPicks, openPicks, readPicks, unpickable } from '../packages/vite-plugin/dist/picks.js'

const fields = {
  title: { type: 'text' },
  cover: { type: 'pick', from: 'pictures' },
  media: { type: 'pick', from: 'pictures', many: true },
}
const list = (rows) => JSON.stringify(rows)

test('a JSON pick moves IDs without rewriting adjacent data or accepting objects', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'aux-order-'))
  t.after(async () => {
    await flushLog(root)
    await rm(root, { recursive: true, force: true })
  })
  const path = join(root, 'gallery.json')
  const file = openFile(root, { file: 'gallery.json', fields: { media: fields.media } })
  const original = '{\r\n  "unknown": 9007199254740993123, "media": [ "a", "b" ]\r\n}\r\n'
  await writeFile(path, original)
  const { revision } = await file.read()
  await file.save({ media: list(['b', 'a']) }, { revision })
  assert.equal(await readFile(path, 'utf8'), original.replace('[ "a", "b" ]', '["b","a"]'))
  const other = '{"media":[{"id":"a","note":"keep"}]}'
  await writeFile(path, other)
  const fresh = await file.read()
  assert.ok(fresh.locked.media)
  await assert.rejects(file.save({ media: list(['b']) }, fresh))
  assert.equal(await readFile(path, 'utf8'), other)
})

async function post(t, text) {
  const root = await mkdtemp(join(tmpdir(), 'aux-pick-'))
  t.after(async () => {
    await flushLog()
    await rm(root, { recursive: true, force: true })
  })
  await writeFile(join(root, 'post.mdx'), text)
  const file = openFile(root, { file: 'post.mdx', fields })
  const { keys, rules } = pageFields({ fields })
  return {
    ...file,
    // What a build would publish.
    project: async () => (await pageStore(root, join(root, 'post.mdx'), keys, rules).project(false)).data,
    text: () => readFile(join(root, 'post.mdx'), 'utf8'),
    async change(changes) {
      const { revision } = await file.read()
      return file.save(changes, { revision })
    },
  }
}

test('a pick is stored as what it is: one ID as text, several as a list', async (t) => {
  const { rules } = describe(fields)
  assert.deepEqual(rules.get('cover'), { kind: 'text', from: 'pictures' })
  assert.deepEqual(rules.get('media'), { kind: 'list', from: 'pictures' })
  assert.ok(isDescribed(rules.get('cover')) && isDescribed(rules.get('media')))
  // A source goes with a plain ID only.
  assert.ok(!isDescribed({ kind: 'text', from: 'pictures', long: true }))
  assert.ok(!isDescribed({ kind: 'list', from: 'pictures', of: { a: { kind: 'text' } } }))
  assert.ok(!isDescribed({ kind: 'choice', options: ['a'], from: 'pictures' }))
  for (const bad of [
    { type: 'pick' },
    { type: 'pick', from: '' },
    { type: 'pick', from: 'a\nb' },
    { type: 'pick', from: 'pictures', many: 'yes' },
    { type: 'pick', from: 'pictures', options: ['a'] },
  ])
    assert.throws(() => describe({ cover: bad }), /Field "cover": name the source it picks from/)

  const before = '---\n# keep\ntitle: A post\nmedia: 24067a04-3ced-4ded-9751-0062846092da\n---\nBody\n'
  const file = await post(t, before)
  const { data, locked } = await file.read()
  assert.deepEqual(locked, {})
  // One plain ID reads as a list of one, and nothing changes until the pick does.
  assert.equal(data.media, list(['24067a04-3ced-4ded-9751-0062846092da']))
  assert.equal(data.cover, '')
  // A page gets the IDs: a list for several, text for one.
  assert.deepEqual(await file.project(), { title: 'A post', cover: '', media: ['24067a04-3ced-4ded-9751-0062846092da'] })
  await file.change({ title: 'A post', media: data.media })
  assert.equal(await file.text(), before)

  await file.change({ media: list(['24067a04-3ced-4ded-9751-0062846092da', '36ce1ce8-54fe-40f7-bf41-c0f2724969c9']) })
  assert.equal(
    await file.text(),
    before.replace(
      'media: 24067a04-3ced-4ded-9751-0062846092da\n',
      'media:\n  - 24067a04-3ced-4ded-9751-0062846092da\n  - 36ce1ce8-54fe-40f7-bf41-c0f2724969c9\n',
    ),
  )
  // An ID that YAML would read as a number is written so it stays text. A new key goes where it is described.
  await file.change({ cover: '0123', media: list(['36ce1ce8-54fe-40f7-bf41-c0f2724969c9']) })
  assert.match(await file.text(), /\ntitle: A post\ncover: "0123"\nmedia:\n  - 36ce1ce8-54fe-40f7-bf41-c0f2724969c9\n---/)
  assert.equal((await file.read()).data.cover, '0123')
  // A quoted ID is replaced in its quotes.
  await file.change({ cover: 'harbor' })
  assert.match(await file.text(), /\ncover: "harbor"\n/)
  await file.change({ cover: '', media: '[]' })
  assert.equal(await file.text(), before.replace('media: 24067a04-3ced-4ded-9751-0062846092da\n', ''))
  // A plain ID is replaced by a plain one, unless YAML would then read it as something else.
  const plain = await post(t, '---\ncover: one\n---\n')
  await plain.change({ cover: 'harbor' })
  assert.equal(await plain.text(), '---\ncover: harbor\n---\n')
  await plain.change({ cover: 'no' })
  assert.equal(await plain.text(), '---\ncover: "no"\n---\n')
  for (const odd of ['a: b #c', ' spaced ', '- dash', '[x]', '12', 'null', '~']) {
    await plain.change({ cover: odd })
    assert.equal((await plain.read()).data.cover, odd, odd)
  }
  // So is any plain text: an edit changes the words, not how the file writes them.
  const worded = await post(t, '---\ntitle: Alchemy\n---\n')
  await worded.change({ title: 'Alchemy, again' })
  assert.equal(await worded.text(), '---\ntitle: Alchemy, again\n---\n')
  await worded.change({ title: 'Alchemy' })
  assert.equal(await worded.text(), '---\ntitle: Alchemy\n---\n')
  await worded.change({ title: 'Why: a note' })
  assert.equal((await worded.read()).data.title, 'Why: a note')
  assert.equal(await worded.text(), '---\ntitle: "Why: a note"\n---\n')
  // Text the file quoted stays quoted.
  const quoted = await post(t, '---\ntitle: "Alchemy"\n---\n')
  await quoted.change({ title: 'Gold' })
  assert.equal(await quoted.text(), '---\ntitle: "Gold"\n---\n')
  // Beside a comment too.
  const noted = await post(t, '---\ncover: one # the hero\n---\n')
  await noted.change({ cover: 'two' })
  assert.equal(await noted.text(), '---\ncover: two # the hero\n---\n')
  await noted.change({ cover: 'x #y' })
  assert.equal((await noted.read()).data.cover, 'x #y')
  assert.match(await noted.text(), / # the hero\n/)
  // An ID that plain text can't hold on one line is quoted, never refused.
  for (const odd of ['---', '...', '--- end', 'tail\u00a0', 'two\twords', '# hash', 'a: b']) {
    for (const start of ['---\ncover: one\n---\n', '---\ncover: one # the hero\n---\n']) {
      const fresh = await post(t, start)
      await fresh.change({ cover: odd })
      assert.equal((await fresh.read()).data.cover, odd, JSON.stringify(odd))
      assert.equal((await fresh.text()).includes(' # the hero\n'), start.includes('#'))
      assert.equal((await fresh.text()).split('\n').length, start.split('\n').length)
    }
  }
})

test('one ID a file holds in a form the editor will not rewrite is shown and left alone', async (t) => {
  for (const held of ['media: abc # the hero\n', 'media: &m abc\nother: *m\n', 'first: &m abc\nmedia: *m\n', 'media: ""\n']) {
    const file = await post(t, '---\ntitle: T\n' + held + '---\n')
    const { data, locked } = await file.read()
    assert.equal(data.media, held.includes('""') ? '[]' : list(['abc']), held)
    assert.ok(locked.media, held)
    await assert.rejects(file.change({ media: list(['abc', 'def']) }), Refused)
    // Another field still saves, and the pick's own lines stay. Nothing about it stops a build.
    await file.change({ title: 'T2' })
    assert.ok((await file.text()).includes(held))
    assert.deepEqual((await file.project()).media, held.includes('""') ? [] : ['abc'])
  }
  // Something that is neither an ID nor a list of them is a problem, as it is for any list.
  for (const held of ['media:\n  a: 1\n', 'media: 5\n', 'media: |\n  a\n  b\n']) {
    const file = await post(t, '---\ntitle: T\n' + held + '---\n')
    assert.ok((await file.read()).locked.media, held)
    await assert.rejects(file.project(), /Expected a list for "media"/, held)
  }
})

test('a lone ID of only spaces is left alone, like an empty one', async (t) => {
  for (const lone of ['""', '"   "']) {
    const file = await post(t, '---\nmedia: ' + lone + '\n---\n')
    const { data, locked } = await file.read()
    assert.equal(data.media, '[]')
    assert.ok(locked.media)
  }
})

test('a source is checked when it is read, and names itself when it is wrong', async () => {
  const rules = [...describe(fields).rules.values()]
  const pictures = [
    { id: 'a', label: 'A', image: '/a.webp', folder: 'Trips', kind: 'Image', width: 10 },
    { id: 'b', image: 'https://cdn.example/b.webp' },
    { id: 'c', poster: '/covers/c.svg', alternate: { theme: 'dark', thumbnail: '/dark.svg' }, editPage: '/c' },
    { id: 'd', editPage: '/d' },
  ]
  const { picks } = await readPicks({ pictures: async () => pictures }, rules)
  // Only what the editor shows travels: the site's own keys stay with the site.
  assert.deepEqual(picks, {
    pictures: [
      { id: 'a', label: 'A', image: '/a.webp', folder: 'Trips', kind: 'Image' },
      { id: 'b', image: 'https://cdn.example/b.webp' },
      { id: 'c', poster: '/covers/c.svg', alternate: { theme: 'dark', thumbnail: '/dark.svg' }, editPage: '/c' },
      { id: 'd', editPage: '/d' },
    ],
  })
  assert.ok(isPicks(picks))
  for (const bad of [
    'no',
    [{ id: 'a' }, { id: 'a' }],
    [{ id: '' }],
    [{ id: 'a\nb' }],
    [{ id: 'a', image: 'javascript:alert(1)' }],
    [{ id: 'a', image: 'data:image/svg+xml,<svg/>' }],
    [{ id: 'a', image: '//elsewhere.example/a.png' }],
    [{ id: 'a', poster: 'javascript:alert(1)' }],
    [{ id: 'a', alternate: { theme: 'dark', thumbnail: '/dark.svg' } }],
    ...[
      { theme: 'light' },
      { theme: 'auto', thumbnail: '/alt.svg' },
      { theme: 'dark', thumbnail: '/same.svg' },
      { theme: 'dark', thumbnail: 'javascript:alert(1)' },
      { theme: 'dark', thumbnail: '//elsewhere.example/a.png' },
      { theme: 'dark', thumbnail: '/alt.svg', private: true },
    ].map(alternate => [{ id: 'a', poster: '/same.svg', alternate }]),
    [{ id: 'a', poster: '//elsewhere.example/a.png' }],
    [{ id: 'a', kind: 'Script' }],
    [{ id: 'a', label: 5 }],
    ['a'],
    // An address nothing can parse, and a gap in the list.
    [{ id: 'a', image: 'http://[' }],
    [{ id: 'a', image: 'https://host:99999/a.png' }],
    [{ id: 'a' }, , { id: 'b' }],
  ])
    await assert.rejects(readPicks({ pictures: () => bad }, rules), /The source "pictures" needs a list of items/)
  await assert.rejects(
    readPicks({ pictures: () => { throw Error('secret path /Users/someone') } }, rules),
    (error) => error instanceof Refused && error.message === 'The source "pictures" could not be read',
  )
  await assert.rejects(readPicks({}, rules), /The source "pictures" is missing/)
  await assert.rejects(readPicks({ __proto__: { pictures: () => [] } }, rules), /The source "pictures" is missing/)

  // An editor that is opening gets what could be read, and the reason for what couldn't.
  const two = [...describe({ cover: { type: 'pick', from: 'pictures' }, sound: { type: 'pick', from: 'sounds' } }).rules.values()]
  assert.deepEqual(await openPicks({ pictures: () => [{ id: 'a' }], sounds: () => { throw Error('down') } }, two), {
    picks: { pictures: [{ id: 'a' }] },
    orders: {},
    broken: { sounds: 'The source "sounds" could not be read' },
  })

  assert.throws(() => checkSources(undefined, ['pictures']), /Add the source "pictures" to sources/)
  assert.throws(() => checkSources({ pictures: [] }, []), /Give each source a function/)
  assert.doesNotThrow(() => checkSources({ pictures: () => [] }, ['pictures']))
})

test('a site supplies the same members for every automatic order', async () => {
  const rules = [...describe(fields).rules.values()]
  const items = [{ id: 'a' }, { id: 'b' }]
  const read = ids => openPicks({ pictures: () => ({ items, orders: { Featured: ids } }) }, rules)
  const result = await read(['b', 'a'])
  assert.deepEqual(result.picks.pictures, items)
  assert.deepEqual(result.orders.pictures.Featured, ['b', 'a'])
  for (const ids of [['a'], ['a', 'a'], ['a', 'other']])
    assert.match((await read(ids)).broken.pictures, /every item ID exactly once/)
})

test('curation requires an ordered multi-pick', () => {
  const arrange = field => pageFields({ fields, editor: { fields: [field] } })
  const media = { key: 'media', orderBy: 'manual', curated: true }
  assert.equal(arrange(media).fields[0].curated, true)
  assert.throws(() => arrange({ key: 'media', curated: true }), /orderBy/)
  assert.throws(() => arrange({ ...media, curated: 'false' }), /boolean/)
  assert.throws(() => arrange({ ...media, key: 'cover' }), /multi-pick/)
  assert.throws(() => pageFields({ fields: ['media'], editor: { fields: [media] } }), /multi-pick/)
})

test('a pick only gains an ID its source has, and keeps one the file already holds', () => {
  const described = [...describe(fields).rules].map(([key, rule]) => ({ key, described: rule }))
  const picks = { pictures: [{ id: 'a' }, { id: 'b' }] }
  const current = { title: 'T', cover: 'gone', media: list(['old', 'a']) }
  const why = (changes) => unpickable(described, changes, current, picks)
  assert.equal(why({ title: 'anything' }), undefined)
  assert.equal(why({ cover: 'a', media: list(['b', 'a', 'old']) }), undefined)
  assert.equal(why({ cover: 'gone' }), undefined)
  assert.equal(why({ cover: '' , media: '[]' }), undefined)
  assert.equal(why({ cover: 'old' }), 'Choose a current item for "cover"')
  assert.equal(why({ media: list(['a', 'nope']) }), 'Choose a current item for "media"')
  // A retired item stays as often as the file holds it. It can't be picked again.
  assert.equal(why({ media: list(['old', 'old', 'a']) }), 'Choose a current item for "media"')
  assert.equal(why({ media: list(['a', 'a', 'old']) }), undefined)
  // What another revision of the file held says nothing: the caller passes nothing as current then.
  assert.equal(unpickable(described, { cover: 'gone' }, {}, picks), 'Choose a current item for "cover"')
  // The message never repeats what was sent.
  assert.ok(!why({ cover: 'something private' }).includes('private'))
})
