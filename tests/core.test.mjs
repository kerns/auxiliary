import { auxiliary } from '../packages/vite-plugin/dist/index.js'
import { writeDeclarations } from '../packages/vite-plugin/dist/declarations.js'
import { writeFileSync } from 'node:fs'
import { parseCatalog } from '../packages/vite-plugin/dist/images.js'
import { openCollections } from '../packages/vite-plugin/dist/collections.js'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { editorFields } from '../packages/vite-plugin/dist/fields.js'
import { isAdminList, isMessage, isRecordState, savedRevision } from '../packages/vite-plugin/dist/protocol.js'
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { operation, operations, recent, withCaller, flushLog } from '../packages/vite-plugin/dist/log.js'
import { writePhoto, writeRevision } from '../packages/vite-plugin/dist/writer.js'
import * as files from '../packages/vite-plugin/dist/files.js'
import * as media from '../packages/vite-plugin/dist/media.js'

const pkg = resolve('packages/vite-plugin')
const local = createRequire(join(pkg, 'package.json'))
const { parseAst } = await import(pathToFileURL(local.resolve('vite')))

function visit(node, check) {
  if (!node || typeof node !== 'object') return
  if (node.type) check(node)
  for (const child of Object.values(node)) visit(child, check)
}

// Catch accidental shortcuts in authored package code, including aliased imports.
test('strict types and the core writer boundary apply to new modules', async () => {
  const readers = new Set(['readFile', 'lstat', 'readdir', 'readlink', 'realpath', 'existsSync', 'realpathSync'])
  const adapters = ['src/cli.ts', 'src/cli-help.ts', 'src/index.ts', 'src/server.ts']
  const manifest = JSON.parse(await readFile(join(pkg, 'package.json'), 'utf8'))
  assert.deepEqual(Object.keys(manifest.exports).sort(), ['.', './files', './media', './panel', './react', './text', './theme'])
  assert.equal(manifest.peerDependenciesMeta.react.optional, true)
  assert.deepEqual(Object.keys(manifest.bin), ['aux'])
  const checked = new Set()
  for (const project of ['.', 'editor', 'studio', 'tsconfig.tools.json']) {
    const tsc = join(pkg, 'node_modules/typescript/bin/tsc')
    const output = execFileSync(process.execPath, [tsc, '--showConfig', '-p', project], { cwd: pkg })
    const { compilerOptions: options, files } = JSON.parse(output)
    assert.ok(!options.noCheck)
    if (project === 'tsconfig.tools.json') assert.equal(options.checkJs, true)
    for (const flag of [
      'strict',
      'noUncheckedIndexedAccess',
      'exactOptionalPropertyTypes',
      'noImplicitOverride',
      'noImplicitReturns',
      'noUnusedLocals',
      'noUnusedParameters',
    ])
      assert.equal(options[flag], true, project + ' requires ' + flag)
    for (const [key, value] of Object.entries(options))
      if (/^(strict|noImplicit|useUnknownInCatch|alwaysStrict)/.test(key)) assert.notEqual(value, false, key)
    const base = project === 'tsconfig.tools.json' ? '.' : project
    for (const name of files) checked.add(resolve(pkg, base, name))
  }
  assert.ok(checked.has(resolve(pkg, manifest.bin.aux)), 'The command launcher must be type checked')
  for (const dir of ['.', 'src', 'editor', 'studio']) {
    for (const name of await readdir(join(pkg, dir), { recursive: dir !== '.' })) {
      if (!/\.[cm]?[jt]sx?$/.test(name)) continue
      const file = join(dir, name)
      assert.ok(checked.has(join(pkg, file)), file + ' is outside the type checks')
      const code = await readFile(join(pkg, file), 'utf8')
      assert.doesNotMatch(code, /@ts-(ignore|nocheck|expect-error)/, file)
      // These scripts generate docs, sample content and Studio cards outside the product.
      if (['cli-reference.mjs', 'studio/vite.config.mjs', 'studio/previews.mjs'].includes(file)) continue
      visit(parseAst(code, { lang: name.endsWith('x') ? 'tsx' : 'ts' }), (node) => {
        const problem = file + ' near ' + code.slice(node.start, node.end).slice(0, 100)
        assert.notEqual(node.type, 'TSAnyKeyword', problem)
        if (file !== 'src/json.ts' && node.type === 'MemberExpression' && node.object.name === 'JSON')
          assert.notEqual(
            node.property.name ?? node.property.value,
            'parse',
            'Use parseJson and narrow unknown in ' + file,
          )
        assert.notEqual(node.type, 'TSNonNullExpression', problem)
        if (dir === 'src') {
          assert.notEqual(node.type, 'TSTypeAssertion', problem)
          if (node.type === 'TSAsExpression')
            assert.equal(node.typeAnnotation.typeName?.name, 'const', problem)
        }
        if (node.type === 'CallExpression')
          assert.ok(!['require', 'createRequire'].includes(node.callee.name), problem)
        if (node.type === 'ImportExpression' && typeof node.source.value !== 'string')
          return assert.ok(file === 'src/server.ts' ||
            (file === 'editor/SitePanel.tsx' && node.source.name === 'url'), problem)
        const id = node.source?.value
        if (typeof id !== 'string') return
        if (/^(node:)?(child_process|module)$/.test(id)) assert.fail(problem)
        if (/^(node:)?fs(\/promises)?$/.test(id) && file !== 'src/log.ts') {
          assert.equal(node.type, 'ImportDeclaration', problem)
          for (const spec of node.specifiers) assert.ok(readers.has(spec.imported?.name), problem)
        }
        if (
          id.startsWith('@openclaw/fs-safe/') &&
          !['@openclaw/fs-safe/root', '@openclaw/fs-safe/errors'].includes(id)
        )
          assert.equal(file, 'src/writer.ts', problem)
        if (/\/writer(\.[jt]s)?$/.test(id))
          assert.ok(['src/page.ts', 'src/catalog.ts', 'src/collections.ts', 'src/scaffold.ts', 'src/declarations.ts'].includes(file), problem)
        // Only the optional visitor adapter may import React. Keep its dependency
        // graph one-way, so the shared reader and other hosts stay framework-free.
        if (file === 'src/panel.ts') {
          assert.equal(node.importKind, 'type', problem)
          assert.equal(id, 'react', problem)
          return
        }
        if (file === 'src/panel-module.ts' && id === 'vite') return
        if (file === 'src/react.ts') {
          assert.ok(['react', './text.js'].includes(id), problem)
          return
        }
        if (['src/text.ts', 'src/inline.ts', 'src/link-address.ts'].includes(file))
          assert.ok(['./inline.js', './link-address.js', 'mdast', 'mdast-util-from-markdown'].includes(id), problem)
        if (dir === 'src' && !adapters.includes(file))
          assert.doesNotMatch(
            id,
            /^(vite|react)(\/|$)|\/(index|cli|server|cli-help|react)\.js$|\/editor\//,
            problem,
          )
      })
    }
  }
})

