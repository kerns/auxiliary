import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { install } from '../site.mjs'

const require = createRequire(new URL('../../packages/vite-plugin/package.json', import.meta.url))
const { micromark } = require('micromark')

test('the site resolves stable prose links after a move and keeps the words on withdrawal', async (t) => {
  const { file, root } = await install(t)
  const write = (name, value) => writeFile(file(name), value)
  const run = (bin, ...args) =>
    execFileSync(file('node_modules/.bin/' + bin), args, { cwd: root, encoding: 'utf8', stdio: 'pipe' })
  const cli = (...args) => JSON.parse(run('aux', '--json', '--actor', 'agent', ...args))
  await mkdir(file('stories'))
  await write('vite.config.ts', `import { auxiliary } from 'vite-plugin-auxiliary'
    import { basename } from 'node:path'
    export default { plugins: [auxiliary({
      inlineLinks: { stories: true },
      pages: { '/': { file: 'content/home.md', fields: {
        title: { type: 'text' }, body: { type: 'markdown' },
        site: { type: 'link', required: true }, related: { type: 'link', many: true }
      } } },
      collections: { stories: { directory: 'stories', extension: '.md', routeFields: ['published'],
        route: ({file, data}) => data.published ? '/work/' + basename(file, '.md') : null, fields: ['title'] } }
    })] }`)
  await write('site.js', `import links from 'virtual:aux/links'
    import pages from 'virtual:aux/pages'
    export default { routes: links.stories, article: pages['/'] }`)
  const story = (id, published) => '---\nid: ' + id + '\npublished: ' + published + '\ntitle: Secret\n---\n'
  await write('stories/pier.md', story('dock', true))
  await write('stories/hidden.md', story('secret', false))
  const home = 'content/home.md'
  const source = [
    'Visit [the **pier**](/_ref/stories/dock) and [the quay](/quay).',
    '[`Tide`](/_ref/stories/secret) and [*gone*](/_ref/stories/missing).',
    '[![Maps](/map.svg)](/_ref/stories/dock)',
    '`[example](/_ref/stories/example)` and \\[escaped](/_ref/stories/literal)',
    '```\n[syntax](/_ref/stories/ignored)\n```',
  ].join('\n\n')
  const original = '---\r\ntitle: Sea\r\nsite: /_ref/stories/dock#hours\r\nrelated: [{ href: /_ref/stories/secret, label: Other }, { href: /_ref/stories/dock }]\r\n---\r\n' + source.replaceAll('\n', '\r\n')
  await write(home, original)
  async function render(version) {
    run('vite', 'build', '--ssr', 'site.js', '--outDir', 'private-' + version)
    const { default: { routes, article } } = await import(pathToFileURL(file('private-' + version + '/site.js')))
    assert.equal(routes.has('secret'), false)
    const address = routes.get('dock')
    assert.equal(article.site, address ? address + '#hours' : '')
    assert.deepEqual(article.related, [{ label: 'Other', href: '' }, { href: address ?? '' }])
    assert.doesNotMatch(await readFile(file('private-' + version + '/site.js'), 'utf8'), /_ref\/stories\/(secret|dock)/)
    const html = micromark(article.body)
    assert.match(html, /<code>Tide<\/code> and <em>gone<\/em>/)
    assert.match(html, /<a href="\/quay">the quay<\/a>/)
    assert.match(html, /\[syntax\]\(\/_ref\/stories\/ignored\)/)
    assert.doesNotMatch(html, /\/_ref\/stories\/(dock|secret|missing)|Secret|href="\/_ref\//)
    return html
  }
  assert.match(await render(1), /href="\/work\/pier">the <strong>pier<\/strong>/)
  await rename(file('stories/pier.md'), file('stories/landing.md'))
  const moved = await render(2)
  assert.equal(moved.match(/href="\/work\/landing"/g).length, 2)
  assert.match(moved, /<a href="\/work\/landing"><img src="\/map.svg"/)
  const { revision } = cli('inspect', home, 'title')
  cli('set', home, 'title', 'Salt', '--if-match', revision)
  await write('stories/landing.md', story('dock', false))
  const withdrawn = await render(3)
  assert.doesNotMatch(withdrawn, /href="\/work\//)
  assert.match(withdrawn, /Visit the <strong>pier<\/strong>/)
  assert.equal(await readFile(file(home), 'utf8'), original.replace('title: Sea', 'title: "Salt"'))
  await write('site.js', 'export default "unused"')
  await write(home, original + '\r\n\r\n[bad](/_ref/stories/%ZZ)')
  assert.throws(() => run('vite', 'build', '--ssr', 'site.js'), /valid internal link/)
})
