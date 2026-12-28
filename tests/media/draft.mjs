// Test-only text wrapper. Native arrays cannot be saved as fields yet.
import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { chromium, webkit } from 'playwright'
import { install } from '../site.mjs'

export async function throughDraft(t, page, block, next, nextBlock = block) {
  delete process.env.AUXILIARY_DEV
  let server, browser
  t.after(async () => {
    await browser?.close()
    await server?.close()
  })
  const { root, file, createServer } = await install(t)
  const home = 'content/home.json'
  const read = () => readFile(file(home), 'utf8')
  const bytes = (media, nested = block) =>
    '{ "media":' +
    JSON.stringify(media) +
    ', "block":' +
    JSON.stringify(nested) +
    ', "unrelated":9007199254740993 }\r\n'
  await writeFile(file(home), bytes(page))
  await writeFile(file('files.mjs'), "export { openFile } from 'vite-plugin-auxiliary/files'")
  const { openFile } = await import(pathToFileURL(file('files.mjs')))
  const api = openFile(root, { file: home, fields: ['media', 'block'] })
  const { revision, data } = await api.read()
  assert.equal(data.media, page)
  const changes = nextBlock === block ? { media: next } : { media: next, block: nextBlock }
  const plan = await api.preview(changes, revision)
  const refused = () => api.save(changes, { revision, verify: async () => false })
  await assert.rejects(refused(), { name: 'Conflict' })
  assert.equal(await read(), bytes(page))
  await writeFile(
    file('vite.config.ts'),
    `import { auxiliary } from 'vite-plugin-auxiliary'
    export default { plugins: [auxiliary({
      file: '${home}', fields: ['media', 'block'],
      editor:{fields:[{key:'media',label:'Field'}, {key:'block',label:'Block'}]}
    })] }`,
  )
  await writeFile(
    file('main.js'),
    "import page from 'virtual:aux/page'; document.querySelector('h1').textContent = JSON.parse(page.media).map(p=>p.key).join(' '); if (import.meta.hot) import.meta.hot.accept('virtual:aux/page', () => {})",
  )
  server = await createServer({ root, server: { port: 0 }, logLevel: 'error' })
  await server.listen()
  browser = await (process.env.WEBKIT ? webkit : chromium).launch()
  const view = await browser.newPage({ baseURL: server.resolvedUrls.local[0] })
  view.setDefaultTimeout(5000)
  const frame = view.frameLocator('iframe')
  const field = frame.getByRole('textbox', { name: 'Field', exact: true })
  const sibling = frame.getByRole('textbox', { name: 'Block', exact: true })
  await view.goto('/?aux_editor=full')
  await field.fill(next)
  if (nextBlock !== block) await sibling.fill(nextBlock)
  await view.reload()
  await field.waitFor()
  assert.equal(await field.inputValue(), next)
  assert.equal(await sibling.inputValue(), nextBlock)
  assert.equal(await read(), bytes(page))
  await frame.getByRole('button', { name: 'Discard' }).click()
  await frame.getByRole('button', { name: 'Discard changes' }).click()
  assert.equal(await field.inputValue(), page)
  assert.equal(await sibling.inputValue(), block)
  await field.fill(next)
  if (nextBlock !== block) await sibling.fill(nextBlock)
  const saved = view.waitForResponse(
    (response) =>
      response.url().endsWith('/__auxiliary/page') && response.request().postDataJSON().action === 'save',
  )
  await frame.getByRole('button', { name: 'Save', exact: true }).click()
  assert.equal((await saved).status(), 200)
  assert.equal(await read(), bytes(next, nextBlock))
  assert.equal((await api.read()).revision, plan.nextRevision)
  await assert.rejects(api.save({ media: page }, { revision }), { name: 'Conflict' })
  await view.reload()
  await field.waitFor()
  assert.equal(await field.inputValue(), next)
  assert.equal(await sibling.inputValue(), nextBlock)
  const roundTrip = (await api.read()).data.media
  assert.equal(roundTrip, next)
  await view.close()
  await api.save({ media: page, block }, { revision: plan.nextRevision, verify: async () => true })
  assert.equal(await read(), bytes(page))
  return roundTrip
}
