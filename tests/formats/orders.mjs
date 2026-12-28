// Fixed six-part fixtures. The opening paragraph stays put. Move all other blocks by identity.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { rejectDuplicates, reorder } from '../navigation/rows.mjs'
import { article, catalog, formats, read } from './check.mjs'
import { render } from './host.mjs'

const require = createRequire(new URL('../../packages/vite-plugin/package.json', import.meta.url))
const { parseTree, findNodeAtLocation } = require('jsonc-parser')
const { fromMarkdown } = require('mdast-util-from-markdown')
const ids = ['sea', 'tides', 'chart', 'depth', 'land']
function* permutations(rest) {
  if (rest.length === 0) yield []
  for (const id of rest) {
    for (const suffix of permutations(rest.filter((other) => id !== other))) yield [id, ...suffix]
  }
}

function markdownRanges(source) {
  const offset = source.match(/^---\r?\n[\s\S]*?\r?\n---\r?\n/)[0].length
  return fromMarkdown(source.slice(offset))
    .children.slice(1)
    .map((node) => {
      const link = node.children?.[0]
      if (
        node.type !== 'paragraph' ||
        node.children.length !== 1 ||
        link.type !== 'link' ||
        !link.url.startsWith('block:')
      )
        throw Error('Expected a standalone link')
      const { start, end } = node.position
      return { id: link.url.slice(6), offset: offset + start.offset, length: end.offset - start.offset }
    })
}

function jsonRanges(format, source) {
  const errors = []
  const tree = parseTree(source, errors, { disallowComments: true })
  if (!tree || errors.length) throw Error('Invalid JSON')
  rejectDuplicates(tree)
  const path = { ordered: ['id'], portable: ['_key'], bard: ['attrs', 'id'] }[format]
  return findNodeAtLocation(tree, ['blocks'])
    .children.slice(1)
    .map((node) => ({
      id: findNodeAtLocation(node, path)?.value,
      offset: node.offset,
      length: node.length,
    }))
}

function move(format, source, order) {
  const nodes = format === 'markdown' ? markdownRanges(source) : jsonRanges(format, source)
  const byId = new Map(nodes.map((node) => [node.id, node]))
  if (byId.size !== nodes.length || nodes.length !== ids.length || !ids.every((id) => byId.has(id)))
    throw Error('Check block identity')
  return reorder(source, { nodes, byId }, order)
}

// Independent oracle for these one-line fixtures only. Leave commas, indentation and line ends in place.
function expected(format, source, order) {
  const pattern = format === 'markdown' ? /^\[.+\]\(block:.+\)$/gm : /(?<=^    )\{.*\}(?=,?$)/gm
  const rows = [...source.matchAll(pattern)].map(([text]) => text).slice(-5)
  assert.equal(rows.length, 5)
  const slots = new Map(rows.map((text, i) => [text, i]))
  return source.replace(pattern, (text) =>
    slots.has(text) ? rows[ids.indexOf(order[slots.get(text)])] : text,
  )
}

function checkRendered(files, order) {
  const { html, diagnostics } = render(files)
  assert.deepEqual(diagnostics, [{ id: 'chart', unknown: 'sonar' }])
  const content = { sea: 'Sea face', tides: 'Flood at dawn.', depth: '11 m', land: 'Land face' }
  let previous = html.indexOf('<strong>heard</strong>')
  assert.ok(previous >= 0)
  for (const id of order) {
    if (id === 'chart') continue
    const here = html.indexOf(content[id])
    assert.ok(here > previous, id + ' is missing or out of order')
    previous = here
  }
  assert.equal(html.split('/pictures/north-wall').length, 3)
  assert.ok(!html.includes('private'))
}

for (const format of formats) {
  const name = article(format)
  const files = read(format)
  for (const newline of ['\n', '\r\n']) {
    test(format + (newline.length === 1 ? ' LF' : ' CRLF') + ' • 120 orders and exact reversal', () => {
      const fixture = Object.fromEntries(
        Object.entries(files).map(([file, value]) => [
          file,
          value
            .replace('The crossing', 'The crossing 🌊')
            .replace('1.20e-5', '1e3,"scale":1.0')
            .replace('private', '🌙 private')
            .replaceAll('\n', newline),
        ]),
      )
      fixture[catalog] = fixture[catalog].replace('breakwater', 'north-wall')
      const before = fixture[name]
      const seen = new Set()
      let current = before
      for (const order of permutations(ids)) {
        current = move(format, current, order)
        seen.add(current)
        assert.equal(current, expected(format, before, order))
        const next = { ...fixture, [name]: current }
        const unknown = next['blocks.json'] ?? current
        for (const token of ['9007199254740993', '1e3', '1.0']) assert.ok(unknown.includes(token))
        checkRendered(next, order)
        assert.equal(move(format, current, ids), before)
      }
      assert.equal(seen.size, 120)
    })
  }
  test(format + ' • reject stale or ambiguous order', () => {
    for (const target of ['sea', 'retired']) {
      assert.throws(() => move(format, files[name].replace('depth', target), ids), /identity/)
      assert.throws(() => move(format, files[name], [...ids.slice(0, 4), target]), /permutation/)
    }
    assert.throws(() => move(format, files[name], ids.slice(1)), /permutation/)
    if (format !== 'markdown')
      assert.throws(
        () => move(format, files[name].replace('"meters":11', '"meters":11,"meters":12'), ids),
        /Duplicate/,
      )
  })
}
