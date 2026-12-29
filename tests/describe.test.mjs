import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import { Refused } from '../packages/vite-plugin/dist/describe.js'
import { colorHex } from '../packages/vite-plugin/dist/theme.js'
import { checkBodyLayout, pageFields } from '../packages/vite-plugin/dist/fields.js'
import { openFile } from '../packages/vite-plugin/dist/files.js'
import { flushLog } from '../packages/vite-plugin/dist/log.js'
import { pageStore } from '../packages/vite-plugin/dist/page.js'
import { isRecordState } from '../packages/vite-plugin/dist/protocol.js'

const fields = {
  title: { type: 'text', required: true },
  intro: { type: 'text', long: true },
  quote: { type: 'text', long: true },
  quoteBy: { type: 'text', label: 'Quote from' },
  links: { type: 'list', of: { label: { type: 'text' }, href: { type: 'text', required: true } } },
  tags: { type: 'list' },
  pinned: { type: 'switch' },
  size: { type: 'choice', options: ['small', 'large'] },
}
// The parser the package itself uses, asked to read as a site's older reader would.
const YAML = createRequire(import.meta.url)('../packages/vite-plugin/node_modules/yaml')
const list = (rows) => JSON.stringify(rows)

async function site(t) {
  const root = await mkdtemp(join(tmpdir(), 'aux-describe-'))
  t.after(async () => {
    await flushLog()
    await rm(root, { recursive: true, force: true })
  })
  return {
    root,
    async post(name, text, described = fields) {
      await writeFile(join(root, name), text)
      const file = openFile(root, { file: name, fields: described })
      return {
        ...file,
        text: () => readFile(join(root, name), 'utf8'),
        async change(changes) {
          const { revision } = await file.read()
          return file.save(changes, { revision })
        },
      }
    },
  }
}

test('a described post takes keys a file leaves out, several lines and lists, and changes only their lines', async (t) => {
  const { post } = await site(t)
  const before =
    '---\n# keep me\nid: abc\npublication: published\ntitle: A post\nintro: One line, and plain.\n' +
    'links:\n  - label: "Quoted"\n    href: /a\n  - label: Plain\n    href: https://b.example/\nsecret: 9007199254740993\n---\nBody\n---\nstays\n'
  const file = await post('post.mdx', before)
  const { data, locked } = await file.read()
  assert.deepEqual(locked, {})
  assert.deepEqual(
    [data.quote, data.quoteBy, data.tags, data.pinned, data.size],
    ['', '', '[]', false, ''],
  )
  assert.equal(data.links, list([{ label: 'Quoted', href: '/a' }, { label: 'Plain', href: 'https://b.example/' }]))

  // Two absent neighbors arrive in the order described, after the nearest described key the file has.
  await file.change({ quoteBy: 'Someone', quote: 'First\nSecond', pinned: true })
  assert.equal(
    await file.text(),
    before
      .replace('links:', 'quote: |-\n  First\n  Second\nquoteBy: Someone\nlinks:')
      .replace('secret:', 'pinned: true\nsecret:'),
  )
  // Clearing them puts back every byte, so a field that comes and goes leaves no trace.
  await file.change({ quoteBy: '', quote: '', pinned: false })
  assert.equal(await file.text(), before)

  // A reorder and an addition keep the untouched rows as they were written, quotes included.
  await file.change({
    links: list([
      { label: 'Plain', href: 'https://b.example/' },
      { label: 'New: one', href: '/n' },
      { label: 'Quoted', href: '/a' },
    ]),
  })
  assert.equal(
    await file.text(),
    before.replace(
      /links:\n[^]*?(?=secret)/,
      'links:\n  - label: Plain\n    href: https://b.example/\n  - label: "New: one"\n    href: /n\n  - label: "Quoted"\n    href: /a\n',
    ),
  )
  await file.change({ links: '[]', tags: list(['one', '- two']) })
  assert.equal(
    await file.text(),
    before.replace(/links:\n[^]*?(?=secret)/, 'tags:\n  - one\n  - "- two"\n'),
  )

  // Several lines replace one, and one replaces several, in the pair's own lines.
  await file.change({ intro: 'First\n\nThird', tags: '[]' })
  assert.match(await file.text(), /\nintro: \|-\n  First\n\n  Third\ntitle|\ntitle: A post\nintro: \|-\n  First\n\n  Third\nsecret/)
  await file.change({ intro: 'Back to one' })
  assert.match(await file.text(), /\nintro: Back to one\nsecret: 9007199254740993\n---\nBody\n---\nstays\n$/)
})

test('a CRLF file with a BOM stays that way', async (t) => {
  const { post } = await site(t)
  const before = '﻿---\r\ntitle: T\r\nlinks:\r\n  - label: A\r\n    href: /a\r\n---\r\nBody\r\n'
  const file = await post('crlf.md', before)
  await file.change({ intro: 'x\ny', links: list([{ label: 'B', href: '/b' }, { label: 'A', href: '/a' }]) })
  const after = await file.text()
  assert.equal(
    after,
    '﻿---\r\ntitle: T\r\nintro: |-\r\n  x\r\n  y\r\nlinks:\r\n  - label: B\r\n    href: /b\r\n  - label: A\r\n    href: /a\r\n---\r\nBody\r\n',
  )
})

