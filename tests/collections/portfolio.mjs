// A second host. Combine stable links, renderer ownership and browser recovery
// in the same installed consumer, without importing a portfolio or the example.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cp, mkdir, readFile, readdir, rename, writeFile } from 'node:fs/promises'
import { test } from 'node:test'
import { chromium, webkit } from 'playwright'
import { install } from '../site.mjs'

const config = `import { auxiliary } from 'vite-plugin-auxiliary'
import refs from './auxiliary.refs.json' with {type:'json'}
const {directory,extension,published}=refs.targets.stories
export default {plugins:[auxiliary({
  admin: "/desk",
  pages:{'/':{file:'content/home.json',fields:['lead','cards'],editor:{fields:['lead']}}},
  collections:{stories:{
    draft:({data})=>data.publication==='draft',
    directory,extension,routeFields:['slug',published.field],
    route:({data})=>data[published.field]===published.equals?'/work/'+data.slug:null,
    fields:['title','items'],editor:{fields:['title','items']}
  }}
})]}`

const main = `import pages from 'virtual:aux/pages'
import links from 'virtual:aux/links'
import views from './counter.js'
const home=pages['/']
const story=links.stories.get(home.lead)
const listing=location.pathname==='/'
const output=document.querySelector('main')
const link=document.createElement('a')
link.href=story
link.textContent=pages[story].title
output.append(link)
for (const {key,ref,caption} of listing?home.cards:pages[story].items) {
  const label=views.get(ref)?.get(key)
  if (!label) {
    output.append('View unavailable', caption)
    continue
  }
  const button=document.createElement('button')
  let n=0
  button.textContent=label
  button.onclick=()=>button.textContent=label+' '+(++n)
  output.append(button,caption)
}`

