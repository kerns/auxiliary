import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright'
import { install } from './site.mjs'

test('a field picks from the library a site hands over, and stores IDs', async (t) => {
  delete process.env.AUXILIARY_DEV
  let browser, server
  t.after(async () => {
    await browser?.close()
    await server?.close()
  })
  const { root, file, createServer } = await install(t)
  const { auxiliary } = await import(pathToFileURL(file('node_modules/vite-plugin-auxiliary/dist/index.js')))
  await writeFile(file('index.html'), '<!doctype html><html><body><p>Post</p></body></html>')
  await mkdir(file('public'), { recursive: true })
  const svg = (fill) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 3"><path fill="${fill}" d="M0 0h4v3H0z"/></svg>`
  for (const [name, fill] of [['harbor', '#246'], ['dunes', '#c93']]) await writeFile(file('public/' + name + '.svg'), svg(fill))
  const post = file('post.md')
  // One ID on its own line is how a site often stores a single picture.
  const before = '---\ntitle: T\nmedia: harbor\nrelated: gone\n---\n'
  await writeFile(post, before)
  // The library is the site's: read each time an editor opens, with whatever else the site keeps on a record.
  const library = [
    { id: 'harbor', label: 'Harbor', image: '/harbor.svg', folder: 'Coast', bytes: 120 },
    { id: 'dunes', label: 'Dunes', image: '/dunes.svg', folder: 'Coast' },
    { id: 'chime', label: 'Harbor chime', kind: 'Audio' },
    { id: 'notes' },
  ]
  server = await createServer({
    root,
    configFile: false,
    plugins: [
      auxiliary({
        pages: {
          '/': {
            file: 'post.md',
            fields: {
              title: { type: 'text' },
              cover: { type: 'pick', from: 'library', label: 'Cover' },
              media: { type: 'pick', from: 'library', many: true, label: 'Media' },
              related: { type: 'pick', from: 'library', label: 'Related' },
            },
          },
        },
        sources: { library: () => library },
      }),
    ],
    logLevel: 'error',
  })
  await server.listen()
  browser = await chromium.launch()
  const page = await browser.newPage({ baseURL: server.resolvedUrls.local[0] })
  page.setDefaultTimeout(5000)
  const frame = page.frameLocator('iframe')
  const group = (name) => frame.getByRole('group', { name, exact: true })
  const save = frame.locator('button.save')
  const saved = async (text) => {
    await save.click()
    await assert.doesNotReject(async () => {
      for (let i = 0; i < 50 && (await readFile(post, 'utf8')) !== text; i++) await page.waitForTimeout(100)
    })
    assert.equal(await readFile(post, 'utf8'), text)
  }
  await page.goto('/?aux_editor=panel')
  const media = group('Media')
  await media.getByRole('button', { name: 'Replace Harbor' }).first().waitFor()
  // The file's one ID shows as the picture it names.
  assert.equal(await media.locator('.placement img').getAttribute('src'), '/harbor.svg')
  // An ID the library no longer has stays, and says so.
  await group('Related').getByText('Not in the library').waitFor()
  assert.equal(await save.isDisabled(), true)

  // Add two more, in the order they were picked.
  await media.getByRole('button', { name: 'Add', exact: true }).click()
  const dialog = frame.getByRole('dialog', { name: 'Media' })
  await dialog.getByRole('button', { name: 'Coast' }).waitFor()
  await dialog.locator('[data-media-id="chime"]').click()
  await dialog.locator('[data-media-id="dunes"]').click()
  assert.equal(await dialog.locator('[data-media-id="notes"]').count(), 1)
  await dialog.getByRole('button', { name: 'Add 2' }).click()
  await media.getByRole('button', { name: 'Replace Dunes' }).first().waitFor()
  // Focus returns to where the person was.
  assert.equal(await frame.locator(':focus').textContent(), ' Add')
  await saved('---\ntitle: T\nmedia:\n  - harbor\n  - chime\n  - dunes\nrelated: gone\n---\n')

  // Search narrows the library. Replacing a row keeps its place.
  await media.getByRole('button', { name: 'Replace Harbor chime' }).first().click()
  await dialog.getByRole('searchbox').fill('dun')
  assert.deepEqual(
    await dialog.locator('[data-media-id]').evaluateAll((tiles) => tiles.map((tile) => tile.dataset.mediaId)),
    ['dunes'],
  )
  await dialog.getByRole('searchbox').fill('')
  await dialog.locator('[data-media-id="notes"]').click()
  await media.getByRole('button', { name: 'Remove Harbor' }).click()
  // Empty and populated pickers share the same starting edge.
  const alignment = group => group.locator('.pick-add').evaluate(button => getComputedStyle(button).justifySelf)
  assert.equal(await alignment(group('Cover')), 'start')
  assert.equal(await alignment(media), 'start')
  // Cancel leaves the pick as it was.
  await group('Cover').getByRole('button', { name: 'Choose' }).click()
  await frame.getByRole('dialog', { name: 'Cover' }).getByRole('button', { name: 'Close' }).click()
  assert.equal(await group('Cover').locator('.placement').count(), 0)
  await group('Cover').getByRole('button', { name: 'Choose' }).click()
  await frame.getByRole('dialog', { name: 'Cover' }).locator('[data-media-id="dunes"]').click()
  await group('Cover').getByRole('button', { name: 'Remove Dunes' }).waitFor()
  // A key the file left out goes where the site described it. The picks are plain IDs.
  await saved('---\ntitle: T\ncover: dunes\nmedia:\n  - notes\n  - dunes\nrelated: gone\n---\n')

  // Reordering by keyboard, as in any list.
  await media.getByRole('button', { name: 'Reorder notes' }).focus()
  await page.keyboard.press('ArrowDown')
  await group('Related').getByRole('button', { name: 'Remove gone' }).click()
  await saved('---\ntitle: T\ncover: dunes\nmedia:\n  - dunes\n  - notes\n---\n')

  // The server holds the same line for every caller: a pick only gains an ID its source has.
  const call = (body) =>
    page.evaluate(async (body) => {
      const reply = await fetch('/__auxiliary/page', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Auxiliary': 'editor' },
        body: JSON.stringify(body),
      })
      return { status: reply.status, data: await reply.json() }
    }, body)
  const { data } = await call({ action: 'read', page: '/' })
  assert.deepEqual(data.picks.library[0], { id: 'harbor', label: 'Harbor', image: '/harbor.svg', folder: 'Coast' })
  const refused = await call({ action: 'save', page: '/', id: data.id, revision: data.revision, changes: { cover: 'elsewhere' }, from: { cover: 'one:library' } })
  assert.deepEqual([refused.status, refused.data.message], [422, 'Choose a current item for "cover"'])
  // The library can change while the server runs.
  library.push({ id: 'elsewhere' })
  const taken = await call({ action: 'save', page: '/', id: data.id, revision: data.revision, changes: { cover: 'elsewhere' }, from: { cover: 'one:library' } })
  assert.equal(taken.status, 200)
  assert.match(await readFile(post, 'utf8'), /\ncover: elsewhere\n/)
})

