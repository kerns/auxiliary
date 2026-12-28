// A target may cease to be eligible while an editor and a command both hold a valid source revision.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { test } from 'node:test'
import { chromium, webkit } from 'playwright'
import { install } from '../site.mjs'

test('retire a reference with a pending browser draft and CLI proposal', async (t) => {
  delete process.env.AUXILIARY_DEV
  let server, browser
  t.after(async () => {
    await browser?.close()
    await server?.close()
  })
  const { root, file, createServer } = await install(t)
  const write = (name, value) =>
    writeFile(file(name), typeof value === 'string' ? value : JSON.stringify(value))
  const cli = (...args) =>
    spawnSync(file('node_modules/.bin/aux'), ['--json', '--actor', 'agent', ...args], { cwd: root, encoding: 'utf8' })
  const home = 'content/home.json'
  const original = '{ "lead": "shore", "layout": "wide", "untouched": 9007199254740993 }\n'
  const read = () => readFile(file(home), 'utf8')
  await write(home, original)
  await mkdir(file('stories'))
  await write('stories/a.json', { id: 'shore', published: true })
  const permit = (published) => write('stories/b.json', { id: 'jetty', published })
  await permit(true)
  await write('auxiliary.refs.json', {
    targets: { story: { directory: 'stories', extension: '.json', published: 'published' } },
    uses: [{ file: home, field: 'lead', kind: 'story' }],
  })
  await write(
    'main.js',
    `import page from 'virtual:aux/page'
    document.querySelector('h1').textContent = page.lead`,
  )
  const configure = (width) =>
    write(
      'vite.config.ts',
      `import { auxiliary } from 'vite-plugin-auxiliary'
    export default { plugins: [auxiliary({
      file: '${home}', fields: ['lead', 'layout'],
      editor: { fields: [
        {key: 'lead', label: 'Story', width: '${width}', choices: ['shore', 'jetty']},
        {key: 'layout', label: 'Layout', choices: ['wide', 'narrow']}
      ] }
    })] }`,
    )
  async function start(width, port = 0) {
    await configure(width)
    server = await createServer({ root, server: { port, strictPort: true, hmr: false }, logLevel: 'error' })
    await server.listen()
  }
  await start('full')
  browser = await (process.env.WEBKIT ? webkit : chromium).launch()
  const page = await browser.newPage({ baseURL: server.resolvedUrls.local[0] })
  page.setDefaultTimeout(5500)
  await page.goto('/?aux_editor=full')
  const frame = page.frameLocator('iframe')
  const choice = frame.getByRole('combobox', { name: 'Story' })
  const draft = () =>
    page.evaluate(() => Object.entries(localStorage).filter(([k]) => k.startsWith('auxiliary:recovery:')))
  const save = async () => {
    const result = page.waitForResponse(
      (res) => res.url().endsWith('/__auxiliary/page') && res.request().postDataJSON().action === 'save',
    )
    await frame.getByRole('button', { name: 'Save', exact: true }).click()
    return result
  }
  await choice.selectOption('jetty')
  const copy = await draft()
  assert.equal(copy.length, 1)
  assert.equal(JSON.parse(copy[0][1]).value.lead, 'jetty')
  const command = ['set', home, 'lead', 'jetty']
  const preview = cli(...command, '--dry-run')
  assert.equal(preview.status, 0, preview.stderr)
  const plan = JSON.parse(preview.stdout)
  const apply = () => cli(...command, '--if-match', plan.revision, '--if-refs', plan.referenceRevision)
  await permit(false)
  const result = apply()
  assert.equal(result.status, 1, result.stderr)
  assert.equal(JSON.parse(result.stderr).problem.code, 'unpublished')
  const rejected = await save()
  assert.equal(rejected.status(), 422)
  assert.equal((await rejected.json()).code, JSON.parse(result.stderr).code)
  assert.deepEqual(await draft(), copy)
  assert.equal(await read(), original)
  await page.reload()
  await choice.waitFor()
  assert.equal(await choice.inputValue(), 'jetty')
  await permit(true)
  // A later layout release may change width without invalidating the proposal.
  const port = server.httpServer.address().port
  await server.close()
  await start('half', port)
  await page.reload()
  await choice.waitFor()
  assert.equal(await choice.inputValue(), 'jetty')
  const accepted = await save()
  assert.equal(accepted.status(), 200)
  const saved = await read()
  assert.equal(saved, original.replace('shore', 'jetty'))
  await page.close()
  await write(home, original)
  const applied = apply()
  assert.equal(applied.status, 0, applied.stderr)
  assert.equal(await read(), saved)
  // Negative control. A Vite-only dropdown is invisible to the standalone command.
  const layout = cli('set', home, 'layout', 'retired', '--dry-run')
  if (layout.status === 0) {
    assert.equal(JSON.parse(layout.stdout).changed, true)
    t.diagnostic('Standalone CLI preview still accepts a value outside the Vite dropdown')
  } else assert.fail('Revisit standalone rule coverage: ' + layout.stderr)
  assert.equal(await read(), saved)
})