test('admin links accept only a public site origin without credentials or a path', () => {
  for (const publicOrigin of ['file:///tmp', 'https://@site.test', 'https://u:p@site.test', 'https://site.test/a',
    'https://site.test/?q', 'https://site.test/#', '//site.test', 'https://site.test\\other']) {
    assert.throws(() => auxiliary({ pages: {}, admin: true, publicOrigin }), /publicOrigin/)
  }
  assert.throws(() => auxiliary({ file: 'demo.json', fields: ['name'], publicOrigin: 'https://site.test' }), /publicOrigin/)
})

test('the wire format keeps unusual keys and rejects incomplete save and recovery replies', () => {
  const values = JSON.parse('{"__proto__":"keep","constructor":false}')
  const revision = 'a'.repeat(64)
  const message = { action: 'save', id: revision, revision, changes: values }
  assert.ok(isMessage(message))
  assert.equal(message.changes.__proto__, 'keep')
  assert.equal(isMessage({ ...message, changes: { label: 7 } }), false)
  const state = { id: revision, revision, path: '/', fields: [{ key: '__proto__' }], values }
  assert.ok(isRecordState(state))
  const page = { id: revision, route: '/', current: true, fields: ['__proto__'] }
  const entry = { ...page, file: 'post.md', entry: { kind: 'stories', id: 'one' } }
  const row = { ...entry, title: 'Post', draft: false }
  assert.ok(isRecordState({ ...state, draftPages: [page], entryPages: [entry] }))
  assert.ok(isAdminList([row]))
  assert.equal(isRecordState({ ...state, entryPages: [page] }), false)
  assert.equal(isAdminList([{ ...row, fields: [1] }]), false)
  assert.equal(isAdminList([{ ...row, entry: { kind: 'stories' } }]), false)
  assert.equal(isRecordState({ ...state, values: {} }), false)
  assert.equal(isRecordState({ ...state, images: { defaults: {}, assets: [{}], uses: [] } }), false)
  for (const invalid of [null, {}, { revision: 42 }, { revision: 'not-a-hash' }])
    assert.throws(() => savedRevision(invalid), /confirm the save/)
  assert.equal(savedRevision({ revision }), revision)
})

