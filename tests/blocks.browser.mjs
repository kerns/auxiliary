import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFile, writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { chromium, webkit } from 'playwright'
import { captureContext, groupedSoundings, install } from './site.mjs'

test('Markdown source keeps its custom name without drawing a label inside the block editor', async t => {
  delete process.env.AUXILIARY_DEV
  let browser, server
  t.after(async () => { await browser?.close(); await server?.close() })
  const { root, file, createServer } = await install(t)
  const { auxiliary } = await import(pathToFileURL(file('node_modules/vite-plugin-auxiliary/dist/index.js')))
  await writeFile(file('index.html'), '<!doctype html><title>Notes</title>')
  const label = 'Media and Notes'
  const pages = {}
  for (const name of ['standalone', 'grouped', 'plain', 'mixed']) {
    const body = { type: 'markdown', label, blocks: name !== 'plain' }
    pages['/' + name] = {
      file: name + '.md', fields: { body },
      ...(name === 'grouped' && { editor: { fields: [{ label: 'Article', fields: ['body'] }] } }),
    }
    await writeFile(file(name + '.md'), '---\n---\n' + (name === 'mixed' ? 'One\r\nTwo\n' : 'Notes\n'))
  }
  server = await createServer({
    root, configFile: false, plugins: [auxiliary({ pages })], server: { port: 0 }, logLevel: 'error',
  })
  await server.listen()
  browser = await (process.env.WEBKIT ? webkit : chromium).launch()
  const page = await browser.newPage({ baseURL: server.resolvedUrls.local[0], colorScheme: 'dark' })
  page.setDefaultTimeout(5000)
  const frame = page.frameLocator('iframe')
  const button = name => frame.getByRole('button', { name, exact: true })
  const source = frame.getByRole('textbox', { name: label, exact: true })
  const height = () => frame.locator('[data-aux-field="body"] label').evaluate(el => el.getBoundingClientRect().height)
  for (const path of ['/standalone', '/grouped']) {
    await page.goto(path + '?aux_editor=panel')
    const switchWidth = () => button('Markdown').evaluate(el => el.parentElement.offsetWidth)
    const width = await switchWidth()
    await button('Markdown').click()
    assert.equal(await source.inputValue(), 'Notes\n')
    assert.equal(await switchWidth(), width, 'Switching article views should keep both buttons in place')
    assert.ok(await height() <= 1, path + ' should not repeat the label below the mode switch')
    await button('Expand ' + label).click()
    await frame.getByRole('dialog', { name: label, exact: true }).waitFor()
    await button('Done').click()
    assert.equal(await source.inputValue(), 'Notes\n')
  }
  for (const path of ['/plain', '/mixed']) {
    await page.goto(path + '?aux_editor=panel')
    await source.waitFor()
    assert.ok(await height() > 1, path + ' should retain its visible field label')
  }
})