test('text the editor would lose is shown, left alone and never blocks another field', async (t) => {
  const { post } = await site(t)
  const cases = {
    'a comment between rows': 'links:\n  - label: A\n    href: /a\n  # divider\n  - label: B\n    href: /b\n',
    'a comment on the key': 'links: # primary\n  - label: A\n    href: /a\n',
    'a comment beside a row': 'links:\n  - label: A # first\n    href: /a\n',
    'an anchor on a row': 'links:\n  - &first\n    label: A\n    href: /a\n',
    'a flow list': 'links: [{label: A, href: /a}]\n',
    'two spaces after the dash': 'links:\n  -  label: A\n     href: /a\n',
    'a dash on its own line': 'links:\n  -\n    label: A\n    href: /a\n',
    'a key the site did not describe': 'links:\n  - label: A\n    href: /a\n    rel: private-note\n',
    'a row holding a list': 'links:\n  - label: A\n    href: /a\n    more: [1]\n',
  }
  for (const [name, links] of Object.entries(cases)) {
    const before = '---\ntitle: T\n' + links + 'after: 1\n---\n'
    const file = await post('locked.md', before)
    const { data, locked } = await file.read()
    assert.ok(locked.links, name + ' should lock the list')
    assert.equal(data.links.includes('private-note'), false, name)
    await assert.rejects(file.change({ links: list([{ label: 'Z', href: '/z' }]) }), Refused, name)
    // The title is a different pair. It saves, and the list keeps its bytes.
    await file.change({ title: 'Changed' })
    assert.equal(await file.text(), before.replace('title: T', 'title: Changed'), name)
  }

  // A note beside a one-line value holds it to that line. Every edit is made in place, beside the note.
  const noted = await post('noted.md', '---\ntitle: T # keep\nquote: yes it is # source\npinned: true # why\n---\n')
  assert.deepEqual((await noted.read()).locked, {})
  await noted.change({ title: 'New', pinned: false, quote: 'two\nlines' })
  assert.equal(await noted.text(), '---\ntitle: New # keep\nquote: "two\\nlines" # source\npinned: false # why\n---\n')
  assert.equal((await noted.read()).data.quote, 'two\nlines')
  await noted.change({ quote: '' })
  assert.equal(await noted.text(), '---\ntitle: New # keep\nquote: "" # source\npinned: false # why\n---\n')

  // true and "true" are two keys in YAML. Reading rows as plain objects would merge them.
  const twins = await post('twins.md', '---\ntitle: T\nlinks:\n  - true: hidden\n    "true": shown\n---\n', {
    title: { type: 'text' },
    links: { type: 'list', of: { true: { type: 'text' } } },
  })
  const read = await twins.read()
  assert.ok(read.locked.links)
  assert.equal(read.data.links, list([{ true: 'shown' }]))
})

test('a new key never takes over a comment, an alias or a file without front matter', async (t) => {
  const { post } = await site(t)
  const commented = await post('c.md', '---\ntitle: T\n\n# about the links\nlinks:\n  - label: A\n    href: /a\n---\n')
  await commented.change({ intro: 'Hello' })
  assert.equal(
    await commented.text(),
    '---\ntitle: T\nintro: Hello\n\n# about the links\nlinks:\n  - label: A\n    href: /a\n---\n',
  )
  const empty = await post('e.md', '---\ntitle:\nquote:\nafter: 1\n---\n', { ...fields, title: { type: 'text' } })
  assert.equal((await empty.read()).data.quote, '')
  await empty.change({ quote: 'Now set' })
  assert.equal(await empty.text(), '---\ntitle:\nquote: Now set\nafter: 1\n---\n')
  await empty.change({ quote: '' })
  assert.equal(await empty.text(), '---\ntitle:\nafter: 1\n---\n')
  const bare = await post('b.md', 'Only prose\n', { quote: { type: 'text' } })
  await assert.rejects(bare.change({ quote: 'x' }), /Add front matter/)
  assert.equal(await bare.text(), 'Only prose\n')
  const flow = await post('f.md', '---\n{ title: T }\n---\n', { title: { type: 'text' }, quote: { type: 'text' } })
  await assert.rejects(flow.change({ quote: 'x' }), Refused)
  const anchored = await post('a.md', '---\ntitle: &t Shared\nintro: *t\n---\n', { title: { type: 'text', long: true } })
  await assert.rejects(anchored.change({ title: 'two\nlines' }), Refused)
  assert.equal(await anchored.text(), '---\ntitle: &t Shared\nintro: *t\n---\n')
  // A block that keeps its trailing lines would swallow what follows a removed key.
  const keep = await post('k.md', '---\ntitle: T\nintro: |+\n  kept\n\nquote: gone\n\nafter: 1\n---\n')
  await keep.change({ quote: '' }).then(
    async () => assert.equal((await keep.read()).data.intro, 'kept\n\n'),
    (error) => assert.match(error.message, /parsed/),
  )
})

