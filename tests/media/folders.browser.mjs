import { chooseType } from './type-filter.mjs'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { readFile, writeFile } from 'node:fs/promises'
import { chromium, webkit } from 'playwright'
import { captureContext, install } from '../site.mjs'

test('organize installed pictures without changing originals, IDs, uses or unrelated metadata', async (t) => {
  delete process.env.AUXILIARY_DEV
  let server, browser
  t.after(async () => {
    await browser?.close()
    if (server?.httpServer.listening) await server.close()
  })
  const { root, file, createServer, npm } = await install(t, 'soundings')
  const read = (path) => readFile(file(path), 'utf8')
  const catalog = await read('auxiliary.images.json')
  const story = await read('content/stories/last-boat.md')
  const metadata = JSON.parse(catalog).defaults
  // Start the disposable library with empty folders and Trash, even after local organizing.
  const defaults = JSON.parse(await read(metadata))
  delete defaults.mediaFolders
  await writeFile(file(metadata), JSON.stringify(defaults, null, 2) + '\n')
  const initial = await read(metadata)
  server = await createServer({ root, server: { port: 0 }, logLevel: 'error' })
  await server.listen()
  browser = await (process.env.WEBKIT ? webkit : chromium).launch()
  const page = await browser.newPage({
    baseURL: server.resolvedUrls.local[0],
    viewport: { width: process.env.WEBKIT ? 360 : 860, height: 960 },
    ...(process.env.WEBKIT && { isMobile: true, hasTouch: true, colorScheme: 'dark' }),
  })
  page.setDefaultTimeout(7500)
  const frame = page.frameLocator('iframe')
  const button = (name, root = frame) => root.getByRole('button', { name, exact: typeof name === 'string' })
  const back = frame.getByTitle('Back to Media')
  const title = frame.getByLabel('Display title')
  const north = button(/^North Head.*Unused/)
  const night = button(/^Night crossing.*uses/)
  const save = async () => {
    await button('Save').click()
    await button('Saved').waitFor()
  }
  // Hold each loading phase open. Center against the tray between header and footer.
  const data = Promise.withResolvers()
  const code = Promise.withResolvers()
  await page.route(
    '**/__auxiliary/page',
    async (route) => {
      await data.promise
      await route.continue()
    },
    { times: 1 },
  )
  const chunk = '**/__auxiliary/ui/ImageField.js'
  await page.route(
    chunk,
    async (route) => {
      await code.promise
      await route.continue()
    },
    { times: 1 },
  )
  const loading = frame.getByRole('status', { name: 'Loading media' })
  async function checkSpinner() {
    await loading.waitFor()
    const tray = await frame.locator('main').boundingBox()
    const icon = await loading.boundingBox()
    for (const [axis, size] of [
      ['x', 'width'],
      ['y', 'height'],
    ]) {
      assert.ok(Math.abs(icon[axis] + icon[size] / 2 - tray[axis] - tray[size] / 2) < 1)
    }
    assert.equal(await loading.locator('rect').count(), 10)
    assert.doesNotMatch(await frame.locator('main').innerText(), /Loading/)
  }
  try {
    await page.goto('/journal/last-boat/?aux_editor=full&aux_record=images', {
      waitUntil: 'domcontentloaded',
    })
    await checkSpinner()
    const requested = page.waitForRequest(chunk)
    data.resolve()
    await requested
    await checkSpinner()
  } finally {
    data.resolve()
    code.resolve()
  }
  await loading.waitFor({ state: 'hidden' })
  // The live library keeps creation beside Back and gives the full row to filters.
  const heading = frame.locator('.library-heading')
  await button('New folder').waitFor()
  await button('Add image').waitFor()
  const aligned = await heading.evaluate(el => {
    const rect = selector => el.querySelector(selector).getBoundingClientRect()
    const back = rect('.back-button')
    const filters = el.closest('main').querySelector('.media-filters').getBoundingClientRect()
    const add = rect('[aria-label="Add image"]')
    return [rect('[aria-label="New folder"]'), add].every(action =>
      Math.abs(action.y + action.height / 2 - back.y - back.height / 2) < 1 && action.bottom <= filters.top
    ) && Math.abs(filters.right - add.right) < 1
  })
  assert.ok(aligned, 'Library actions should align with Back above full-width search')
  // A tap on the thumbnail's sparkle identifies the original without selecting or opening it.
  const copyTile = frame.locator('.library-item:has([data-media-id="North Head"]) .context-token')
  const readTile = await captureContext(copyTile)
  // The sparkle and its confirmation must keep the same backing, mirrored
  // across the thumbnail from the media type. Neither should have a shadow.
  const checkBadge = async () => {
    const [copy, kind] = await copyTile.evaluate((button) => {
      const thumb = button.parentElement.querySelector('.media-thumb').getBoundingClientRect()
      return [button, button.parentElement.querySelector('.item-kind')].map((badge) => {
        const rect = badge.getBoundingClientRect()
        const css = getComputedStyle(badge)
        return [
          rect.width, rect.height, Math.round(thumb.bottom - rect.bottom),
          Math.round(badge === button ? rect.left - thumb.left : thumb.right - rect.right),
          css.backgroundColor, css.borderRadius, css.filter, badge.querySelector('svg').getBoundingClientRect().width,
        ]
      })
    })
    assert.deepEqual(copy, kind)
    assert.equal(copy[6], 'none')
  }
  await checkBadge()
  if (process.env.WEBKIT) await copyTile.tap()
  else await copyTile.click()
  await copyTile.locator('.lucide-check').waitFor()
  await checkBadge()
  const copied = await readTile()
  assert.deepEqual(copied.media, { id: 'North Head', key: 'north-head', kind: 'SVG' })
  assert.equal(copied.file, metadata)
  assert.equal(await north.getAttribute('aria-pressed'), 'false')
  const create = frame.getByRole('dialog', { name: /New folder/i })
  const newName = create.getByRole('textbox', { name: 'Folder name' })
  await button('New folder').click()
  await newName.and(frame.locator(':focus')).waitFor()
  await newName.fill('Temporary')
  await newName.press('Escape')
  await button('New folder').and(frame.locator(':focus')).waitFor()
  const folderRing = () => button('New folder').evaluate((el) => getComputedStyle(el).outlineStyle)
  assert.equal(await folderRing(), 'solid')
  await button('New folder').click()
  assert.equal(await newName.inputValue(), '')
  if (process.env.WEBKIT) await button('Cancel', create).tap()
  else await button('Cancel', create).click()
  await button('New folder').and(frame.locator(':focus')).waitFor()
  assert.equal(await folderRing(), 'none')
  assert.ok(await button('Save').isDisabled())
  // Browse one result set while title, credit and crop are still a library draft.
  await chooseType(frame, 'SVG')
  await button('Info for North Head').click()
  const preview = frame.locator('.media-preview')
  const next = button('Next item')
  const prior = button('Previous item')
  const credit = frame.getByLabel('Credit')
  await preview.getByRole('img', { name: 'SVG', exact: true }).waitFor()
  assert.ok(await prior.isDisabled())
  await credit.fill('Harbor studio')
  await credit.press('ArrowRight')
  await button('Edit').click()
  await button('1:1').click()
  assert.equal(await next.count(), 0)
  await button('Metadata').click()
  // Switching between a square crop and a wide image must leave both arrows under the finger.
  const arrows = preview.getByRole('group', { name: 'Browse media' })
  const arrowPosition = await arrows.boundingBox()
  await next.click()
  await frame.getByRole('heading', { name: 'Night crossing', exact: true }).waitFor()
  assert.deepEqual(await arrows.boundingBox(), arrowPosition)
  assert.notEqual(await credit.inputValue(), 'Harbor studio')
  await next.press('ArrowLeft')
  assert.deepEqual(await arrows.boundingBox(), arrowPosition)
  assert.equal(await credit.inputValue(), 'Harbor studio')
  // The library saves the frame itself. The ratio tool is local to the crop session.
  const square = await preview.locator('.framed').boundingBox()
  assert.ok(Math.abs(square.width - square.height) < 1)
  await back.click()
  assert.equal(await frame.getByRole('combobox', { name: 'Media type' }).textContent(), 'SVG')
  await button('Discard').click()
  await button('Discard changes').click()
  await chooseType(frame, 'All')
  await button('Info for Tide table').click()
  await preview.getByRole('img', { name: 'Live component' }).waitFor()
  const positions = () => frame.locator('.media-heading .segments, .media-controls, .media-info input, .media-info dl')
    .evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().y))
  const liveLayout = await positions()
  assert.ok(await button('Edit').isDisabled())
  assert.equal(await title.getAttribute('placeholder'), 'Tide table')
  await title.fill('Harbor clock')
  await credit.fill('Pier studio')
  await prior.click()
  await preview.getByRole('img', { name: 'SVG' }).waitFor()
  assert.ok(await button('Edit').isEnabled())
  assert.deepEqual(await positions(), liveLayout)
  await next.click()
  assert.equal(await title.inputValue(), 'Harbor clock')
  assert.equal(await credit.inputValue(), 'Pier studio')
  await next.click()
  await next.click()
  await preview.getByRole('img', { name: 'Video' }).waitFor()
  assert.ok(await button('Edit').isDisabled())
  assert.deepEqual(await positions(), liveLayout)
  await title.fill('Morning ferry')
  await back.click()
  await button('Info for Harbor clock').waitFor()
  await button('Info for Morning ferry').waitFor()
  await button('Discard').click()
  await button('Discard changes').click()
  await button('Info for Tide table').waitFor()
  assert.equal(await read(metadata), initial)
  // Selecting a tile must leave the grid scrollable behind the floating toolbar.
  const gridViewport = frame.locator('main')
  const beforeSelection = await gridViewport.boundingBox()
  await north.click()
  await frame.getByText('1 selected').waitFor()
  assert.deepEqual(await gridViewport.boundingBox(), beforeSelection)
  assert.ok(await button('Remove from folder').isDisabled())
  await north.click()
  assert.equal(await north.getAttribute('aria-pressed'), 'false')
  await north.click()
  await button('Move to new folder').click()
  await frame.getByRole('textbox', { name: 'Folder name' }).press('Escape')
  await button('Move to new folder').and(frame.locator(':focus')).waitFor()
  await page.keyboard.press('Escape')
  await button('New folder').and(frame.locator(':focus')).waitFor()
  await north.click()
  await night.click({ modifiers: ['Shift'] })
  await frame.getByText('2 selected').waitFor()
  await night.press('Space')
  await frame.getByText('1 selected').waitFor()
  await button('Move to new folder').click()
  await frame.getByLabel('Folder name').fill(' Coast ')
  await frame.getByLabel('Folder name').press('Enter')
  const coast = button(/^Coast, 1/)
  await coast.waitFor()
  assert.equal(await read(metadata), initial)

  async function checkActions(selector) {
    const actions = await frame.locator(selector).evaluateAll(nodes =>
      nodes.map(el => [el.textContent.trim(), el.offsetHeight >= 44 && el.offsetWidth >= 44]))
    assert.deepEqual(actions, [['New', true], ['Remove', true], ['Delete', true]])
  }
  async function drag(cancel, dock, count = 1) {
    const tile = dock ? north : night
    const destination = dock ? frame.locator('.media-dock [data-drop]').filter({ hasText: dock }) : coast
    const active = frame.locator(dock ? '.media-dock [data-over]' : '.folder-shelf [data-over]')
    const cue = frame.locator('.media-carry .drop-cue')
    async function checkTarget() {
      await active.waitFor()
      await cue.first().waitFor()
      assert.equal(await cue.filter({ visible: true }).count(), count, 'Shade every card in the stack')
      if (dock) {
        await checkActions('.media-dock [data-drop]')
        const cards = frame.locator('.media-carry .cards')
        await cards.evaluate(
          (el) =>
            new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
        )
        const stack = await cards.boundingBox()
        assert.ok(stack.y + stack.height < (await destination.boundingBox()).y)
      }
      assert.deepEqual(await tile.boundingBox(), before)
    }
    await tile.scrollIntoViewIfNeeded()
    const before = await tile.boundingBox()
    if (process.env.WEBKIT) {
      // Exercise the long press in the iframe's own coordinate system.
      const point = (el) =>
        el.evaluate((tile) => {
          const { x, y } = tile.getBoundingClientRect()
          return { clientX: x + 20, clientY: y + 20 }
        })
      const pointer = (type, where) =>
        tile.dispatchEvent(type, {
          pointerId: 41,
          pointerType: 'touch',
          isPrimary: true,
          button: 0,
          buttons: type === 'pointerup' ? 0 : 1,
          ...where,
        })
      await pointer('pointerdown', await point(tile))
      await tile.and(frame.locator('[data-carried]')).waitFor()
      const target = await point(destination)
      await pointer('pointermove', target)
      await checkTarget()
      if (!dock) {
        const cards = await frame
          .locator('.media-carry .cards')
          .evaluate((el) => el.getBoundingClientRect().bottom)
        const gap = target.clientY - cards
        assert.ok(gap > 0 && gap <= 32, 'Keep the stack close to the finger')
      }
      await pointer(cancel ? 'pointercancel' : 'pointerup', target)
      return
    }
    const source = before
    await page.mouse.move(source.x + 20, source.y + 20)
    await page.mouse.down()
    await page.mouse.move(source.x + 30, source.y + 20)
    // The stack should already be above the mouse before it reaches the toolbar.
    const cards = frame.locator('.media-carry .cards')
    await cards.waitFor()
    const stack = await cards.boundingBox()
    assert.ok(stack.y + stack.height < source.y + 20)
    const to = await destination.boundingBox()
    await page.mouse.move(to.x + 20, to.y + 16, { steps: 10 })
    await checkTarget()
    if (cancel) await page.keyboard.press('Escape')
    await page.mouse.up()
  }
  await north.click()
  await night.click({ modifiers: ['Shift'] })
  await frame.getByText('2 selected').waitFor()
  await drag(true, undefined, 2)
  await button('Clear selection, 2 selected').click()
  await coast.waitFor()
  await drag(false)
  await button(/^Coast, 2/).waitFor()
  await button('Undo move').click()
  await coast.waitFor()
  await drag(false)
  await button(/^Coast, 2/).waitFor()
  await button(/^Coast, 2/).click()
  await button('Info for Night crossing').click()
  await back.click()
  await button('Info for Night crossing').and(frame.locator(':focus')).waitFor()
  await button('Undo move').waitFor()
  await north.click()
  await night.press('Space')
  await button('Remove from folder').click()
  await button(/^Coast, 0/).waitFor()
  await frame.getByText('Empty folder').waitFor()
  await button('Undo move').click()
  await button(/^Coast, 2/).waitFor()
  await drag(false, 'Remove')
  await coast.waitFor()
  assert.equal(await north.count(), 0)
  await button('Undo move').click()
  await button(/^Coast, 2/).waitFor()
  assert.equal(await read(metadata), initial)
  await drag(true, 'Delete')
  await button(/^Coast, 2/).waitFor()
  assert.equal(await frame.getByRole('dialog').count(), 0)
  await drag(false, 'New')
  await newName.and(frame.locator(':focus')).waitFor()
  await newName.fill('Temporary')
  await newName.press('Enter')
  await button(/^Temporary, 1/).waitFor()
  await button('Undo create').click()
  await drag(false, 'Delete')
  const confirmTrash = frame.getByRole('dialog', { name: 'Move 1 item to Trash?' })
  await button('Cancel', confirmTrash).and(frame.locator(':focus')).waitFor()
  await page.keyboard.press('Escape')
  const dock = frame.locator('.media-dock')
  await button('Delete', dock).and(frame.locator(':focus')).waitFor()
  await checkActions('.media-dock button:not(:first-child)')
  assert.deepEqual(
    await dock.locator('button').evaluateAll((nodes) => nodes.map((b) => b.getAttribute('aria-label') ?? b.textContent.trim())),
    ['Clear selection, 1 selected', 'Move to new folder', 'Remove from folder', 'Delete'],
  )
  await button('Delete', dock).click()
  await button('Move to Trash', confirmTrash).click()
  await button(/^Coast, 1/).waitFor()
  assert.equal(await north.count(), 0)
  await button('Undo trash').click()
  await north.waitFor()
  await night.click()
  await button('Delete', dock).click()
  const protectedOnly = frame.getByRole('dialog', { name: 'Can’t delete this item' })
  await protectedOnly.getByText('It’s still in use').waitFor()
  assert.equal(await button('Move to Trash', protectedOnly).count(), 0)
  await button('Appears in', protectedOnly).click()
  await page.waitForURL(/aux_tab=usage/)
  assert.equal(new URL(page.url()).searchParams.get('aux_item'), 'night-crossing')
  await frame.getByRole('heading', { name: /^Appears in \(\d+\)$/ }).and(frame.locator(':focus')).waitFor()
  await back.click()
  await button('Delete', dock).click()
  await button('Close', protectedOnly).click()
  if (process.env.WEBKIT) await button('Clear selection, 1 selected').tap()
  else await button('Clear selection, 1 selected').press('Enter')
  await button('New folder').and(frame.locator(':focus')).waitFor()
  const search = frame.getByRole('searchbox')
  await search.fill('Night')
  await button('Coast, 1 match').waitFor()
  const options = (name) => button('Folder options for ' + name)
  const menuItem = (name) => frame.getByRole('menuitem', { name })
  const editFolder = async (name) => {
    await options(name).click()
    await menuItem('Edit folder').click()
  }
  const copyFolder = async (name) => {
    const trigger = options(name)
    const readContext = await captureContext(trigger)
    await trigger.click()
    await menuItem('Copy context').click()
    await frame.getByTitle('Context copied').waitFor()
    return readContext()
  }
  await search.fill('No such item')
  await button('Coast, 0 matches').waitFor()
  const coastOptions = options('Coast')
  await coastOptions.press('Enter')
  await coastOptions.and(frame.locator('[aria-expanded="true"]')).waitFor()
  await menuItem('Edit folder').waitFor()
  // The current filter hides members but cannot make the folder deletable.
  assert.equal(await menuItem('Delete folder').count(), 0)
  await page.keyboard.press('Escape')
  await frame.getByRole('menu').waitFor({ state: 'hidden' })
  await coastOptions.and(frame.locator(':focus')).waitFor()
  await captureContext(coastOptions, true)
  await coastOptions.click()
  await menuItem('Copy context').click()
  await frame.getByTitle('Couldn’t copy context').waitFor()
  const snapshot = await copyFolder('Coast')
  assert.deepEqual(snapshot, {
    source: 'Auxiliary',
    file: metadata,
    field: 'mediaFolders',
    folder: { id: snapshot.folder.id, name: 'Coast' },
    catalog: 'auxiliary.images.json',
    unsavedLibraryChanges: true,
    items: [
      { id: 'North Head', kind: 'SVG', file: 'public/prints/north-head.svg' },
      { id: 'Night crossing', kind: 'SVG', file: 'public/prints/night-crossing.svg' },
    ],
  })
  await editFolder('Coast')
  const dialog = frame.getByRole('dialog', { name: 'Edit folder' })
  // A filter must not make a populated folder deletable or change its total.
  await dialog.getByText('2 items', { exact: true }).waitFor()
  const trashIcon = await button('Delete folder', dialog).boundingBox()
  const nameInput = dialog.getByLabel('Folder name')
  const range = () => nameInput.evaluate((el) => [el.selectionStart, el.selectionEnd])
  assert.equal(await nameInput.evaluate((el) => document.activeElement === el), false)
  if (process.env.WEBKIT) await nameInput.tap()
  else await page.keyboard.press('Tab')
  assert.deepEqual(await range(), [0, 5])
  const field = await nameInput.boundingBox()
  const position = { x: field.width - 12, y: field.height / 2 }
  if (process.env.WEBKIT) await nameInput.tap({ position })
  else await nameInput.click({ position })
  assert.deepEqual(await range(), [5, 5])
  await page.keyboard.type('line')
  assert.equal(await nameInput.inputValue(), 'Coastline')
  assert.ok(Math.abs(trashIcon.x - field.x) < 2)
  assert.ok(await button('Delete folder', dialog).isDisabled())
  await dialog.getByLabel('Folder name').fill(' Coast ')
  assert.ok(await button('Save', dialog).isDisabled())
  await dialog.getByLabel('Folder name').fill(' Islands ')
  await button('Save', dialog).click()
  await options('Islands').and(frame.locator(':focus')).waitFor()
  await search.fill('')
  await button(/^Islands, 2/).waitFor()
  await button('Undo rename').click()
  await button(/^Coast, 2/).waitFor()
  await editFolder('Coast')
  await nameInput.click()
  assert.deepEqual(await range(), [0, 5])
  await page.keyboard.type('Islands')
  await button('Save', dialog).click()
  await button('Info for North Head').click()
  const longName = 'North Head in the late afternoon with a very long file name.jpg'
  await title.fill(longName)
  await next.click()
  assert.ok(await next.isDisabled())
  await prior.click()
  assert.equal(await title.inputValue(), longName)
  await back.click()
  const longTile = frame.getByRole('button', { name: new RegExp('^' + longName) })
  assert.equal(await longTile.getAttribute('title'), longName)
  assert.ok(
    await longTile.evaluate((tile, name) => {
      const label = Array.from(tile.querySelectorAll('span')).find(
        (el) => el.textContent === name && !el.firstElementChild,
      )
      return (
        label &&
        label.scrollWidth > label.clientWidth &&
        getComputedStyle(label).textOverflow === 'ellipsis' &&
        label.offsetHeight <= Math.ceil(parseFloat(getComputedStyle(label).lineHeight))
      )
    }, longName),
  )
  await button('Info for ' + longName).click()
  await title.fill('North beacon')
  await back.click()
  const review = button('View changes', frame.locator('footer'))
  await review.click()
  const changes = frame.getByRole('dialog', { name: 'Unsaved changes' })
  await changes.locator('ins').filter({ hasText: 'North beacon' }).waitFor()
  await page.keyboard.press('Control+s')
  await page.keyboard.press('Escape')
  await changes.waitFor({ state: 'hidden' })
  await review.and(frame.locator(':focus')).waitFor()
  await button(/^Islands, 2/).waitFor()
  assert.equal(await read(metadata), initial)
  await page.reload()
  const renamed = button(/^North beacon.*Unused/)
  await renamed.waitFor()
  await save()
  const stored = JSON.parse(await read(metadata))
  const id = stored.mediaFolders.filed['North Head']
  assert.ok(id)
  assert.equal(id, snapshot.folder.id)
  assert.deepEqual(stored, {
    ...JSON.parse(initial),
    'north-headTitle': 'North beacon',
    mediaFolders: { folders: { [id]: 'Islands' }, filed: { 'North Head': id, 'Night crossing': id } },
  })
  await renamed.click()
  await night.press('Space')
  await button('Delete', dock).click()
  await confirmTrash.getByText('North beacon', { exact: true }).waitFor()
  await confirmTrash.getByText('1 item is in use and won’t be moved').waitFor()
  await button('Move to Trash', confirmTrash).click()
  await night.waitFor()
  const trash = button('Trash (1)', frame.locator('footer'))
  await trash.waitFor()
  await review.click()
  await changes.locator('ins').filter({ hasText: 'Trash' }).waitFor()
  assert.doesNotMatch(await changes.innerText(), /Islands|Night crossing/)
  await button('Show source', changes).click()
  await changes.locator('.draft-diff').filter({ hasText: 'Islands' }).waitFor()
  await page.keyboard.press('Escape')
  await changes.waitFor({ state: 'hidden' })
  assert.equal(await frame.locator('.folder-toolbar').getByRole('button', { name: /Trash/ }).count(), 0)
  assert.deepEqual(JSON.parse(await read(metadata)), stored)
  await save()
  assert.deepEqual(JSON.parse(await read(metadata)).mediaFolders.trash, { 'North Head': 'north-head' })
  const list = await page.request.post('/__auxiliary/page', {
    headers: { origin: new URL(page.url()).origin, 'x-auxiliary': 'editor' },
    data: { action: 'list' },
  })
  const { assets, sources } = JSON.parse(catalog)
  assert.equal((await list.json()).find((row) => row.route === '@images').count, assets.length + sources.length - 1)
  await page.reload()
  await trash.waitFor()
  assert.equal(await renamed.count(), 0)
  await button(/^Islands, 1/).click()
  assert.deepEqual(await copyFolder('Islands'), {
    ...snapshot,
    folder: { id, name: 'Islands' },
    unsavedLibraryChanges: false,
    items: [snapshot.items[1]],
  })
  // Only the item in Trash remains assigned. It must still be possible to restore it here.
  await night.click()
  await button('Remove from folder').click()
  await frame.getByText('Folder contains items in Trash').waitFor()
  await options('Islands').click()
  await menuItem('Edit folder').waitFor()
  assert.equal(await menuItem('Delete folder').count(), 0)
  await page.keyboard.press('Escape')
  await button('Undo move').click()
  await night.waitFor()
  await frame.getByTitle('Back to page').click()
  await button('Replace').click()
  await button(/^Night crossing/).waitFor()
  assert.equal(await button(/^North beacon/).count(), 0)
  await page.goto('/journal/last-boat/?aux_editor=full&aux_record=images')
  await trash.click()
  await page.keyboard.press('Escape')
  await trash.and(frame.locator(':focus')).waitFor()
  await trash.click()
  await button('Restore North beacon').click()
  await trash.waitFor({ state: 'hidden' })
  await button(/^Islands, 2/).waitFor()
  await save()
  assert.deepEqual(JSON.parse(await read(metadata)), stored)
  await button('Info for North beacon').click()
  await title.fill('')
  const folder = frame.getByRole('combobox', { name: 'Folder' })
  await folder.selectOption({ label: 'No folder' })
  await back.click()
  await button('Info for Night crossing').click()
  await folder.selectOption({ label: 'No folder' })
  await back.click()
  await button(/^Islands, 0/).waitFor()
  await save()
  await page.reload()
  await button(/^Islands, 0/).waitFor()
  await button('New folder').click()
  const initialSize = await create.boundingBox()
  await frame.getByLabel('Folder name').fill('islands')
  assert.ok(await button('Create folder').isDisabled())
  const name = frame.getByLabel('Folder name')
  const duplicate = 'A folder with this name already exists'
  assert.equal(await name.getAttribute('aria-invalid'), 'true')
  await frame.getByText(duplicate).waitFor()
  // Validation should grow the dialog without clipping the actions.
  await create.evaluate(async (node) => {
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    await Promise.all(node.getAnimations().map((animation) => animation.finished))
  })
  const expanded = await create.boundingBox()
  assert.ok(expanded.height > initialSize.height)
  assert.ok(expanded.height < initialSize.height + 100)
  await frame.getByLabel('Folder name').fill('Empty')
  assert.equal(await name.getAttribute('aria-invalid'), null)
  await button('Create folder').click()
  await button(/^Empty, 0/).waitFor()
  const row = await button(/^Empty, 0/).boundingBox()
  assert.ok(row.width < 160)
  await button(/^Empty, 0/).click()
  assert.equal((await button(/^Empty, 0/).boundingBox()).y, row.y)
  await editFolder('Empty')
  assert.ok(await button('Delete folder', dialog).isEnabled())
  await dialog.getByLabel('Folder name').fill(' Islands ')
  await dialog.getByText(duplicate).waitFor()
  assert.ok(await button('Save', dialog).isDisabled())
  await button('Cancel', dialog).click()
  await button(/^Empty, 0/).click()
  await button(/^Tide table/).click()
  await button(/^Rising sun/).press('Space')
  await button('New folder').click()
  await newName.fill('Spare')
  await button('Create folder').click()
  await button(/^Spare, 0/).waitFor()
  await frame.getByText('2 selected').waitFor()
  await button('Move to new folder').click()
  await frame.getByRole('dialog', { name: 'Move 2 items to a new folder' }).waitFor()
  await name.fill('ISLANDS')
  await frame.getByText(duplicate).waitFor()
  assert.ok(await button('Create and move').isDisabled())
  await name.press('Enter')
  await button('Cancel', create).click()
  await button(/^Islands, 0/).click()
  const moveHere = button('Move 2 items to Islands')
  if (process.env.WEBKIT) await moveHere.tap()
  else await moveHere.press('Enter')
  await button(/^Islands, 2/).waitFor()
  await save()
  await page.reload()
  await button(/^Empty, 0/).waitFor()
  assert.deepEqual(JSON.parse(await read(metadata)).mediaFolders.filed, { tide: id, sunrise: id })
  // A concurrent move of the same item must not be overwritten on reload.
  const current = await read(metadata)
  const external = JSON.parse(current)
  const other = Object.keys(external.mediaFolders.folders).find((key) => key !== id)
  assert.ok(other)
  async function unfile(label) {
    await button('Info for ' + label).click()
    await folder.selectOption({ label: 'No folder' })
    await back.click()
  }
  await unfile('Tide table')
  await button(/^Islands, 1/).waitFor()
  external.mediaFolders.filed.tide = other
  // A file editor may pretty-print the folder map. Reopen it and detect the conflict.
  await writeFile(file(metadata), JSON.stringify(external, null, 2))
  await page.reload()
  await button('Keep my edit').waitFor()
  assert.ok(await button('Keep my edit').isDisabled())
  await frame.getByText('Changed on disk').waitFor()
  assert.deepEqual(JSON.parse(await read(metadata)), external)
  // Restore the original snapshot and the retained move is once again saveable.
  await writeFile(file(metadata), current)
  await page.reload()
  await button(/^Islands, 1/).waitFor()
  assert.ok(await button('Save').isEnabled())
  await button('Discard').click()
  await button('Discard changes').click()
  const remove = async (name) => {
    await frame.locator('.folder-shelf').getByTitle(name, { exact: true }).click()
    await options(name).click()
    await menuItem('Delete folder').click()
    assert.equal(await dialog.count(), 0)
  }
  await unfile('Tide table')
  await unfile('Rising sun')
  await button(/^Islands, 0/).waitFor()
  await remove('Islands')
  await button('Undo delete').click()
  await button(/^Islands, 0/).waitFor()
  await remove('Islands')
  await remove('Empty')
  await remove('Spare')
  await save()
  assert.equal(await read(metadata), initial)
  assert.equal(await read('auxiliary.images.json'), catalog)
  assert.equal(await read('content/stories/last-boat.md'), story)
  // Closing a phone keyboard resizes the tray while the strip is still moving.
  await page.setViewportSize({ width: 360, height: 640 })
  const strip = frame.getByRole('group', { name: 'Folders', exact: true })
  for (const label of ['First long folder name', 'Second long folder name']) {
    await button('New folder').click()
    await newName.fill(label)
    await newName.press('Enter')
  }
  const first = strip.getByTitle('First long folder name', { exact: true })
  await first.click()
  // The folder actions sit inside the selected chip. Keep the next folder separate.
  const gap = await strip.evaluate((view) => {
    const [first, second] = view.querySelectorAll('button[data-drop]')
    return second.getBoundingClientRect().left - first.getBoundingClientRect().right
  })
  assert.ok(Math.abs(gap - 8) < 1, `Expected 8px between folders, got ${gap}px`)
  async function checkEnd(label, height) {
    await strip.getByTitle(label, { exact: true }).waitFor()
    await page.setViewportSize({ width: 360, height })
    await page.waitForFunction(() => {
      const track = document
        .querySelector('iframe')
        .contentDocument.querySelector('.folder-shelf .chip-track')
      const end = track.scrollWidth - track.clientWidth
      return end > 0 && Math.abs(end - track.scrollLeft) < 2
    })
  }
  await button('New folder').click()
  await newName.fill('Added while filtering')
  await button('Create folder').click()
  await checkEnd('Added while filtering', 820)
  assert.equal(await first.getAttribute('aria-pressed'), 'true')
  await first.click()
  await north.click()
  await button('Move to new folder').click()
  await newName.fill('Added with selection')
  await button('Create and move').click()
  await checkEnd('Added with selection', 960)
  await button('Added with selection, 1 item').waitFor()
  assert.equal(await read(metadata), initial)
  await server.close()
  // First deletion and insertion share the same offset in compact JSON.
  await writeFile(file('check-folders.mjs'), "export { openFile } from 'vite-plugin-auxiliary/files'")
  const { openFile } = await import(pathToFileURL(file('check-folders.mjs')))
  const store = openFile(root, {
    file: metadata,
    fields: ['north-headTitle', 'mediaFolders'],
  })
  const compact = JSON.stringify({
    mediaFolders: stored.mediaFolders,
    ...JSON.parse(initial),
  })
  await writeFile(file(metadata), compact)
  await store.save({ 'north-headTitle': 'Headland', mediaFolders: '' }, await store.read())
  assert.deepEqual(JSON.parse(await read(metadata)), {
    'north-headTitle': 'Headland',
    ...JSON.parse(initial),
  })
  await store.save({ 'north-headTitle': '' }, await store.read())
  assert.equal(await read(metadata), JSON.stringify(JSON.parse(initial)))
  const cli = (...args) => JSON.parse(npm('exec', '--', 'aux', ...args, '--actor', 'agent', '--json'))
  const set = ['set', metadata, 'mediaFolders', JSON.stringify(stored.mediaFolders)]
  const plan = cli(...set, '--dry-run')
  assert.ok(plan.changed)
  const pins = ['--if-match', plan.revision, '--if-next', plan.nextRevision]
  if (plan.referenceRevision) pins.push('--if-refs', plan.referenceRevision)
  cli(...set, ...pins)
  assert.deepEqual(JSON.parse(await read(metadata)).mediaFolders, stored.mediaFolders)
  const before = await read(metadata)
  await assert.rejects(
    store.preview({ mediaFolders: '{"folders":{},"filed":{"North Head":"lost"}}' }),
    /Unknown folder/,
  )
  assert.equal(await read(metadata), before)
  await writeFile(file(metadata), JSON.stringify({ ...JSON.parse(initial), 'north-headFolder': 'Legacy' }))
  await assert.rejects(store.read(), /existing Folder labels/)
})