test('group context files and local previews work independently and fail closed on the wire', () => {
  const resolve = options => editorFields({ fields: ['name', 'template'], editor: {
    fields: ['name', { label: 'Sharing', fields: ['template'], ...options }],
  } })
  const id = 'a'.repeat(64)
  const state = { id, revision: id, path: '/', values: { name: 'Page', template: 'Folio' } }
  const preview = { path: '/render/card', fields: ['name', 'template'] }
  const contextFiles = ['src/Navigation.tsx']
  for (const options of [{ preview }, { contextFiles }, { preview, contextFiles }])
    assert.ok(isRecordState({ ...state, fields: resolve(options) }))
  for (const bad of [
    ...['/etc/file', 'src/../outside', 'C:/temp/file', 'a//b'].map(file => ({ contextFiles: [file] })),
    ...['//other.host', '/__auxiliary/page', 'https://other.host/', '/a/../b', '/a?query'].map(path => ({ preview: { ...preview, path } })),
    { preview: { ...preview, fields: ['private'] } }, { preview, card: {} },
  ]) {
    assert.throws(() => resolve(bad), /preview/)
    const fields = resolve({})
    Object.assign(fields[1].group, bad)
    assert.equal(isRecordState({ ...state, fields }), false)
  }
})

test('sharing cards bind to an image placement and text from the same record', () => {
  const card = { image: 'art', description: 'summary', title: 'name' }
  const group = ['art', 'artCrop', 'artFocus', 'artBase', 'summary']
  const resolve = (card, members = group) => editorFields({
    fields: ['name', ...members],
    editor: { fields: ['name', { label: 'Share', fields: members, card }] },
  })
  for (const bad of [{ description: 'name' }, { description: 'art' }, { title: 'missing' }])
    assert.throws(() => resolve({ ...card, ...bad }), /card/)
  assert.throws(() => resolve(card, ['art', 'summary']), /card/)
  const id = 'a'.repeat(64)
  const fields = resolve(card)
  const values = { name: 'Page', summary: 'Safe text', art: 'Bay', artCrop: '', artFocus: '', artBase: '' }
  const images = { key: 'art', assets: [], defaults: {}, uses: [] }
  const state = { id, revision: id, path: '/', fields, values, images }
  assert.ok(isRecordState(state))
  assert.equal(isRecordState({ ...state, images: { ...images, key: 'other' } }), false)
  assert.equal(isRecordState({ ...state, values: { ...values, summary: true } }), false)
  fields[2].group = { index: 1, label: 'Share' }
  assert.equal(isRecordState(state), false)
})

async function project(t) {
  const root = await mkdtemp(join(tmpdir(), 'aux-guard-'))
  t.after(async () => {
    await flushLog()
    await rm(root, { recursive: true, force: true })
  })
  return root
}

test('generated declarations replace only their own unchanged output and record the outcome', async t => {
  const root = await project(t)
  const file = join(root, 'src/auxiliary.generated.d.ts')
  const generate = body => withCaller('vite', 'system', () => writeDeclarations(root, async () => body))
  assert.deepEqual((await Promise.all([generate('type Title = string'), generate('type Title = string')])).sort(), [false, true])
  assert.equal(await generate('type Title = string'), false)
  assert.equal(await generate('type Heading = string'), true)
  const own = await readFile(file, 'utf8')
  for (const custom of [own + '\n// Manual note', 'type MyOwn = string']) {
    await writeFile(file, custom)
    await assert.rejects(generate('type Title = string'), /Move your edits/)
    assert.equal(await readFile(file, 'utf8'), custom)
  }
  const events = await recent(root)
  assert.equal(events.filter(event => event.action === 'types.generate' && event.actor === 'system').length, 6)
  assert.doesNotMatch(JSON.stringify(events), /MyOwn|Heading/)
})

test('a photo collision or failed catalog check cannot overwrite or remove another file', async (t) => {
  const root = await project(t)
  const catalog = 'auxiliary.images.json'
  const original = '{}'
  await writeFile(join(root, catalog), original)
  const revision = createHash('sha256').update(original).digest('hex')
  const key = 'photo-00000000-0000-4000-8000-000000000000'
  const photos = join(root, 'public/photos')
  await mkdir(photos, { recursive: true })
  const thumbnail = join(photos, key + '-thumb.webp')
  await writeFile(thumbnail, 'another writer')
  const add = () => writePhoto(root, catalog, revision, key,
    { format: 'webp', data: Buffer.from('new'), thumbnail: Buffer.from('small') },
    async () => ({ content: '{"changed":true}', guard: async () => { throw Error('catalog conflict') } }),
  )
  await operation(root, 'media.register', catalog, () => assert.rejects(add(), /logged core write/))
  await assert.rejects(operation(root, 'media.import', catalog, add))
  assert.equal(await readFile(thumbnail, 'utf8'), 'another writer')
  assert.deepEqual(await readdir(photos), [key + '-thumb.webp'])
  await rm(thumbnail)
  await assert.rejects(operation(root, 'media.import', catalog, add), /catalog conflict/)
  assert.deepEqual(await readdir(photos), [])
  assert.equal(await readFile(join(root, catalog), 'utf8'), original)
})

