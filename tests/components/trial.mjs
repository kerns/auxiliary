import assert from 'node:assert/strict'
import { copyFile, mkdir, mkdtemp, readFile, rename, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { patchRows } from '../navigation/rows.mjs'

const first = '{"id":"ebb","component":"depth","options":{"unit" : "m","later":9007199254740993}}'
const unknown = String.raw`{"component":"./extra.mjs", "id":"chart", "options":{ "note":"private\/data", "x":1.20e-5 }}`
const last = '{"id":"flow","component":"depth","options":{"unit":"fathoms"}}'
const article = (...rows) => '{ "title":"Soundings 🌊", "blocks":[\r\n ' + rows.join(',\r\n  ') + '\r\n]}\r\n'
const source = article(first, unknown, last)
const move = (text) => patchRows(text, 'blocks', { order: ['chart', 'flow', 'ebb'] })

test('move a host component and rearrange two placements around an opaque block', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'aux-components-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  let site = join(root, 'components')
  const file = (name) => join(site, name)
  await mkdir(site)
  await symlink(new URL('../../examples/soundings/node_modules', import.meta.url), join(root, 'node_modules'), 'dir')
  await symlink(new URL('../navigation', import.meta.url), join(root, 'navigation'), 'dir')
  for (const name of ['host.mjs', 'Depth.mjs']) await copyFile(new URL(name, import.meta.url), file(name))
  await writeFile(file('extra.mjs'), 'throw Error("Content imported a module")')
  await writeFile(file('article.json'), source)

  const before = await import(pathToFileURL(file('host.mjs')))
  const initial = before.render(source)
  assert.deepEqual(initial.diagnostics, [{ id: 'chart', unknown: './extra.mjs' }])
  assert.match(initial.html, /11 m.*6 fathoms/)
  assert.doesNotMatch(initial.html, /private|extra|later|9007/)

  await mkdir(file('instruments'))
  await rename(file('Depth.mjs'), file('instruments/Depth.mjs'))
  const registry = await readFile(file('host.mjs'), 'utf8')
  await writeFile(file('host.mjs'), registry.replace('./Depth.mjs', './instruments/Depth.mjs'))
  // Start at a fresh URL so a cached Depth import cannot mask a stale registry.
  await rename(site, join(root, 'moved'))
  site = join(root, 'moved')
  const { render, setUnit } = await import(pathToFileURL(file('host.mjs')))
  const unchanged = await readFile(file('article.json'), 'utf8')
  assert.equal(unchanged, source)
  assert.deepEqual(render(unchanged), initial)

  const moved = move(unchanged)
  assert.equal(moved, article(unknown, last, first))
  assert.match(render(moved).html, /6 fathoms.*11 m/)
  const changed = setUnit(moved, 'ebb', 'fathoms')
  assert.equal(changed, moved.replace('"m"', '"fathoms"'))
  assert.match(render(changed).html, /6 fathoms.*6 fathoms/)
  assert.throws(() => setUnit(moved, 'chart', 'm'), /No editable/)
  for (const bad of ['km', null, ['m'], { unit: 'm' }]) {
    assert.throws(() => setUnit(moved, 'flow', bad), /Expected m or fathoms/)
    assert.throws(() => render(article(first.replace('"m"', JSON.stringify(bad)))), /Expected m or fathoms/)
  }
  assert.throws(() => render(article(first, first)), /Duplicate id/)
  assert.throws(() => move(article(first, unknown, first)), /Duplicate id/)
  assert.throws(() => render(article('{"component":"depth"}')), /Missing id/)

  for (const key of ['__proto__', 'constructor', 'prototype', 'ref', 'onClick', 'dangerouslySetInnerHTML']) {
    const unsafe = first.replace('"later"', JSON.stringify(key))
    const text = article(unsafe, unknown, last)
    assert.throws(() => render(text), /Unsafe key/)
    assert.throws(() => setUnit(text, 'ebb', 'fathoms'), /Unsafe key/)
    assert.equal(move(text), article(unknown, last, unsafe))
  }
  const invalid = first.replace('"m"', '"km"')
  assert.equal(move(article(invalid, unknown, last)), article(unknown, last, invalid))
})
