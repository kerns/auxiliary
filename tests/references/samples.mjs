// A site-owned check. The installed CLI knows about a cover but cannot see
// the two lists a live component reads from another file. No host code in the CLI.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { test } from 'node:test'
import { install } from '../site.mjs'

test('a live component keeps repeated uses and a broken list cannot mean unused', async (t) => {
  const { root, file } = await install(t)
  const write = (name, data) => writeFile(file(name), JSON.stringify(data))
  await writeFile(file('api.mjs'), "export { referenceImpact } from 'vite-plugin-auxiliary/files'")
  const { referenceImpact } = await import(pathToFileURL(file('api.mjs')))
  await mkdir(file('assets'))
  await write('assets/red.json', { id: 'red' })
  await write('assets/blue.json', { id: 'blue' })
  await write('content/cover.json', { picture: 'red' })
  await write('auxiliary.refs.json', {
    targets: { assets: { directory: 'assets', extension: '.json' } },
    uses: [{ file: 'content/cover.json', field: 'picture', kind: 'assets' }],
  })

  const source = 'content/slides.json'
  const owners = ['clock', 'map']
  const slides = { clock: ['blue', 'blue'], map: ['red'] }
  const impact = (id) => referenceImpact(root, 'assets', id)
  const read = () => readFile(file(source), 'utf8')
  // Only these named lists and the declared fields are in scope. Keep the
  // target's eligibility separate from how much of the site we could read.
  async function report(id, duringCheck) {
    const target = await impact(id)
    const uses = target.uses.map(({ file, field }) => ({ file, field }))
    const incomplete = []
    let revision
    let stale = false
    try {
      const text = await read()
      revision = createHash('sha256').update(text).digest('hex')
      const data = JSON.parse(text)
      for (const owner of owners) {
        const ids = data?.[owner]
        if (!Array.isArray(ids)) {
          incomplete.push(owner)
          continue
        }
        for (const [index, value] of ids.entries()) {
          if (typeof value !== 'string' || !value.trim()) incomplete.push(owner + '[' + index + ']')
          if (value === id) uses.push({ file: source, owner, index })
        }
      }
      await duringCheck?.()
      stale = (await read()) !== text || (await impact(id)).revision !== target.revision
    } catch {
      incomplete.push(source)
    }
    return {
      status: stale ? 'stale' : incomplete.length ? 'partial' : 'complete',
      target: target.status,
      declaredRevision: target.revision,
      revision,
      uses,
      incomplete,
    }
  }

  await write(source, slides)
  assert.deepEqual((await impact('blue')).uses, [])
  const first = await report('blue')
  assert.equal(first.status, 'complete')
  assert.deepEqual(first.uses, [
    { file: source, owner: 'clock', index: 0 },
    { file: source, owner: 'clock', index: 1 },
  ])
  assert.deepEqual(await report('blue'), first)
  assert.equal((await report('red')).uses.length, 2)
  assert.equal((await report('blue', () => rename(file('assets/blue.json'), file('assets/sea.json')))).status, 'stale')
  assert.deepEqual((await report('blue')).uses, first.uses)
  assert.equal((await report('blue', () => write(source, { ...slides, clock: {} }))).status, 'stale')
  const lost = await report('blue')
  assert.deepEqual(lost.uses, [])
  assert.equal(lost.status, 'partial')
  assert.deepEqual(lost.incomplete, ['clock'])
  await write(source, { ...slides, clock: [null, 'blue'] })
  const partial = await report('blue')
  assert.equal(partial.status, 'partial')
  assert.deepEqual(partial.uses, [first.uses[1]])
  await rm(file('assets/sea.json'))
  assert.equal((await report('blue')).target, 'missing')
  for (const change of [() => writeFile(file(source), '{'), () => rm(file(source))]) {
    await change()
    const result = await report('red')
    assert.equal(result.status, 'partial')
    assert.deepEqual(result.uses, [{ file: 'content/cover.json', field: 'picture' }])
  }
})