test('a write cannot escape its operation, even in a detached callback', async (t) => {
  const root = await project(t)
  const file = join(root, 'page.json')
  await writeFile(file, '{}')
  const bypass = () => writeRevision(root, file, 'rev', async () => ({ content: 'changed' }))
  await assert.rejects(bypass(), /logged core write/)
  await operation(root, 'read', 'page.json', async () => assert.rejects(bypass(), /logged core write/))
  await operation(root, 'save', 'other.json', async () => assert.rejects(bypass(), /logged core write/))
  let late
  await operation(root, 'save', 'page.json', async () => {
    late = new Promise((resolve) =>
      setImmediate(() => resolve(assert.rejects(bypass(), /logged core write/))),
    )
  })
  await late
  // A forgotten await can also leave a write in progress when its scope ends.
  const revision = createHash('sha256').update('{}').digest('hex')
  let pending
  await operation(root, 'save', 'page.json', async () => {
    pending = writeRevision(root, file, revision, async () => ({ content: 'changed' }))
  })
  await assert.rejects(pending, /logged core write/)
  assert.equal(await readFile(file, 'utf8'), '{}')
})

test('the CLI can only perform the write that it declared', async (t) => {
  const root = await project(t)
  for (const [action, effect] of Object.entries(operations)) {
    assert.ok(['read', 'preview', 'write'].includes(effect))
    if (effect !== 'write') continue
    const run = () => operation(root, action, 'page.json', async () => assert.fail('Unexpected work'))
    for (const actor of ['unknown', 'system'])
      assert.throws(() => withCaller('cli', actor, run, action), /Declare who/)
    for (const actor of ['person', 'agent']) {
      await assert.rejects(withCaller('cli', actor, run), /Unexpected CLI write/)
      const other = action === 'save' ? 'media.register' : 'save'
      await assert.rejects(withCaller('cli', actor, run, other), /Unexpected CLI write/)
    }
  }
})

test('overlapping callers retain separate outcomes, including failures and refusals', async (t) => {
  // recent() returns only the latest 100 events. Keep each trio together in its own project.
  await Promise.all(Object.keys(operations).map(async name => {
    const root = await project(t)
    await Promise.all([
      withCaller(
        'cli',
        'agent',
        () =>
          operation(root, name, 'a', async () => {
            await new Promise((done) => setImmediate(done))
            return 'PRIVATE'
          }),
        operations[name] === 'write' ? name : undefined,
      ),
      withCaller('editor', 'unknown', () =>
        assert.rejects(
          operation(root, name, 'b', async () => {
            throw Error('PRIVATE')
          }),
          /PRIVATE/,
        ),
      ),
      operation(
        root,
        name,
        'c',
        async () => {},
        undefined,
        () => 'rejected',
      ),
    ])
    const rows = await recent(root)
    assert.doesNotMatch(JSON.stringify(rows), /PRIVATE/)
    assert.ok(rows.every(event => event.action === name))
    assert.deepEqual(rows.map((e) => [e.file, e.channel, e.actor, e.result]).sort(), [
      ['a', 'cli', 'agent', 'ok'],
      ['b', 'editor', 'unknown', 'error'],
      ['c', 'api', 'unknown', 'rejected'],
    ])
  }))
})

