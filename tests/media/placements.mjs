// Two deliberately separate probes. No proposed content format or product API here.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createRequire } from 'node:module'
import { throughDraft } from './draft.mjs'

const { parseTree, findNodeAtLocation } = createRequire(
  new URL('../../packages/vite-plugin/package.json', import.meta.url),
)('jsonc-parser')
const first = '{"key":"a", "ref":"moon", "alt":"", "extra":{"sample":9007199254740993, "scale":1.0}}'
const second = '{"key":"b","ref":"moon","alt":"Second","crop":[0.25, 0, 0.75, 1]}'
const live = '{"key":"c","ref":"depth","options":{"line":1.20e-5}}'
const page = '[ ' + first + ',  ' + second + ', ' + live + ' ]'
const block = '[{"key":"d", "ref":"moon","alt":"Moon over water"}]'
const next = '[ ' + live + ',  ' + first + ', ' + second.replace('Second', 'New caption') + ' ]'

// Read native arrays as ranges. Move only complete values. Keep separators in their slots.
function revise(text, path, order, target, alt) {
  const errors = []
  const tree = parseTree(text, errors, { disallowComments: true, allowTrailingComma: false })
  if (!tree || errors.length) throw Error('Invalid source')
  function unique(node) {
    if (node.type === 'object') {
      const keys = node.children.map((pair) => pair.children[0].value)
      if (new Set(keys).size !== keys.length) throw Error('Duplicate field')
    }
    node.children?.forEach(unique)
  }
  unique(tree)
  const list = findNodeAtLocation(tree, path)
  if (list?.type !== 'array') throw Error('Expected placements')
  const rows = new Map()
  for (const node of list.children) {
    const id = findNodeAtLocation(node, ['key'])?.value
    if (typeof id !== 'string' || !id || rows.has(id)) throw Error('Invalid placement key')
    rows.set(id, node)
  }
  if (order.length !== rows.size || new Set(order).size !== rows.size || !rows.has(target))
    throw Error('Invalid move')
  let result = text
  for (let i = order.length - 1; i >= 0; i--) {
    const from = rows.get(order[i])
    if (!from) throw Error('Missing placement')
    const to = list.children[i]
    let fragment = text.slice(from.offset, from.offset + from.length)
    if (order[i] === target) {
      const field = findNodeAtLocation(from, ['alt'])
      if (field?.type !== 'string' || typeof alt !== 'string') throw Error('Unsupported edit')
      const at = field.offset - from.offset
      fragment = fragment.slice(0, at) + JSON.stringify(alt) + fragment.slice(at + field.length)
    }
    result = result.slice(0, to.offset) + fragment + result.slice(to.offset + to.length)
  }
  return result
}

const move = (source, path = []) => revise(source, path, ['c', 'a', 'b'], 'b', 'New caption')

test('a native placement array can move without rewriting its neighbors', () => {
  const before = '{\r\n  "media": ' + page + ',\r\n  "blocks": [{"media":' + block + '}]\r\n}\r\n'
  const after = move(before, ['media'])
  assert.equal(after, before.replace(page, next))
  assert.equal(revise(after, ['media'], ['a', 'b', 'c'], 'b', 'Second'), before)
  const nested = revise(before, ['blocks', 0, 'media'], ['d'], 'd', '')
  assert.equal(nested, before.replace('Moon over water', ''))
  assert.throws(() => move(page.replace('"a"', '"b"')), /placement key/)
  assert.throws(() => move(page.replace('1.0', '1.0, "scale":0')), /Duplicate field/)
  assert.throws(() => move(page.replace('1.0', '/*note*/1.0')), /Invalid source/)
  assert.throws(() => move(page.slice(1)), /Invalid source/)
  assert.throws(() => move(page.replace('"alt":"Second"', '"unrecognized":true')), /Unsupported edit/)
  assert.throws(() => revise(page, [], ['c', 'a', 'a'], 'a', ''), /Invalid move/)
})

test('installed scalar bridge preserves a proposed collection through reload and refuses stale writes', async (t) => {
  await throughDraft(t, page, block, next, revise(block, [], ['d'], 'd', ''))
})
