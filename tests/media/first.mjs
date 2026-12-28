import { chooseType } from './type-filter.mjs'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFile, writeFile, mkdir, rm } from 'node:fs/promises'
import { test } from 'node:test'
import { chromium, webkit } from 'playwright'
import { install } from '../site.mjs'

test('a single-page site can mix a live component and audio without a photo library', async (t) => {
  delete process.env.AUXILIARY_DEV
  const { root, file, createServer } = await install(t)
  const write = (name, value) =>
    writeFile(file(name), typeof value === 'string' ? value : JSON.stringify(value))
  const read = (name) => readFile(file(name), 'utf8')
  const run = (cmd, ...args) =>
    spawnSync(file('node_modules/.bin/' + cmd), args, { cwd: root, encoding: 'utf8' })
  const cli = (...args) => {
    const call = run('aux', '--json', '--actor', 'agent', ...args)
    assert.equal(call.status, 0, call.stderr)
    return JSON.parse(call.stdout)
  }
  const catalog = 'auxiliary.images.json'
  const home = 'content/home.json'
  const story = 'content/lesson.md'
  const rules = {
    assets: [],
    placements: {},
    collections: { [home]: 'instruments', [story]: 'body' },
    sources: [],
  }
  const input = ['media', 'register', 'live', 'pulse', 'Pulse']
  const missing = run('aux', ...input, '--dry-run')
  assert.equal(missing.status, 1)
  assert.match(missing.stderr, /auxiliary.images.json/)
  await rm(file('public'), { force: true, recursive: true })
  await write(home, { instruments: [] })
  await write(story, 'Keep time.\n')
  for (const broken of [
    { defaults: 'fake.json' },
    { placements: { [home]: 'image' } },
    { collections: {} },
    { assets: [{ key: 'a', id: 'a', src: '/a.svg', width: 1, height: 1 }] },
  ]) {
    await write(catalog, { ...rules, ...broken })
    assert.equal(run('aux', 'media', 'list').status, 1)
  }
  await write(catalog, rules)
  assert.deepEqual(cli('media', 'list').items, [])
  const plan = cli(...input, '--dry-run')
  const flags = ['--if-match', plan.revision, '--if-next', plan.nextRevision]
  cli(...input, ...flags)
  const chime = { id: 'bell', label: 'Harbor chime', kind: 'Audio' }
  const registeredCatalog = JSON.parse(await read(catalog))
  registeredCatalog.sources.push(chime)
  await write(catalog, registeredCatalog)
  const registered = await read(catalog)
  assert.deepEqual(cli('media', 'list').items.at(-1), chime)
  await writeFile(file('bell.wav'), await readFile('packages/vite-plugin/studio/samples/chime.wav'))
  assert.equal(cli('doctor').checks.media.status, 'ok')
  await write(
    'main.js',
    `import data from 'virtual:aux/page'
    import sound from './bell.wav'
    const views = {
      pulse: () => 'Metronome',
      bell: () => {
        const player = document.createElement('audio')
        player.controls = true
        player.src = sound
        return player
      },
    }
    const show = page => document.querySelector('main').replaceChildren(...page.instruments.map(({ref})=>views[ref]()))
    show(data)
    if (import.meta.hot) import.meta.hot.accept('virtual:aux/page',next=>show(next.default))`,
  )
  await write('index.html', '<main></main><script type="module" src="/main.js"></script>')
  await write(
    'vite.config.ts',
    `import { auxiliary } from 'vite-plugin-auxiliary'
    export default { plugins: [auxiliary({file:'content/home.json',fields:['instruments'],editor:{field:'instruments'}})] }`,
  )
  const server = await createServer({ root, server: { port: 0, host: '127.0.0.1' }, logLevel: 'error' })
  const browser = await (process.env.WEBKIT ? webkit : chromium).launch()
  try {
    await server.listen()
    const p = await browser.newPage({ viewport: { width: 365, height: 810 } })
    p.setDefaultTimeout(7500)
    p.on('pageerror', (err) => t.diagnostic(err.message))
    await p.goto(server.resolvedUrls.local[0] + '?aux_editor=panel')
    const frame = p.frameLocator('iframe')
    const button = (name) => frame.getByRole('button', { name, exact: true })
    await button('Add media').click()
    assert.equal(await button('Media').count(), 0)
    await button('Pulse').click()
    await chooseType(frame, 'Audio')
    assert.equal(await button('Pulse').count(), 0)
    await button('Harbor chime').click()
    await button('Add 2').click()
    assert.equal(await button('Crop Harbor chime').count(), 0)
    await button('Edit Harbor chime').click()
    assert.equal(await frame.getByLabel('Alt text').count(), 0)
    await frame.getByLabel('Caption').fill('Three bells')
    await button('Apply').click()
    await button('Edit Pulse').waitFor()
    assert.equal(await button('Crop Pulse').count(), 0)
    const response = p.waitForResponse(
      (r) => r.url().endsWith('/__auxiliary/page') && r.request().postDataJSON()?.action === 'save',
    )
    await button('Save').click()
    const saved = await response
    assert.equal(saved.status(), 200, await saved.text())
    await p.getByText('Metronome', { exact: true }).waitFor()
    await p.reload()
    await button('Edit Harbor chime').waitFor()
    await p.waitForFunction(() => document.querySelector('main audio')?.duration === 3)
    await button('Edit Pulse').waitFor()
    await p.getByText('Metronome', { exact: true }).waitFor()
  } finally {
    await browser.close()
    await server.close()
  }
  const saved = await read(home)
  const [use, audio] = JSON.parse(saved).instruments
  assert.deepEqual(audio, { key: audio.key, ref: 'bell', caption: 'Three bells' })
  assert.equal(cli('media', 'inspect', 'bell').uses[0].placement, audio.key)
  assert.equal(use.ref, 'pulse')
  await write(story, 'Keep time.\n\n```aux-media\n[{"key":"lesson","ref":"pulse"}]\n```\n')
  const updated = JSON.stringify([{ ...use, caption: 'Pulse per minute' }, audio])
  const inputArgs = ['set', home, 'instruments', updated]
  const preview = cli(...inputArgs, '--dry-run', '--show-edits')
  const prior = cli('inspect', home, 'instruments').value
  assert.deepEqual(preview.edits, [{ before: prior, after: updated }])
  cli(...inputArgs, '--if-match', preview.revision, '--if-next', preview.nextRevision)
  assert.equal(await read(home), saved.replace(prior, updated))
  await write(home, saved)
  const used = cli('media', 'inspect', 'pulse')
  assert.deepEqual(
    used.uses.map((u) => u.placement),
    [use.key, 'lesson'],
  )
  const built = run('vite', 'build')
  assert.equal(built.status, 0, built.stderr)
  await write(catalog, rules)
  assert.equal(run('aux', 'media', 'check').status, 1)
  const removed = run('aux', 'media', 'inspect', 'pulse', '--json')
  assert.equal(removed.status, 1)
  const report = JSON.parse(removed.stdout)
  assert.equal(report.status, 'missing')
  assert.deepEqual(report.uses, used.uses)
  await write(story, '```aux-media\n[bad]\n```\n')
  const broken = run('aux', 'media', 'inspect', 'pulse', '--json')
  assert.equal(broken.status, 1)
  const partial = JSON.parse(broken.stdout)
  assert.deepEqual(partial.unreadable, [story])
  assert.equal(partial.complete, false)
  assert.deepEqual(partial.uses, [used.uses[0]])
  await write(catalog, registered)
  assert.equal(await read(home), saved)
  await mkdir(file('notes'))
  await write('notes/same.json', { id: 'pulse', visible: false })
  await write('content/front.json', { lead: 'pulse' })
  await write('auxiliary.refs.json', {
    targets: { notes: { directory: 'notes', extension: '.json', published: 'visible' } },
    uses: [{ kind: 'notes', file: 'content/front.json', field: 'lead' }],
  })
  const excluded = cli('refs', 'notes', 'pulse')
  assert.equal(excluded.status, 'excluded')
  assert.deepEqual(
    excluded.uses.map((u) => u.status),
    ['unpublished'],
  )
  assert.equal(excluded.uses[0].file, 'content/front.json')
  const absent = run('aux', 'refs', 'notes', 'absent', '--json')
  assert.equal(absent.status, 1)
  assert.equal(JSON.parse(absent.stdout).status, 'missing')
  assert.equal(run('aux', 'refs', 'other', 'pulse').status, 1)
})
