import assert from 'node:assert/strict'
import { readFile, writeFile, rename } from 'node:fs/promises'
import { test } from 'node:test'
import { install } from '../site.mjs'

test('one live component survives a new label, renderer move, two views and a missing source', async (t) => {
  delete process.env.AUXILIARY_DEV
  const { file, npm } = await install(t, 'soundings')
  const read = (name) => readFile(file(name), 'utf8')
  const write = (name, value) => writeFile(file(name), value)
  const media = (...args) => JSON.parse(npm('exec', '--', 'aux', '--actor', 'agent', 'media', ...args, '--json'))
  const journal = 'content/journal.json'
  const story = 'content/stories/last-boat.md'
  const other = 'content/stories/low-water.md'
  const manifest = 'auxiliary.images.json'
  const pin = (key, caption) => ({ key, caption, ref: 'tide' })
  const voyage = [pin('am', 'Morning crossing'), { ...pin('pm', 'Evening crossing'), view: 'interactive' }]
  const page = JSON.stringify({ ...JSON.parse(await read(journal)), voyage })
  const header = (await read(story)).split(/^---\r?$/m)[1]
  const article =
    '---' + header + '---\n\n```aux-media\n' + JSON.stringify([pin('story', 'At sea')]) + '\n```\n'
  await write(journal, page)
  await write(story, article)
  // The key is local to the article. Its view choice must not affect the first story.
  const otherUse = { ...pin('story', 'At sea'), view: 'miniature' }
  const also = (await read(other)) + '\n\n```aux-media\n' + JSON.stringify([otherUse]) + '\n```\n'
  await write(other, also)
  const inspect = () => media('inspect', 'tide')
  const { uses } = inspect()
  assert.deepEqual(
    uses.filter((u) => u.placement === 'story').map((u) => u.file).sort(),
    [other, story].sort(),
  )
  assert.deepEqual(uses.filter((u) => u.file === journal), [
    { file: journal, key: 'voyage', placement: 'am' },
    { file: journal, key: 'voyage', placement: 'pm', view: 'interactive' },
  ])
  assert.equal(uses.find((u) => u.file === other).view, 'miniature')
  assert.equal(Object.hasOwn(uses.find((u) => u.file === story), 'view'), false)
  const catalog = JSON.parse(await read(manifest))
  const component = catalog.sources.find((p) => p.id === 'tide')
  component.label = 'Harbor levels'
  await write(manifest, JSON.stringify(catalog))
  assert.equal(inspect().item.label, component.label)
  assert.deepEqual(inspect().uses, uses)

  // Inspection shows what a repair must preserve even if validation fails.
  const available = component.views
  component.views = [{ id: 'alternate', label: 'New view' }]
  await write(manifest, JSON.stringify(catalog))
  assert.deepEqual(inspect().uses, uses)
  assert.throws(() => media('check'), /available view for tide/)
  // The explicitly named Journal must be reported missing. Directory rules
  // discover the story files that exist, including a story at a new path.
  await rename(file(journal), file(journal + '.away'))
  assert.throws(inspect, (err) => {
    const partial = JSON.parse(err.stdout)
    assert.deepEqual(partial.uses, uses.filter((u) => u.file !== journal))
    assert.deepEqual(partial.unreadable, [journal])
    return err.status === 1 && !partial.complete
  })
  await rename(file(journal + '.away'), file(journal))
  const moved = 'content/stories/relocated.md'
  await rename(file(story), file(moved))
  assert.ok(inspect().uses.some(use => use.file === moved && use.placement === 'story'))
  await rename(file(moved), file(story))
  component.views = available

  // Simulate removing a still-referenced source through an ordinary file edit.
  await write(manifest, JSON.stringify({ ...catalog, sources: catalog.sources.filter((p) => p !== component) }))
  assert.throws(() => media('check'), /Missing media: tide/)
  let broken
  assert.throws(inspect, (error) => {
    broken = JSON.parse(error.stdout)
    return error.status === 1
  })
  assert.equal(broken.status, 'missing')
  assert.equal(broken.complete, true)
  assert.deepEqual(broken.uses, uses)
  assert.equal(await read(journal), page)
  assert.equal(await read(story), article)
  await write(manifest, JSON.stringify(catalog))
  assert.deepEqual(inspect().uses, uses)

  // The host can move its working renderer without touching the catalog or either placement.
  await rename(file('Voyage.jsx'), file('Harbor.jsx'))
  for (const name of ['Issue.jsx', 'prerender.jsx']) {
    await write(name, (await read(name)).replace('./Voyage.jsx', './Harbor.jsx'))
  }
  // One miniature and one recording in the Journal, full interaction in prose.
  const issue = await read('Issue.jsx')
  await write(
    'Issue.jsx',
    issue.replace(
      '<Voyage items={page.voyage} />',
      `page.voyage.map((item, index) => (
        <figure key={item.key}>
          {index === 0 ? <strong>Tide miniature</strong> : <video src="/rising.mp4" controls />}
          <figcaption>{item.caption}</figcaption>
        </figure>
      ))`,
    ),
  )
  npm('run', 'build')
  const html = await read('dist/site/journal/index.html')
  assert.match(html, /Tide miniature/)
  assert.match(html, /<video src="\/rising.mp4"/)
  assert.doesNotMatch(html, /<canvas/)
  assert.match(html, /Morning crossing[\s\S]*Evening crossing/)
  const full = await read('dist/site/journal/last-boat/index.html')
  assert.match(full, /<canvas/)
  assert.match(full, /At sea/)
  assert.doesNotMatch(full, /Tide miniature/)
  const small = await read('dist/site/journal/low-water/index.html')
  assert.match(small, /Tide table at a glance/)
  assert.doesNotMatch(small, /<canvas/)
  assert.equal(await read(journal), page)
  assert.equal(await read(story), article)
  assert.equal(await read(other), also)
})
