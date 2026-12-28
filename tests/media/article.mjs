import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, readFile, writeFile, mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { flushLog } from '../../packages/vite-plugin/dist/log.js'
import { pageStore } from '../../packages/vite-plugin/dist/page.js'
import { checkTrash, imageRules, verifyImages } from '../../packages/vite-plugin/dist/images.js'
import { mediaFence, projectMedia } from '../../packages/vite-plugin/dist/article-media.js'

test('hidden blocks stay in source and out of Markdown projection without a media registration', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'aux-hidden-'))
  t.after(async () => {
    await flushLog()
    await rm(root, { recursive: true, force: true })
  })
  const file = join(root, 'test.md')
  const store = pageStore(root, file, ['body'])
  const hide = (text) => '~~~aux-off\n' + text + '\n~~~'
  const off = hide('## Private')
  await writeFile(file, off)
  const { revision, data } = await store.project()
  assert.equal(data.body, '')
  assert.equal((await store.read()).data.body, off)
  assert.equal(projectMedia('Prose\n' + off + '\n---', true, 'test.md'), 'Prose\n\n---')
  const example = '~~~aux-off-demo\nExample\n~~~'
  assert.equal(projectMedia(example, true), example)
  assert.equal(projectMedia('- One\n\n' + off + '\n\n- Two', true), '- One\n\n\n\n- Two')
  assert.equal(projectMedia('~~~~aux-off\n~~~js\nprivate()\n~~~\n~~~~', true), '')
  for (const body of [
    ' ' + off,
    off.replaceAll('~~~', '```'),
    off.replace('aux-off', 'aux-off extra'),
    off.slice(0, -3),
    off + '~',
    hide(''),
    hide('First\n\nSecond'),
    hide('[link]: /'),
    '~~~~aux-off\n' + off + '\n~~~~',
    '<div>\n' + off,
    '```\n' + off,
    '> ' + off.replaceAll('\n', '\n> '),
  ]) {
    await assert.rejects(store.save({ body }, revision), /aux-off/)
    assert.equal(await readFile(file, 'utf8'), off)
    await writeFile(file, body)
    await assert.rejects(store.check(), /aux-off/)
    await assert.rejects(store.project(), /aux-off/)
    assert.equal((await store.project(true)).data.body, '')
    await writeFile(file, off)
  }
})

