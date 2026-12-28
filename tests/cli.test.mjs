import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import { link, mkdir, readFile, readdir, readlink, realpath, rename, symlink, unlink, writeFile } from 'node:fs/promises'
import { test } from 'node:test'
import { reference } from '../packages/vite-plugin/cli-reference.mjs'
import { install } from './site.mjs'

test('installed help, JSON and the shipped command reference agree without a site', async (t) => {
  const { root, file } = await install(t)
  const docs = await readFile(file('node_modules/vite-plugin-auxiliary/CLI.md'), 'utf8')
  assert.equal(docs, reference(), 'Run pnpm cli:docs after changing CLI metadata')
  // An operation here cannot log. Help should still be silent on stderr.
  await mkdir(file('empty'))
  const invoke = (...args) => {
    const result = spawnSync(file('node_modules/.bin/aux'), args, {
      cwd: file('empty'),
      env: { ...process.env, HOME: file('empty'), AUXILIARY_ACTOR: undefined },
      encoding: 'utf8',
    })
    assert.ifError(result.error)
    return result
  }
  function output(...args) {
    const result = invoke(...args)
    assert.equal(result.status, 0, result.stderr)
    assert.equal(result.stderr, '')
    return result.stdout
  }
  const inventory = JSON.parse(output('help', '--json'))
  assert.equal(inventory.version, 1)
  for (const command of inventory.commands)
    assert.equal(command.applyRequiresActor, command.writes)
  assert.deepEqual(inventory.commands.filter((c) => c.writes).map((c) => c.name), ['add page', 'add collection', 'add entry', 'set', 'media register'])
  assert.match(output('help', 'media', 'register', 'live'), /register live ID LABEL/)
  assert.deepEqual(JSON.parse(output('--json', '--help')), inventory)
  assert.deepEqual(JSON.parse(output('set', 'page.json', 'title', 'next', '--help', '--json')),
    JSON.parse(output('help', 'set', '--json')))
  const index = output()
  assert.deepEqual(JSON.parse(output('add', '--json')).commands,
    inventory.commands.filter(c => c.name.startsWith('add ')))
  const media = JSON.parse(output('media', '-h', '--json'))
  assert.deepEqual(media.commands, inventory.commands.filter((c) => c.name.startsWith('media ')))
  assert.equal(new Set(inventory.commands.map((c) => c.name)).size, inventory.commands.length)
  for (const command of inventory.commands) {
    const words = command.name.split(' ')
    const text = output(...words, '--help')
    const topic = JSON.parse(output('--json', 'help', ...words))
    assert.deepEqual(topic.commands, [command])
    assert.equal(topic.topic, command.name)
    assert.ok(index.includes(command.usage))
    assert.ok(text.includes(command.usage))
    assert.ok(docs.includes('## ' + command.name + '\n'))
    for (const example of command.examples) {
      assert.ok(text.includes('aux ' + example))
      assert.ok(docs.includes('aux ' + example))
    }
    const allowed = [...inventory.globalFlags, ...(command.flags ?? [])]
    assert.deepEqual(Object.keys(topic.options), allowed)
    for (const flag of allowed) assert.ok(text.includes('--' + flag))
  }
  for (const [args, hint, suggestion] of [
    [['help', 'media', 'regitser'], /Did you mean aux help media register/, 'aux help media register'],
    [['new', 'projects'], /aux help add entry/, 'aux help add entry'],
    [['add', 'entries', 'projects'], /aux help add entry/, 'aux help add entry'],
    [['add', 'project'], /aux help add/, 'aux help add'],
    [['inspect'], /aux inspect FILE/, 'aux help inspect'],
    [['check'], /aux check FILE/, 'aux help check'],
    [['media', 'inspect'], /aux media inspect ID/, 'aux help media inspect'],
    [['add', 'enrty'], /aux help add entry/, 'aux help add entry'],
    [['inspct', '--help'], /Did you mean aux help inspect/, 'aux help inspect'],
    [['docter'], /Did you mean aux doctor/, 'aux doctor'],
    [['status', 'page.json'], /aux init .*aux inspect .*aux check .*aux doctor/, 'aux init'],
    [['edit', 'page.json', '--dry-run'], /aux help set/, 'aux help set'],
    [['sett', 'page.json', 'title', 'next'], /aux help set/, 'aux help set'],
    [['get', 'page.json', 'title'], /^Use aux inspect/, 'aux help inspect'],
    [['media', 'get', 'tide'], /^Use aux media inspect/, 'aux help media inspect'],
    [['media', 'list', '--dry-run'], /Unexpected option/],
    [['set', '--dry-rnu'], /Did you mean --dry-run/, '--dry-run'],
    [['set', '--if-match'], /--if-match/],
    [['set', '--dry-run', '--dry-run'], /Repeated option/],
    [['set', '--actor', 'system'], /--actor person or --actor agent/],
    [['inspect', 'page.json', '--dry-rnu'], /Unknown option/],
    [['inspect', '../page.json'], /relative to the site root/],
    [['set', '--unknown'], /Unknown option/],
  ]) {
    const result = invoke(...args, '--json')
    assert.equal(result.status, 1)
    assert.equal(result.stdout, '')
    const error = JSON.parse(result.stderr)
    assert.equal(error.code, 'error')
    assert.equal(error.suggestion, suggestion)
    assert.match(error.message, hint)
    assert.match(error.warning, /log incomplete/)
  }
  const literal = 'page.json'
  const original = '{"title":"Keep me"}'
  await writeFile(file('empty/' + literal), original)
  await writeFile(file('client.mjs'), "export { openFile } from 'vite-plugin-auxiliary/files'")
  const { openFile } = await import(pathToFileURL(file('client.mjs')))
  const discovery = openFile(file('empty'), { file: literal })
  assert.equal('save' in discovery, false)
  const inspect = await discovery.inspect()
  assert.deepEqual(inspect.fields, { title: 'string' })
  assert.deepEqual(JSON.parse(invoke('inspect', literal, '--json').stdout), { file: literal, ...inspect })
  assert.deepEqual(JSON.parse(invoke('check', literal, '--json').stdout), { file: literal, ...await discovery.check() })
  assert.deepEqual(JSON.parse(invoke('check', literal, 'title', '--json').stdout), { file: literal, revision: inspect.revision })
  assert.equal(invoke('check', literal, 'missing', '--json').status, 1)
  assert.throws(() => openFile(file('empty'), { file: literal, fields: [] }), /Choose the fields/)
  for (const value of ['--help', '--json']) {
    const call = invoke('set', literal, 'title', '--dry-run', '--json', '--show-edits', '--', value)
    assert.equal(call.status, 0, call.stderr)
    assert.equal(JSON.parse(call.stdout).edits[0].after, JSON.stringify(value))
    assert.equal(JSON.parse(call.stderr).code, 'warning')
  }
  const base = ['set', literal, 'title', 'next']
  const preview = JSON.parse(invoke(...base, '--dry-run', '--json').stdout)
  const target = openFile(file('empty'), { file: literal, fields: ['title'] })
  const plan = await target.preview({ title: 'next' }, inspect.revision)
  assert.equal(preview.nextRevision, plan.nextRevision)
  assert.equal(preview.applyRequiresActor, true)
  const apply = [...base, '--if-match', preview.revision, '--json']
  const absent = invoke(...apply)
  assert.equal(absent.status, 1)
  assert.equal(absent.stdout, '')
  assert.equal(JSON.parse(absent.stderr).code, 'actor-required')
  // An undeclared write must refuse before trying to decode even malformed input.
  const piped = spawnSync(file('node_modules/.bin/aux'), [
    'set', literal, 'title', '--stdin', '--json', '--if-match', preview.revision, '--if-next', preview.nextRevision,
  ], { cwd: file('empty'), env: { ...process.env, HOME: file('empty'), AUXILIARY_ACTOR: undefined },
    input: Buffer.from([255]), encoding: 'utf8' })
  assert.equal(piped.status, 1)
  assert.equal(JSON.parse(piped.stderr).code, 'actor-required')
  for (const args of [['--actor', ''], ['--actor', 'system'], ['--actor', 'agent', '--actor', 'person']])
    assert.equal(invoke(...apply, ...args).status, 1)
  const plain = invoke('set', literal, 'title', '--', '--json')
  assert.equal(plain.status, 1)
  assert.match(plain.stderr, /Inspect first/)
  assert.equal(await readFile(file('empty/' + literal), 'utf8'), original)
  // A competing writer's lock must survive and be reported without leaking the project root.
  const sidecar = file('empty/' + literal + '.lock')
  const owner = JSON.stringify({ pid: process.pid })
  await writeFile(sidecar, owner)
  const blocked = invoke(...apply, '--if-next', preview.nextRevision, '--actor', 'agent')
  assert.equal(blocked.status, 1)
  const refusal = JSON.parse(blocked.stderr)
  assert.equal(refusal.code, 'locked')
  assert.ok(refusal.message.includes(literal + '.lock') && !refusal.message.includes(root))
  assert.equal(await readFile(sidecar, 'utf8'), owner)
  assert.equal(await readFile(file('empty/' + literal), 'utf8'), original)
  await unlink(sidecar)
  // The log is unavailable. A completed write still returns the reviewed revision.
  const done = invoke(...apply, '--actor', 'person')
  assert.equal(done.status, 0)
  assert.equal(JSON.parse(done.stdout).revision, preview.nextRevision)
  assert.equal(JSON.parse(done.stderr).code, 'warning')
  assert.equal(JSON.parse(await readFile(file('empty/' + literal), 'utf8')).title, 'next')
  await assert.rejects(target.save({ title: 'next' }, plan), { code: 'conflict' })
  const stale = invoke(...apply, '--actor', 'agent')
  assert.equal(stale.status, 2)
  assert.equal(JSON.parse(stale.stderr).code, 'conflict')
  const same = invoke(...base, '--if-match', preview.nextRevision, '--json')
  assert.equal(JSON.parse(same.stderr).code, 'actor-required')
})

