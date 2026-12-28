import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { install } from '../site.mjs'

test('declared links survive a move and stay valid across competing writes, direct edits and a build', async (t) => {
  const { root, file, createServer } = await install(t)
  const write = (name, value) =>
    writeFile(file(name), typeof value === 'string' ? value : JSON.stringify(value))
  const run = (bin, ...args) =>
    spawnSync(file('node_modules/.bin/' + bin), args, { cwd: root, encoding: 'utf8' })
  const cli = (...args) => run('aux', '--json', '--actor', 'agent', ...args)
  const refs = (status = 0) => {
    const result = cli('refs')
    assert.equal(result.status, status, result.stderr)
    return JSON.parse(result.stdout)
  }
  await mkdir(file('stories'))
  await mkdir(file('assets'))
  const story = (id, published = true, title = 'PRIVATE_TITLE') =>
    '---\nkey: ' + id + '\npublished: ' + published + '\ntitle: ' + title + '\n---\nBody\n'
  await write('stories/a.md', story('alpha'))
  await write('stories/b.md', story('bravo'))
  await write('assets/photo.json', { id: 'picture' })
  const issue = 'content/issue.json'
  const original = '{ "lead": "alpha", "other": [1,2], "title": "PRIVATE_TITLE" }\n'
  await write(issue, original)
  const rules = {
    targets: {
      stories: { directory: 'stories', extension: '.md', identity: 'key', published: 'published' },
      assets: { directory: 'assets', extension: '.json' },
    },
    uses: [{ file: issue, field: 'lead', kind: 'stories' }],
  }
  await write('auxiliary.refs.json', rules)
  await write(
    'vite.config.ts',
    `import { auxiliary } from 'vite-plugin-auxiliary'
    export default {plugins: [auxiliary({
      pages:{'/':{file:'content/issue.json',fields:['lead'],editor:{field:'lead'}}},
      collections:{stories:{directory:'stories',extension:'.md',identity:'key',routeFields:['published'],
      route:({id,data})=>data.published?'/stories/'+id:null,fields:['title']}}
    })]}`,
  )
  await write('main.js', "import links from 'virtual:aux/links';console.log(links)")
  await write('files.mjs', "export * from 'vite-plugin-auxiliary/files'")
  const { openFile, inspectReferences, diagnoseProject } = await import(pathToFileURL(file('files.mjs')))
  const doctor = (status = 0) => {
    const call = cli('doctor')
    assert.equal(call.status, status, call.stderr)
    assert.doesNotMatch(call.stdout, /PRIVATE_TITLE/)
    return JSON.parse(call.stdout)
  }
  const health = doctor()
  assert.deepEqual(health, await diagnoseProject(root))
  assert.equal(health.status, 'ok')
  assert.match(health.checks.references.message, /No publication rule for assets/)
  assert.equal(health.checks.media.status, 'skipped')
  const cover = openFile(root, { file: issue, fields: ['lead', 'title'] })
  const target = openFile(root, { file: 'stories/b.md', fields: ['key', 'published', 'title'] })
  assert.equal(refs().uses[0].target, 'stories/a.md')
  await rename(file('stories/a.md'), file('stories/renamed.md'))
  assert.equal(refs().uses[0].target, 'stories/renamed.md')
  await write('stories/c.md', story('alpha'))
  const impact = (kind, id, status = 0) => {
    const result = cli('refs', kind, id)
    assert.equal(result.status, status, result.stderr)
    return JSON.parse(result.stdout)
  }
  const ambiguous = impact('stories', 'alpha', 1)
  assert.equal(ambiguous.status, 'ambiguous')
  assert.equal(ambiguous.uses[0].status, 'ambiguous')
  assert.equal(ambiguous.targets.length, 2)
  const duplicate = refs(1).diagnostics
  assert.deepEqual(
    duplicate.map((d) => d.code),
    ['duplicate', 'ambiguous'],
  )
  assert.equal(duplicate[0].field, 'key')
  await write('auxiliary.images.json', '{"private":PRIVATE_TITLE}')
  const failed = doctor(1)
  assert.equal(failed.checks.references.status, 'failed')
  assert.equal(failed.checks.media.status, 'failed')
  await rm(file('auxiliary.images.json'))
  await rm(file('stories/c.md'))
  await write(issue, original.replace('alpha', 'picture'))
  const wrong = impact('assets', 'picture')
  assert.deepEqual(wrong.uses, [])
  assert.equal(wrong.wrongKind[0].kind, 'stories')
  assert.equal(impact('stories', 'picture', 1).uses[0].status, 'wrong-kind')
  await write('stories/c.md', story('picture'))
  assert.equal(impact('stories', 'picture').uses[0].status, 'ok')
  assert.deepEqual(impact('assets', 'picture').wrongKind, [])
  await rm(file('stories/c.md'))
  await write(issue, '{')
  assert.equal(cli('refs', 'stories', 'alpha').status, 1)
  await write(issue, original)
  await assert.rejects(target.preview({ key: 'new' }), /read-only/)
  const set = ['set', issue, 'lead', 'bravo']
  const plan = JSON.parse(cli(...set, '--dry-run').stdout)
  assert.ok(plan.referenceRevision)
  assert.equal(cli(...set, '--if-match', plan.revision, '--if-next', plan.nextRevision).status, 2)
  await assert.rejects(cover.save({ lead: 'alpha' }, plan), { name: 'Conflict' })
  await assert.rejects(cover.save({ lead: 'bravo' }, { ...plan, referenceRevision: undefined }), {
    name: 'Conflict',
  })
  await write('stories/b.md', story('bravo', true, 'Revised'))
  const stale = cli(...set, '--if-match', plan.revision, '--if-refs', plan.referenceRevision)
  assert.equal(stale.status, 2, stale.stderr)
  assert.equal(await readFile(file(issue), 'utf8'), original)
  const refused = cli('set', issue, 'lead', 'picture', '--if-match', plan.revision)
  assert.equal(refused.status, 1)
  assert.equal(JSON.parse(refused.stderr).problem.code, 'wrong-kind')
  // An outside edit can bypass the project lock while replacement is staged.
  await assert.rejects(
    cover.save(
      { lead: 'bravo' },
      {
        revision: plan.revision,
        verify: async () => {
          await write('stories/b.md', story('bravo', false))
          return true
        },
      },
    ),
    { name: 'Conflict' },
  )
  assert.equal(await readFile(file(issue), 'utf8'), original)
  await write('stories/b.md', story('bravo'))
  await assert.rejects(target.preview({ published: false }), /publication workflow/)
  await assert.rejects(target.save({ published: false }, await target.read()), /publication workflow/)
  const rejected = cli('set', 'stories/b.md', 'published', 'false', '--boolean', '--dry-run')
  assert.equal(rejected.status, 1)
  assert.match(JSON.parse(rejected.stderr).message, /publication workflow/)
  // Both edits reviewed the same reference graph. Only one can commit against it.
  const edit = { title: 'Revised', published: true }
  const targetPlan = await target.preview(edit)
  const leadPlan = await cover.preview({ lead: 'bravo' })
  const race = await Promise.allSettled([
    cover.save({ lead: 'bravo' }, leadPlan),
    target.save(edit, targetPlan),
  ])
  assert.equal(race.filter((r) => r.status === 'fulfilled').length, 1)
  assert.equal(race.find((r) => r.status === 'rejected').reason.name, 'Conflict')
  assert.equal((await inspectReferences(root)).diagnostics.length, 0)
  await write('stories/b.md', story('bravo', false))
  await write(issue, original.replace('alpha', 'gone'))
  assert.equal(refs(1).diagnostics[0].code, 'missing')
  const broken = run('vite', 'build')
  assert.equal(broken.status, 1)
  assert.match(broken.stderr, /missing stories reference/)
  await cover.save({ title: 'Second' }, await cover.read())
  const server = await createServer({
    root,
    server: { host: '127.0.0.1', port: 0, strictPort: true, hmr: false },
    logLevel: 'silent',
  })
  try {
    await server.listen()
    const origin = new URL(server.resolvedUrls.local[0]).origin
    const post = (body) =>
      fetch(origin + '/__auxiliary/page', {
        method: 'POST',
        headers: { origin, 'Content-Type': 'application/json', 'x-auxiliary': 'editor' },
        body: JSON.stringify({ page: '/', ...body }),
      })
    const { id, revision } = await (await post({ action: 'read' })).json()
    const save = (lead) => post({ action: 'save', id, revision, changes: { lead } })
    for (const [lead, reason] of [
      ['bravo', 'unpublished'],
      ['picture', 'wrong-kind'],
    ]) {
      const res = await save(lead)
      assert.equal(res.status, 422)
      assert.match((await res.json()).message, new RegExp(reason))
    }
    assert.equal((await save('alpha')).status, 200)
    // The same repair made directly, via the editor endpoint, Node and the installed CLI
    // must have identical bytes. A stale client can never replay it over a newer repair.
    const expected = original.replace('PRIVATE_TITLE', 'Second')
    const damaged = expected.replace('alpha', 'gone')
    assert.equal(await readFile(file(issue), 'utf8'), expected)
    assert.equal((await save('alpha')).status, 409)
    await write(issue, damaged)
    const proposal = await cover.preview({ lead: 'alpha' })
    await cover.save({ lead: 'alpha' }, proposal)
    assert.equal(await readFile(file(issue), 'utf8'), expected)
    await write(issue, damaged)
    const pins = [
      '--if-match',
      proposal.revision,
      '--if-next',
      proposal.nextRevision,
      '--if-refs',
      proposal.referenceRevision,
    ]
    const repair = ['set', issue, 'lead', 'alpha', ...pins]
    const applied = cli(...repair)
    assert.equal(applied.status, 0, applied.stderr)
    assert.equal(cli(...repair).status, 2)
    assert.equal(await readFile(file(issue), 'utf8'), expected)
    await write('auxiliary.refs.json', { ...rules, uses: [] })
    const now = await cover.read()
    assert.equal(
      (await post({ action: 'save', id, revision: now.revision, changes: { lead: 'gone' } })).status,
      409,
    )
    await write('auxiliary.refs.json', rules)
  } finally {
    await server.close()
  }
  const build = run('vite', 'build')
  assert.equal(build.status, 0, build.stderr)
  const log = cli('log').stdout
  assert.doesNotMatch(log, /PRIVATE_TITLE|bravo|gone|picture/)
  const { events } = JSON.parse(log)
  for (const result of ['ok', 'invalid-reference', 'conflict'])
    assert.ok(
      events.some((e) => e.action === 'save' && e.file === issue && e.result === result),
      result,
    )
  assert.ok(events.some((e) => e.action === 'build.verify' && e.result === 'ok'))
})
