import { spawnSync } from 'node:child_process'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chmod, link, mkdir, mkdtemp, readFile, rm, stat, symlink, unlink, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { flushLog } from '../packages/vite-plugin/dist/log.js'
import { Conflict, pageStore } from '../packages/vite-plugin/dist/page.js'

test('one writer wins without reformatting or changing permissions', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'aux-write-'))
  t.after(async () => {
    await flushLog()
    await rm(root, { recursive: true, force: true })
  })
  const file = join(root, 'page.json')
  const store = pageStore(root, file, ['title'])
  const before = '\uFEFF{\r\n  "title" : "Old",\r\n  "other":9007199254740993, "url":"a\\/b"\r\n}\r\n'
  await writeFile(file, before)
  await chmod(file, 0o640)
  await chmod(root, 0o750)
  const { revision } = await store.read()
  // A declaration can appear between preparation and the final rename.
  const images = join(root, 'auxiliary.images.json')
  await assert.rejects(
    store.save({ title: 'No' }, revision, async () => {
      await writeFile(
        images,
        JSON.stringify({
          defaults: 'defaults.json',
          placements: {},
          assets: [{ key: 'one', id: 'one', src: '/one.svg', width: 1, height: 1 }],
        }),
      )
    }),
    Conflict,
  )
  assert.equal(await readFile(file, 'utf8'), before)
  await unlink(images)
  const results = await Promise.allSettled(
    ['One', 'Two'].map((value) => store.save({ title: value }, revision)),
  )
  assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1)
  const { data } = await store.read()
  assert.match(data.title, /^(One|Two)$/)
  assert.equal(await readFile(file, 'utf8'), before.replace('Old', data.title))
  if (process.platform !== 'win32') {
    assert.equal((await stat(file)).mode & 0o777, 0o640)
    assert.equal((await stat(root)).mode & 0o777, 0o750)
  }
  const pair = pageStore(root, file, ['title', 'url'])
  const next = await pair.read()
  await pair.save({ url: 'new/path', title: 'A longer title' }, next.revision)
  assert.equal(
    await readFile(file, 'utf8'),
    before.replace('Old', 'A longer title').replace('a\\/b', 'new/path'),
  )
  await unlink(file)
  await assert.rejects(store.save({ title: 'Lost' }, revision))
  await assert.rejects(stat(file), { code: 'ENOENT' })
  await writeFile(file, '{"title":"one","title":"two"}')
  await assert.rejects(store.read(), /Duplicate/)
  const alias = join(root, 'alias.json')
  await link(file, alias)
  await assert.rejects(store.save({ title: 'Lost' }, revision), /unlinked/)
  await unlink(file)
  if (process.platform !== 'win32') {
    await symlink(alias, file)
    await assert.rejects(store.read(), /unlinked/)
  }
})

test('editing Markdown preserves the other source ranges and rejects stale writes', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'aux-md-'))
  t.after(async () => {
    await flushLog()
    await rm(root, { recursive: true, force: true })
  })
  const file = join(root, 'story.md')
  const store = pageStore(root, file, ['title', 'body'])
  const header = [
    '\uFEFF---',
    '# Keep 🐦',
    "title: 'Before'  # same line",
    'date: "2026-01-01"',
    'id: 9007199254740993',
    'notes: |',
    '  Private',
    '---',
    '',
  ].join('\r\n')
  const body = 'A **line**.\r\n\r\n---\r\n\r\n<Gallery />'
  await writeFile(file, header + body)
  await assert.rejects(store.preview({ body: 'mix\r\nand\nmatch' }), /line endings/)
  await writeFile(file, header + 'mixed\nbody\r\n')
  const mixed = await store.read()
  await assert.rejects(store.save({ body: 'replace' }, mixed.revision), /line endings/)
  await store.preview({ title: 'This can change' })
  await writeFile(file, header + body)
  const { data, revision } = await store.read()
  assert.deepEqual(data, { title: 'Before', body })
  const title = 'After: #1'
  const updated = await store.save({ title: title }, revision)
  const expected = header.replace("'Before'", JSON.stringify(title))
  assert.equal(await readFile(file, 'utf8'), expected + body)
  await assert.rejects(store.save({ body: 'stale' }, revision), Conflict)
  await store.save({ body: 'Changed.\r\n' }, updated)
  assert.equal(await readFile(file, 'utf8'), expected + 'Changed.\r\n')

  const basePair = await store.read()
  await assert.rejects(store.save({ body: 'Should never land', title: 'Two\nlines' }, basePair.revision))
  assert.equal(await readFile(file, 'utf8'), expected + 'Changed.\r\n')
  const changes = { body: 'A short line.', title: 'A much longer title 🐦' }
  const plan = await store.preview(changes, basePair.revision)
  assert.equal(await store.save(changes, basePair.revision), plan.nextRevision)
  await assert.rejects(store.save({ title: 'Lost', body: 'Lost' }, basePair.revision), Conflict)
  assert.equal(
    await readFile(file, 'utf8'),
    header.replace("'Before'", JSON.stringify(changes.title)) + changes.body,
  )

  const prose = pageStore(root, file, ['body'])
  for (const prefix of ['', '---\n---\n']) {
    await writeFile(file, prefix + body)
    const source = await prose.read()
    assert.equal(source.data.body, body)
    await prose.save({ body: 'New' }, source.revision)
    assert.equal(await readFile(file, 'utf8'), prefix + 'New')
  }
  const empty = '--- \r\nnote: private\r\n---\t'
  await writeFile(file, empty)
  const { revision: base } = await prose.read()
  await prose.save({ body: 'New' }, base)
  assert.equal(await readFile(file, 'utf8'), empty + '\r\nNew')
  for (const unsafe of [
    '\n---\nnote: private\n---\n',
    '---\rnote: private\r---\r',
    '---\nnote: private\n...\n',
    '---\ntitle: A\ntitle: B\n---\n',
    '---\ntitle: A\n',
    '---\nbody: shadow\n---\n',
  ]) {
    await writeFile(file, unsafe)
    await assert.rejects(prose.read())
  }
})