test('plausible wrong commands cannot register files or confirm a broken declaration', async (t) => {
  const { root, file } = await install(t)
  const site = file('site')
  await mkdir(file('site/public'), { recursive: true })
  const alias = file('alias')
  await symlink(site, alias, 'dir')
  const env = { ...process.env, HOME: root }
  delete env.AUXILIARY_ACTOR
  const call = (args, status, preload = []) => {
    const result = spawnSync(process.execPath, [
      ...preload, file('node_modules/vite-plugin-auxiliary/cli.mjs'), '--json', ...args,
    ], { cwd: alias, env, encoding: 'utf8' })
    assert.equal(result.status, status, result.stderr)
    if (status) assert.equal(result.stdout, '')
    return result
  }
  const rejected = (...args) => JSON.parse(call(args, 1).stderr).message
  const error = rejected('inspect', 'missing.json')
  assert.match(error, /ENOENT/)
  for (const path of [alias, await realpath(site)]) assert.ok(!error.includes(path))
  await writeFile(file('site/auxiliary.refs.json'), '{"wrong":true}')
  assert.match(rejected('check', './auxiliary.refs.json'), /aux refs/)
  const catalog = file('site/auxiliary.images.json')
  const original = '{"assets":[],"placements":{},"sources":[],"collections":{"page.json":"items"}}'
  await writeFile(catalog, original)
  await writeFile(file('site/page.json'), '{"items":[]}')
  await writeFile(file('site/public/sun.svg'), '<svg/>')
  await writeFile(file('site/public/demo.mp4'), 'recording')
  assert.match(rejected('check', 'auxiliary.images.json'), /aux media check/)
  for (const id of ['', ' ', '\n']) assert.match(rejected('media', 'inspect', id), /media ID/)
  const register = ['media', 'register']
  for (const args of [
    ['sun', '/sun.svg'], ['image', 'sun', '/sun.svg'], ['svg', 'sun', '/sun.svg'],
    ['video', 'trip', '/sun.svg'], ['live', 'Live demo', '/sun.svg'],
    ['live', 'sun', 'https://example.org/a'], ['live', 'sun', 'Sun', '--thumbnail', '/demo.mp4'],
  ]) assert.match(rejected(...register, ...args, '--dry-run'), /register live|display label|thumbnail/)
  const input = [...register, 'live', 'sun', 'Before/after', '--thumbnail', '/sun.svg']
  const plan = JSON.parse(call([...input, '--dry-run'], 0).stdout)
  assert.deepEqual(plan.component, { id: 'sun', label: 'Before/after', kind: 'Live', thumbnail: '/sun.svg' })
  const pins = ['--if-match', plan.revision, '--if-next', plan.nextRevision]
  assert.match(rejected(...register, 'image', 'sun', '/sun.svg', ...pins), /register live/)
  assert.equal(plan.applyRequiresActor, true)
  for (const invalid of ['', 'system', 'other']) {
    env.AUXILIARY_ACTOR = invalid
    assert.match(rejected(...input, ...pins), /--actor person or --actor agent/)
  }
  delete env.AUXILIARY_ACTOR
  assert.match(rejected(...input, '--if-match', plan.revision), /--if-next/)
  const missing = JSON.parse(call([...input, ...pins], 1).stderr)
  assert.equal(missing.code, 'actor-required')
  assert.match(missing.message, /--actor person or --actor agent/)
  const { events } = JSON.parse(call(['log'], 0).stdout)
  assert.deepEqual(events.filter(e => e.action === 'check').map(e => e.result), ['rejected', 'rejected'])
  assert.deepEqual(events.filter((e) => e.action === 'media.register').map((e) => [e.actor, e.result]),
    [['unknown', 'rejected']])
  assert.equal(await readFile(catalog, 'utf8'), original)

  // Simulate cleanup failing after the real lock has been released and the file committed.
  const hook = file('release.mjs')
  await writeFile(hook, `import { registerHooks } from 'node:module'
    registerHooks({ resolve(name, context, next) {
      const match = next(name, context)
      if (name !== '@openclaw/fs-safe/file-lock') return match
      const code = 'import { acquireFileLock as real } from ' + JSON.stringify(match.url) +
        ';export async function acquireFileLock(...args) { const lock = await real(...args);' +
        'return { ...lock, async release() { await lock.release(); throw Error("cleanup") } } }'
      return { shortCircuit: true, url: 'data:text/javascript,' + encodeURIComponent(code) }
    } })`)
  const saved = call([...input, ...pins, '--actor', 'agent'], 0, ['--import', hook])
  assert.equal(JSON.parse(saved.stdout).revision, plan.nextRevision)
  assert.match(JSON.parse(saved.stderr).message, /release the edit lock/)
  assert.deepEqual(JSON.parse(await readFile(catalog, 'utf8')).sources, [plan.component])
})

