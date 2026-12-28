import test from 'node:test'
import assert from 'node:assert/strict'
import { pageFields } from '../packages/vite-plugin/dist/fields.js'
import { isDescribed, lacking, problem } from '../packages/vite-plugin/dist/describe.js'
import { parseInline, plainText } from '../packages/vite-plugin/dist/text.js'

test('inline formatting is a text declaration, independent of wrapping and pickers', () => {
  const fields = { intro: { type: 'text', format: 'inline' }, note: { type: 'text', long: true } }
  const [intro, note] = pageFields({ fields }).fields
  assert.deepEqual(intro.described, { kind: 'text', format: 'inline' })
  assert.ok(isDescribed(intro.described))
  const required = { ...intro.described, required: true }
  assert.equal(problem(required, '&#x20;'), 'Required')
  assert.ok(lacking('intro', required, '&#x20;'))
  assert.equal(note.described.format, undefined)
  assert.ok(!isDescribed({ ...intro.described, from: 'entries' }))
  assert.throws(() => pageFields({ fields, editor: { fields: [{ key: 'intro', input: 'date' }] } }))
  assert.throws(() => pageFields({ fields: ['intro'], editor: { fields: [{ key: 'intro', format: 'inline' }] } }))
  for (const type of ['link', 'pick', 'list', 'switch'])
    assert.throws(() => pageFields({ fields: { intro: { type, format: 'inline' } } }))
})

test('inline readers agree on emphasis and visible words and never activate private or unsafe addresses', () => {
  assert.deepEqual(parseInline(''), [])
  assert.equal(plainText('A **very *small* boat** &amp; a [pier](/coast#pier)'), 'A very small boat & a pier')
  assert.equal(plainText('2 * 3 and snake_case and \\*stars\\*'), '2 * 3 and snake_case and *stars*')
  for (const url of ['https://example.com', '/about#map', '#end', 'mailto:a@b.co', 'tel:+15125551234']) {
    assert.deepEqual(parseInline('[*name*](' + url + ')'), [
      { type: 'link', url, children: [{ type: 'emphasis', children: [{ type: 'text', value: 'name' }] }] },
    ])
  }
  for (const url of ['/_ref/stories/private', '/_REF/a/b', '/a/../_ref/private', 'javascript:alert(1)', '//elsewhere.example']) {
    assert.deepEqual(parseInline('[name](' + url + ')'), [{ type: 'text', value: 'name' }])
  }
  for (const value of ['# Heading', 'A\n\nB', 'line\nbreak', '<img src=x>', 'name `code`', '- list', '  spaced']) {
    assert.deepEqual(parseInline(value), [{ type: 'text', value }])
    assert.equal(plainText(value), value)
  }
})

test('paragraphs need a long field and keep strict inline and literal fallbacks', () => {
  const format = 'paragraphs'
  const fields = { intro: { type: 'text', long: true, format } }
  const [intro] = pageFields({ fields }).fields
  assert.deepEqual(intro.described, { kind: 'text', long: true, format })
  assert.ok(isDescribed(intro.described))
  assert.ok(!isDescribed({ ...intro.described, from: 'entries' }))
  assert.ok(!isDescribed({ kind: 'text', format }))
  assert.throws(() => pageFields({ fields: { intro: { type: 'text', format } } }))
  assert.equal(plainText('_Here_\n\n[Read more](/about)', format), 'Here\n\nRead more')
  assert.equal(plainText('**First**\n\n[Next](javascript:alert)', format), 'First\n\nNext')
  assert.equal(problem({ ...intro.described, required: true }, '&#x20;\n\n&#x20;'), 'Required')
  for (const raw of ['_Here_\n\n# Heading', '**First**\n\nA\nB', 'a\r\n\r\n*b*', '_Here_\n\n<div>']) {
    assert.equal(plainText(raw, format), raw)
  }
})
