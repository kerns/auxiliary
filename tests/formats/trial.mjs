import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { article, bells, catalog, check, checkOutput, formats, read } from './check.mjs'
import { render } from './host.mjs'

for (const format of formats) {
  test(format + ' • move, rename, quote, reverse and detect invisible loss', (t) => {
    const folder = mkdtempSync(join(tmpdir(), 'aux-formats-'))
    t.after(() => rmSync(folder, { recursive: true, force: true }))
    const files = () => read(format, folder)
    const write = (name, value) => writeFileSync(join(folder, name), value)
    const fixture = read(format)
    for (const [file, value] of Object.entries(fixture)) write(file, value)
    check(format, folder, 'original')

    // Direct file edits with a text editor. Cut a complete line plus its separator.
    const name = article(format)
    const line = fixture[name].match(/^.*depth.*\n\n?/m)[0]
    function moveBefore(id) {
      const rest = files()[name].replace(line, '')
      const start = rest.lastIndexOf('\n', rest.indexOf(id)) + 1
      write(name, rest.slice(0, start) + line + rest.slice(start))
    }
    const replace = (file, before, after) => write(file, files()[file].replace(before, after))
    moveBefore('sea')
    checkOutput(files(), { moved: true })
    const moved = files()[name]
    replace(catalog, 'breakwater', 'north-wall')
    assert.equal(files()[name], moved)
    checkOutput(files(), { moved: true, renamed: true })
    replace(name, 'the bell', bells(format))
    check(format, folder, 'edited')
    const bytes = Object.values(fixture).reduce((sum, value) => sum + Buffer.byteLength(value), 0)
    t.diagnostic(
      `${bytes} B including catalog, moved ${Buffer.byteLength(line)} B, prose 8 → ${Buffer.byteLength(bells(format))} B`,
    )

    replace(name, bells(format), 'the bell')
    replace(catalog, 'north-wall', 'breakwater')
    moveBefore('land')
    check(format, folder, 'original')

    // A renderer alone cannot certify recovery. Damage just the disposable copy.
    const data = format === 'markdown' ? 'blocks.json' : name
    if (format === 'markdown') {
      replace(name, 'block:depth', 'block:missing')
      assert.throws(() => render(files()), /Missing block missing/)
    } else {
      replace(name, 'the bell', '"two bells"')
      assert.throws(() => render(files()), SyntaxError)
    }
    write(name, fixture[name])
    const lossy = JSON.stringify(JSON.parse(files()[data]))
    assert.match(lossy, /9007199254740992/)
    replace(data, '9007199254740993', '9007199254740992')
    checkOutput(files(), {})
    assert.throws(() => check(format, folder, 'original'), assert.AssertionError)
    write(data, fixture[data])
    replace(catalog, '"pier"', '"gone"')
    assert.throws(() => render(files()), /Missing picture pier at sea/)
    write(catalog, fixture[catalog])
    replace(data, '"sounding"', '"../other.mjs"')
    assert.throws(() => render(files()), /Invalid piece at depth/)
    write(data, fixture[data])
    check(format, folder, 'original')
  })
}