// What a review found: each a way for a pick to come to mean, or hold, something nobody chose.
test('a pick keeps its meaning when its library changes, fails or is swapped for another', async (t) => {
  delete process.env.AUXILIARY_DEV
  let browser, server
  t.after(async () => {
    await browser?.close()
    await server?.close()
  })
  const { root, file, createServer } = await install(t)
  const { auxiliary } = await import(pathToFileURL(file('node_modules/vite-plugin-auxiliary/dist/index.js')))
  await writeFile(file('index.html'), '<!doctype html><html><body><p>Post</p></body></html>')
  const post = file('post.md')
  const first = '---\ntitle: T\nsound: chime\n---\n'
  await writeFile(post, first)
  const library = [{ id: 'harbor', label: 'Harbor' }, { id: 'dunes', label: 'Dunes' }]
  const extra = [{ id: 'dunes', label: 'Unrelated project' }, { id: 'other', label: 'Other' }]
  let gate, reached
  const start = (cover, port) =>
    createServer({
      root,
      configFile: false,
      server: port ? { port, strictPort: true } : {},
      plugins: [
        auxiliary({
          pages: {
            '/': {
              file: 'post.md',
              fields: {
                title: { type: 'text' },
                cover: typeof cover === 'string' ? { type: 'pick', from: cover, label: 'Cover' } : cover,
                sound: { type: 'pick', from: 'sounds', label: 'Sound' },
              },
            },
          },
          sources: {
            library: async () => {
              reached?.()
              await gate
              return library
            },
            extra: () => extra,
            sounds: () => {
              throw Error('The sound library is away')
            },
          },
        }),
      ],
      logLevel: 'error',
    })
  server = await start('library')
  await server.listen()
  const port = server.config.server.port ?? Number(new URL(server.resolvedUrls.local[0]).port)
  const address = server.resolvedUrls.local[0]
  browser = await chromium.launch()
  const page = await browser.newPage({ baseURL: address })
  page.setDefaultTimeout(5000)
  const frame = page.frameLocator('iframe')
  const group = (name) => frame.getByRole('group', { name, exact: true })
  const save = frame.locator('button.save')
  const call = (body) =>
    page.evaluate(async (body) => {
      const reply = await fetch('/__auxiliary/page', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Auxiliary': 'editor' },
        body: JSON.stringify(body),
      })
      return { status: reply.status, data: await reply.json() }
    }, body)
  await page.goto('/?aux_editor=panel')
  const cover = group('Cover')
  const empty = cover.getByRole('button', { name: 'Select an item for Cover' })
  await empty.waitFor()
  const prompt = empty.getByText('Select an item', { exact: true })
  assert.equal(await empty.locator('.field-chip').count(), 0)
  assert.ok(await prompt.evaluate(node => {
    const trigger = node.closest('button')
    return Math.abs(node.getBoundingClientRect().left - trigger.getBoundingClientRect().left -
      parseFloat(getComputedStyle(trigger).paddingInlineStart)) < 1
  }))

  // A library that can't be read closes its own field and says why. It never calls the ID missing.
  const sound = group('Sound')
  assert.equal(await sound.getByRole('button', { name: 'Replace chime' }).isDisabled(), true)
  assert.equal(await sound.getByText('Not in the library').count(), 0)
  await frame.getByText('The source "sounds" could not be read').first().waitFor()
  // And it is not in the way of a pick from another library.
  await empty.click()
  await frame.getByRole('dialog', { name: 'Cover' }).locator('[data-media-id="harbor"]').click()
  await cover.getByRole('button', { name: 'Remove Harbor' }).click()
  await empty.and(frame.locator(':focus')).waitFor()
  await prompt.waitFor()
  await empty.press('Enter')
  await frame.getByRole('dialog', { name: 'Cover' }).locator('[data-media-id="harbor"]').click()
  // One way to replace a row, named once.
  assert.equal(await cover.getByRole('button', { name: 'Change Harbor' }).count(), 1)
  await save.click()
  for (let i = 0; i < 50 && !(await readFile(post, 'utf8')).includes('cover'); i++) await page.waitForTimeout(100)
  assert.equal(await readFile(post, 'utf8'), '---\ntitle: T\ncover: harbor\nsound: chime\n---\n')

  // Only the revision being saved can vouch for an ID its library doesn't have. Here another
  // revision held "gone" for a moment while the library was being read.
  const held = await readFile(post, 'utf8')
  const { data } = await call({ action: 'read', page: '/' })
  let open
  gate = new Promise((done) => (open = done))
  const reading = new Promise((done) => (reached = done))
  const racing = call({ action: 'save', page: '/', id: data.id, revision: data.revision, changes: { cover: 'gone' }, from: { cover: 'one:library' } })
  await reading
  reached = undefined
  await writeFile(post, held.replace('cover: harbor', 'cover: gone'))
  await page.waitForTimeout(600)
  await writeFile(post, held)
  open()
  gate = undefined
  const raced = await racing
  assert.deepEqual([raced.status, raced.data.message], [422, 'Choose a current item for "cover"'])
  assert.equal(await readFile(post, 'utf8'), held)
  // A save made against a file that has since changed is a conflict, not a wrong pick.
  await writeFile(post, held.replace('title: T', 'title: U'))
  const stale = await call({ action: 'save', page: '/', id: data.id, revision: data.revision, changes: { cover: 'gone' }, from: { cover: 'one:library' } })
  assert.deepEqual([stale.status, stale.data.code], [409, 'conflict'])
  await writeFile(post, held)
  await page.evaluate(() => window.dispatchEvent(new Event('auxiliary:refresh')))
  await page.waitForTimeout(300)

  // A pick made while a save is on its way is still a pick from this library when the save lands.
  await cover.getByRole('button', { name: 'Change Harbor' }).click()
  await frame.getByRole('dialog', { name: 'Cover' }).locator('[data-media-id="dunes"]').click()
  await cover.getByRole('button', { name: 'Change Dunes' }).waitFor()
  gate = new Promise((done) => (open = done))
  await save.click()
  await cover.getByRole('button', { name: 'Change Dunes' }).click()
  await frame.getByRole('dialog', { name: 'Cover' }).locator('[data-media-id="harbor"]').click()
  await cover.getByRole('button', { name: 'Change Harbor' }).waitFor()
  open()
  gate = undefined
  for (let i = 0; i < 50 && !(await readFile(post, 'utf8')).includes('cover: dunes'); i++) await page.waitForTimeout(100)
  assert.match(await readFile(post, 'utf8'), /\ncover: dunes\n/)
  await page.waitForTimeout(300)
  assert.equal(await cover.getByRole('button', { name: 'Change Harbor' }).isDisabled(), false)
  assert.equal(await save.isDisabled(), false)
  await save.click()
  for (let i = 0; i < 50 && (await readFile(post, 'utf8')) !== held; i++) await page.waitForTimeout(100)
  assert.equal(await readFile(post, 'utf8'), held)
  await frame.getByText('Saved').first().waitFor()

  // The library changes under an unsaved pick: the picker offers what is there now, and the
  // pick that left says so.
  await cover.getByRole('button', { name: 'Change Harbor' }).click()
  await frame.getByRole('dialog', { name: 'Cover' }).locator('[data-media-id="dunes"]').click()
  await cover.getByRole('button', { name: 'Change Dunes' }).waitFor()
  // A save the file has moved on from is refused, and the file is read again at once: the
  // editor shows what changed there, and Save waits for the person to choose.
  await writeFile(post, held.replace('title: T', 'title: U'))
  await save.click()
  await frame.getByText('File changed').first().waitFor({ timeout: 2500 })
  // The refusal shows first and the file is read after it. Save closes when that read lands.
  for (let i = 0; i < 25 && !(await save.isDisabled()); i++) await page.waitForTimeout(100)
  assert.equal(await save.isDisabled(), true)
  await writeFile(post, held)
  await page.evaluate(() => window.dispatchEvent(new Event('auxiliary:refresh')))
  for (let i = 0; i < 50 && (await save.isDisabled()); i++) await page.waitForTimeout(100)
  assert.equal(await save.isDisabled(), false)
  library.splice(1, 1, { id: 'added', label: 'Added' })
  await page.evaluate(() => window.dispatchEvent(new Event('auxiliary:refresh')))
  await cover.getByText('Not in the library').waitFor()
  // Save waits for a current item, and says so, before the server has to refuse it.
  await frame.getByText('Choose a current item').first().waitFor()
  assert.equal(await save.isDisabled(), true)
  await cover.getByRole('button', { name: /^Change dunes/ }).click()
  const dialog = frame.getByRole('dialog', { name: 'Cover' })
  await dialog.locator('[data-media-id="added"]').waitFor()
  assert.equal(await dialog.locator('[data-media-id="dunes"]').count(), 0)
  await dialog.getByRole('searchbox').press('Escape')
  await dialog.waitFor({ state: 'hidden' })
  await cover.getByRole('button', { name: /^Change dunes/ }).and(frame.locator(':focus')).waitFor()
  library.splice(1, 1, { id: 'dunes', label: 'Dunes' })
  await page.evaluate(() => window.dispatchEvent(new Event('auxiliary:refresh')))
  await cover.getByRole('button', { name: 'Change Dunes' }).waitFor()

  // The site restarts with the field picking from another library, which has the same ID for
  // another thing. The unsaved pick was never made there: it is held, and Save waits.
  await page.goto('about:blank')
  await server.close()
  server = await start('extra', port)
  await server.listen()
  await page.goto('/?aux_editor=panel')
  // It is shown as the ID it is, to copy from, never as the other library's item.
  const kept = frame.getByRole('textbox', { name: 'Cover' })
  await kept.waitFor()
  assert.equal(await kept.inputValue(), 'dunes')
  assert.equal(await frame.getByText('Unrelated project').count(), 0)
  assert.equal(await save.isDisabled(), true)
  // An editor left open across the restart would still send the pick as it knew the field. The
  // server takes a pick only for the library it was made in.
  const now = (await call({ action: 'read', page: '/' })).data
  for (const from of [{ cover: 'one:library' }, { cover: 'library' }, undefined]) {
    const old = await call({ action: 'save', page: '/', id: now.id, revision: now.revision, changes: { cover: 'dunes' }, ...(from && { from }) })
    assert.deepEqual([old.status, old.data.message], [409, 'This field changed. Reload the page'])
  }
  assert.equal(await readFile(post, 'utf8'), held)

  // The same library, now taking several. One ID's text can read as a list of another: the pick
  // made as one is not a pick of several. And a field that is no longer a pick takes no pick.
  const shapes = [
    [{ type: 'pick', from: 'library', many: true, label: 'Cover' }, '["dunes"]'],
    [{ type: 'text', label: 'Cover' }, 'dunes'],
  ]
  for (const [shape, value] of shapes) {
    await page.goto('about:blank')
    await server.close()
    server = await start(shape, port)
    await server.listen()
    await page.goto('/?aux_editor=panel')
    await frame.getByText('Sound').first().waitFor()
    await page.waitForTimeout(300)
    assert.equal(await save.isDisabled(), true)
    const { data: next } = await call({ action: 'read', page: '/' })
    const old = await call({ action: 'save', page: '/', id: next.id, revision: next.revision, changes: { cover: value, title: 'V' }, from: { cover: 'one:library' } })
    assert.deepEqual([old.status, old.data.message], [409, 'This field changed. Reload the page'])
    assert.equal(await readFile(post, 'utf8'), held)
  }

  // Back in its library, the unsaved pick is a pick again. Then the file comes to hold the same
  // ID, beside another change, and the field moves to the other library: the edit says nothing
  // the file doesn't, so the field is open, and a pick made in it now is a pick from there.
  const restart = async (shape) => {
    await page.goto('about:blank')
    await server.close()
    server = await start(shape, port)
    await server.listen()
    await page.goto('/?aux_editor=panel')
  }
  await restart('library')
  await cover.getByRole('button', { name: 'Change Dunes' }).waitFor()
  await frame.getByRole('textbox', { name: 'Title', exact: true }).fill('Mine')
  await page.waitForTimeout(300)
  await writeFile(post, held.replace('title: T', 'title: U').replace('cover: harbor', 'cover: dunes'))
  await restart('extra')
  await cover.getByRole('button', { name: 'Change Unrelated project' }).click()
  await frame.getByRole('dialog', { name: 'Cover' }).locator('[data-media-id="other"]').click()
  await cover.getByRole('button', { name: 'Change Other' }).waitFor()
  assert.equal(await frame.getByRole('textbox', { name: 'Cover' }).count(), 0)
})

