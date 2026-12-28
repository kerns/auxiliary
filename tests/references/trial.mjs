// Run separately from everyday checks. This changes only an installed copy.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { copyFile, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { test } from 'node:test'
import { chromium, webkit } from 'playwright'
import { magazine } from './fixture.mjs'

test('Soundings cover story follows identity through a move and a reviewed repair', async (t) => {
  delete process.env.AUXILIARY_DEV
  let server, port, browser
  t.after(async () => {
    await browser?.close()
    await server?.close()
  })
  const { root, file, createServer, ids, api, npm, flags } = await magazine(t)
  const issue = file('content/issue.json')
  // This trial moves North Head, regardless of which story the working magazine leads with.
  const lead = ids.get('North Head')
  const original = (await readFile(issue, 'utf8')).replace(/"lead": "[^"]+"/, '"lead": ' + JSON.stringify(lead))
  await writeFile(issue, original)
  const next = ids.get('Evening ferry')
  const story = file('content/stories/north-head.md')
  const moved = file('content/stories/northern-light.md')
  const copy = file('content/stories/copy.md')
  const ferry = file('content/stories/last-boat.md')
  const text = await readFile(story, 'utf8')
  const run = (cmd, ...args) => execFileSync(cmd, args, { cwd: root, encoding: 'utf8', stdio: 'pipe' })
  const cli = (...args) => JSON.parse(run(process.execPath, 'lead.mjs', ...args, '--json'))
  const build = () => run('npm', 'run', 'build')
  // Repeat outside the workspace without relying on hoisted transitive packages.
  npm('ci', ...flags, '--install-strategy=nested')
  const report = cli()
  assert.equal(report.uses[0].target, lead)
  assert.deepEqual(
    report.candidates.map((story) => story.id),
    [...ids.values()],
  )

  // Keep the same origin and browser storage across cold Vite starts.
  browser = await (process.env.WEBKIT ? webkit : chromium).launch()

  const page = await browser.newPage()
  page.setDefaultTimeout(6500)
  page.on('pageerror', console.error)
  page.on('console', (m) => {
    if (m.type() === 'error') console.error(m.text())
  })
  const frame = page.frameLocator('iframe')
  const field = frame.getByRole('textbox', { name: 'Headline' })
  async function visit(slug) {
    server = await createServer({
      root,
      server: { host: '127.0.0.1', port: port ?? 0, strictPort: true },
      logLevel: 'error',
    })
    await server.listen()
    port = server.httpServer.address().port
    await page.goto(`http://127.0.0.1:${port}/journal/${slug}/?aux_editor=panel`)
    await field.waitFor()
  }
  async function stop() {
    await page.goto('about:blank')
    await server.close()
    server = undefined
  }
  await visit('north-head')
  await field.fill('A draft in the browser')
  await page.getByRole('heading', { name: 'A draft in the browser' }).waitFor()
  await stop()
  await copyFile(story, copy)
  const duplicate = await api.inspect()
  assert.deepEqual(
    duplicate.diagnostics.map((d) => d.code),
    ['duplicate', 'ambiguous'],
  )
  assert.deepEqual(duplicate.diagnostics[0].files, [
    'content/stories/copy.md',
    'content/stories/north-head.md',
  ])
  assert.equal(await readFile(story, 'utf8'), text)
  await rm(copy)
  await rename(story, moved)
  const bin = file('node_modules/.bin/aux')
  // The directory rule follows the move without rewriting the media catalog.
  const agent = (...args) => JSON.parse(run(bin, '--actor', 'agent', '--json', ...args))
  assert.equal(agent('doctor').checks.media.status, 'ok')
  const cover = agent('media', 'inspect', 'Cold morning')
  assert.ok(cover.uses.some(use => use.file === 'content/stories/northern-light.md'))
  assert.ok(!cover.uses.some(use => use.file === 'content/stories/north-head.md'))
  const changed = text.replace('The long way north', 'External headline')
  await writeFile(moved, changed)
  await visit('northern-light')
  await frame.getByRole('button', { name: 'Keep my edit' }).waitFor()
  assert.equal(await field.inputValue(), 'A draft in the browser')
  assert.equal(await readFile(moved, 'utf8'), changed)
  await frame.getByRole('button', { name: 'Keep my edit' }).click()
  await frame.getByRole('button', { name: 'Save', exact: true }).click()
  await frame.getByRole('button', { name: 'Saved', exact: true }).waitFor()
  await stop()
  assert.equal(
    await readFile(moved, 'utf8'),
    changed.replace('External headline', '"A draft in the browser"'),
  )
  assert.equal(await readFile(issue, 'utf8'), original)
  build()
  assert.match(
    await readFile(file('dist/site/index.html'), 'utf8'),
    /class="cover"[^>]*href="\/journal\/northern-light\/?"/,
  )

  await writeFile(moved, changed.replace('published: true', 'published: false'))
  assert.equal((await api.inspect()).diagnostics[0].code, 'unpublished')
  assert.throws(build, /unpublished/)
  await rm(moved)
  assert.equal((await api.inspect()).diagnostics[0].code, 'missing')
  await writeFile(issue, original.replace(lead, 'issue'))
  assert.equal((await api.inspect()).diagnostics[0].code, 'wrong-kind')
  await writeFile(issue, original)
  const { token, edits } = cli(next)
  assert.deepEqual(edits, [{ before: JSON.stringify(lead), after: JSON.stringify(next) }])
  await writeFile(moved, changed)
  await assert.rejects(api.apply(next, token), /Preview changed/)
  await rm(moved)
  const contents = await readFile(ferry, 'utf8')
  await rm(ferry)
  await assert.rejects(api.apply(next, token), /unique, published/)
  await writeFile(ferry, contents + '\n')
  await assert.rejects(api.apply(next, token))
  await writeFile(ferry, contents.replace('published: true', 'published: false'))
  await assert.rejects(api.apply(next, token))
  await writeFile(ferry, contents)
  await writeFile(copy, contents.replace('published: true', 'published: false'))
  await assert.rejects(api.apply(next, token))
  await rm(copy)
  await rename(ferry, copy)
  await assert.rejects(api.apply(next, token))
  await rename(copy, ferry)
  assert.equal(await readFile(issue, 'utf8'), original)
  await writeFile(issue, original + '\n')
  await assert.rejects(api.apply(next, token))
  assert.equal(await readFile(issue, 'utf8'), original + '\n')
  assert.equal(cli(next, '--apply', cli(next).token).saved, true)
  assert.equal(await readFile(issue, 'utf8'), original.replace(lead, next) + '\n')
  await writeFile(moved, changed.replace('published: true', 'published: false'))
  build()
  for (const name of await readdir(file('dist/site'), { recursive: true })) {
    if (!/\.(?:html|js|xml)$/.test(name)) continue
    const output = await readFile(file('dist/site/' + name), 'utf8')
    // The catalog key 'North Head' is also a public illustration name.
    const markers = ['External headline', 'northern-light', 'picture desk keeps', '__auxiliary']
    if (lead !== 'North Head') markers.push(lead)
    for (const marker of markers) assert.ok(!output.includes(marker), marker + ' leaked into ' + name)
  }
  assert.match(
    await readFile(file('dist/site/index.html'), 'utf8'),
    /class="cover"[^>]*href="\/journal\/last-boat\/?"/,
  )
})