test('the store checks a described value before it writes, for every caller', async (t) => {
  const { post, root } = await site(t)
  const before = '---\ntitle: T\nsize: retired\nlinks:\n  - label: A\n    href: /a\n---\n'
  const file = await post('rules.md', before)
  const refused = [
    [{ title: '  ' }, /Required: title/],
    [{ title: 'two\nlines' }, /Use one line: title/],
    [{ size: 'huge' }, /Choose a current option: size/],
    [{ links: 'not json' }, /Check the rows: links/],
    [{ links: list([{ label: 'A', href: '/a', rel: 'x' }]) }, /Check the rows: links/],
    [{ links: list([{ label: 'No address' }]) }, /href is required in every row: links/],
    [{ links: list([{ label: 'A', href: '/a' }, {}]) }, /Fill in or remove the empty row: links/],
    [{ tags: list(['two\nlines']) }, /Check the rows: tags/],
    [{ pinned: 'yes' }, /Expected boolean/],
  ]
  for (const [changes, message] of refused) await assert.rejects(file.change(changes), message)
  assert.equal(await file.text(), before)
  // An option the site retired stays until someone picks another. Other fields still save.
  await file.change({ title: 'Still fine', size: 'retired' })
  assert.match(await file.text(), /^---\ntitle: Still fine\nsize: retired\n/)
  await file.change({ size: 'large' })
  await file.change({ size: '' })
  assert.doesNotMatch(await file.text(), /size/)
  // However a caller spaces its JSON, the same rows are the same value.
  const { revision } = await file.read()
  assert.equal(await file.save({ links: '[ { "label": "A", "href": "/a" } ]' }, { revision }), revision)

  // A build never publishes a post missing what the site requires. The dev editor still opens it.
  await writeFile(join(root, 'missing.md'), '---\nintro: No title\nlinks: just text\n---\n')
  const { keys, rules } = pageFields({ fields })
  const store = pageStore(root, join(root, 'missing.md'), keys, rules)
  await assert.rejects(store.project(), /missing\.md: Missing required field "title"/)
  await assert.rejects(store.check(), /Missing required field "title"/)
  const dev = await store.project(true)
  assert.deepEqual([dev.data.title, dev.data.links], ['', []])
  const { locked } = await store.read()
  assert.deepEqual(Object.keys(locked), ['links'])
  await store.save({ title: 'Repaired' }, (await store.read()).revision)
  // With no described key before it in the file, a new key goes last, where no comment can change owner.
  assert.equal(await readFile(join(root, 'missing.md'), 'utf8'), '---\nintro: No title\nlinks: just text\ntitle: Repaired\n---\n')
  // Visitors get real lists with the described keys only.
  await writeFile(join(root, 'public.md'), '---\ntitle: T\nlinks:\n  - label: A\n    href: /a\n    rel: private-note\n---\n')
  const shown = await pageStore(root, join(root, 'public.md'), keys, rules).project()
  assert.deepEqual(shown.data.links, [{ label: 'A', href: '/a' }])
  assert.deepEqual(shown.data.tags, [])
})

test('a choice can name its empty state without adding a stored option', () => {
  const arrange = (emptyLabel, required = false) => pageFields({
    fields: { shape: { type: 'choice', options: ['Wide'], required } },
    editor: { fields: [{ key: 'shape', emptyLabel }] },
  })
  const [shape] = arrange('Original').fields
  assert.equal(shape.emptyLabel, 'Original')
  assert.deepEqual(shape.choices, ['Wide'])
  assert.throws(() => arrange('Original', true), /emptyLabel/)
  for (const invalid of ['Wide', ' ', true]) assert.throws(() => arrange(invalid), /emptyLabel/)
})

test('dependent choices retain their options and cannot disable each other', () => {
  const fields = {
    hero: { type: 'pick', from: 'art' },
    layout: { type: 'choice', options: ['Full row'] },
    size: { type: 'choice', options: ['Small'] },
  }
  const size = { key: 'size', disabledWhen: { field: 'layout', equals: 'Full row' } }
  const layout = { key: 'layout', disabledWhen: { field: 'hero', equals: '' } }
  const arrange = (...entries) => pageFields({ fields, editor: { fields: entries } }).fields
  assert.deepEqual(arrange(size)[0].choices, ['Small'])
  assert.deepEqual(arrange(layout)[0].disabledWhen, layout.disabledWhen)
  assert.throws(() => arrange(size, { key: 'layout', disabledWhen: { field: 'size', equals: 'Small' } }), /disabledWhen/)
  assert.throws(() => arrange({ key: 'size', disabledWhen: { field: 'layout', equals: 'typo' } }), /disabledWhen/)
})