test('a pick names a source the site has, or the server will not start', async (t) => {
  delete process.env.AUXILIARY_DEV
  const { root, file, createServer } = await install(t)
  const { auxiliary } = await import(pathToFileURL(file('node_modules/vite-plugin-auxiliary/dist/index.js')))
  await writeFile(file('post.md'), '---\ntitle: T\n---\n')
  const fields = { title: { type: 'text' }, cover: { type: 'pick', from: 'library' } }
  const start = (options) => createServer({ root, configFile: false, plugins: [auxiliary(options)], logLevel: 'silent' })
  await assert.rejects(start({ pages: { '/': { file: 'post.md', fields } } }), /Add the source "library" to sources/)
  await assert.rejects(
    start({ pages: { '/': { file: 'post.md', fields } }, sources: { library: [] } }),
    /Give each source a function that returns its items/,
  )
  const server = await start({ file: 'post.md', fields, sources: { library: () => [] } })
  await server.close()
  // A site without a pick names no source. A `sources` of its own, on the object it passes, is left alone.
  const mine = { file: 'post.md', fields: ['title'], sources: ['issues', 'stories'] }
  await (await start(mine)).close()
  await (await start({ pages: { '/': { file: 'post.md', fields: { title: { type: 'text' } } } }, sources: 'mine' })).close()
  // With an editor too, it is never read: a getter of the site's own must not run.
  let read = 0
  const lazy = {
    file: 'post.md',
    fields: ['title'],
    editor: { field: 'title' },
    get sources() {
      read++
      throw Error('The site reads this only in production')
    },
  }
  await writeFile(file('index.html'), '<!doctype html><html><body><p>Post</p></body></html>')
  const listed = await start(lazy)
  await listed.listen()
  assert.equal((await fetch(listed.resolvedUrls.local[0])).status, 200)
  await listed.close()
  assert.equal(read, 0)
})