test('interrupted saves recover both locks without replaying a write or taking a live lock', async t => {
  const root = await mkdtemp(join(tmpdir(), 'aux-interrupted-'))
  t.after(async () => {
    await flushLog()
    await rm(root, { recursive: true, force: true })
  })
  const file = join(root, 'page.json')
  const other = join(root, 'other.json')
  const rules = join(root, 'auxiliary.refs.json')
  await mkdir(join(root, 'stories'))
  await writeFile(rules, JSON.stringify({ targets: { stories: { directory: 'stories', extension: '.md' } }, uses: [] }))
  const initial = '{"title":"Original"}'
  await writeFile(file, initial)
  await writeFile(other, initial)
  const page = pageStore(root, file, ['title'])
  const second = pageStore(root, other, ['title'])
  const { revision } = await page.read()
  // Terminate a separate writer at the last check or just before releasing the locks.
  function interrupt(afterRename) {
    const child = spawnSync(process.execPath, ['--input-type=module', '-e', `
      import { registerHooks } from 'node:module'
      if (${afterRename}) registerHooks({ resolve(name, context, next) {
        const match = next(name, context)
        if (name !== '@openclaw/fs-safe/file-lock') return match
        const code = 'import { acquireFileLock as real } from ' + JSON.stringify(match.url) +
          ';export async function acquireFileLock(...args) { const lock = await real(...args);' +
          'return { ...lock, release() { process.kill(process.pid, "SIGKILL") } } }'
        return { shortCircuit: true, url: 'data:text/javascript,' + encodeURIComponent(code) }
      } })
      const { pageStore } = await import(${JSON.stringify(new URL('../packages/vite-plugin/dist/page.js', import.meta.url))})
      const store = pageStore(process.cwd(), process.cwd() + '/page.json', ['title'])
      await store.save({ title: 'Interrupted' }, (await store.read()).revision,
        ${afterRename} ? undefined : async () => process.kill(process.pid, 'SIGKILL'))
    `], { cwd: root, encoding: 'utf8', timeout: 10000 })
    assert.ifError(child.error)
    assert.equal(child.signal, 'SIGKILL', child.stderr)
  }
  interrupt(false)
  assert.equal(await readFile(file, 'utf8'), initial)
  const sidecar = file + '.lock'
  const abandoned = JSON.parse(await readFile(sidecar, 'utf8'))
  await second.save({ title: 'Other' }, revision)
  await assert.rejects(stat(rules + '.lock'), { code: 'ENOENT' })
  // Only one contender can commit the reviewed revision.
  const race = await Promise.allSettled(['First', 'Second'].map(title => page.save({ title }, revision)))
  assert.equal(race.filter(r => r.status === 'fulfilled').length, 1)
  assert.ok(race.find(r => r.status === 'rejected').reason instanceof Conflict)
  const prior = await page.read()
  interrupt(true)
  await assert.rejects(page.save({ title: 'Replay' }, prior.revision), Conflict)
  assert.equal((await page.read()).data.title, 'Interrupted')
  for (const owner of [{ ...abandoned, pid: process.pid }, { pid: abandoned.pid }, { ...abandoned, auxiliary: 'another host' }]) {
    const record = JSON.stringify(owner)
    await writeFile(sidecar, record)
    await utimes(sidecar, 1, 1)
    await assert.rejects(page.save({ title: 'Unsafe' }, prior.revision), error => {
      assert.equal(error.code, 'locked')
      assert.match(error.message, /page\.json\.lock/)
      assert.ok(!error.message.includes(root))
      return true
    })
    assert.equal(await readFile(sidecar, 'utf8'), record)
  }
})