test('a description is checked once, and the arrangement cannot grant or rename anything', () => {
  const arrange = (key, expandable) => pageFields({
    fields: { ...fields, related: { type: 'pick', many: true, from: 'entries' } },
    editor: { fields: [{ key, expandable }] },
  })
  assert.equal(arrange('links', true).fields[0].expandable, true)
  assert.throws(() => arrange('links', 'yes'), /expandable/)
  assert.throws(() => arrange('title', true), /expandable/)
  assert.throws(() => arrange('related', true), /expandable/)
  assert.throws(() => pageFields({ fields: ['links'], editor: { fields: [{ key: 'links', expandable: true }] } }), /expandable/)
  const resolved = pageFields({
    fields: { ...fields, id: { type: 'text', edit: false }, body: { type: 'markdown', blocks: true } },
    editor: { fields: ['intro', { label: 'Quote', fields: [{ key: 'quote', width: 'half' }, 'quoteBy'] }] },
  })
  assert.deepEqual(
    resolved.fields.map(({ key }) => key),
    ['intro', 'quote', 'quoteBy', 'title', 'links', 'tags', 'pinned', 'size', 'body'],
  )
  assert.deepEqual(resolved.keys.includes('id'), true)
  const by = Object.fromEntries(resolved.fields.map((field) => [field.key, field]))
  assert.equal(by.quoteBy.label, 'Quote from')
  assert.equal(by.quote.width, 'half')
  assert.deepEqual(by.size.choices, ['small', 'large'])
  assert.equal(by.body.blocks, true)
  assert.deepEqual(by.links.described, {
    kind: 'list',
    of: { label: { kind: 'text' }, href: { kind: 'text', required: true } },
  })
  assert.equal(
    isRecordState({
      id: 'a'.repeat(64),
      revision: 'b'.repeat(64),
      path: 'post.md',
      fields: resolved.fields,
      values: Object.fromEntries(
        resolved.fields.map(({ key }) => [key, key === 'pinned' ? false : key === 'links' || key === 'tags' ? '[]' : '']),
      ),
      locked: { links: 'Edit this list directly in the file' },
    }),
    true,
  )
  // A value that isn't what its field is described as never reaches the form.
  const wire = (described, value, expandable) =>
    isRecordState({
      id: 'a'.repeat(64),
      revision: 'b'.repeat(64),
      path: 'post.md',
      fields: [{ key: 'f', described, expandable }],
      values: { f: value },
    })
  assert.equal(wire({ kind: 'list' }, '["a"]'), true)
  assert.equal(wire({ kind: 'list' }, '[]', true), true)
  assert.equal(wire({ kind: 'text' }, 'hello', true), false)
  assert.equal(wire({ kind: 'list', from: 'entries' }, '[]', true), false)
  assert.equal(wire({ kind: 'list' }, 'not json'), false)
  assert.equal(wire({ kind: 'list' }, true), false)
  assert.equal(wire({ kind: 'list' }, '[{"secret":1}]'), false)
  assert.equal(wire({ kind: 'switch' }, 'yes'), false)
  assert.equal(wire({ kind: 'choice', options: [] }, ''), false)
  assert.equal(wire({ kind: 'list', of: {} }, '[]'), false)
  assert.equal(
    isRecordState({
      id: 'a'.repeat(64),
      revision: 'b'.repeat(64),
      path: 'post.md',
      fields: [{ key: 'links', described: { kind: 'list', of: { label: { kind: 'file' } } } }],
      values: { links: '[]' },
    }),
    false,
  )
  const bad = [
    [{ title: { type: 'string' } }, /"title": choose text, switch, choice, list, link, pick or markdown/],
    [{ title: { type: 'text', requried: true } }, /"title": check its options/],
    [{ size: { type: 'choice', options: [] } }, /"size": choose distinct single-line options/],
    [{ links: { type: 'list', of: { more: { type: 'list' } } } }, /"links": a row holds text and switches/],
    [{ ['__proto__']: { type: 'text' } }, /"__proto__": choose another name/],
    [{ links: { type: 'list', of: { ['__proto__']: { type: 'text' } } } }, /"links": a row holds text and switches/],
    [{ '': { type: 'text' } }, /"": choose another name/],
    [{ 'a\nb': { type: 'text' } }, /choose another name/],
    [{ intro: { type: 'markdown' } }, /"intro": markdown describes the body/],
    [{}, /Describe at least one field/],
  ]
  for (const [described, message] of bad) assert.throws(() => pageFields({ fields: described }), message)
  const arranged = (editor) => () => pageFields({ fields: { ...fields, id: { type: 'text', edit: false } }, editor })
  assert.throws(arranged({ fields: [{ key: 'title', label: 'Headline' }] }), /Describe "title" in fields/)
  assert.throws(arranged({ fields: [{ key: 'size', choices: ['huge'] }] }), /Describe "size" in fields/)
  assert.throws(arranged({ fields: ['id'] }), /"id" is edit: false/)
  assert.throws(arranged({ field: 'title' }), /edit: false instead/)
  assert.throws(
    () => openFile('/tmp', { file: 'page.json', fields: { links: { type: 'list' } } }),
    /JSON files don’t take them yet/,
  )
  // Only a Markdown file has a Markdown body. In JSON, body is a key like any other.
  assert.throws(() => openFile('/tmp', { file: 'p.md', fields: { body: { type: 'text' } } }), /"body": describe the body as markdown/)
  assert.throws(() => openFile('/tmp', { file: 'p.json', fields: { body: { type: 'markdown' } } }), /"body": markdown describes the body of a Markdown file/)
  openFile('/tmp', { file: 'p.json', fields: { body: { type: 'text', long: true } } })
})