test('every public file and media method has a logged operation, including invalid input', async (t) => {
  const root = await project(t)
  const file = files.openFile(root, { file: 'missing.json', fields: ['title'] })
  const catalog = media.openCatalog(root)
  const images = media.openMedia(root, {
    sharp() {
      throw Error('Unexpected image decode')
    },
  })
  const check = async (api, cases) => {
    const methods = Object.keys(api).filter((key) => typeof api[key] === 'function')
    assert.deepEqual(methods.sort(), Object.keys(cases).sort())
    for (const [method, [name, ...args]] of Object.entries(cases)) {
      const before = (await recent(root)).length
      await Promise.resolve()
        .then(() => api[method](...args))
        .catch(() => {})
      const events = await recent(root)
      assert.ok(events.length > before, method)
      const event = events[0]
      assert.deepEqual([event.action, event.channel, event.actor], [name, 'api', 'unknown'], method)
    }
  }
  const { openFile, ReferenceProblem, draftCollection, ...checks } = files
  assert.throws(() => draftCollection('projects', {}), /declaration/)
  const setup = { kind: 'page', name: 'about' }
  assert.deepEqual(Object.keys(media).sort(), ['openCatalog', 'openMedia', 'previewFrame'])
  assert.deepEqual(media.previewFrame({ width: 800, height: 800 }, { focal: [0.5, 1] }, 2), [0, 0.5, 1, 1])
  await check(checks, {
    inspectSetup: ['setup.inspect', root],
    inspectIdentities: ['ids.inspect', root, { directory: '../outside', extension: '.md' }],
    previewSetup: ['scaffold.preview', root, setup],
    applySetup: ['scaffold.create', root, setup, (await files.previewSetup(root, setup)).nextRevision],
    addEntry: ['collections.scan', root, 'absent'],
    diagnoseProject: ['doctor', root],
    inspectReferences: ['refs.inspect', root],
    referenceImpact: ['refs.impact', root, 'stories', 'missing'],
  })
  const discovery = { inspect: ['inspect'], check: ['check'] }
  await check(files.openFile(root, { file: 'missing.json' }), discovery)
  await check(file, { ...discovery, read: ['read'], preview: ['preview', {}], save: ['save', {}] })
  await check(catalog, {
    list: ['media.list'],
    inspect: ['media.inspect', 'missing'],
    check: ['media.check'],
    preview: ['media.preview', {}],
    register: ['media.register', {}],
    previewAlternate: ['media.alternate.preview', 'missing', null],
    setAlternate: ['media.alternate.set', 'missing', null, {}],
    importPhoto: ['media.import', {}],
  })
  await check(images, {
    inspect: ['media.original', {}],
    review: ['media.review', {}, {}],
    render: ['media.render', {}, {}, {}],
  })
})

test('ID inventory distinguishes missing keys from unusable values and agrees with collections and refs', async t => {
  const root = await project(t)
  await mkdir(join(root, 'notes'))
  const scope = { directory: 'notes', extension: '.json', identity: 'code' }
  const inspect = () => files.inspectIdentities(root, scope)
  const file = join(root, 'notes/one.json')
  await writeFile(join(root, 'auxiliary.refs.json'), JSON.stringify({ targets: { notes: scope }, uses: [] }))
  const collection = () => openCollections(root, { notes: { ...scope, fields: ['title'], route: () => '/one' } })
  for (const code of [undefined, '', null, false, 1, [], {}, ' trailing ', 'a\nb', 'a\0b']) {
    await writeFile(file, JSON.stringify({ code, title: 'Private' }))
    const report = await inspect()
    assert.equal(report.status, 'issues')
    const reason = code === undefined ? 'absent' : typeof code === 'string' ? 'invalid-text' : 'not-text'
    assert.deepEqual(report.rows, [{ file: 'notes/one.json', status: code === undefined ? 'missing' : 'invalid', reason }])
    await assert.rejects(files.inspectReferences(root))
    await assert.rejects(collection())
  }
  await writeFile(file, '{"code":"A","code":"B"}')
  assert.deepEqual((await inspect()).rows, [{ file: 'notes/one.json', status: 'unreadable', reason: 'duplicate-key' }])
  await writeFile(file, '{"code":')
  assert.equal((await inspect()).rows[0].reason, 'invalid-document')
  await writeFile(file, Buffer.alloc(16 * 1024 * 1024 + 1))
  assert.equal((await inspect()).rows[0].reason, 'too-large')
  await writeFile(file, '{"code":"North Head","title":"Private"}')
  assert.equal((await inspect()).status, 'ok')
  assert.equal((await files.inspectReferences(root)).targets[0].id, 'North Head')
  await collection()
})

