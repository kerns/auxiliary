import { chooseType } from './type-filter.mjs'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { test } from 'node:test'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { chromium, webkit } from 'playwright'
import { captureContext, install } from '../site.mjs'

test('edit, recover and build collections through the installed editor', async (t) => {
  delete process.env.AUXILIARY_DEV
  const { root, file, createServer, npm } = await install(t, 'soundings')
  const cli = (...args) => npm('exec', '--', 'aux', '--actor', 'agent', ...args)
  const media = (...args) => JSON.parse(cli('media', ...args, '--json'))
  const register = ['register', 'live', 'barometer', 'Barometer']
  // One owner is declared in the catalog but has no editor route. Retain the
  // navigable placements without presenting a partial scan as a complete one.
  const path = file('auxiliary.images.json')
  const config = JSON.parse(await readFile(path, 'utf8'))
  config.collections['content/unlisted.json'] = 'items'
  await writeFile(file('content/unlisted.json'), '{"items":[{"key":"sample","ref":"tide"}]}')
  await writeFile(path, JSON.stringify(config))
  const initial = media('list')
  const plan = media(...register, '--dry-run')
  assert.equal(plan.revision, initial.revision)
  assert.equal(
    initial.items.some((item) => item.id === 'barometer'),
    false,
  )
  const read = (path) => readFile(file(path), 'utf8')
  const write = (path, value) => writeFile(file(path), value)
  const scaffold = (...args) =>
    JSON.parse(
      execFileSync(process.execPath, ['new-live-component.mjs', ...args], {
        cwd: root,
        encoding: 'utf8',
        stdio: 'pipe',
      }),
    )
  assert.throws(() => scaffold('../escape', 'Escape', '--create'), /short-id/)
  assert.throws(() => scaffold('tide', 'Tide', '--create'))
  const check = scaffold('barometer', 'Barometer')
  await assert.rejects(read(check.file), { code: 'ENOENT' })
  const component = scaffold('barometer', 'Barometer', '--create')
  assert.deepEqual(component, { ...check, created: true })
  assert.deepEqual(component.register, [
    'aux',
    'media',
    'register',
    'live',
    '--if-match',
    plan.revision,
    '--if-next',
    plan.nextRevision,
    '--',
    'barometer',
    'Barometer',
  ])
  assert.equal(await read(component.file), component.source)
  await write(component.file, component.source.replace('"Barometer"', '"1014 hPa"'))
  assert.throws(() => scaffold('barometer', 'Again', '--create'), /already exists/)
  assert.equal(media('list').revision, initial.revision)
  const journal = 'content/journal.json'
  // Set a known starting order only in this installed copy. Soundings is editable.
  const original = JSON.stringify({
    ...JSON.parse(await read(journal)),
    voyage: ['Night crossing', 'tide', 'Green cape'].map((ref, i) => ({ key: 'place-' + i, ref })),
  })
  const baseline = original.replace('{', '{"private":9007199254740993123,')
  await write(journal, baseline)
  const article = 'content/stories/last-boat.md'
  const header = (await read(article)).split(/^---\r?$/m)[1]
  const prose = ('---' + header + '---\nLast ferry\n\nLate crossing\n').replace(/\r?\n/g, '\r\n')
  await write(article, prose)
  // The field remains available on a site that exposes just the cover ID.
  await write(
    'vite.config.ts',
    (await read('vite.config.ts')).replace(/\.\.\.coverFields,(?=\s*\])/, 'cover,'),
  )
  // A host may not import the catalog from vite.config. Exercise a long-lived
  // plugin in WebKit as well as a config-triggered restart in Chromium.
  const watch = process.env.WEBKIT ? { ignored: ['**/auxiliary.images.json'] } : undefined
  const server = await createServer({ root, server: { port: 0, watch }, logLevel: 'error' })
  await server.listen()
  const b = await (process.env.WEBKIT ? webkit : chromium).launch()
  t.after(async () => {
    await b.close()
    if (server.httpServer.listening) await server.close()
  })
  const errors = []
  const p = await b.newPage({
    baseURL: server.resolvedUrls.local[0],
    ...(process.env.WEBKIT && { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }),
  })
  p.on('pageerror', (error) => errors.push(error.message))
  p.setDefaultTimeout(7500)
  const frame = p.frameLocator('iframe')
  const dialog = frame.getByRole('dialog')
  const button = (name, root = frame) => root.getByRole('button', { name, exact: true })
  await p.goto('/journal/?aux_editor=panel')
  await button('Add media').click()
  await chooseType(dialog, 'Live')
  assert.equal(await button('Tide table', dialog).count(), 1)
  assert.equal(await button('React', dialog).count(), 0)
  await button('Distance', dialog).click()
  await chooseType(dialog, 'Video')
  await button('Rising sun', dialog).click()
  await chooseType(dialog, 'SVG')
  await button('Night crossing', dialog).click()
  await button('Add 3', dialog).click()
  await p.locator('.voyage .steps button').nth(5).waitFor()
  await button('Reorder Distance').press('ArrowUp')
  await button('Edit Tide table').click()
  const copy = dialog.locator('.collection-bar .context-token')
  const readPlacement = await captureContext(copy)
  await copy.click()
  assert.deepEqual(await readPlacement(), {
    source: 'Auxiliary', file: journal, fields: ['voyage'], unsavedChanges: true,
    placement: { key: 'place-1', ref: 'tide' },
  })
  const view = dialog.getByRole('combobox', { name: 'View', exact: true })
  await view.selectOption('miniature')
  await button('Apply', dialog).click()
  const miniature = p.getByRole('img', { name: 'Tide table at a glance' })
  await miniature.waitFor({ state: 'attached' })
  await button('Undo').click()
  await miniature.waitFor({ state: 'detached' })
  await button('Edit Tide table').click()
  await view.selectOption('miniature')
  await button('Apply', dialog).click()
  await button('Replace Tide table').click()
  await button('Distance', dialog).click()
  await dialog.getByRole('alert').filter({ hasText: /clears any custom/ }).waitFor()
  await button('Cancel', dialog).click()
  await button('Distance', dialog).click()
  await button('Replace', dialog).click()
  await miniature.waitFor({ state: 'detached' })
  assert.equal(await button('Edit Distance').count(), 2)
  await button('Undo').click()
  await miniature.waitFor({ state: 'attached' })
  await button('Edit Night crossing').last().click()
  assert.equal(await view.count(), 0)
  await dialog.getByLabel('Caption').fill('A second crossing')
  await button('Apply', dialog).click()
  await button('Crop Night crossing').last().click()
  await button('1:1', dialog).click()
  await button('Save crop', dialog).click()
  assert.equal(await button('Crop Distance').count(), 0)
  assert.equal(await button('Crop Rising sun').count(), 0)
  await p.getByText('A second crossing').waitFor({ state: 'attached' })
  // A second client adds a source while a caption and crop are still a browser draft.
  assert.equal(JSON.parse(cli('--json', ...component.register.slice(1))).revision, plan.nextRevision)
  assert.equal(media('check').revision, plan.nextRevision)
  await p.reload()
  await button('Add media').click()
  await chooseType(dialog, 'Live')
  await button('Barometer', dialog).click()
  await button('Add 1', dialog).click()
  await button('Edit Barometer').waitFor()
  // With the watcher deliberately disabled, Vite still serves the previous host JSON.
  // The editor can use the new ID. The site shows a placeholder until it loads the new catalog.
  const fallback = watch ? 'Media unavailable' : 'Barometer'
  await p.locator('.voyage').getByText(fallback, { exact: true }).waitFor({ state: 'attached' })
  await button('Edit Night crossing').last().waitFor()
  await p.getByText('A second crossing').waitFor({ state: 'attached' })
  assert.equal(await read(journal), baseline)
  await button('Save page').click()
  await button('Saved').waitFor()
  const text = await read(journal)
  const rows = JSON.parse(text).voyage
  assert.deepEqual(
    rows.map((r) => r.ref),
    ['Night crossing', 'tide', 'crossing', 'Green cape', 'sunrise', 'Night crossing', 'barometer'],
  )
  assert.equal(new Set(rows.map((r) => r.key)).size, rows.length)
  assert.ok(text.startsWith(baseline.slice(0, baseline.indexOf('['))))
  assert.equal(rows[0].frame, undefined)
  assert.equal(rows[1].view, 'miniature')
  assert.equal(rows[1].key, 'place-1')
  assert.equal(rows[5].frame.crop.length, 4)
  assert.equal(rows[5].base.length, 64)
  assert.deepEqual(media('inspect', 'barometer').uses, [
    { file: journal, key: 'voyage', placement: rows[6].key },
  ])
  // Two placements share a picture. A library link identifies the occurrence,
  // including when it isn't the first one in the collection.
  const library = '/journal/?aux_editor=panel&aux_record=images&aux_item='
  await p.goto(library + 'night-crossing')
  const usesOnPage = frame.getByRole('button', { name: /journal.*voyage/i })
  await usesOnPage.last().click()
  const secondUse = button('Edit Night crossing').last()
  await secondUse.and(frame.locator(':focus')).waitFor()
  assert.equal(await button('Edit Night crossing').count(), 2)
  const exactUse = p.url()
  const stale = new URL(exactUse)
  assert.equal(stale.searchParams.get('aux_focus'), 'voyage')
  assert.equal(stale.searchParams.get('aux_use'), rows[5].key)
  assert.equal(stale.searchParams.get('aux_ref'), rows[5].ref)
  assert.ok(!stale.searchParams.has('aux_item'))
  stale.searchParams.set('aux_ref', 'tide')
  await p.goto(stale.href)
  await frame.getByText('This use is no longer in the collection').waitFor()
  assert.equal(await frame.locator('.placement-label:focus').count(), 0)
  // Move the second use ahead of the first on disk. Reloading the recorded
  // link must find the same cropped picture at its new position.
  const beforeMove = JSON.parse(cli('inspect', journal, 'voyage', '--json'))
  const reordered = [...rows]
  reordered.unshift(...reordered.splice(5, 1))
  cli('set', journal, 'voyage', JSON.stringify(reordered), '--if-match', beforeMove.revision)
  await p.goto(exactUse)
  await button('Edit Night crossing').first().and(frame.locator(':focus')).waitFor()
  await button('Edit Night crossing').first().click()
  assert.equal(await dialog.getByLabel('Caption').inputValue(), 'A second crossing')
  await button('Cancel', dialog).click()
  await p.locator('.voyage .steps button').nth(5).click()
  await p.locator('.voyage .steps button[aria-current=true][aria-label="Slide 6"]').waitFor()
  await button('Add media').waitFor()
  // The next CLI edit touches that collection itself. A browser save must not overwrite it.
  await button('Edit Barometer').click()
  await dialog.getByLabel('Caption').fill('Browser caption')
  await button('Apply', dialog).click()
  const current = JSON.parse(cli('inspect', journal, 'voyage', '--json'))
  const fromAgent = JSON.parse(current.value)
  fromAgent.at(-1).caption = 'Agent caption'
  cli('set', journal, 'voyage', JSON.stringify(fromAgent), '--if-match', current.revision)
  await p.reload()
  await frame.getByText('File changed', { exact: true }).waitFor()
  await frame.getByText(/Changed in both/).waitFor()
  await frame.getByText('File · 7 items / Unsaved · 7 items').waitFor()
  await frame.locator('.draft-diff del').filter({ hasText: 'Agent caption' }).waitFor()
  await frame.locator('.draft-diff ins').filter({ hasText: 'Browser caption' }).waitFor()
  assert.ok(await button('Save page').isDisabled())
  await p.getByText('Browser caption', { exact: true }).waitFor({ state: 'attached' })
  assert.equal(JSON.parse(await read(journal)).voyage.at(-1).caption, 'Agent caption')
  await button('Show source').click()
  await frame
    .locator('.draft-diff')
    .getByText(/"key":/)
    .first()
    .waitFor()
  await button('Show media').click()
  await button('Discard changes').click()
  const discard = frame.getByRole('alertdialog')
  await button('Cancel', discard).click()
  assert.ok(await button('Save page').isDisabled())
  await button('Discard changes').click()
  await button('Discard changes', discard).click()
  await button('Edit Barometer').click()
  assert.equal(await dialog.getByLabel('Caption').inputValue(), 'Agent caption')
  await button('Cancel', dialog).click()

  // A retired view must stay visible and recoverable without changing any other use.
  await p.goto('about:blank')
  const good = await read(journal)
  const retired = good.replace('"view":"miniature"', '"view":"retired"')
  assert.notEqual(retired, good)
  await write(journal, retired)
  await p.goto('/journal/?aux_editor=panel')
  await frame.getByText('Choose an available view for tide').waitFor()
  await button('Edit Tide table').click()
  assert.equal(await view.inputValue(), 'retired')
  await dialog.getByLabel('Caption').fill('Review')
  assert.ok(await button('Apply', dialog).isDisabled())
  await button('Cancel', dialog).click()
  assert.equal(await read(journal), retired)
  await button('Edit Tide table').click()
  await view.selectOption('miniature')
  await button('Apply', dialog).click()
  await button('Save page').click()
  await button('Saved').waitFor()
  assert.equal(await read(journal), good)
  await p.goto('/journal/last-boat/?aux_editor=panel')
  await button('Blocks').click()
  assert.equal(await button('Replace').count(), 0)
  await frame.locator('[data-add="media"]').click()
  await button('Add media', frame.locator('.block-body')).click()
  await button('Low water', dialog).click()
  await chooseType(dialog, 'Live')
  await button('Tide table', dialog).click()
  await button('Add 2', dialog).click()
  await button('Edit Low water').click()
  await dialog.getByLabel('Caption').fill('Shore at low tide')
  await button('Apply', dialog).click()
  await p.getByText('Shore at low tide').waitFor({ state: 'attached' })
  await p.reload()
  await p.getByText('Shore at low tide').waitFor({ state: 'attached' })
  assert.equal(await read(article), prose)
  await button('View changes').click()
  const comparison = frame.locator('.draft-diff')
  await comparison.locator('ins').filter({ hasText: 'Media · Low water' }).waitFor()
  assert.doesNotMatch(await comparison.innerText(), /aux-media|"key":/)
  await button('Show source', comparison).click()
  await comparison.locator('ins').filter({ hasText: 'aux-media' }).waitFor()
  await button('Close changes').click()
  await button('Save').click()
  await button('Saved').waitFor()
  const changed = await read(article)
  assert.ok(changed.startsWith(prose.trimEnd()))
  assert.match(changed, /aux-media\r\n\[/)
  assert.doesNotMatch(changed, /(?<!\r)\n/)
  await p.goto(library + 'source:tide')
  await frame.getByText('Some saved uses may be missing').waitFor()
  await frame.getByRole('button', { name: /last-boat.*body/ }).click()
  const linkedComponent = button('Edit Tide table').and(frame.locator(':focus'))
  await linkedComponent.waitFor()
  const inBody = new URL(p.url())
  assert.equal(inBody.searchParams.get('aux_focus'), 'body')
  assert.equal(inBody.searchParams.get('aux_ref'), 'tide')
  assert.ok(inBody.searchParams.get('aux_use'))
  await button('Full screen').click()
  await p.waitForURL(/aux_editor=full/)
  inBody.searchParams.set('aux_editor', 'full')
  assert.deepEqual(Object.fromEntries(new URL(p.url()).searchParams), Object.fromEntries(inBody.searchParams))
  await p.reload()
  await linkedComponent.waitFor()
  await button('Markdown').click()
  await button('Expand Markdown').waitFor()
  assert.equal(await frame.locator('dialog.focus-field[open]').count(), 0)
  await button('Expand Markdown').click()
  await frame.getByRole('dialog', { name: 'Markdown' }).waitFor()
  await p.waitForURL((url) => !url.searchParams.has('aux_use'))
  assert.equal(new URL(p.url()).searchParams.get('aux_focus'), 'body')
  assert.equal(new URL(p.url()).searchParams.has('aux_ref'), false)
  await button('Done').click()
  const replaced = new URL(inBody)
  replaced.searchParams.set('aux_ref', 'different-component')
  await p.goto(replaced.href)
  await frame.getByText('Couldn’t locate this use in the article').waitFor()
  assert.equal(await frame.locator('.placement-label:focus').count(), 0)
  for (const invalid of ['missing', 'repeated']) {
    const bad = new URL(inBody)
    if (invalid === 'missing') bad.searchParams.delete('aux_ref')
    else bad.searchParams.append('aux_use', 'another')
    await p.goto(bad.href)
    await button('Markdown').click()
    await button('Expand Markdown').waitFor()
    assert.equal(await frame.locator('dialog.focus-field[open]').count(), 0)
    assert.equal(await frame.locator('.placement-label:focus').count(), 0)
  }
  await p.goto(inBody.href)
  await linkedComponent.waitFor()
  assert.equal(await read(article), changed)
  await button('Edit Low water').waitFor()
  await p.locator('article .voyage canvas').waitFor({ state: 'attached' })
  await button('Remove Media collection').click()
  await p.locator('article .voyage').waitFor({ state: 'detached' })
  await button('Save').click()
  await button('Saved').waitFor()
  assert.equal(await read(article), prose)
  assert.deepEqual(errors, [])
  await server.close()
  await write(article, changed)
  const rules = JSON.parse(await read('auxiliary.images.json'))
  const extra = 'content/shots/view.json'
  rules.collections[extra] = 'photos'
  await write('auxiliary.images.json', JSON.stringify(rules))
  await mkdir(file('content/shots'))
  const future = JSON.stringify({
    id: 'view',
    title: 'View',
    photos: [{ ...rows[5], internal: 'SECRET_OPTION' }],
  }).replace('SECRET_OPTION"', 'SECRET_OPTION","later":9007199254740993123')
  await write(extra, future)
  const { revision } = JSON.parse(cli('inspect', extra, '--json'))
  cli('set', extra, 'title', 'Changed', '--if-match', revision)
  assert.equal(await read(extra), future.replace('View', 'Changed'))
  assert.throws(() => cli('set', extra, 'photos', '[]', '--dry-run'))
  await write(
    'vite.config.ts',
    (await read('vite.config.ts')).replace(
      '      collections: {',
      `      collections: {
        shots: { directory: 'content/shots', extension: '.json', fields: ['title','photos'], route: () => '/shots/view' },`,
    ),
  )
  // The server is closed. Refresh the template types for the new collection.
  npm('run', 'check')
  // Core can check IDs without executing the host. The site checks its own bindings.
  assert.throws(() => npm('run', 'build'), /Register a Soundings view for barometer/)
  await write(
    'Voyage.jsx',
    component.viewImport +
      '\n' +
      (await read('Voyage.jsx')).replace(
        'const views = new Map([',
        'const views = new Map([\n  ' + component.viewEntry + ',',
      ),
  )
  npm('run', 'build')
  const articleHtml = await read('dist/site/journal/last-boat/index.html')
  assert.match(articleHtml, /Shore at low tide/)
  assert.doesNotMatch(articleHtml, /aux-media|collection-dialog/)
  const html = await read('dist/site/journal/index.html')
  assert.match(html, /A second crossing/)
  assert.match(html, /Tide table at a glance/)
  assert.doesNotMatch(articleHtml, /Tide table at a glance/)
  assert.match(html, /1014 hPa/)
  const built = await read('dist/ssr/prerender.js')
  assert.ok(built.includes('Changed'))
  for (const body of [html, built]) {
    assert.ok(!body.includes(rows[5].base))
    assert.ok(!body.includes('SECRET_OPTION'))
  }
})