test('only registered top-level media becomes visitor content', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'aux-article-'))
  t.after(async () => {
    await flushLog()
    await rm(root, { recursive: true, force: true })
  })
  const file = join(root, 'test.md')
  const store = pageStore(root, file, ['body'])
  const rules = {
    assets: [{ id: 'one', key: 'one', width: 10, height: 20, src: '/one.svg' }],
    defaults: 'images.json',
    placements: {},
    collections: { 'test.md': 'body' },
  }
  await writeFile(join(root, 'auxiliary.images.json'), JSON.stringify(rules))
  await writeFile(join(root, 'images.json'), '{"oneCrop":"","oneFocus":"","oneBase":""}')
  await mkdir(join(root, 'public'))
  await writeFile(join(root, 'public/one.svg'), '<svg/>')
  const raw = '[{"key":"sample","ref":"one","private":9007199254740993123}]'
  const fence = mediaFence(raw)
  const before = 'Water 🌊\r\n\r\n'
  const source = before + fence.replaceAll('\n', '\r\n') + '\r\n\r\nEnd.'
  await writeFile(file, source)
  const { revision, data } = await store.project()
  assert.equal(data.body[0].markdown, before)
  assert.equal(data.body[1].media[0].ref, 'one')
  assert.equal(data.body[2].markdown, '\r\n\r\nEnd.')
  assert.ok(!JSON.stringify(data).includes('private'))
  const hidden = '~~~aux-off\r\n' + fence.replaceAll('\n', '\r\n') + '\r\n~~~'
  assert.equal(projectMedia(before + hidden, true), before)
  await writeFile(file, hidden)
  await assert.rejects(
    checkTrash(root, await imageRules(root), '', '{"folders":{},"filed":{},"trash":{"one":"one"}}'),
    /in use/,
  )
  await writeFile(file, source)
  await assert.rejects(store.save({ body: hidden.replace('one', 'missing') }, revision))
  await assert.rejects(store.save({ body: source + '\r\n\r\n' + hidden }, revision), /Duplicate media/)
  const ticks = '```'
  for (const first of [
    '~~~aux-media',
    ' ' + ticks + 'aux-media',
    ticks + ' aux-media',
    ticks + 'aux-media ',
    ticks + 'aux-media extra',
    ticks + '`aux-media',
  ]) {
    const bad = first + '\n' + raw + '\n' + first.match(/[`~]+/)[0]
    await assert.rejects(store.save({ body: bad }, revision), /aux-media|media block/)
    assert.equal(await readFile(file, 'utf8'), source)
    await writeFile(file, bad)
    await assert.rejects(store.project())
    await assert.rejects(verifyImages(root))
    await writeFile(file, source)
  }
  for (const body of [
    fence + '\n\n' + fence,
    fence + '\n\n[ref]: https://example.org',
    fence.slice(0, -3),
    fence.replace('one', 'missing'),
    mediaFence('[{"key":"a","ref":"one","frame":{},"base":"stale"}]'),
  ])
    await assert.rejects(store.save({ body }, revision))
  const example = '> ' + fence.replaceAll('\n', '\n> ')
  assert.equal(projectMedia(example, true), example)
  const next = await store.save({ body: source + '!' }, revision)
  assert.equal(await readFile(file, 'utf8'), source + '!')
  await assert.rejects(store.save({ body: 'Old draft' }, revision), { name: 'Conflict' })
  await writeFile(join(root, 'auxiliary.images.json'), JSON.stringify({ ...rules, collections: {} }))
  await assert.rejects(store.project(), /Register/)
  assert.equal((await store.project(true)).data.body, '')
  await store.save({ body: 'Just prose' }, next)
  assert.equal((await store.project()).data.body, 'Just prose')
})

test('live view IDs survive relabeling and fail closed on removal, video and pictures', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'aux-views-'))
  t.after(async () => {
    await flushLog()
    await rm(root, { recursive: true, force: true })
  })
  const file = join(root, 'test.md')
  const store = pageStore(root, file, ['body'])
  const audio = { id: 'chime', kind: 'Audio', label: 'Chime' }
  const video = { id: 'sun', kind: 'Video', label: 'Sun' }
  const live = { id: 'tide', kind: 'Live', label: 'Tide' }
  const view = { id: 'mini', label: 'Miniature' }
  const configure = (candidate) => writeFile(join(root, 'auxiliary.images.json'), JSON.stringify({
    assets: [{ id: 'one', key: 'one', width: 10, height: 20, src: '/one.svg' }],
    defaults: 'images.json',
    placements: {},
    collections: { 'test.md': 'body' },
    sources: [video, audio, candidate],
  }))
  await writeFile(join(root, 'images.json'), '{"oneCrop":"","oneFocus":"","oneBase":""}')
  await mkdir(join(root, 'public'))
  await writeFile(join(root, 'public/one.svg'), '<svg/>')
  const named = { key: 'first', ref: live.id, view: view.id }
  const rows = [named, { key: 'second', ref: live.id }]
  const source = mediaFence(JSON.stringify(rows))
  await writeFile(file, source)
  for (const candidate of [
    { ...video, id: 'film', views: [view] },
    { ...audio, id: 'bell', views: [view] },
    ...[[], [view, view], [{ ...view, id: '' }], [{ ...view, label: ' ' }], [{ ...view, code: 'run' }]]
      .map((views) => ({ ...live, views })),
  ]) {
    await configure(candidate)
    await assert.rejects(verifyImages(root), /live view IDs/)
  }
  await configure({ ...audio, id: 'bell', src: 'blob:local' })
  await assert.rejects(verifyImages(root), /Unsupported media source/)
  await configure({ ...live, views: [view] })
  await verifyImages(root)
  const { revision } = await store.project()
  for (const item of [{ ...named, ref: 'one' }, { ...named, ref: 'sun' }, { ...named, ref: audio.id }, { ...named, view: 'missing' }]) {
    const body = mediaFence(JSON.stringify([item]))
    await assert.rejects(store.save({ body }, revision), /available view/)
    assert.equal(await readFile(file, 'utf8'), source)
  }
  for (const invalid of [{ alt: 'Chime' }, { decorative: true }, { base: 'x', frame: { crop: [0, 0, 1, 1] } }]) {
    const body = mediaFence(JSON.stringify([{ key: 'a', ref: audio.id, ...invalid }]))
    await assert.rejects(store.save({ body }, revision), /Expected a picture/)
    assert.equal(await readFile(file, 'utf8'), source)
  }
  await configure({ ...live, views: [{ ...view, label: 'Small' }] })
  const [first, second] = (await store.project()).data.body[0].media
  assert.equal(first.view, view.id)
  assert.equal(Object.hasOwn(second, 'view'), false)
  await configure(live)
  await assert.rejects(verifyImages(root), /available view/)
  await assert.rejects(store.check(), /available view/)
  // Projection keeps the retired ID available for repair. Publishing runs verifyImages.
  assert.equal((await store.project(true)).data.body[0].media[0].view, view.id)
  await assert.rejects(store.save({ body: source + '\n\nExtra' }, revision), /available view/)
  assert.equal(await readFile(file, 'utf8'), source)
})
