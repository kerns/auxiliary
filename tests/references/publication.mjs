import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { install } from '../site.mjs'

test('the site names the public state and all file operations check exactly that value', async (t) => {
  const { root, file } = await install(t)
  const write = (path, data) => writeFile(file(path), typeof data === 'string' ? data : JSON.stringify(data))
  const run = (cmd, ...args) =>
    spawnSync(file('node_modules/.bin/' + cmd), args, { cwd: root, encoding: 'utf8' })
  const cli = (...args) => run('aux', '--json', '--actor', 'agent', ...args)
  await write('api.mjs', "export * from 'vite-plugin-auxiliary/files'")
  const { openFile, inspectReferences, referenceImpact } = await import(pathToFileURL(file('api.mjs')))
  const rule = { field: 'publication', equals: 'published' }
  const declare = (published) =>
    write('auxiliary.refs.json', {
      targets: { work: { directory: 'work', extension: '.mdx', published } },
      uses: [{ file: 'content/home.json', field: 'lead', kind: 'work' }],
    })
  await mkdir(file('work'))
  const path = 'work/first.mdx'
  const story = (id, state) =>
    [
      '---',
      'id: ' + id,
      'title: Noon # keep',
      'publication: ' + JSON.stringify(state),
      '---',
      '<Example id="timer" />',
      '',
    ].join('\r\n')
  const original = story('first', 'published')
  await write(path, original)
  await write('content/home.json', { lead: 'first' })
  for (const [id, state] of [
    ['second', 'unpublished'],
    ['third', 'trashed'],
    ['fourth', 'Published'],
  ])
    await write('work/' + id + '.mdx', story(id, state))
  for (const malformed of [
    null,
    [],
    {},
    ' ',
    { field: 'publication' },
    { ...rule, equals: '' },
    { ...rule, equals: ['published'] },
    { ...rule, field: 'id' },
    { ...rule, field: 'body' },
    { ...rule, extra: 1 },
  ]) {
    await declare(malformed)
    await assert.rejects(inspectReferences(root))
  }
  await declare(rule)
  for (const state of [true, '', ' ', 'published ']) {
    await write(path, story('first', state))
    await assert.rejects(inspectReferences(root), /visibility/)
  }
  await write(path, original.replace('publication:', 'old:'))
  await assert.rejects(inspectReferences(root))
  await write(path, original)
  const result = await inspectReferences(root)
  assert.deepEqual(
    result.targets.filter((t) => t.eligible).map((t) => t.id),
    ['first'],
  )
  assert.deepEqual((await referenceImpact(root, 'work', 'first')).publicationRule, rule)
  assert.match(JSON.parse(cli('doctor').stdout).checks.references.message, /work eligible 1\/4/)
  const entry = openFile(root, { file: path, fields: ['title', 'publication'] })
  const { revision } = await entry.read()
  for (const value of ['unpublished', 'trashed', 'Published', '']) {
    await assert.rejects(entry.save({ publication: value }, { revision }))
    const invalid = cli('set', path, 'publication', value, '--if-match', revision)
    assert.equal(invalid.status, 1)
    assert.match(JSON.parse(invalid.stderr).message, /publication workflow/)
  }
  assert.equal(await readFile(file(path), 'utf8'), original)
  const changes = { title: 'Sky' }
  await entry.save(changes, await entry.preview(changes))
  assert.equal(await readFile(file(path), 'utf8'), original.replace('Noon', '"Sky"'))
  const other = openFile(root, { file: 'work/second.mdx', fields: ['publication'] })
  const second = await other.read()
  for (const publication of ['published', 'trashed', 'unknown', ' ']) {
    await assert.rejects(other.preview({ publication }), /publication workflow/)
    await assert.rejects(other.save({ publication }, second), /publication workflow/)
    const refused = cli('set', 'work/second.mdx', 'publication', publication, '--dry-run')
    assert.equal(refused.status, 1)
    assert.match(JSON.parse(refused.stderr).message, /publication workflow/)
  }
  assert.equal((await other.read()).revision, second.revision)
  await write('work/second.mdx', story('second', 'published'))
  assert.equal((await referenceImpact(root, 'work', 'second')).status, 'eligible')
  await write('elsewhere.json', { publication: 'print' })
  const outside = openFile(root, { file: 'elsewhere.json', fields: ['publication'] })
  await outside.save({ publication: 'online' }, await outside.preview({ publication: 'online' }))
  assert.equal((await outside.read()).data.publication, 'online')
  await write('main.js', "import pages from 'virtual:aux/pages';console.log(pages)")
  const config = `import { auxiliary } from 'vite-plugin-auxiliary'
    export default {plugins:[auxiliary({pages:{'/':{file:'content/home.json',fields:['lead']}},
    collections:{work:{directory:'work',extension:'.mdx',fields:['title'],routeFields:['publication'],
    route:({data,id})=>data.publication==='published'?'/item/'+id:null}}})]}`
  await write('vite.config.ts', config)
  const build = run('vite', 'build')
  assert.equal(build.status, 0, build.stderr)
  await write('vite.config.ts', config.replace("==='published'", "!=='trashed'"))
  const mismatch = run('vite', 'build')
  assert.equal(mismatch.status, 1)
  assert.match(mismatch.stderr, /Reference rules disagree/)
})