test('article blocks and Markdown share one draft and preserve the rest of the story', async (t) => {
  delete process.env.AUXILIARY_DEV
  let browser, server
  t.after(async () => {
    await browser?.close()
    await server?.close()
  })
  const { root, file, createServer } = await install(t, 'soundings')
  // A stable identity need not resemble a URL segment or its current headline.
  const target = file('content/stories/morning.md')
  await writeFile(target, (await readFile(target, 'utf8')).replace('Stone pier', 'Stone pier/海#(5)%'))
  const article = file('content/stories/last-boat.md')
  const header =
    '\uFEFF' + (await readFile(article, 'utf8')).split('---\n').slice(0, 2).join('---\n') + '---\n'
  const body = 'First *boat*\n\n## Evening\n\n- One\n- Two\n\nKeep this\n\n- Three\n\nLast boat\n'
  const crlf = (text) => text.replaceAll('\n', '\r\n')
  await writeFile(article, crlf(header + body))
  server = await createServer({ root, server: { port: 0 }, logLevel: 'error' })
  await server.listen()
  browser = await (process.env.WEBKIT ? webkit : chromium).launch()
  const page = await browser.newPage({
    baseURL: server.resolvedUrls.local[0],
    ...(process.env.WEBKIT && { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }),
  })
  page.setDefaultTimeout(5000)
  const loads = []
  page.on('request', (req) => {
    if (/MarkdownBlocks|blocks.css|BlockText/.test(req.url())) loads.push(req.url())
  })
  await page.goto('/journal/last-boat/?aux_editor=panel')
  const frame = page.frameLocator('iframe')
  const button = (name) => frame.getByRole('button', { name, exact: true })
  const source = frame.getByRole('textbox', { name: 'Markdown' })
  const show = (name) => frame.getByRole('switch', { name: 'Show ' + name + ' on the page', exact: true })
  await button('Blocks').waitFor()
  assert.equal(await button('Blocks').getAttribute('aria-pressed'), 'true')
  const evening = page.getByRole('heading', { name: 'Evening', level: 2 })
  await evening.waitFor()
  // The compact track must still accept a press outside its visible edge.
  const visibility = show('Evening')
  await visibility.scrollIntoViewIfNeeded()
  assert.ok(await visibility.evaluate(el => {
    const box = el.getBoundingClientRect()
    const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2 - 20)
    return box.height < 20 && el.contains(hit)
  }))
  await visibility.click()
  await evening.waitFor({ state: 'detached' })
  await button('Remove Evening').click()
  await button('Undo removal').click()
  assert.equal(await show('Evening').getAttribute('aria-checked'), 'false')
  await show('Evening').press('Space')
  await evening.waitFor()
  await button('Markdown').click()
  assert.equal(await source.inputValue(), body)
  await button('Blocks').click()
  await button('Remove Keep this').click()
  assert.ok(!loads.some((url) => url.includes('BlockText')))
  await frame.getByText(/would change neighboring/).waitFor()
  await button('Reorder Evening').press('ArrowUp')
  await frame.locator('.block-head button[aria-expanded]').first().click()
  const heading = frame.getByRole('textbox', { name: 'Heading', exact: true })
  assert.equal(await heading.inputValue(), 'Evening')
  const copy = frame.locator('.block-head .context-token')
  const readBlock = await captureContext(copy)
  await copy.click()
  assert.deepEqual(await readBlock(), {
    source: 'Auxiliary', file: 'content/stories/last-boat.md', entry: { kind: 'stories', id: 'Evening ferry' },
    fields: ['body'], format: 'Markdown', unsavedChanges: true,
    block: { type: 'heading', position: 1, hidden: false },
  })
  await button('Heading settings').click()
  await button('Subheading').click()
  await button('Subheading').press('Escape')
  await heading.fill('Near sundown')
  await page.getByRole('heading', { name: 'Near sundown', level: 3 }).waitFor()
  await button('List, One').click()
  await frame.getByText('Edit Markdown source').click()
  const list = frame.getByRole('textbox', { name: 'List', exact: true })
  await list.fill('```')
  await list.press('Control+s')
  await frame.getByText(/changes other blocks/).waitFor()
  assert.equal(await readFile(article, 'utf8'), crlf(header + body))
  await list.fill('- One\n- Two')
  await button('Remove Last boat').click()
  await button('Undo removal').click()
  await button('Add quote').click()
  const quote = frame.getByRole('textbox', { name: 'Quote', exact: true })
  assert.equal((await quote.innerText()).trim(), '')
  await quote.pressSequentially('On the water')
  await quote.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  await quote.press('ControlOrMeta+a')
  const toolbar = frame.getByRole('group', { name: 'Format selection' })
  await toolbar.waitFor()
  assert.ok(await toolbar.evaluate((el) =>
    el.getBoundingClientRect().bottom <= document.getSelection().getRangeAt(0).getBoundingClientRect().top
  ), 'Prefer the space above selected words when both sides fit')
  await button('Bold').click()
  await page.locator('article blockquote strong').getByText('On the water').waitFor()
  await quote.press('ControlOrMeta+a')
  await quote.press('ControlOrMeta+k')
  const dialog = frame.getByRole('dialog', { name: 'Link to' })
  const search = dialog.getByLabel('Link destination')
  const options = dialog.getByRole('option')
  await search.fill('/about')
  await options.filter({ hasText: 'About the magazine' }).waitFor()
  await search.press('Enter')
  await page.locator('article blockquote a[href="/about"] strong').waitFor()
  const by = frame.getByRole('textbox', { name: 'Attribution' })
  await by.fill('Ada *Reed*')
  await page.locator('article blockquote em').getByText('— Ada *Reed*').waitFor()
  await button('Add text').click()
  const text = frame.getByRole('textbox', { name: 'Text', exact: true })
  await text.fill('# Literal')
  await text.press('End')
  await text.press('Enter')
  await text.pressSequentially('Another')
  await button('Text').click()
  await button('Text, # Literal').click()
  await text.locator('p').nth(1).waitFor()
  assert.deepEqual(await text.locator('p').allTextContents(), ['# Literal', 'Another'])
  await button('Markdown').click()
  const expected =
    body.replace('First *boat*\n\n## Evening', '### Near sundown\n\nFirst *boat*') +
    '\n> [**On the water**](/about)\n>\n> *— Ada \\*Reed\\**\n\n\\# Literal\n\nAnother\n'
  assert.equal(await source.inputValue(), expected)
  await page.reload()
  await page.locator('article blockquote').getByText('On the water').waitFor()
  await button('Blocks').click()
  await button('Quote, On the water').click()
  assert.equal(await by.inputValue(), 'Ada *Reed*')
  assert.equal(await quote.innerText(), 'On the water')
  await button('Save').click()
  await button('Saved').waitFor()
  assert.equal(await readFile(article, 'utf8'), crlf(header + expected))

  // The editor keeps identity in prose. Only the visitor link follows the current route.
  const ref = '/_ref/stories/Stone%20pier%2F%E6%B5%B7%23%285%29%25'
  const editLink = async () => {
    await quote.press('ControlOrMeta+a')
    await quote.press('ControlOrMeta+k')
    await search.waitFor()
  }
  await editLink()
  await search.press('Escape')
  await dialog.waitFor({ state: 'detached' })
  await frame.locator('.block-prose [contenteditable]:focus').waitFor()
  assert.equal(await quote.evaluate(() => document.getSelection().toString().trim()), 'On the water')
  await editLink()
  await search.fill('gulls')
  await options.filter({ hasText: 'Before the gulls' }).waitFor()
  await search.press('Enter')
  await page.locator('article blockquote a[href="/journal/morning"] strong').waitFor()
  await button('Save').click()
  await button('Saved').waitFor()
  assert.equal(await readFile(article, 'utf8'), crlf(header + expected.replace('/about', ref)))
  await page.reload()
  await button('Quote, On the water').click()
  await editLink()
  assert.match(await options.first().innerText(), /Before the gulls/)
  // An existing internal link stays first but the rest of the directory remains browsable.
  await options.filter({ hasText: 'About the magazine' }).waitFor()
  assert.equal(await options.filter({ hasText: 'Before the gulls' }).count(), 1)
  await search.press('Enter')
  await dialog.waitFor({ state: 'detached' })
  await page.locator('article blockquote a[href="/journal/morning"] strong').waitFor()
  await editLink()
  await search.fill('gulls#hours')
  await options.filter({ hasText: '/journal/morning#hours' }).waitFor()
  await search.press('Enter')
  await page.locator('article blockquote a[href="/journal/morning#hours"] strong').waitFor()
  await editLink()
  await search.fill('/_ref/stories/unknown')
  await dialog.getByText(/No matches/).waitFor()
  assert.equal(await options.count(), 0)
  await search.fill('mailto:editor@example.org')
  await search.press('Enter')
  await page.locator('article blockquote a[href="mailto:editor@example.org"] strong').waitFor()
  await editLink()
  await search.fill('/about/')
  await options.filter({ hasText: 'About the magazine' }).waitFor()
  await search.press('Enter')
  await page.locator('article blockquote a[href="/about/"] strong').waitFor()
  assert.equal(await quote.locator('a').getAttribute('href'), '/about/')
  await editLink()
  await search.fill('shelves')
  const shelves = options.filter({ hasText: 'Collection shelves' })
  if (process.env.WEBKIT) await shelves.tap()
  else await shelves.click()
  await page.locator('article blockquote a[href="/collections/#shelves"] strong').waitFor()
  await editLink()
  await button('Remove link').click()
  await page.locator('article blockquote a').waitFor({ state: 'detached' })
  await page.locator('article blockquote strong').waitFor()
  const post = data => page.request.post('/__auxiliary/page', {
    headers: { origin: new URL(server.resolvedUrls.local[0]).origin, 'x-auxiliary': 'editor' },
    data: { page: '/journal/last-boat', ...data },
  })
  const { id, revision } = await (await post({ action: 'read' })).json()
  const invalid = await post({ action: 'save', id, revision,
    changes: { body: '~~~aux-off\n[private](/_ref/stories/outer-harbor)\n~~~' } })
  assert.equal(invalid.status(), 422)
  assert.match((await invalid.json()).message, /available internal link/)

  // A single link can span several ProseMirror text nodes. Typing outside it must keep one tab stop.
  const linked =
    [
      'Visit [the **north** *pier* today](/piers/north) or [the quay](/piers/quay).',
      'Together [first](/same)[second](/same).',
      'Titled [first](/same "A")[second](/same "B").',
      'Opaque [Sun](media:piece-7) <mark data-note="keep">salt</mark>.',
      '**[One](/single)**',
      // A newer site knows the chart settings. Editing nearby prose must preserve
      // the original number, exponent and escape sequence, even across recovery.
      '```aux-media\n' +
        '[{"key":"dusk","ref":"tide","view":"miniature","chart":{"n":9007199254740993,"x":1.20e-5,"u":"a\\/b"}}]\n' +
        '```',
    ].join('\n\n') + '\n'
  await button('Markdown').click()
  await source.fill(linked)
  const chart = page.getByRole('img', { name: /Tide table at a glance/ })
  await chart.waitFor()
  await button('Blocks').click()
  for (const name of ['Together firstsecond.', 'Titled firstsecond.', 'Opaque Sun salt.']) {
    await button('Text, ' + name).click()
    await frame.getByText('Edit Markdown source').waitFor()
    await button('Text').click()
  }
  await button('Text, Visit the north pier today or the quay.').click()
  await text.press('Home')
  await page.keyboard.type('Now ')
  const links = page.locator('article p').filter({ hasText: 'Now Visit' }).locator('a')
  await links.first().waitFor()
  assert.deepEqual(
    await links.evaluateAll((nodes) => nodes.map((a) => [a.textContent, a.getAttribute('href')])),
    [
      ['the north pier today', '/piers/north'],
      ['the quay', '/piers/quay'],
    ],
  )
  await button('Markdown').click()
  assert.equal(await source.inputValue(), 'Now ' + linked)
  await page.reload()
  await button('Markdown').click()
  await source.waitFor()
  assert.equal(await source.inputValue(), 'Now ' + linked)
  await button('Save').click()
  await button('Saved').waitFor()
  assert.equal(await readFile(article, 'utf8'), crlf(header + 'Now ' + linked))
  await page.reload()
  await chart.waitFor()
  assert.doesNotMatch(await page.locator('article').innerText(), /9007199254740993|aux-media/)
  await show('Media collection').click()
  await chart.waitFor({ state: 'detached' })
  await button('Save').click()
  await button('Saved').waitFor()
  const hidden = ('Now ' + linked).replace('```aux-media', '~~~aux-off\n```aux-media') + '~~~\n'
  assert.equal(await readFile(article, 'utf8'), crlf(header + hidden))
  await page.reload()
  assert.equal(await show('Media collection').getAttribute('aria-checked'), 'false')
  assert.doesNotMatch(await page.locator('article').innerText(), /9007199254740993|aux-off|aux-media/)
  await show('Media collection').click()
  await chart.waitFor()
  await button('Save').click()
  await button('Saved').waitFor()
  assert.equal(await readFile(article, 'utf8'), crlf(header + 'Now ' + linked))

  await button('Markdown').click()
  await source.fill('First\n## Middle\nLast\n\nTail\n')
  await button('Blocks').click()
  await show('First').click()
  await button('Text, First').click()
  await text.fill('First edit')
  await text.press('End')
  await text.press('Enter')
  await text.pressSequentially('Hidden too')
  await button('Text').click()
  await show('Hidden too').waitFor()
  await button('Reorder Hidden too').press('ArrowDown')
  await button('Markdown').click()
  assert.equal(
    await source.inputValue(),
    '~~~aux-off\nFirst edit\n~~~\n\n## Middle\n~~~aux-off\nHidden too\n~~~\nLast\n\nTail\n',
  )
  assert.doesNotMatch(await page.locator('article').innerText(), /Hidden too|aux-off/)

  // The text scrolls within the card. Expanding it removes the inline limit.
  await source.fill('Short')
  await button('Blocks').click()
  await button('Text, Short').click()
  const short = await text.evaluate(el => el.clientHeight)
  await text.fill('A long passage with enough lines to scroll. '.repeat(40))
  const inline = await text.evaluate(el => {
    const css = getComputedStyle(el)
    const padding = parseFloat(css.paddingTop) + parseFloat(css.paddingBottom)
    el.scrollTop = el.scrollHeight
    return { height: el.clientHeight, lines: (el.clientHeight - padding) / parseFloat(css.lineHeight), top: el.scrollTop }
  })
  assert.ok(inline.height > short && Math.abs(inline.lines - 8) < 0.1 && inline.top > 0)
  await button('Expand Text').click()
  await button('Done').waitFor()
  assert.ok(await text.evaluate(el => el.clientHeight > el.scrollHeight - 1))
  await button('Done').click()
  await button('Expand Text').waitFor()
  assert.equal(await text.evaluate(el => el.clientHeight), inline.height)
  await button('Markdown').click()

  // Source edits can add a row without absorbing a paragraph of the next card.
  await source.fill('Soft\nbreak\n\nThird\n\nFourth\n')
  await button('Blocks').click()
  await button('Text, Soft').click()
  await frame.getByText('Edit Markdown source').click()
  await text.fill('Soft\nbreak\n\nNew')
  await text.blur()
  await button('Text, New').waitFor()
  await button('Text, Third').click()
  await text.locator('p').nth(1).waitFor()
  assert.deepEqual(await text.locator('p').allTextContents(), ['Third', 'Fourth'])
  await button('Markdown').click()
  assert.equal(await source.inputValue(), 'Soft\nbreak\n\nNew\n\nThird\n\nFourth\n')

  // Blank lines are paragraph breaks inside one Text editor. Unsupported
  // inline markup must not force its neighbors into the source editor.
  await button('Markdown').click()
  const run = 'First _boat_\n \n\nSecond [boat](/about)'
  const tail = '\n\nSoft\nbreak\n\nThird\n\n## End\n'
  await source.fill(run + tail)
  await button('Blocks').click()
  await button('Text, First boat').click()
  await text.locator('p').nth(1).waitFor()
  assert.deepEqual(await text.locator('p').allTextContents(), ['First boat', 'Second boat'])
  await text.focus()
  await text.locator('p').nth(1).evaluate(el => window.getSelection().collapse(el, el.childNodes.length))
  await text.pressSequentially('!')
  await button('Markdown').click()
  assert.equal(await source.inputValue(), run + '!' + tail)
  await source.fill(run + tail)
  await button('Blocks').click()
  await button('Reorder First boat').press('ArrowDown')
  await button('Reorder First boat').press('ArrowUp')
  await button('Markdown').click()
  assert.equal(await source.inputValue(), run + tail)
  await button('Blocks').click()
  await show('First boat').click()
  await show('Second boat').waitFor()
  await button('Undo hide').click()
  assert.equal(await show('Second boat').count(), 0)
  await show('First boat').click()
  await button('Save').click()
  await button('Saved').waitFor()
  const hiddenRun = '~~~aux-off\nFirst _boat_\n~~~\n \n\n~~~aux-off\nSecond [boat](/about)\n~~~'
  assert.equal(await readFile(article, 'utf8'), crlf(header + hiddenRun + tail))
  await page.reload()
  await show('Second boat').waitFor()
  assert.doesNotMatch(await page.locator('article').innerText(), /First boat|Second boat|aux-off/)
  assert.equal(await show('First boat').getAttribute('aria-checked'), 'false')
  assert.equal(await show('Second boat').getAttribute('aria-checked'), 'false')

  // An extra Enter inside a Text block is Markdown spacing, not lost content.
  await button('Markdown').click()
  const lead = 'One&#x20;\n\n**Two** and [three](/about)'
  const sibling = '\n\n## End\n'
  await source.fill(lead + sibling)
  await button('Blocks').click()
  await frame.locator('.block-head button[aria-expanded]').first().click()
  await text.locator('p').nth(1).waitFor()
  await text.focus()
  await text.locator('p').first().evaluate(el => window.getSelection().collapse(el, el.childNodes.length))
  await text.press('Enter')
  await text.locator('p').nth(2).waitFor()
  await button('Save').click()
  await button('Saved').waitFor()
  assert.equal(await readFile(article, 'utf8'), crlf(header + lead.replace('\n\n', '\n\n\n\n') + sibling))
})