test('draft creation preserves saved bytes, resets routes and accepts only its own new file', async t => {
  const root = await project(t)
  const dir = join(root, 'notes')
  await mkdir(dir)
  const seed = join(root, 'template.json')
  const template = '{"id":"template","visible":false,"slug":"","title":"Untitled"}'
  await writeFile(seed, template)
  const notes = {
    extension: '.json', directory: 'notes', fields: ['title'], editor: { field: 'title' },
    draftTemplate: 'template.json', routeFields: ['slug', 'visible'],
    draft: ({ data }) => data.visible === false,
    route: ({ data }) => data.visible === true ? '/' + data.slug : null,
  }
  await assert.rejects(openCollections(root, { notes: { ...notes, route: () => '/public' } }), /private/)
  const refs = join(root, 'auxiliary.refs.json')
  const target = { directory: 'notes', extension: '.json' }
  await writeFile(refs, JSON.stringify({ targets: { notes: target }, uses: [] }))
  await assert.rejects(openCollections(root, { notes }), /exclude drafts/)
  await writeFile(refs, JSON.stringify({ targets: { notes: { ...target, published: 'visible' } }, uses: [] }))
  const empty = await openCollections(root, { notes })
  const results = await Promise.allSettled([empty.create('notes'), empty.create('notes')])
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1)
  assert.equal((await readdir(dir)).length, 1)
  assert.deepEqual(await empty.projectPages(), [])
  const file = join(dir, 'z.json')
  const original = '{\r\n "id": "z", "visible":true, "slug":"harbor", "title":"Z", "other":9007199254740993\r\n}'
  await writeFile(file, original)
  await assert.rejects(empty.create('notes'), /Restart Vite/)
  const site = await openCollections(root, { notes })
  const old = site.pages[0]
  const { revision } = await old.store.read()
  const copy = await site.create('notes', { key: old.key, revision })
  const id = copy.key.slice(':notes:'.length)
  assert.equal(await readFile(join(root, copy.store.path), 'utf8'),
    original.replace('"z"', JSON.stringify(id)).replace('true', 'false').replace('"harbor"', '""'))
  assert.equal(await readFile(file, 'utf8'), original)
  assert.deepEqual(await site.projectPages(), [['/harbor', { title: 'Z' }]])
  await old.store.save({ title: 'After' }, revision)
  await assert.rejects(site.create('notes', { key: old.key, revision }), { name: 'Conflict' })
  await writeFile(seed, template.replace('false', 'true'))
  await assert.rejects(site.create('notes'), /private/)
  assert.equal((await readdir(dir)).length, 3)
  const log = (await recent(root)).filter(row => row.action === 'collections.create')
  assert.equal(log.filter(row => row.result === 'ok').length, 2)
  assert.ok(log.some(row => row.result === 'conflict'))
})

test('media rules refuse ambiguous Markdown paths', () => {
  const rules = collections => parseCatalog(Buffer.from(JSON.stringify({
    assets: [], placements: {}, sources: [], collections: { 'notes/**/*.md': 'body', ...collections },
  })))
  assert.throws(() => rules({ 'notes/sub/one.md': 'body' }), /Overlapping/)
  assert.throws(() => rules({ 'notes/sub/**/*.md': 'body' }), /Overlapping/)
  assert.throws(() => rules({ 'other/*.md': 'body' }), /catalog/)
})

test('targeted checks keep repeated positions and label gaps without blocking required checks', async t => {
  const root = await project(t)
  const write = (path, data) => writeFile(join(root, path), JSON.stringify(data))
  await mkdir(join(root, 'notes'))
  await writeFile(join(root, 'notes/north.md'), '---\nid: north\n---\n')
  const rules = {
    targets: { notes: { directory: 'notes', extension: '.md' } },
    uses: [{ file: 'home.json', field: 'cover', kind: 'notes' }],
    lists: [{ file: 'index.json', field: 'ids', kind: 'notes', role: 'selection' }],
    prose: [{ kind: 'notes' }],
  }
  const impact = () => files.referenceImpact(root, 'notes', 'north')
  const declare = data => write('auxiliary.refs.json', data)
  await declare(rules)
  await write('home.json', { cover: 'north' })
  const missing = await impact()
  assert.equal(missing.complete, false)
  assert.deepEqual(missing.incomplete, ['index.json → ids'])
  assert.equal(missing.uses.length, 1)
  await write('index.json', { ids: ['north', false, 'north'] })
  const broken = await impact()
  assert.equal(broken.complete, false)
  assert.deepEqual(broken.mentions.map(m => m.index), [0, 2])
  await write('index.json', { ids: ['north', 'retired', 'north'] })
  const fixed = await impact()
  assert.equal(fixed.complete, true)
  assert.deepEqual(fixed.mentions, broken.mentions)
  assert.equal(fixed.revision, missing.revision)
  assert.notEqual(fixed.impactRevision, broken.impactRevision)
  assert.equal((await files.inspectReferences(root)).revision, fixed.revision)
  for (const bad of [
    { lists: [{ ...rules.uses[0], role: 'order' }] },
    { lists: [{ ...rules.lists[0], file: 'notes/north.md' }] },
    { prose: [{ file: 'notes/north.md' }, { kind: 'notes' }] },
    { prose: [{ file: 'content/page.mdx' }] },
  ]) {
    await declare({ ...rules, ...bad })
    await assert.rejects(impact, /auxiliary.refs.json/)
  }
})