function installedAdd({ root, file }) {
  return (args, status = 0, actor = 'agent') => {
    const run = spawnSync(file('node_modules/.bin/aux'), ['--json', ...(actor ? ['--actor', actor] : []), ...args], {
      cwd: root, env: { ...process.env, AUXILIARY_ACTOR: undefined }, encoding: 'utf8',
    })
    assert.equal(run.status, status, [args.join(' '), run.stdout, run.stderr].join('\n'))
    return JSON.parse(status ? run.stderr : run.stdout)
  }
}

test('installed init distinguishes missing paths from unchecked ones and leaves setup intact', async t => {
  const { file } = await install(t)
  const root = file('trial')
  await mkdir(root)
  const run = installedAdd({ root, file })
  const invoke = (status, ...flags) => {
    const result = spawnSync(file('node_modules/.bin/aux'), ['init', '--actor', 'agent', ...flags], { cwd: root, encoding: 'utf8' })
    assert.equal(result.status, status, result.stderr)
    assert.equal(result.stderr, '')
    return result.stdout
  }
  const init = (status = 0) => JSON.parse(invoke(status, '--json'))
  const blank = init()
  assert.match(blank.example, /auxiliary\(/)
  assert.ok(invoke(0).includes(blank.example))
  assert.equal(blank.coverage, 'partial')
  assert.deepEqual(blank.found, [])
  assert.deepEqual(blank.unknown, [])
  assert.ok(blank.absent.includes('vite.config.mts'))
  await writeFile(file('trial/package.json'), '{"devDependencies":{"vite-plugin-auxiliary":"workspace:*"}}')
  const workspace = init()
  assert.deepEqual(workspace.mentions, ['package.json'])
  assert.match(workspace.steps.join(' '), /parent workspace/)
  assert.doesNotMatch(workspace.steps.join(' '), /aux add/)
  assert.equal(workspace.example, undefined)
  assert.doesNotMatch(invoke(0), /auxiliary\(/)
  await writeFile(file('trial/index.html'), '<h1>Private title</h1>')
  const plain = init()
  assert.deepEqual(plain.found, ['package.json', 'index.html'])
  assert.match(plain.steps.join(' '), /plain HTML/)
  const config = 'throw Error("Do not execute")\n// vite-plugin-auxiliary'
  await writeFile(file('trial/vite.config.mts'), config)
  await writeFile(file('trial/package.json'), '{')
  await symlink(file('content'), file('trial/content'))
  await writeFile(file('trial/vite.config.js'), 'x'.repeat(256 * 1024 + 1))
  const snapshot = async () => {
    const entries = await readdir(root, { withFileTypes: true })
    return Promise.all(entries.map(async entry => {
      const path = file('trial/' + entry.name)
      return [entry.name, entry.isSymbolicLink() ? await readlink(path) : await readFile(path)]
    }))
  }
  const before = await snapshot()
  const partial = init(1)
  assert.equal(partial.example, undefined)
  const event = run(['log']).events[0]
  assert.deepEqual([event.action, event.result], ['setup.inspect', 'rejected'])
  assert.deepEqual(partial.mentions, ['vite.config.mts'])
  assert.deepEqual(partial.unknown, ['package.json', 'vite.config.js', 'content', 'content/pages'])
  assert.ok(partial.unknown.every(path => !partial.absent.includes(path)))
  assert.match(partial.steps[0], /unchecked/)
  assert.doesNotMatch(JSON.stringify(partial), /Private title|Do not execute|--if-next/)
  assert.deepEqual(init(1), partial)
  const text = invoke(1)
  assert.match(text, /Unchecked .*package.json/)
  assert.doesNotMatch(text, /auxiliary\(|Private title|Do not execute/)
  assert.deepEqual(await snapshot(), before)
})

test('installed ids checks one directory without declarations, site execution or partial results on unsafe paths', async t => {
  const { root, file } = await install(t)
  const run = (...args) => spawnSync(file('node_modules/.bin/aux'), [...args, '--json', '--actor', 'agent'], {
    cwd: root, encoding: 'utf8',
  })
  const md = ['ids', 'notes', '--extension', '.md']
  await mkdir(file('notes/sub'), { recursive: true })
  const inputs = {
    'vite.config.ts': 'throw Error("CLI must not execute site code")',
    'notes/a.MD': '\uFEFF---\r\nid: North Head\r\n---\r\nPrivate',
    'notes/b.md': 'Private prose with no metadata',
    'notes/c.md': '---\nid: " Private "\n---',
    'notes/d.md': '---\nid: A\nid: B\n---',
    'notes/e.md': '---\nid: north head\n---',
    'notes/sub/f.md': '---\nid: North Head\nstate: draft\n---',
    'notes/sub/g.md': '---\nid: North Head\n---',
    'notes/other.mdx': '---\nkey: M\n---\nexport const id = "Private"',
  }
  for (const [path, content] of Object.entries(inputs)) await writeFile(file(path), content)
  const first = run(...md)
  assert.equal(first.status, 1)
  assert.equal(first.stderr, '')
  assert.equal(run(...md).stdout, first.stdout)
  assert.equal(run('ids', './notes/', '--extension', '.md').stdout, first.stdout)
  const report = JSON.parse(first.stdout)
  assert.equal(report.status, 'incomplete')
  assert.deepEqual(report.rows.filter(r => r.reason).map(r => r.reason),
    ['no-front-matter', 'invalid-text', 'duplicate-key'])
  const human = spawnSync(file('node_modules/.bin/aux'), [...md, '--actor', 'agent'], { cwd: root, encoding: 'utf8' })
  assert.equal(human.status, 1)
  for (const row of report.rows) if (row.reason) assert.ok(human.stdout.includes(row.reason))
  assert.doesNotMatch(human.stdout, /Private/)
  assert.deepEqual(report.rows.map(r => [r.file, r.status, r.id]), [
    ['notes/a.MD', 'duplicate', 'North Head'],
    ['notes/b.md', 'missing', undefined],
    ['notes/c.md', 'invalid', undefined],
    ['notes/d.md', 'unreadable', undefined],
    ['notes/e.md', 'present', 'north head'],
    ['notes/sub/f.md', 'duplicate', 'North Head'],
    ['notes/sub/g.md', 'duplicate', 'North Head'],
  ])
  const events = JSON.parse(run('log').stdout).events.filter(e => e.pid === first.pid)
  assert.deepEqual(events.map(e => [e.action, e.actor, e.count, e.result]), [['ids.inspect', 'agent', 7, 'rejected']])
  assert.doesNotMatch(JSON.stringify(events), /North Head|Private/)
  assert.doesNotMatch(first.stdout, /Private/)
  for (const [path, content] of Object.entries(inputs)) assert.equal(await readFile(file(path), 'utf8'), content)
  const mdx = run('ids', 'notes', '--extension', '.mdx', '--identity', 'key')
  assert.equal(mdx.status, 0, mdx.stderr)
  assert.deepEqual(JSON.parse(mdx.stdout).rows, [{ file: 'notes/other.mdx', id: 'M', status: 'present' }])
  const empty = run('ids', 'notes', '--extension', '.json')
  assert.equal(empty.status, 1)
  assert.equal(JSON.parse(empty.stdout).status, 'empty')
  const refuses = (...args) => {
    const result = run(...args)
    assert.equal(result.status, 1)
    assert.equal(result.stdout, '')
    assert.ok(JSON.parse(result.stderr).message)
  }
  refuses('ids', 'notes')
  refuses('ids', '../notes', '--extension', '.md')
  refuses('ids', file('notes'), '--extension', '.md')
  refuses(...md, '--identity', 'body')
  await symlink(file('package.json'), file('notes/z.txt'))
  refuses(...md)
  await unlink(file('notes/z.txt'))
  await link(file('notes/a.MD'), file('notes/z.md'))
  refuses(...md)
})

test('installed add previews, keeps existing work and creates only the reviewed private entry', async t => {
  const site = await install(t)
  const { root, file, createServer } = site
  const run = installedAdd(site)
  const read = path => readFile(file(path), 'utf8')
  const vanilla = run(['init'])
  assert.deepEqual(vanilla.mentions, ['package.json', 'vite.config.ts'])
  assert.ok(vanilla.absent.includes('auxiliary.refs.json'))
  assert.match(vanilla.steps.join(' '), /Reuse existing/)
  const config = 'throw Error("CLI must not run the site")'
  await writeFile(file('vite.config.ts'), config)
  assert.equal(run(['init']).example, undefined)
  run(['add', 'page', '../bad'], 1)
  run(['add', 'entry', 'projects'], 1)
  const page = ['add', 'page', 'about']
  const collection = ['add', 'collection', 'projects']
  const entry = ['add', 'entry', 'projects']
  for (const [env, flags, expected] of [
    [undefined, [], 'person'], ['agent', [], 'agent'], ['person', ['--actor', 'agent'], 'agent'],
  ]) {
    const result = spawnSync(file('node_modules/.bin/aux'), [...collection, ...flags], {
      cwd: root, env: { ...process.env, AUXILIARY_ACTOR: env }, encoding: 'utf8',
    })
    assert.equal(result.status, 0, result.stderr)
    assert.ok(result.stdout.trim().endsWith('--actor ' + expected))
  }
  const create = async args => {
    const plan = run(args)
    assert.equal(plan.dryRun, true)
    const apply = [...args, '--if-next', plan.nextRevision]
    assert.equal(run(apply, 1, null).code, 'actor-required')
    for (const { file } of plan.files) await assert.rejects(read(file), { code: 'ENOENT' })
    assert.deepEqual(run(apply).created, plan.files.map(f => f.file))
    assert.match(plan.recovery, /repeat the preview/)
    assert.ok(run(args).files.every(f => !f.create))
    run(apply, 2)
    assert.equal(run(['log']).events[0].result, 'conflict')
    assert.deepEqual(run([...args, '--if-next', run(args).nextRevision]).created, [])
    const event = run(['log']).events[0]
    assert.deepEqual([event.action, event.result], ['scaffold.create', 'unchanged'])
    return plan
  }
  const about = await create(page)
  assert.match(run(['init']).steps.join(' '), /Resume only missing work/)
  const start = run(collection)
  await mkdir(file('content/projects'))
  await writeFile(file('content/projects/custom.md'), 'Existing work')
  run([...collection, '--if-next', start.nextRevision], 2)
  assert.equal(await read('content/projects/custom.md'), 'Existing work')
  await rename(file('content/projects/custom.md'), file('content/custom.md'))
  // Resume from the first file of an interrupted setup.
  await writeFile(file('content/projects/.gitkeep'), '')
  run([...collection, '--if-next', start.nextRevision], 2)
  await assert.rejects(read('auxiliary/templates/projects.md'), { code: 'ENOENT' })
  const projects = run(collection)
  assert.deepEqual(run([...collection, '--if-next', projects.nextRevision]).created,
    ['auxiliary/templates/projects.md', 'auxiliary/collections/projects.json'])
  for (const f of [...about.files, ...projects.files]) assert.equal(await read(f.file), f.content)
  assert.match(run(['check', 'auxiliary/collections/projects.json'], 1).message, /collection declaration/)
  assert.equal(run(['log']).events[0].result, 'rejected')
  await mkdir(file('content/pages/occupied.json'))
  assert.match(run(['add', 'page', 'occupied'], 2).message, /occupied.json/)
  const draft = run(entry)
  const pins = [...entry, '--id', draft.id, '--if-next', draft.nextRevision]
  run([...entry, '--id', draft.id], 1)
  run([...entry, '--if-next', draft.nextRevision], 1)
  run(pins, 1, null)
  run([...entry, '--id', run(entry).id, '--if-next', draft.nextRevision], 2)
  run([...entry, '--id', '../oops', '--if-next', draft.nextRevision], 1)
  const refused = run(['log']).events[0]
  assert.equal(refused.action, 'collections.create')
  assert.equal(refused.file, undefined)
  const seed = 'auxiliary/templates/projects.md'
  const original = await read(seed)
  await writeFile(file(seed), original.replace('draft', 'published'))
  assert.match(run(entry, 1).message, /private/)
  const custom = original + '\nA custom body.\n'
  await writeFile(file(seed), custom)
  run(pins, 2)
  run(collection, 2)
  assert.equal(await read(seed), custom)
  await assert.rejects(read(draft.file), { code: 'ENOENT' })
  const fresh = run([...entry, '--dry-run'])
  const apply = [...entry, '--id', fresh.id, '--if-next', fresh.nextRevision]
  const saved = run(apply)
  assert.equal(saved.file, 'content/projects/' + fresh.id + '.md')
  assert.match(fresh.recovery, /aux inspect FILE id/)
  const recovered = run(['inspect', fresh.file, 'id'])
  assert.equal(recovered.value, fresh.id)
  // The draft declaration alone owns state. This project has no auxiliary.refs.json.
  const publish = ['set', fresh.file, 'state', 'published']
  assert.match(run([...publish, '--dry-run'], 1).message, /publication workflow/)
  assert.match(run([...publish, '--if-match', recovered.revision], 1).message, /publication workflow/)
  assert.equal(run(['inspect', fresh.file, 'state']).value, 'draft')
  await mkdir(file('content/notes'))
  await writeFile(file('content/notes/address.md'), '---\nstate: Vermont\n---\n')
  assert.ok(run(['set', 'content/notes/address.md', 'state', 'Maine', '--dry-run']).changed)
  assert.notEqual(recovered.revision, fresh.nextRevision)
  assert.equal(saved.revision, run(['inspect', saved.file]).revision)
  run(apply, 2)
  assert.equal(await read(saved.file), custom.replace('id: template', 'id: ' + JSON.stringify(fresh.id)))
  await writeFile(file(fresh.file), (await read(fresh.file)) + 'Later edit.\n')
  const changed = run(['inspect', fresh.file, 'id'])
  assert.equal(changed.value, fresh.id)
  assert.notEqual(changed.revision, recovered.revision)
  run(apply, 2)
  assert.match(await read(fresh.file), /Later edit\.\n$/)
  assert.equal(await read('vite.config.ts'), config)
  await symlink(file('content/projects'), file('content/linked'), 'dir')
  run(['add', 'collection', 'linked'], 1)

  await writeFile(file('vite.config.ts'), `
    import { auxiliary } from 'vite-plugin-auxiliary'
    import { draftCollection } from 'vite-plugin-auxiliary/files'
    import definition from './auxiliary/collections/projects.json' with { type: 'json' }
    export default { plugins: [auxiliary({
      pages: { ${about.binding} }, collections: { ${projects.binding} }, admin: true
    })] }
  `)
  const server = await createServer({ root, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false }, logLevel: 'silent' })
  try {
    assert.deepEqual((await server.ssrLoadModule('virtual:aux/pages')).default, {
      '/about': { title: 'about', intro: '' },
    })
  } finally { await server.close() }
})

test('Soundings accepts a CLI draft from its own template and keeps it private', async t => {
  const site = await install(t, 'soundings')
  const { root, file, createServer } = site
  const run = installedAdd(site)
  const entry = ['add', 'entry', 'stories']
  const { id, nextRevision } = run(entry)
  const draft = run([...entry, '--id', id, '--if-next', nextRevision])
  const template = await readFile(file('content/story-template.md'), 'utf8')
  assert.equal(await readFile(file(draft.file), 'utf8'), template.replace('id: template', 'id: ' + JSON.stringify(id)))
  assert.equal(run(['refs', 'stories', id]).targets[0].eligible, false)
  const server = await createServer({ root, optimizeDeps: { noDiscovery: true }, server: { port: 0 }, logLevel: 'silent' })
  try {
    await server.listen()
    const origin = new URL(server.resolvedUrls.local[0]).origin
    const reply = await fetch(origin + '/__auxiliary/page', {
      method: 'POST', headers: { origin, 'Content-Type': 'application/json', 'x-auxiliary': 'editor' },
      body: JSON.stringify({ action: 'read', page: ':stories:' + id }),
    })
    assert.equal(reply.status, 200)
    const record = await reply.json()
    assert.equal(record.revision, draft.revision)
    assert.equal(record.values.title, 'Untitled')
    for (const name of ['pages', 'links']) {
      const result = (await server.ssrLoadModule('virtual:aux/' + name)).default
      assert.ok(!JSON.stringify(result).includes(id))
    }
  } finally { await server.close() }
})