test('a field named like something every object has stays an ordinary field beside a pick', async (t) => {
  delete process.env.AUXILIARY_DEV
  let browser, server
  t.after(async () => {
    await browser?.close()
    await server?.close()
  })
  const { root, file, createServer } = await install(t)
  const { auxiliary } = await import(pathToFileURL(file('node_modules/vite-plugin-auxiliary/dist/index.js')))
  await writeFile(file('index.html'), '<!doctype html><html><body><p>Post</p></body></html>')
  const post = file('post.md')
  await writeFile(post, '---\nconstructor: A\ntoString: B\ncover: harbor\n---\n')
  server = await createServer({
    root,
    configFile: false,
    plugins: [
      auxiliary({
        file: 'post.md',
        fields: {
          constructor: { type: 'text' },
          toString: { type: 'text' },
          cover: { type: 'pick', from: 'library', label: 'Cover' },
        },
        sources: { library: () => [
          { id: 'harbor', label: 'Harbor', poster: '/day.svg', alternate: { theme: 'dark', thumbnail: '/night.svg' } },
          { id: 'dunes', label: 'Dunes' },
        ] },
      }),
    ],
    logLevel: 'error',
  })
  await server.listen()
  browser = await chromium.launch()
  const page = await browser.newPage({ baseURL: server.resolvedUrls.local[0] })
  page.setDefaultTimeout(5000)
  const frame = page.frameLocator('iframe')
  const box = (name) => frame.getByRole('textbox', { name, exact: true })
  const save = frame.locator('button.save')
  const cover = frame.getByRole('group', { name: 'Cover', exact: true })
  await page.goto('/?aux_editor=panel')
  await page.evaluate(() => document.documentElement.dataset.theme = 'dark')
  await cover.locator('img[src="/night.svg"]').waitFor()
  await page.evaluate(() => document.documentElement.dataset.theme = 'light')
  await cover.locator('img[src="/day.svg"]').waitFor()
  await cover.getByRole('button', { name: 'Preview dark version of Harbor' }).click()
  await cover.locator('img[src="/night.svg"]').waitFor()
  await cover.getByRole('button', { name: 'Change Harbor' }).click()
  const popup = frame.getByRole('dialog', { name: 'Cover' })
  await popup.locator('.entry-choices img[src="/day.svg"]').waitFor()
  await popup.getByRole('button', { name: 'Preview dark version of Harbor' }).click()
  await popup.locator('.entry-choices img[src="/night.svg"]').waitFor()
  await popup.getByRole('button', { name: 'Grid' }).click()
  await popup.getByRole('button', { name: 'Preview light version of Harbor' }).click()
  await popup.locator('.image-grid img[src="/day.svg"]').waitFor()
  assert.ok(await save.isDisabled())
  await popup.locator('[data-media-id="dunes"]').click()
  await cover.getByRole('button', { name: 'Change Dunes' }).waitFor()
  // The pick is stamped with its source. The text beside it has no stamp, whatever its name.
  await box('constructor').fill('A2')
  await box('toString').fill('B2')
  assert.equal(await frame.getByText('This edit no longer fits the field').count(), 0)
  // The same after the edit comes back from the recovery copy.
  await page.goto('/?aux_editor=panel')
  await cover.getByRole('button', { name: 'Change Dunes' }).waitFor()
  assert.equal(await box('constructor').inputValue(), 'A2')
  assert.equal(await box('constructor').getAttribute('readonly'), null)
  assert.equal(await frame.getByText('This edit no longer fits the field').count(), 0)
  await save.click()
  const after = '---\nconstructor: A2\ntoString: B2\ncover: dunes\n---\n'
  for (let i = 0; i < 50 && (await readFile(post, 'utf8')) !== after; i++) await page.waitForTimeout(100)
  assert.equal(await readFile(post, 'utf8'), after)
})
