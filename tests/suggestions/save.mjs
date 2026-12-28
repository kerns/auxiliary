// Fresh process, no provider imports. Restore both unsaved edits before explicit Save.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { openFile } from '../../packages/vite-plugin/dist/files.js'
import { openRecovery } from '../../packages/vite-plugin/editor/recovery.ts'

for (const [file, field] of [['asset.json', 'title'], ['placement.json', 'caption']]) {
  test('restore and save just the ' + field, async () => {
    const tab = new AbortController()
    const { draft, write } = await openRecovery(file, [field], tab.signal)
    const store = openFile(process.cwd() + '/site', { file, fields: [field] })
    const before = await readFile('site/' + file, 'utf8')
    assert.deepEqual(draft.value, { [field]: 'Blue water at dusk' })
    assert.deepEqual((await store.read()).data, { [field]: 'Initial' })
    await store.save(draft.value, draft)
    write(null)
    tab.abort()
    assert.equal(await readFile('site/' + file, 'utf8'), before.replace('Initial', 'Blue water at dusk'))
  })
}