test('a comment keeps its key, whatever is cleared or added around it', async (t) => {
  const { post } = await site(t)
  // Removing a key would hand the comment above it to the next key. An emptied value stays instead.
  const above = await post('above.md', '---\ntitle: Post\n# about the quote\nquote: Hello\n# about the tags\ntags:\n  - a\nafter: 1\n---\n')
  await above.change({ quote: '', tags: '[]' })
  assert.equal(await above.text(), '---\ntitle: Post\n# about the quote\nquote: ""\n# about the tags\ntags: []\nafter: 1\n---\n')
  await above.change({ quote: 'Back\nagain', tags: list(['b']) })
  assert.equal(
    await above.text(),
    '---\ntitle: Post\n# about the quote\nquote: |-\n  Back\n  again\n# about the tags\ntags:\n  - b\nafter: 1\n---\n',
  )
  // A new key goes after the last key, before a closing comment or an end marker, never after them.
  const footer = await post('footer.md', '---\nother: 1\n# footer\n---\n')
  await footer.change({ title: 'Hello' })
  assert.equal(await footer.text(), '---\nother: 1\ntitle: Hello\n# footer\n---\n')
  const marker = await post('marker.md', '---\nother: 1\n...\n---\n')
  await marker.change({ title: 'Hello' })
  assert.equal(await marker.text(), '---\nother: 1\ntitle: Hello\n...\n---\n')
  const lone = await post('lone.md', '---\n# only a note\n---\n')
  await assert.rejects(lone.change({ title: 'Hello' }), Refused)
  // An empty value ends on its own line. The comment under it is the next key's, and stays there.
  const bare = await post('bare.md', '---\nintro:\n# about pinned\npinned: true\nz:\n# end\n---\n')
  assert.deepEqual((await bare.read()).locked, {})
  await bare.change({ quote: 'Q', title: 'T' })
  assert.equal(await bare.text(), '---\nintro:\nquote: Q\n# about pinned\npinned: true\nz:\ntitle: T\n# end\n---\n')
  await bare.change({ intro: 'Now set' })
  assert.match(await bare.text(), /^---\nintro: Now set\nquote: Q\n# about pinned\npinned: true\n/)
  // A comment indented under an empty value is that value's. The field is left alone.
  const under = await post('under.md', '---\nintro:\n  # write this\nafter: 1\n---\n')
  assert.deepEqual(Object.keys((await under.read()).locked), ['intro'])
  // A key with no comment directly above it can go, whatever comments sit elsewhere.
  const around = await post('around.md', '---\n# a\n\ntitle: v\n\n# b\nintro: I\n---\n', { title: { type: 'text' } })
  await around.change({ title: '' })
  assert.equal(await around.text(), '---\n# a\n\n\n# b\nintro: I\n---\n')
  // Text written fresh is quoted when a YAML 1.1 reader would take it for something else.
  const words = await post('words.md', '---\nid: a\n---\n')
  await words.change({ quote: 'no', tags: list(['on', '2024-01-01', 'plain']), links: list([{ label: 'yes', href: '/a' }]) })
  assert.equal(
    await words.text(),
    '---\nid: a\nquote: "no"\nlinks:\n  - label: "yes"\n    href: /a\ntags:\n  - "on"\n  - "2024-01-01"\n  - plain\n---\n',
  )
  // A key is text too. A row key, or a key the file gains, that YAML 1.1 would read as true is
  // the same key to both versions after a save, and the row beside the change keeps its meaning.
  const keyed = {
    rows: { type: 'list', of: { on: { type: 'text' }, yes: { type: 'text' }, label: { type: 'text' } } },
    on: { type: 'text' },
    yes: { type: 'text' },
  }
  const keys = await post('keys.md', '---\nrows:\n  - "on": aa\n    "yes": bb\n    label: Before\n---\n', keyed)
  await keys.change({ rows: list([{ on: 'aa', yes: 'bb', label: 'After' }]), on: 'First', yes: 'Second' })
  const header = (await keys.text()).split('---\n')[1]
  for (const version of ['1.1', '1.2'])
    assert.deepEqual(YAML.parse(header, { version }), {
      rows: [{ on: 'aa', yes: 'bb', label: 'After' }],
      on: 'First',
      yes: 'Second',
    })
  // << is a key like any other here, and a merge to a YAML 1.1 reader unless it is quoted.
  const merged = {
    rows: { type: 'list', of: { '<<': { type: 'text' }, label: { type: 'text' } } },
    '<<': { type: 'text' },
  }
  const merge = await post('merge.md', '---\nrows:\n  - "<<": original\n    label: Before\n---\n', merged)
  await merge.change({ rows: list([{ '<<': 'original', label: 'After' }]), '<<': 'top' })
  const merging = (await merge.text()).split('---\n')[1]
  for (const version of ['1.1', '1.2'])
    assert.deepEqual(YAML.parse(merging, { version }), { rows: [{ '<<': 'original', label: 'After' }], '<<': 'top' })
  // As a value it stays as it is written.
  await merge.change({ rows: list([{ '<<': '<<', label: 'After' }]) })
  assert.match(await merge.text(), /"<<": <<\n/)
  // Several lines beside a comment go on one line, with what YAML calls unprintable escaped.
  const pinned = await post('pinned.md', '---\nquote: x # c\n---\n')
  await pinned.change({ quote: 'a\nb\u0085\u2028' })
  assert.equal(await pinned.text(), '---\nquote: "a\\nb\\u0085\\u2028" # c\n---\n')
  assert.equal((await pinned.read()).data.quote, 'a\nb\u0085\u2028')
  // A new key can follow an alias or a quoted key. It only needs to know where that line ends.
  const alias = await post('alias.md', '---\nbase: &b Hello\ntitle: *b\n---\n')
  const read = await alias.read()
  assert.equal(read.data.title, 'Hello')
  assert.ok(read.locked.title)
  assert.deepEqual(read.problems, [])
  await alias.change({ intro: 'New' })
  assert.equal(await alias.text(), '---\nbase: &b Hello\ntitle: *b\nintro: New\n---\n')
})

test('what the form cannot hold or rewrite is locked when it is read, before anyone types', async (t) => {
  const { post } = await site(t)
  const cases = {
    'an anchor': ['title: &t Hello\n', 'title'],
    'a tag': ['title: !!str Hello\n', 'title'],
    'a carriage return': ['title: "A\\rB"\n', 'title'],
    'a note on a block': ['title: T\nintro: | # note\n  one\n  two\n', 'intro'],
    'a note on an empty value': ['title: T\nquote: # later\n', 'quote'],
    'a note on an empty list': ['title: T\nlinks: # later\n', 'links'],
    'a tagged key': ['title: T\n!!str tags:\n  - a\n', 'tags'],
    'spaced brackets': ['title: T\ntags: [ ]\n', 'tags'],
    'a row in braces': ['title: T\nlinks:\n  - {label: A, href: "/a"}\n', 'links'],
    'a row key with nothing after it': ['title: T\nlinks:\n  - label:\n    href: /a\n', 'links'],
  }
  for (const [name, [yaml, key]] of Object.entries(cases)) {
    const before = '---\n' + yaml + '---\n'
    const file = await post('held.md', before)
    const { locked, problems } = await file.read()
    assert.deepEqual(Object.keys(locked), [key], name)
    assert.deepEqual(problems, [], name + ' is still the site’s to publish')
    const change = key === 'title' ? 'x' : key === 'intro' || key === 'quote' ? 'x' : list(key === 'tags' ? ['z'] : [{ href: '/z' }])
    await assert.rejects(file.change({ [key]: change }), Refused, name)
    assert.equal(await file.text(), before, name)
  }
  // A whole file written as one flow map is read, and none of it is rewritten.
  const flow = await post('flow.md', '---\n{ title: T, tags: [] }\n---\n')
  assert.deepEqual(Object.keys((await flow.read()).locked), ['title', 'tags'])
  // "[]" exactly is an empty list like an absent one.
  const brackets = await post('brackets.md', '---\ntitle: T\ntags: []\n---\n')
  await brackets.change({ tags: list(['a']) })
  assert.equal(await brackets.text(), '---\ntitle: T\ntags:\n  - a\n---\n')
  // A key this editor had to quote is one it can still edit.
  const quoted = await post('quoted.md', '---\nid: a\n---\n', { 'a: b': { type: 'list' }, true: { type: 'text', long: true } })
  await quoted.change({ 'a: b': list(['one']), true: 'yes' })
  assert.equal(await quoted.text(), '---\nid: a\n"a: b":\n  - one\n"true": "yes"\n---\n')
  await quoted.change({ 'a: b': list(['two']), true: 'two\nlines' })
  assert.deepEqual((await quoted.read()).data, { 'a: b': list(['two']), true: 'two\nlines' })
  await quoted.change({ 'a: b': '[]', true: '' })
  assert.equal(await quoted.text(), '---\nid: a\n---\n')
})

test('an untouched row keeps its own text, and a row is the same row whatever order its keys arrive in', async (t) => {
  const { post } = await site(t)
  const twins = await post('twins.md', '---\ntitle: T\ntags:\n  - "a"\n  - a\n  - b\n---\n')
  await twins.change({ tags: list(['changed', 'a', 'b']) })
  assert.equal(await twins.text(), '---\ntitle: T\ntags:\n  - changed\n  - a\n  - b\n---\n')
  const moved = await post('moved.md', '---\ntitle: T\ntags:\n  - "a"\n  - a\n  - b\n---\n')
  await moved.change({ tags: list(['b', 'a', 'a']) })
  assert.equal(await moved.text(), '---\ntitle: T\ntags:\n  - b\n  - "a"\n  - a\n---\n')
  // One edit never gives an untouched row another row's quotes, whichever row was edited.
  const second = await post('second.md', '---\ntitle: T\ntags:\n  - "a"\n  - b\n  - \'a\'\n---\n')
  await second.change({ tags: list(['a', 'a', 'a']) })
  assert.equal(await second.text(), '---\ntitle: T\ntags:\n  - "a"\n  - a\n  - \'a\'\n---\n')
  const before = '---\ntitle: T\nlinks:\n  - label: "A"\n    href: "/a"\n---\n'
  const order = await post('order.md', before)
  const { revision } = await order.read()
  assert.equal(await order.save({ links: list([{ href: '/a', label: 'A' }]) }, { revision }), revision)
  await order.change({ links: list([{ href: '/a', label: 'A' }, { label: 'B', href: '/b' }]) })
  assert.equal(await order.text(), before.replace('---\n', '---\n').replace(/---\n$/, '  - label: B\n    href: /b\n---\n'))
  // A row that names a key twice proposes two values. Neither is taken.
  await assert.rejects(order.change({ links: '[{"href":false,"\\u0068ref":"/bad"}]' }), /Check the rows: links/)
  // A row of switches says something with every switch off. A row with no keys says nothing.
  const flags = await post('flags.md', '---\ntitle: T\n---\n', {
    title: { type: 'text' },
    flags: { type: 'list', of: { done: { type: 'switch' } } },
  })
  await flags.change({ flags: list([{ done: false }, { done: true }]) })
  assert.equal(await flags.text(), '---\ntitle: T\nflags:\n  - done: false\n  - done: true\n---\n')
  await assert.rejects(flags.change({ flags: list([{}]) }), /Fill in or remove the empty row: flags/)
})

test('edit: false holds for every caller, and a build stops on anything required that is missing', async (t) => {
  const { post, root } = await site(t)
  const fixed = await post('fixed.md', '---\nid: a\ntitle: T\n---\nBody\n', {
    id: { type: 'text', edit: false },
    title: { type: 'text' },
    body: { type: 'markdown', edit: false },
  })
  await assert.rejects(fixed.change({ id: 'b' }), /This field is read-only: id/)
  await assert.rejects(fixed.change({ title: 'x', body: 'Changed' }), /This field is read-only: body/)
  await fixed.change({ id: 'a', title: 'New' })
  assert.equal(await fixed.text(), '---\nid: a\ntitle: New\n---\nBody\n')

  const { keys, rules } = pageFields({
    fields: { ...fields, tags: { type: 'list', required: true }, size: { type: 'choice', options: ['small'], required: true } },
  })
  const good = 'title: T\nsize: small\ntags:\n  - x\n'
  const builds = {
    [good]: undefined,
    // An option the site retired is still a value. The form asks for a new one when someone edits it.
    [good.replace('small', 'retired')]: undefined,
    [good.replace('title: T', 'title: ""')]: /Missing required field "title"/,
    [good.replace('title: T', 'title: "  "')]: /Missing required field "title"/,
    [good.replace('size: small', 'size: ""')]: /Missing required field "size"/,
    [good.replace('tags:\n  - x\n', '')]: /Missing required field "tags"/,
    [good.replace('tags:\n  - x\n', 'tags: []\n')]: /Missing required field "tags"/,
    // A row with nothing in it is no row.
    [good.replace('- x', '- "  "')]: /Missing required field "tags"/,
    [good + 'links:\n  - label: No address\n']: /Missing required "href" in a row of "links"/,
    [good + 'links:\n  - label: A\n    href:\n']: /Missing required "href" in a row of "links"/,
    [good.replace('title: T', 'title: 12')]: /Expected text for "title"/,
  }
  for (const [yaml, message] of Object.entries(builds)) {
    await writeFile(join(root, 'build.md'), '---\n' + yaml + '---\n')
    const store = pageStore(root, join(root, 'build.md'), keys, rules)
    if (!message) {
      await store.project()
      await store.check()
      continue
    }
    await assert.rejects(store.project(), message, yaml)
    await assert.rejects(store.check(), message, yaml)
    // The dev editor still opens the file, to repair it.
    await store.project(true)
  }

  // A JSON file is held to its description too. A value of another kind is shown and left alone.
  const described = { title: { type: 'text' }, on: { type: 'switch' }, note: { type: 'text' }, body: { type: 'text', long: true } }
  const json = await post('page.json', '{"title": true, "on": "no", "note": "a\\nb", "body": "Hi"}', described)
  const { data, locked, problems } = await json.read()
  assert.deepEqual(data, { title: '', on: false, note: 'a\nb', body: 'Hi' })
  assert.deepEqual(Object.keys(locked), ['title', 'on', 'note'])
  assert.deepEqual(problems, ['Expected text for "title"', 'Expected true or false for "on"'])
  await assert.rejects(json.change({ title: 'Valid' }), Refused)
  await json.change({ body: 'Hi\nthere' })
  assert.equal(await json.text(), '{"title": true, "on": "no", "note": "a\\nb", "body": "Hi\\nthere"}')
  const page = pageFields({ fields: described })
  await assert.rejects(pageStore(root, join(root, 'page.json'), page.keys, page.rules).project(), /page\.json: Expected text for "title"/)

  // The names form still reads a field called __proto__ as a key of its own.
  const legacy = await post('legacy.md', '---\n"__proto__": hello\n---\n', ['__proto__'])
  assert.equal(Object.hasOwn((await legacy.read()).data, '__proto__'), true)
})

test('picker and site resolve the same opaque colors without guessing incomplete values', () => {
  assert.equal(colorHex(' #aBc '), '#aabbcc')
  assert.equal(colorHex('#ABCDEF'), '#abcdef')
  assert.equal(colorHex('hsla(192,122,22,1)'), '#005a70')
  assert.equal(colorHex('hsl(192 100% 22% / 100%)'), '#005a70')
  assert.equal(colorHex('hsla(192,122,22,0.5)'), undefined)
  assert.equal(colorHex('hsl(120 100% 50%)'), '#00ff00')
  assert.equal(colorHex('HSL(-120deg, 100%, 50%)'), '#0000ff')
  assert.equal(colorHex('hsl(390 110% 50%)'), '#ff8000')
  assert.equal(colorHex('hsl(0 0% 12.5%)'), '#202020')
  for (const raw of [undefined, '', '#12', '#abcd', '#aabbccdd', 'red', 'hsl(1, 2% 3%)',
    'hsl(1 2% 3% / .5)', 'hsl(0 50% 20px)', 'hsl(0 50% 20%)x', 'hsl( 10% 20%)'])
    assert.equal(colorHex(raw), undefined, raw)
})

test('native pickers arrange ordinary strings and reject ambiguous color pairs', () => {
  const color = { key: 'ink', input: 'color', dark: 'night' }
  const night = { key: 'night', input: 'color' }
  const text = { type: 'text' }
  const resolve = (fields, rule = text) => pageFields({
    fields: { ink: text, night: rule, date: text }, editor: { fields },
  }).fields
  const fields = resolve([color, night, { key: 'date', input: 'date' }])
  const wire = fields => isRecordState({
    id: 'a'.repeat(64), revision: 'b'.repeat(64), path: 'a.json',
    fields, values: { ink: 'oklch(90% 0 0)', night: '', date: 'May' },
  })
  assert.ok(wire(fields))
  const heading = { label: 'Palette', collapsible: false, fields: [color, night] }
  const grouped = resolve([heading])
  assert.equal(grouped[0].group.collapsible, false)
  assert.ok(wire(grouped))
  assert.throws(() => resolve([{ ...heading, collapsible: 'false' }]), /collapsible/)
  assert.equal(wire([{ ...grouped[0], group: { ...grouped[0].group, collapsible: 0 } }, ...grouped.slice(1)]), false)
  for (const bad of [{ input: 'time' }, { dark: 'ink' }, { input: 'date' }, { width: 'half' }, { dark: 'missing' }]) {
    assert.throws(() => resolve([{ ...color, ...bad }, night]))
    assert.equal(wire([{ ...fields[0], ...bad }, ...fields.slice(1)]), false)
  }
  for (const rule of [{ type: 'switch' }, { ...text, long: true }, { ...text, edit: false }, { type: 'pick', from: 'things' }])
    assert.throws(() => resolve([color, night], rule))
  assert.throws(() => resolve([color, { label: 'Other', fields: [night] }]))
  assert.throws(() => resolve([color, 'date', night]))
  assert.throws(() => resolve([color, { ...night, dark: 'date' }, { key: 'date', input: 'color' }]))
})

test('only Markdown bodies require a full row, including described and listed fields', () => {
  const editor = { fields: [{ key: 'body', width: 'third' }] }
  for (const fields of [['body'], { body: { type: 'markdown', blocks: true } }]) {
    const narrow = pageFields({ fields, editor }).fields
    assert.throws(() => checkBodyLayout(narrow, true), /full width/)
    checkBodyLayout(pageFields({ fields, editor: { fields: ['body'] } }).fields, true)
  }
  checkBodyLayout(pageFields({ fields: ['body'], editor }).fields, false)
})