test('lifting a block from the phone toolbar keeps the nested story and its drop target still', async t => {
  let browser, server
  t.after(async () => { await browser?.close(); await server?.close() })
  const { root, file, createServer } = await groupedSoundings(t)
  // A site may name both the accordion and its Markdown field "Article".
  const config = file('vite.config.ts')
  await writeFile(config, (await readFile(config, 'utf8')).replace(
    "key: 'body', blocks: true", "key: 'body', label: 'Article', blocks: true",
  ))
  const draft = file('content/stories/outer-harbor.md')
  const story = (await readFile(draft, 'utf8')) + '\n> Hello\n'
  await writeFile(draft, story)
  server = await createServer({ root, server: { port: 0 }, logLevel: 'error' })
  await server.listen()
  browser = await (process.env.WEBKIT ? webkit : chromium).launch()
  const page = await browser.newPage({
    baseURL: server.resolvedUrls.local[0], viewport: { width: 393, height: 664 },
    isMobile: true, hasTouch: true, reducedMotion: 'reduce',
  })
  page.setDefaultTimeout(7500)
  await page.goto('/admin?aux_collection=stories&aux_id=outer-harbor')
  const frame = page.frameLocator('iframe')
  const button = name => frame.getByRole('button', { name, exact: true })
  for (const name of ['Story', 'Details', 'Article']) {
    const section = button(name)
    if ((await section.getAttribute('aria-expanded') === 'true') !== (name === 'Article')) await section.tap()
  }
  await frame.locator('.block-head button[aria-expanded]').first().click()
  const list = frame.locator('.block-list')
  await list.getByRole('textbox').first().waitFor()
  // Place both blocks just above the insert strip, with other stories below.
  await list.evaluate(node => {
    node.closest('main').scrollTop += node.getBoundingClientRect().bottom - 510
  })
  const top = () => list.evaluate(node => node.closest('main').scrollTop)
  const before = await top()
  await frame.getByRole('group', { name: 'Add a block' }).evaluate(strip => {
    const buttons = [...strip.querySelectorAll('button[data-add]')].map(button => button.getBoundingClientRect())
    if (buttons.length < 2 || buttons.slice(1).some((box, i) => Math.abs(box.left - buttons[i].right - 6) > 1))
      throw Error('The block insertion buttons should keep 6px between them at phone width')
  })
  const pill = await button('Add heading').boundingBox()
  const quote = await frame.locator('[data-block]').nth(1).boundingBox()
  const x = Math.round(pill.x + pill.width / 2)
  const y = Math.round(pill.y + pill.height / 2)
  // Chromium supports a continuous touch gesture. Exercise the pointer path in WebKit.
  const touch = process.env.WEBKIT ? null : await page.context().newCDPSession(page)
  const send = (type, at) => touch.send('Input.dispatchTouchEvent', {
    type, touchPoints: at === undefined ? [] : [{ x, y: at }],
  })
  if (touch) await send('touchStart', y)
  else {
    await page.mouse.move(x, y)
    await page.mouse.down()
  }
  for (const at of [y - 10, y - 20, y - 30, quote.y - 4]) {
    if (touch) await send('touchMove', at)
    else await page.mouse.move(x, at)
    await page.waitForTimeout(60)
    assert.equal(await top(), before)
  }
  if (touch) await send('touchEnd')
  else await page.mouse.up()
  await frame.locator('[data-block]').nth(1).getByRole('textbox', { name: 'Heading' }).waitFor()
  assert.equal(await readFile(draft, 'utf8'), story)

  // Lay out several empty blocks, then fill them from the bottom up.
  const cards = frame.locator('[data-block]')
  const add = kind => frame.locator('[data-add="' + kind + '"]').tap()
  await add('paragraph')
  await add('media')
  await frame.locator('.block-body .media-collection > .button').evaluate(button => {
    const area = button.closest('.media-collection').getBoundingClientRect()
    if (Math.abs(button.getBoundingClientRect().left - area.left) > 1)
      throw Error('Add media should align with the start of the collection')
  })
  await add('blockquote')
  await frame.getByRole('textbox', { name: 'Quote', exact: true }).waitFor()
  assert.equal(await cards.count(), 6)
  await button('Reorder Media collection').press('ArrowUp')
  await button('Reorder Heading').press('ArrowDown')
  await button('Markdown').tap()
  const source = frame.getByRole('textbox', { name: 'Article' })
  const body = story.slice(story.indexOf('---\n\n') + 4)
  assert.equal(await source.inputValue(), body)
  await button('Blocks').tap()
  assert.equal(await cards.count(), 6)
  await cards.nth(5).locator('.block-head button').first().tap()
  await frame.getByRole('textbox', { name: 'Quote', exact: true }).fill('Later')
  await button('Heading').tap()
  await frame.getByRole('textbox', { name: 'Heading', exact: true }).fill('Earlier')
  await button('Remove Hello').tap()
  await button('Undo removal').tap()
  await cards.nth(4).locator('.block-head button').first().tap()
  await frame.getByRole('textbox', { name: 'Text', exact: true }).fill('Between')
  await button('Markdown').tap()
  const expected = body + '\n## Earlier\n\nBetween\n\n> Later\n'
  assert.equal(await source.inputValue(), expected)
  await button('Save').tap()
  await button('Saved').waitFor()
  assert.equal(await readFile(draft, 'utf8'), story + '\n## Earlier\n\nBetween\n\n> Later\n')

  // Enter adds another paragraph in the same card. The empty slot stays put.
  await button('Blocks').tap()
  await button('Reorder Media collection').press('ArrowDown')
  await button('Text, Between').tap()
  const paragraph = frame.getByRole('textbox', { name: 'Text', exact: true })
  await paragraph.tap()
  await paragraph.press('End')
  await paragraph.press('Enter')
  await paragraph.pressSequentially('Second')
  await button('Text').tap()
  await cards.nth(4).getByRole('button', { name: 'Remove Media collection' }).tap()
  await button('Markdown').tap()
  assert.equal(await source.inputValue(), expected.replace('Between', 'Between\n\nSecond'))

  // The empty field stays the same size while choosing or cancelling a drop.
  await source.fill('')
  await source.evaluate(input => {
    const field = input.closest('.article-field')
    const box = field.getBoundingClientRect()
    const toggle = field.querySelector('.segments').getBoundingClientRect()
    const area = input.getBoundingClientRect()
    if (field.querySelector('label').getBoundingClientRect().height > 1)
      throw Error('The accordion title should not repeat inside Markdown')
    if (toggle.top <= box.top || Math.abs(toggle.left + toggle.right - box.left - box.right) > 1 || toggle.bottom + 8 > area.top ||
        box.width - area.width > 2 || box.bottom - area.bottom > 1 || getComputedStyle(input).borderTopWidth !== '0px')
      throw Error('Markdown should fill the frame beneath the view switch')
  })
  await button('Blocks').tap()
  const empty = list.getByText('No content')
  await empty.waitFor()
  await list.evaluate(list => {
    const field = list.closest('.article-field')
    const header = field.querySelector('.article-tools')
    const bar = header.getBoundingClientRect()
    const group = header.querySelector('.segments')
    const toggle = group.getBoundingClientRect()
    const surface = getComputedStyle(header).backgroundColor
    const behind = surface === 'rgba(0, 0, 0, 0)' ? getComputedStyle(field).backgroundColor : surface
    if (getComputedStyle(group).backgroundColor === behind ||
        Math.abs(toggle.left + toggle.right - bar.left - bar.right) > 1)
      throw Error('The view switch should be centered with a distinct track behind the inactive option')
    for (const button of group.querySelectorAll('button')) {
      const box = button.getBoundingClientRect()
      for (const dy of [-21, 21]) {
        const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2 + dy)
        if (!button.contains(hit)) throw Error('Compact view buttons need full-height touch targets')
      }
    }
  })
  const height = (await list.boundingBox()).height
  await button('Add heading').press('ArrowUp')
  const marker = list.locator('.block-gap[data-gap="hot"]')
  await marker.waitFor()
  assert.ok((await marker.boundingBox()).width > (await list.boundingBox()).width / 2)
  assert.equal(await empty.count(), 0)
  assert.equal((await list.boundingBox()).height, height)
  await button('Add heading').press('Escape')
  await empty.waitFor()
})
