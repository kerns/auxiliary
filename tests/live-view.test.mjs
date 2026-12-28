import assert from 'node:assert/strict'
import test from 'node:test'
import { createLive } from '../packages/vite-plugin/dist/live-view.js'

test('only eligible public changes follow navigation, and file updates retire stale previews', t => {
  globalThis.window = new EventTarget()
  t.after(() => { delete globalThis.window })
  const pages = { '/': { title: 'Index' }, '/story': { title: 'Story', color: '', summary: 'First' } }
  const records = { footer: { credit: 'Editor' } }
  const live = createLive({ pages, records, links: {} }, true)
  const preview = detail => window.dispatchEvent(new CustomEvent('auxiliary:preview', { detail }))
  const values = { title: 'In progress', color: '#7ba5f9' }
  const edit = {
    page: '/story', values,
    retain: { original: { title: 'Story', color: '' }, values },
  }
  const article = live.view('/story')
  const leave = article.subscribe(() => {})
  preview(edit)
  leave()
  const index = live.view('/')
  const stop = index.subscribe(() => {})
  const card = () => index.read().pages['/story']
  assert.deepEqual(card(), { ...values, summary: 'First' })
  assert.equal(index.read().saved, pages)
  assert.equal(live.view().read().pages, pages)
  preview({ record: 'footer', values: { credit: 'New' },
    retain: { original: records.footer, values: { credit: 'New' } } })
  preview({ page: '/', values: pages['/'], savedOnly: true })
  assert.equal(card(), pages['/story'])
  assert.equal(index.read().records, records)
  preview({ page: '/', values: pages['/'], savedOnly: false })
  assert.equal(index.read().records.footer.credit, 'New')
  const updated = { ...pages, '/story': { ...pages['/story'], summary: 'Second' } }
  live.update({ pages: updated })
  assert.deepEqual(card(), { ...values, summary: 'Second' })
  live.update({ pages: { ...pages, '/story': { ...pages['/story'], title: 'Outside' } } })
  preview(edit) // A late reply cannot reinstate the draft over another writer.
  assert.equal(card().title, 'Outside')
  live.update({ pages })
  assert.equal(card().title, 'Story')
  preview({ ...edit, parentPage: '/' })
  preview({ page: '/story', parentPage: '/', values: {} }) // Collapse keeps the change.
  assert.equal(card().title, 'In progress')
  preview({ page: '/story', values: pages['/story'], retain: null })
  assert.equal(card().title, 'Story')
  preview(edit)
  live.update({ pages: { '/': pages['/'] } })
  assert.equal(card(), undefined)
  live.update({ pages })
  assert.equal(card().title, 'Story')
  stop()
})

test('Saved hides a local overlay during record editing and Admin can withdraw a draft without mounted readers', t => {
  globalThis.window = new EventTarget()
  t.after(() => { delete globalThis.window })
  const pages = { '/': {}, '/story': { title: 'Story', related: ['public'] } }
  const live = createLive({ pages, records: {}, links: {} }, true)
  const send = (name, detail) => window.dispatchEvent(new CustomEvent('auxiliary:' + name, { detail }))
  const story = live.view('/story')
  const leave = story.subscribe(() => {})
  const values = { title: 'Editing' }
  send('preview', { page: '/story', values })
  assert.equal(story.read().pages['/story'].title, 'Editing')
  send('preview', { record: 'site', values: {}, savedOnly: true })
  assert.equal(story.read().pages['/story'].title, 'Story')
  leave()
  const route = '/story'
  const retain = {
    original: { title: 'Story', related: ['public', 'private'] },
    values: { ...values, related: ['private'] }, picks: ['related'],
  }
  send('retain', { route, retain, savedOnly: false })
  const index = live.view('/')
  const stop = index.subscribe(() => {})
  assert.deepEqual(index.read().pages[route], { title: 'Editing', related: ['public'] })
  stop()
  send('retain', { route, retain: null })
  const done = index.subscribe(() => {})
  assert.equal(index.read().pages[route], pages[route])
  live.dispose()
  send('retain', { route, retain })
  assert.equal(index.read().pages[route], pages[route])
  done()
})
