import { readFile, stat, writeFile } from 'node:fs/promises'
import { setTimeout as delay } from 'node:timers/promises'
import { recent } from '../packages/vite-plugin/dist/log.js'
import { install } from './site.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

const root = fileURLToPath(new URL('..', import.meta.url))
const tsc = join(root, 'packages/vite-plugin/node_modules/typescript/bin/tsc')
const flags = ['--noEmit', '--target', 'esnext', '--module', 'nodenext', '--skipLibCheck', '--allowJs', '--strict', '--ignoreConfig']

function check(file) {
  const run = spawnSync(process.execPath, [tsc, ...flags, file], { cwd: root, encoding: 'utf8' })
  assert.equal(run.status, 0, run.stdout + run.stderr)
}

// A config a site already has must keep compiling: it reads `fields` as a list of names.
test('a config written against listed fields still type-checks, and so does one that describes them', () => {
  check('examples/soundings/vite.config.ts')
  check('tests/types/config.ts')
  check('tests/types/derived.ts')
})

test('installed declarations track computed fields before startup and on Vite config reload', async t => {
  const { root, file, createServer } = await install(t)
  const config = file('vite.config.ts')
  const schema = file('schema.ts')
  const output = file('src/auxiliary.generated.d.ts')
  const source = file('content/home.json')
  const original = await readFile(source, 'utf8')
  await writeFile(schema, "export const key = 'title'")
  const site = `import { auxiliary } from 'vite-plugin-auxiliary'
    import { key } from './schema.ts'
    export default ({ command }) => ({ plugins: [[auxiliary({
      types: true,
      pages: { '/': { file: 'content/home.json', fields: {
        [key]: { type: 'text' }, ...(command === 'serve' && { note: { type: 'text' } })
      } } }
    })]] })`
  await writeFile(config, site)
  function prepare() {
    return spawnSync(process.execPath, ['--input-type=module', '-e',
      "import {resolveConfig} from 'vite'; await resolveConfig({},'serve')"], { cwd: root, encoding: 'utf8' })
  }
  const first = prepare()
  assert.equal(first.status, 0, first.stderr)
  const initial = await readFile(output, 'utf8')
  assert.doesNotMatch(initial, /note|Field notes|sample-editorial-note/)
  const template = file('src/index.ts')
  await writeFile(template, `import {usePage} from 'virtual:aux/react'
    import {page} from 'virtual:aux/solid'
    import {page as store} from 'virtual:aux/svelte'
    usePage('/').title.trim()
    page('/')().title.trim()
    store('/').subscribe(home => home.title.trim())
    // @ts-expect-error editorial field
    usePage('/').note
  `)
  const compile = () => spawnSync(process.execPath, [tsc, ...flags.filter(x => x !== '--skipLibCheck'), template, output],
    { cwd: root, encoding: 'utf8' })
  const before = compile()
  assert.equal(before.status, 0, before.stdout + before.stderr)
  const server = await createServer({ root, server: { middlewareMode: true }, logLevel: 'silent' })
  try {
    const time = (await stat(output)).mtimeMs
    await writeFile(source, original.replace('Field notes', 'Saved value'))
    await delay(120)
    assert.equal((await stat(output)).mtimeMs, time)
    await writeFile(schema, "export const key = 'body'")
    for (let i = 0; i < 100 && (await readFile(output, 'utf8')) === initial; i++) await delay(50)
    assert.match(await readFile(output, 'utf8'), /"body": string/)
    const after = compile()
    assert.notEqual(after.status, 0)
    assert.match(after.stdout, /Property 'title' does not exist/)
    await writeFile(source, JSON.stringify({ ...JSON.parse(original), body: [] }))
    const media = file('auxiliary.images.json')
    await writeFile(media, JSON.stringify({
      assets: [], placements: {}, sources: [{ id: 'clock', label: 'Clock', kind: 'Live' }],
      collections: { 'content/home.json': 'body' },
    }))
    for (let i = 0; i < 100 && !(await readFile(output, 'utf8')).includes('"body": AuxiliaryContent.Placement[]'); i++)
      await delay(50)
    assert.match(await readFile(output, 'utf8'), /"body": AuxiliaryContent.Placement\[\]/)
  } finally {
    await server.close()
  }
  const prior = await readFile(output, 'utf8')
  await writeFile(config, site.replace('[key]', "[process.env.NODE_ENV === 'production' ? 'title' : key]"))
  const build = spawnSync(process.execPath, ['--input-type=module', '-e',
    "import {resolveConfig} from 'vite'; await resolveConfig({},'build','production','production')"],
    { cwd: root, encoding: 'utf8', env: { ...process.env, NODE_ENV: 'production' } })
  assert.notEqual(build.status, 0)
  assert.match(build.stderr, /Production fields differ/)
  await writeFile(config, site.replace('[key]', "[command === 'build' ? 'missing' : key]"))
  const failed = prepare()
  assert.notEqual(failed.status, 0)
  assert.match(failed.stderr, /disagree.*missing/)
  const events = await recent(root)
  assert.ok(events.some(e => e.action === 'types.generate' && e.result === 'error' && e.channel === 'vite'))
  assert.equal(await readFile(output, 'utf8'), prior)
})