test('publication checks a pinned state-only edit and rechecks optional uses under the write lock', async t => {
  const root = await project(t)
  const file = join(root, 'notes/z.json')
  const list = join(root, 'list.json')
  await mkdir(join(root, 'notes'))
  const original = '{\r\n "id":"z", "state":"private", "title":"Z", "other":9007199254740993\r\n}'
  await writeFile(file, original)
  await writeFile(list, '{"ids":[]}')
  const group = { directory: 'notes', extension: '.json' }
  const published = { field: 'state', equals: 'public' }
  await writeFile(join(root, 'auxiliary.refs.json'), JSON.stringify({
    targets: { notes: { ...group, published } }, uses: [],
    lists: [{ file: 'list.json', field: 'ids', kind: 'notes', role: 'selection' }],
  }))
  const notes = {
    ...group, publication: { draft: 'private' }, routeFields: ['state'],
    fields: { title: { type: 'text', required: true } },
    draft: ({ data }) => data.state === 'private',
    route: ({ data }) => data.state === 'public' ? '/z' : null,
  }
  const open = async (change = {}) =>
    openCollections(root, { notes: { ...notes, ...change } }, await files.inspectReferences(root))
  await assert.rejects(open({ publication: { draft: 'public' } }), /distinct draft/)
  await assert.rejects(open({ routeFields: [] }), /private route field/)
  await assert.rejects(open({ route: () => '/z' }), /publication state/)
  const site = await open()
  const key = ':notes:z'
  const { revision } = await site.editable[0].store.read()
  const preview = (options = {}, validate = () => {}) =>
    site.publication(key, { intent: 'publish', revision, ...options }, validate)
  await writeFile(list, '{')
  assert.equal((await preview()).token, null)
  await writeFile(list, '{"ids":[]}')
  const { token, route } = await preview()
  await assert.rejects(preview({ intent: 'trash' }), /unavailable/)
  const publication = { draft: 'private', trash: 'archived' }
  await assert.rejects(open({ publication: { ...publication, trash: 'public' } }), /distinct/)
  const enabled = await open({ publication })
  const move = confirm => enabled.publication(key, { intent: 'trash', revision, confirm }, () => {})
  const trash = await move()
  assert.equal(trash.route, null)
  assert.ok(trash.token)
  const moved = await move(trash.token)
  assert.equal(await readFile(file, 'utf8'), original.replace('private', 'archived'))
  await assert.rejects(open(), /publication state/)
  await assert.rejects(open({ publication, route: () => '/z' }), /publication state/)
  const hidden = await open({ publication })
  assert.equal(hidden.pages.length, 0)
  assert.equal(hidden.links.notes.size, 0)
  const restore = confirm => hidden.publication(key, { intent: 'restore', revision: moved.written, confirm }, () => {})
  const back = await restore()
  assert.ok(back.token)
  await writeFile(join(root, 'notes/copy.json'), original)
  await assert.rejects(restore(back.token), /Duplicate/)
  await rm(join(root, 'notes/copy.json'))
  await restore(back.token)
  assert.equal(await readFile(file, 'utf8'), original)
  for (const action of ['collections.trash', 'collections.restore'])
    assert.ok((await recent(root)).some(row => row.action === action && row.result === 'ok'))
  assert.equal(route, '/z')
  assert.ok(token)
  await writeFile(list, '{"ids":["z"]}')
  await assert.rejects(preview({ confirm: token }), { name: 'Conflict' })
  await writeFile(list, '{"ids":[]}')
  // Change a declared list after prepare, when the final validation runs.
  let checks = 0
  await assert.rejects(preview({ confirm: token }, () => {
    if (++checks === 2) writeFileSync(list, '{"ids":["z"]}')
  }), { name: 'Conflict' })
  assert.equal(checks, 2)
  assert.equal(await readFile(file, 'utf8'), original)
  await writeFile(list, '{"ids":[]}')
  const result = await preview({ confirm: token })
  assert.equal(await readFile(file, 'utf8'), original.replace('private', 'public'))
  await assert.rejects(preview({ confirm: token }), { name: 'Conflict' })
  const live = await open()
  assert.equal(live.membership(), result.membership)
  assert.equal((await live.publication(key, { intent: 'unpublish', revision: result.written }, () => {})).route, '/z')
  // Delete can retire a published route in the same one-field write.
  const publicSite = await open({ publication })
  const remove = (revision, confirm) => publicSite.publication(key, { intent: 'trash', revision, confirm }, () => {})
  const retirement = await remove(result.written)
  assert.equal(retirement.route, '/z')
  assert.ok(retirement.token)
  await assert.rejects(remove(revision, retirement.token), { name: 'Conflict' })
  const deleted = await remove(result.written, retirement.token)
  assert.equal(await readFile(file, 'utf8'), original.replace('private', 'archived'))
  const retired = await open({ publication })
  assert.equal(retired.pages.length, 0)
  assert.equal(retired.links.notes.size, 0)
  await assert.rejects(retired.publication(key, { intent: 'trash', revision: deleted.written }, () => {}), { name: 'Conflict' })
  assert.ok((await recent(root)).some(event => event.action === 'collections.trash' && event.result === 'ok'))
  const log = await recent(root)
  assert.ok(log.some(row => row.action === 'collections.preview' && row.result === 'ok'))
  assert.ok(log.some(row => row.action === 'collections.publish' && row.result === 'ok'))
  assert.ok(log.some(row => row.action === 'collections.publish' && row.result === 'conflict'))
  await writeFile(file, original.replace('"Z"', '""'))
  await assert.rejects(preview({ revision: (await site.editable[0].store.read()).revision }), /title/)
  await writeFile(join(root, 'notes/a.json'), original.replace('"z"', '"a"').replace('private', 'public'))
  const collision = await open()
  const z = collision.editable.find(row => row.key === key)
  await assert.rejects(collision.publication(key, {
    intent: 'publish', revision: (await z.store.read()).revision,
  }, () => {}), /Duplicate route/)
})

