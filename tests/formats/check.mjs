import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { render } from './host.mjs'

const root = dirname(fileURLToPath(import.meta.url))
export const formats = ['markdown', 'ordered', 'portable', 'bard']
export const catalog = 'pictures.json'
export const article = (format) => (format === 'markdown' ? 'article.md' : 'article.json')
export const bells = (format) => (format === 'markdown' ? '"two bells"' : String.raw`\"two bells\"`)

export function read(format, folder) {
  assert.ok(formats.includes(format), 'Choose one of ' + formats.join(', '))
  const files = format === 'markdown' ? ['article.md', 'blocks.json'] : ['article.json']
  const load = (name) => readFileSync(join(folder ?? join(root, format), name), 'utf8')
  return {
    ...Object.fromEntries(files.map((file) => [file, load(file)])),
    [catalog]: readFileSync(join(folder ?? root, catalog), 'utf8'),
  }
}

export function checkOutput(files, { moved, renamed, edited }) {
  const sounding = '<details><summary>Depth</summary>11 m</details>'
  const picture = (alt) =>
    `<a href="/pictures/${renamed ? 'north-wall' : 'breakwater'}"><img loading="lazy" src="/images/pier.svg" alt="${alt}"/></a>`
  assert.deepEqual(render(files), {
    html:
      '<h1>The crossing</h1>' +
      `<p>We <strong>heard</strong> ${edited ? '&quot;two bells&quot;' : 'the bell'}.</p>` +
      (moved ? sounding : '') +
      picture('Sea face') +
      '<section class="columns"><p>Flood at dawn.</p><p>Ebb at noon.</p></section>' +
      (moved ? '' : sounding) +
      picture('Land face'),
    diagnostics: [{ id: 'chart', unknown: 'sonar' }],
  })
}

// Independent of markup. A rounded integer or a rewritten unknown option can render identically.
export function check(format, folder, state) {
  const done = state === 'edited'
  assert.ok(done || state === 'original', 'Expected edited or original')
  const files = read(format, folder)
  checkOutput(files, { moved: done, renamed: done, edited: done })
  const expected = read(format)
  if (done) {
    const name = article(format)
    const sep = format === 'markdown' ? '\n\n' : '\n'
    const rows = expected[name].split(sep)
    const first = rows.findIndex((line) => line.includes('sea'))
    // Sea, columns, chart, sounding → sounding, sea, columns, chart.
    rows.splice(first, 0, ...rows.splice(first + 3, 1))
    expected[name] = rows.join(sep).replace('the bell', bells(format))
    expected[catalog] = expected[catalog].replace('breakwater', 'north-wall')
  }
  assert.deepEqual(files, expected)
}

if (import.meta.main) {
  check(...process.argv.slice(2))
  console.log('Matched output, diagnostic and source bytes')
}