test('one live component across a listing and a moving story with an unsaved caption', async (t) => {
  delete process.env.AUXILIARY_DEV
  const { root, file, createServer, npm, flags } = await install(t)
  const write = (name, value) =>
    writeFile(file(name), typeof value === 'string' ? value : JSON.stringify(value))
  const read = (name) => readFile(file(name), 'utf8')
  const run = (cmd, ...args) =>
    spawnSync(file('node_modules/.bin/' + cmd), args, { cwd: root, encoding: 'utf8' })
  const query = (args, status = 0) => {
    const call = run('aux', '--json', '--actor', 'agent', ...args)
    assert.equal(call.status, status, call.stderr)
    return JSON.parse(status === 2 ? call.stderr : call.stdout)
  }
  const home = 'content/home.json'
  const story = 'work/first.json'
  const moved = 'work/later.json'
  const hidden = 'work/hidden.json'
  const media = 'auxiliary.images.json'
  // The host chooses views by placement key. The same component runs twice on
  // its own story. A similarly named hidden story has no such relationship.
  const view = `export default new Map([['pulse', new Map([
    ['tile','Miniature'],['am','Instrument'],['pm','Timeline']
  ])]])`
  const missingView = view.replace(",['pm','Timeline']", '')
  const row = (key, caption) => ({ key, ref: 'pulse', caption })
  const items = [row('am', 'Morning'), row('pm', 'Evening')]
  const original =
    '{"id":"essay","title":"Time","credit":"Original","slug":"one","publication":"published","private":9007199254740993123,"items":' +
    JSON.stringify(items) +
    '}\n'
  const landing = JSON.stringify({ lead: 'essay', cards: [row('tile', 'Today')] })
  await mkdir(file('work'))
  await mkdir(file('public'))
  await write('index.html', '<main></main><script type="module" src="/main.js"></script>')
  await write('vite.config.ts', config)
  await write('main.js', main)
  await write('counter.js', missingView)
  await write('README.md', `# Time

The home page links to a story by ID. Published stories have addresses under /work/.
Each Counter is the same live component. The listing has a Miniature, the morning
has an Instrument and the evening has a Timeline. The site picks a view from
the placement key in main.js. The renderer registry lives in counter.js.

Use aux refs stories essay for the home link and aux media inspect pulse for
saved placements. Include --actor agent in automated calls.
Run node views.mjs ./counter.js from this directory to check the bindings.
That check only knows the owners declared for this site and reads saved files.
A working view responds to a click. A label alone is insufficient.
`)
  // Run a site check as its own process. Reuse the visitor registry and the
  // installed readers without giving the generic CLI a module to execute.
  await write('views.mjs', `import { referenceImpact } from 'vite-plugin-auxiliary/files'
import { openCatalog } from 'vite-plugin-auxiliary/media'
const root = process.cwd()
const registry = (await import(process.argv[2])).default
const owner = await referenceImpact(root, 'stories', 'essay')
const component = await openCatalog(root).inspect('pulse')
const complete = component.complete && owner.targets.length === 1
const uses = component.uses.map(({ file, placement }) => ({
  file, placement,
  relation: file === 'content/home.json' ? 'incoming' :
    file === owner.targets[0]?.file && owner.targets.length === 1 ? 'self' : 'unknown',
  available: registry.get(component.id)?.has(placement) ?? false,
}))
const ok = complete && component.item && uses.every(u => u.available && u.relation !== 'unknown')
console.log(JSON.stringify({ complete, uses, unreadable: component.unreadable }))
if (!ok) process.exitCode = 1`)
  function views(module, status = 0) {
    const result = spawnSync(process.execPath, ['views.mjs', './' + module], { cwd: root, encoding: 'utf8' })
    assert.ifError(result.error)
    assert.equal(result.status, status, result.stderr)
    return JSON.parse(result.stdout)
  }
  await write(home, landing)
  await write(story, original)
  await write(hidden, {
    id: 'pulse',
    title: 'Hidden instrument',
    publication: 'draft',
    slug: 'unlisted',
    items: [],
  })
  const rules = {
    targets: {
      stories: {
        directory: 'work',
        extension: '.json',
        published: { field: 'publication', equals: 'published' },
      },
    },
    uses: [{ kind: 'stories', file: home, field: 'lead' }],
  }
  await write('auxiliary.refs.json', rules)
  await write(
    'public/still.svg',
    '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><circle r="9" cx="20" cy="20"/></svg>',
  )
  const catalog = {
    assets: [],
    placements: {},
    collections: { [home]: 'cards', [hidden]: 'items', [story]: 'items' },
    sources: [],
  }
  await write(media, catalog)
  const register = ['media', 'register', 'live', 'pulse', 'Counter', '--thumbnail', '/still.svg']
  const plan = query([...register, '--dry-run'])
  query([...register, '--if-match', plan.revision, '--if-next', plan.nextRevision])
  const component = plan.component
  catalog.sources = [component]
  assert.equal(query(['refs', 'stories', 'pulse']).status, 'excluded')
  assert.equal(query(['refs', 'stories', 'essay']).uses[0].status, 'ok')
  const uses = ['media', 'inspect', 'pulse']
  assert.deepEqual(
    query(uses).uses.map((u) => u.placement),
    ['tile', 'am', 'pm'],
  )
  assert.equal(query(['doctor']).status, 'ok')
  const browser = await (process.env.WEBKIT ? webkit : chromium).launch()
  const page = await browser.newPage({ viewport: { width: 375, height: 800 } })
  page.setDefaultTimeout(5800)
  const errors = []
  page.on('pageerror', (err) => errors.push(err.message))
  let port, server
  t.after(async () => {
    await browser.close()
    if (server?.httpServer.listening) await server.close()
  })
  async function visit(slug, directory = root) {
    server = await createServer({
      root: directory,
      server: { host: '127.0.0.1', port: port ?? 0, strictPort: true, watch: null, hmr: false },
      logLevel: 'error',
    })
    await server.listen()
    port = server.httpServer.address().port
    const base = server.resolvedUrls.local[0]
    await page.goto(base)
    assert.equal(await page.locator('main a').getAttribute('href'), '/work/' + slug)
    await page.getByRole('button', { name: 'Miniature' }).click()
    await page.getByText('Miniature 1', { exact: true }).waitFor()
    // This host has no router. The collection ID is stable as its public URL changes.
    const editor = page.frameLocator('iframe')
    await editor.getByRole('button', { name: 'Find content' }).click()
    const finder = editor.getByRole('combobox', { name: 'Find content' })
    await finder.fill('/work/' + slug)
    await editor.getByRole('option', { name: /\/work\// }).click()
    await page.waitForURL(base + 'work/' + slug + '?aux_editor=panel')
  }
  async function stop() {
    await page.goto('about:blank')
    await server.close()
  }
  const broken = views('counter.js', 1)
  assert.deepEqual(broken.uses.map((u) => u.relation), ['incoming', 'self', 'self'])
  assert.deepEqual(broken.uses.filter((u) => !u.available).map((u) => u.placement), ['pm'])
  await visit('one')
  await page.locator('main').filter({ hasText: 'View unavailable' }).waitFor()
  await page.getByRole('button', { name: 'Instrument' }).click()
  await page.getByText('Instrument 1', { exact: true }).waitFor()
  assert.equal(await page.getByRole('button', { name: 'Timeline' }).count(), 0)
  const frame = page.frameLocator('iframe')
  const button = (name) => frame.getByRole('button', { name, exact: true })
  const edit = button('Edit Counter').last()
  await edit.waitFor()
  assert.equal(await button('Edit Counter').count(), 2)
  assert.equal(await button('Crop Counter').count(), 0)
  assert.ok((await frame.locator('img[src*="still.svg"]').count()) >= 2)
  await edit.click()
  const caption = frame.getByLabel('Caption', { exact: true })
  await caption.fill('Evening bell')
  await caption.evaluate((input) => input.setSelectionRange(2, 5))
  const origin = page.url()
  await frame.getByRole('dialog').getByRole('link', { name: 'Open this placement in Auxiliary' }).click()
  await page.waitForURL(/\/desk\/?\?/)
  await caption.waitFor()
  assert.equal(await caption.inputValue(), 'Evening bell')
  assert.equal(new URL(page.url()).searchParams.get('aux_use'), 'pm')
  assert.ok(!page.url().includes('Evening'))
  await button('Stories').click()
  await frame.getByText('Draft', { exact: true }).first().waitFor()
  await button('Hidden instrument Draft').click()
  const headline = frame.getByRole('textbox', { name: 'Title', exact: true })
  await headline.fill('Still composing')
  const share = page.url()
  await page.reload()
  await button('Discard').waitFor()
  assert.equal(await headline.inputValue(), 'Still composing')
  const independent = await browser.newPage()
  await independent.goto(share)
  const savedTitle = independent.frameLocator('iframe').getByRole('textbox', { name: 'Title', exact: true })
  await savedTitle.waitFor()
  assert.equal(await savedTitle.inputValue(), 'Hidden instrument')
  await independent.goto(share.replace('aux_id=pulse', 'aux_id=missing'))
  await independent.frameLocator('iframe').getByRole('alert').first().waitFor()
  assert.equal(await savedTitle.count(), 0)
  await independent.close()
  const unpublished = await read(hidden)
  await button('Save').click()
  await button('Saved').waitFor()
  assert.equal(await read(hidden), unpublished.replace('Hidden instrument', 'Still composing'))
  await frame.locator('header .admin-draft').waitFor()
  assert.equal(await frame.locator('.fields .change-dot').count(), 0)
  await button('Return to page').click()
  await page.waitForURL(origin)
  await frame.locator('dialog input:focus').waitFor()
  assert.equal(await caption.inputValue(), 'Evening bell')
  assert.deepEqual(await caption.evaluate((input) => [input.selectionStart, input.selectionEnd]), [2, 5])
  assert.equal(await read(story), original)
  await button('Apply').click()
  await button('Discard').waitFor()
  await stop()
  assert.equal(await read(story), original)
  // Two sites can reuse the same Vite port, paths, stable IDs and original bytes.
  // Local storage is shared by origin. Auxiliary must not offer the other draft.
  const second = await install(t)
  for (const path of ['main.js', 'index.html', 'counter.js', 'vite.config.ts', media, 'auxiliary.refs.json',
    'work', 'content', 'public'])
    await cp(file(path), second.file(path), { recursive: true })
  await visit('one', second.root)
  await edit.waitFor()
  assert.ok(await button('Save').isDisabled())
  await edit.click()
  assert.equal(await frame.getByLabel('Caption', { exact: true }).inputValue(), 'Evening')
  await button('Cancel').click()
  await stop()
  assert.equal(await readFile(second.file(story), 'utf8'), original)
  await write('counter.js', view)
  const repaired = views('counter.js')
  assert.ok(repaired.uses.every((u) => u.available))

  // An agent on a clean install can only see saved placements. A different
  // field changes while this browser holds the caption under the story ID.
  npm('ci', '--offline', ...flags)
  const title = ['set', story, 'title', 'New time']
  const apply = (change, status = 0) => query([
    ...title,
    '--if-match', change.revision,
    '--if-next', change.nextRevision,
    '--if-refs', change.referenceRevision,
  ], status)
  const preview = query([...title, '--dry-run'])
  const credited = original.replace('"Original"', '"Revised"')
  await write(story, credited)
  assert.equal(apply(preview, 2).code, 'conflict')
  assert.equal(await read(story), credited)
  apply(query([...title, '--dry-run']))
  const edited = credited.replace('"Time"', '"New time"')
  assert.equal(await read(story), edited)
  await rename(file(story), file(moved))
  const current = edited.replace('"one"', '"two"')
  await write(moved, current)
  await rename(file('counter.js'), file('instrument.js'))
  assert.equal(query(['doctor'], 1).checks.media.status, 'failed')
  const staleField = run('aux', 'inspect', moved, 'items', '--json')
  assert.equal(staleField.status, 1)
  assert.match(JSON.parse(staleField.stderr).message, /auxiliary.images.json/)
  const incomplete = views('instrument.js', 1)
  assert.equal(incomplete.complete, false)
  assert.deepEqual(incomplete.unreadable, [story])
  assert.deepEqual(incomplete.uses, [repaired.uses[0]])
  const partial = query(uses, 1)
  assert.deepEqual(partial.unreadable, [story])
  assert.deepEqual(
    partial.uses.map((u) => u.placement),
    ['tile'],
  )
  assert.equal(query(['refs', 'stories', 'essay']).targets[0].file, moved)
  catalog.collections = { [home]: 'cards', [hidden]: 'items', [moved]: 'items' }
  await write(media, catalog)
  assert.equal(query(['doctor']).status, 'ok')
  const recovered = views('instrument.js')
  assert.deepEqual(recovered.uses, repaired.uses.map(u => u.file === story ? { ...u, file: moved } : u))
  const missing = run('vite', 'build')
  assert.equal(missing.status, 1)
  assert.match(missing.stderr, /counter\.js/)
  await write('main.js', main.replace('counter.js', 'instrument.js'))
  await visit('two')
  await edit.waitFor()
  await frame.getByText('The file changed outside your edits').waitFor()
  await button('Keep my edit').click()
  await edit.click()
  assert.equal(await frame.getByLabel('Caption', { exact: true }).inputValue(), 'Evening bell')
  assert.ok(await button('Apply').isDisabled())
  await button('Cancel').click()
  await button('Save').click()
  await button('Saved').waitFor()
  await stop()
  const events = query(['log'])
  assert.doesNotMatch(JSON.stringify(events), /Evening bell|New time|Revised|9007199254740993123/)
  const saved = current.replace('Evening', 'Evening bell')
  assert.equal(await read(moved), saved)
  await write(media, { ...catalog, sources: [] })
  const lost = query(uses, 1)
  assert.equal(lost.status, 'missing')
  assert.deepEqual(
    lost.uses.map((u) => u.placement),
    ['tile', 'am', 'pm'],
  )
  assert.equal(query(['doctor'], 1).checks.media.status, 'failed')
  assert.equal(run('vite', 'build').status, 1)
  await write(media, catalog)
  assert.equal(await read(moved), saved)
  assert.equal(await read(home), landing)
  const build = run('vite', 'build')
  assert.equal(build.status, 0, build.stderr)
  for (const name of await readdir(file('dist'), { recursive: true })) {
    if (!/\.(js|html)$/.test(name)) continue
    assert.doesNotMatch(
      await read('dist/' + name),
      /Hidden instrument|unlisted|9007199254740993123|__auxiliary|Open in admin|Still composing|\/desk/,
    )
  }
  await page.route('https://sample.invalid/**', (route) => {
    const path = new URL(route.request().url()).pathname
    return route.fulfill({ path: file('dist' + (path.startsWith('/assets/') ? path : '/index.html')) })
  })
  await page.goto('https://sample.invalid/')
  await page.getByRole('button', { name: 'Miniature', exact: true }).click()
  await page.getByRole('button', { name: 'Miniature 1' }).waitFor()
  await page.goto('https://sample.invalid/work/two')
  const instruments = page.getByRole('button', { name: 'Instrument', exact: true })
  await instruments.first().click()
  await page.getByRole('button', { name: 'Instrument 1' }).waitFor()
  await page.getByRole('button', { name: 'Timeline', exact: true }).click()
  await page.getByRole('button', { name: 'Timeline 1', exact: true }).waitFor()
  assert.equal(await instruments.count(), 0)
  assert.match(await page.locator('main').innerText(), /Evening bell/)
  assert.deepEqual(errors, [])
})