test('structured records preserve source slices on nested edits, moves and stale saves', async t => {
  const { pageStore } = await import('../packages/vite-plugin/dist/page.js')
  const root = await project(t)
  const file = join(root, 'seats.json')
  const a = '{"id":"a","time":{"2025-06":4, "2026":3.00}, "extra":9007199254740993}'
  const b = '{"id":"b","time":{"2026":2}}'
  const source = (first, second) => '\uFEFF{\r\n\t"seats": [' + first + ',\r\n\t' + second + '], "private":true\r\n}\r\n'
  await writeFile(file, source(a,b))
  function projectSeats(input) {
    return { seats: input.seats.map(({ id, time }) => {
      if (Object.values(time).some(n => typeof n !== 'number' || n > 5)) throw Error('Bad amount')
      return { id, time }
    }) }
  }
  const store = pageStore(root, file, ['document'], undefined, undefined, projectSeats)
  const { data, revision } = await store.read()
  assert.doesNotMatch(data.document, /private|extra/)
  const next = JSON.parse(data.document)
  const save = () => store.save({document: JSON.stringify(next)}, revision)
  next.seats[0].time['2025-06'] = 7
  await assert.rejects(save, /settings/)
  next.seats[0].time['2025-06'] = 1
  const preview = await store.preview({document: JSON.stringify(next)}, revision)
  assert.notEqual(preview.nextRevision, revision)
  assert.equal(await readFile(file, 'utf8'), source(a,b))
  await save()
  const changed = a.replace('06":4', '06":1')
  assert.equal(await readFile(file, 'utf8'), source(changed,b))
  next.seats.reverse()
  await assert.rejects(save)
  const current = await store.read()
  await store.save({document: JSON.stringify(next)}, current.revision)
  assert.equal(await readFile(file, 'utf8'), source(b,changed))
  const latest = await store.read()
  await assert.rejects(store.save({ document: JSON.stringify({...next, private:false}) }, latest.revision))
  assert.equal(await readFile(file, 'utf8'), source(b,changed))
})

test('a sorted map can clear and set a key again before a structured save', async t => {
  const { pageStore } = await import('../packages/vite-plugin/dist/page.js')
  const root = await project(t)
  const file = join(root, 'rain.json')
  const before = '{"style": {"ink": "#123"}, "days": {"2024-07": 1, "2025-02": 4, "2025-06": 2}}\n'
  await writeFile(file, before)
  const sorted = ({ days }) => ({ days: Object.fromEntries(Object.entries(days).sort(([a], [b]) => a < b ? -1 : 1)) })
  const store = pageStore(root, file, ['document'], undefined, undefined, sorted)
  const { data, revision } = await store.read()
  assert.doesNotMatch(data.document, /style/)
  const next = JSON.parse(data.document)
  delete next.days['2024-07']
  next.days['2024-07'] = 3
  await store.save({ document: JSON.stringify(sorted(next)) }, revision)
  assert.equal(await readFile(file, 'utf8'), before.replace('07": 1', '07": 3'))
})
