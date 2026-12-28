import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { install } from './site.mjs'

test('a vanilla site can install, edit a file, rebuild and reinstall', async (t) => {
  const { root, file, npm, flags, createServer } = await install(t)
  const pkg = file('node_modules/vite-plugin-auxiliary')
  const installed = await readdir(pkg, { recursive: true, withFileTypes: true })
  const paths = installed.filter(entry => entry.isFile()).map(entry => join(entry.parentPath, entry.name).slice(pkg.length + 1))
  const sources = new Set(await readdir('packages/vite-plugin/src'))
  for (const path of paths) {
    // Removed modules must disappear on the next build, even in a reused checkout.
    const module = /^dist\/([^/]+?)(?:\.d\.ts|\.js)$/.exec(path)
    if (module) assert.ok(sources.has(module[1] + '.ts'), 'Stale package file: ' + path)
    // Keep local tool state, credentials and development files out of the installed package.
    assert.doesNotMatch(path, /(?:^|\/)\.|(?:^|\/)(?:studio|tests|examples|codegraph|antigravity)(?:\/|\.|$)|\.(?:map|pem|key|sqlite)$/i)
    if (path.startsWith('dist/')) {
      assert.doesNotMatch(await readFile(join(pkg, path), 'utf8'), /Auxiliary Studio|\/studio\/sketches\/|\.studio-bar\b/, path)
    }
  }
  assert.ok(paths.includes('skills/auxiliary/templates/start/README.md'))
  assert.ok(paths.includes('skills/auxiliary-component/SKILL.md'))
  const notices = await readFile(join(pkg, 'dist/ui/THIRD-PARTY-NOTICES.md'), 'utf8')
  assert.match(notices, /^## react - /m)
  assert.match(notices, /Permission is hereby granted/)
  const editorCss = await readFile(file('node_modules/vite-plugin-auxiliary/dist/ui/editor.css'), 'utf8')
  assert.doesNotMatch(editorCss, /\.(?:catalog|study|tiles|section-row|sort-handle|field-grid)\b/)
  const server = await createServer({
    root,
    server: { middlewareMode: true, hmr: false },
    logLevel: 'silent',
  })
  const home = file('content/home.json')
  const original = JSON.parse(await readFile(home, 'utf8'))
  const updated = { ...original, title: 'The orchard' }
  try {
    const page = async () => (await server.ssrLoadModule('virtual:aux/page')).default
    // A server-side accessor must get fresh data without browser code or a collection.
    const solid = async () => (await server.ssrLoadModule('virtual:aux/solid')).page('/')()
    // A server accept boundary traps updates in runners such as Start with Nitro.
    const react = async () => (await server.ssrLoadModule('virtual:aux/react')).usePage('/')
    assert.deepEqual(await react(), await page())
    assert.equal(server.environments.ssr.moduleGraph.getModuleById('\0virtual:aux/react').acceptedHmrDeps.size, 0)
    assert.deepEqual(await solid(), await page())
    assert.deepEqual(await page(), { title: original.title, body: original.body })
    await writeFile(home, JSON.stringify(updated))
    for (let i = 0; i < 100 && (await page()).title !== updated.title; i++) await delay(50)
    assert.equal((await page()).title, updated.title)
    assert.equal((await solid()).title, updated.title)
    assert.equal((await react()).title, updated.title)
  } finally {
    await server.close()
  }
  // Exercise the packed executable from the consumer, including its exit codes.
  function cli(args, status = 0, input) {
    const result = spawnSync(file('node_modules/.bin/aux'), ['--json', ...args], {
      env: { ...process.env, AUXILIARY_ACTOR: 'person' },
      cwd: root,
      encoding: 'utf8',
      input,
    })
    assert.equal(result.status, status, result.error?.message ?? result.stderr)
    return JSON.parse(status ? result.stderr : result.stdout)
  }
  // Read-only checks must work even when no framework or executable site config can be loaded.
  const cliEntry = file('node_modules/vite-plugin-auxiliary/cli.mjs')
  const forbid = file('no-host.mjs')
  await writeFile(
    forbid,
    `import { registerHooks } from 'node:module'
    registerHooks({ resolve(name, context, next) {
      if (/^(vite|react|react-dom)([/]|$)|vite[.]config|[.][jt]sx$/.test(name))
        throw Error('Loaded framework: ' + name)
      return next(name, context)
    }})`,
  )
  const empty = spawnSync(process.execPath, ['--import', forbid, cliEntry, 'doctor', '--json'], {
    env: { ...process.env, AUXILIARY_ACTOR: 'agent' },
    cwd: root,
    encoding: 'utf8',
  })
  assert.equal(empty.status, 1, empty.stderr)
  assert.equal(JSON.parse(empty.stdout).status, 'unchecked')
  assert.equal(JSON.parse(empty.stdout).suggestion, 'aux init')
  const recorded = cli(['log']).events.filter((e) => e.pid === empty.pid)
  assert.deepEqual(
    recorded.map((e) => e.action),
    ['doctor'],
  )
  assert.equal(recorded[0].actor, 'agent')
  assert.equal(recorded[0].channel, 'cli')
  await rm(forbid)
  // A native parser error can quote the offending value into an agent's log.
  await writeFile(file('broken.json'), '{"note": PRIVATE_VALUE}')
  const failure = cli(['inspect', 'broken.json'], 1)
  assert.match(failure.message, /Invalid JSON/)
  assert.doesNotMatch(failure.message, /PRIVATE/)
  const path = 'content/home.json'
  const { revision, value } = cli(['inspect', path, 'title'])
  assert.equal(value, updated.title)
  const set = ['set', path, 'title', 'Evening', '--if-match', revision]
  const preview = cli([...set, '--dry-run'])
  assert.equal(await readFile(home, 'utf8'), JSON.stringify(updated))
  assert.ok(!Object.hasOwn(preview, 'edits'))
  assert.deepEqual(cli([...set, '--dry-run', '--show-edits']), {
    ...preview,
    edits: [{ before: JSON.stringify(value), after: '"Evening"' }],
  })
  assert.deepEqual(cli(['set', path, 'title', value, '--show-edits', '--dry-run']).edits, [])
  cli([...set, '--show-edits'], 1)
  cli(['inspect', path, '--show-edits'], 1)
  cli(['media', 'register', 'live', 'test', 'Test', '--dry-run', '--show-edits'], 1)
  const plain = spawnSync(process.execPath, [cliEntry, ...set, '--show-edits', '--dry-run'], {
    cwd: root,
    encoding: 'utf8',
  })
  assert.equal(plain.status, 1)
  assert.match(plain.stderr, /--json/)
  const pin = ['--if-next', preview.nextRevision]
  cli([...set, '--dry-run', ...pin], 1)
  cli([...set, '--if-next', 'bad'], 1)
  cli(['media', 'register', 'live', 'test', 'Live', '--if-match', 'bad', ...pin], 1)
  assert.equal(cli(['set', path, 'title', 'Different', '--if-match', revision, ...pin], 2).code, 'conflict')
  assert.equal(cli(['set', path, 'title', updated.title, '--if-match', revision, ...pin], 2).code, 'conflict')
  assert.equal(await readFile(home, 'utf8'), JSON.stringify(updated))
  assert.equal(cli([...set, ...pin, '--actor', 'agent']).revision, preview.nextRevision)
  assert.equal(cli(['inspect', path]).revision, preview.nextRevision)
  assert.equal(cli(['set', path, 'title', 'Evening', '--if-match', preview.nextRevision]).changed, false)
  updated.title = 'Evening'
  assert.equal(cli([...set, '--actor', 'person'], 2).code, 'conflict')
  const { events } = cli(['log'])
  assert.ok(events.some((e) => e.action === 'file.change' && e.file === path && e.result === 'observed'))
  assert.ok(events.some((e) => e.action === 'save' && e.actor === 'agent' && e.channel === 'cli' && e.result === 'ok'))
  assert.ok(events.some((e) => e.action === 'save' && e.actor === 'person' && e.result === 'conflict'))
  assert.ok(events.some((e) => e.action === 'serve.configure' && e.actor === 'system' && e.channel === 'vite'))
  assert.ok(events.some((e) => e.action === 'file.change' && e.actor === 'unknown' && e.channel === 'vite'))
  const broken = events.find((e) => e.file === 'broken.json')
  assert.ok(broken)
  assert.equal(events.filter((e) => e.pid === broken.pid && e.action === 'cli').length, 0)
  assert.ok(events.some((e) => e.action === 'inspect' && e.file === 'broken.json' && e.result === 'error'))
  assert.ok(events.some((e) => e.action === 'save' && e.file === path && e.result === 'conflict'))
  assert.ok(events.some((e) => e.action === 'save' && e.file === path && e.result === 'unchanged'))
  assert.doesNotMatch(JSON.stringify(events), /PRIVATE|orchard|Evening/)
  cli(['set', path, 'title', 'Blind'], 1)
  cli(['set', path, 'title', 'Ambiguous', '--stdin', '--dry-run'], 1)
  cli(['check', '../outside.json'], 1)
  async function checkBuild() {
    npm('run', 'build')
    const output = await readdir(file('dist'), { recursive: true, withFileTypes: true })
    const files = output.filter((entry) => entry.isFile())
    const bytes = await Promise.all(
      files.map((entry) => readFile(join(entry.parentPath, entry.name), 'utf8')),
    )
    assert.ok(bytes.some((text) => text.includes(updated.title)))
    assert.ok(
      bytes.every(
        (text) =>
          !text.includes(original.note) &&
          !text.includes('__auxiliary') &&
          !text.includes('auxiliary:draft') &&
          !text.includes('Auxiliary Studio') &&
          !text.includes('Copy context for an agent') &&
          !text.includes('.studio-bar'),
      ),
    )
    assert.equal(await readFile(home, 'utf8'), JSON.stringify(updated))
  }
  await checkBuild()
  npm('ci', '--offline', ...flags)
  const story = 'content/story.md'
  const header =
    '---\r\ntitle: Light # preserve\r\nfeatured: true # keep\r\n__proto__: [quiet]\r\n1: one\r\n---\r\n'
  await writeFile(file(story), header + 'Old')
  const base = cli(['check', story, 'title', 'body'])
  // Discovery names every text key, never its value, and doesn't rename the numeric one.
  assert.deepEqual(cli(['inspect', story]), {
    file: story,
    revision: base.revision,
    fields: JSON.parse('{"title":"string","featured":"boolean","__proto__":"unsupported","body":"string"}'),
  })
  const flag = ['set', story, 'featured', 'false', '--if-match', base.revision]
  cli(flag, 1)
  const toggled = cli([...flag, '--boolean'])
  assert.equal(cli(['inspect', story, 'featured']).value, false)
  const back = cli(['set', story, 'featured', 'true', '--boolean', '--if-match', toggled.revision])
  assert.equal(back.revision, base.revision)
  const reveal = ['--dry-run', '--show-edits']
  const quoted = cli(['set', story, 'title', 'title: change', ...reveal])
  assert.deepEqual(quoted.edits, [{ before: 'Light', after: '"title: change"' }])
  const prose = 'A **line**.\r\n\r\n'
  const write = ['set', story, 'body', '--stdin', '--if-match', base.revision]
  const long = 'PRIVATE_CAPTION\r\n'.repeat(8000)
  assert.deepEqual(cli([...write, ...reveal], 0, long).edits, [{ before: 'Old', after: long }])
  assert.doesNotMatch(JSON.stringify(cli(['log'])), /PRIVATE_CAPTION/)
  const body = cli([...write, ...reveal], 0, prose)
  assert.deepEqual(body.edits, [{ before: 'Old', after: prose }])
  assert.match(cli(write, 1, '').message, /--if-next/)
  cli([...write, '--if-next', body.nextRevision], 2, '')
  assert.equal(await readFile(file(story), 'utf8'), header + 'Old')
  cli([...write, '--if-next', body.nextRevision], 0, prose)
  assert.equal(await readFile(file(story), 'utf8'), header + prose)
  const clear = ['set', story, 'body', '--stdin', '--if-match', body.nextRevision]
  const clearPlan = cli([...clear, '--dry-run'], 0, '')
  cli([...clear, '--if-next', clearPlan.nextRevision], 0, '')
  assert.equal(await readFile(file(story), 'utf8'), header)
  await writeFile(file(story), header + 'Hand edit')
  cli([...write, '--if-next', body.nextRevision], 2, 'Lost')
  assert.equal(await readFile(file(story), 'utf8'), header + 'Hand edit')
  await checkBuild()
})
