import { createRequire } from 'node:module'

const require = createRequire(new URL('../../packages/vite-plugin/package.json', import.meta.url))
const { parseTree, findNodeAtLocation } = require('jsonc-parser')

export function rejectDuplicates(node) {
  if (node.type === 'object') {
    const keys = node.children.map((pair) => pair.children[0].value)
    if (new Set(keys).size !== keys.length) throw Error('Duplicate JSON key')
  }
  node.children?.forEach(rejectDuplicates)
}

function inspect(source, field) {
  const values = JSON.parse(source)[field]
  const errors = []
  const tree = parseTree(source, errors, { disallowComments: true })
  if (errors.length || tree.type !== 'object' || !Array.isArray(values)) throw Error('Expected array ' + field)
  rejectDuplicates(tree)
  const nodes = findNodeAtLocation(tree, [field]).children
  const byId = new Map()
  for (const [index, row] of values.entries()) {
    if (typeof row?.id !== 'string' || !row.id.trim()) throw Error('Missing id at ' + field + '[' + index + ']')
    if (byId.has(row.id)) throw Error('Duplicate id in ' + field + ': ' + row.id)
    byId.set(row.id, nodes[index])
  }
  return { values, nodes, byId }
}

export function readRows(source, field) {
  return inspect(source, field).values
}

// Trial adapters supply fixed paths. Content may select an ID, never a path.
export function patchRowString(source, field, id, path, value) {
  const { byId } = inspect(source, field)
  const row = byId.get(id)
  const target = row && path[0] !== 'id' && findNodeAtLocation(row, path)
  if (target?.type !== 'string' || typeof value !== 'string') throw Error('Expected an existing string by ID')
  if (target.value === value) return source
  return source.slice(0, target.offset) + JSON.stringify(value) + source.slice(target.offset + target.length)
}

// The parser and String.slice both count UTF-16 code units. Keep all gaps in
// their original slots, including the comma and whitespace between rows.
export function patchRows(source, field, change) {
  const { order, rename } = change
  if (Object.keys(change).length !== 1) throw Error('Choose one edit')
  if (rename) return patchRowString(source, field, rename.id, ['label'], rename.label)

  return reorder(source, inspect(source, field), order)
}

export function reorder(source, { nodes, byId }, order) {
  if (
    !Array.isArray(order) ||
    order.length !== nodes.length ||
    new Set(order).size !== nodes.length ||
    [...order].some((id) => !byId.has(id))
  )
    throw Error('Expected a permutation of all placement IDs')
  let end = 0
  let result = ''
  for (const [index, slot] of nodes.entries()) {
    const row = byId.get(order[index])
    result += source.slice(end, slot.offset) + source.slice(row.offset, row.offset + row.length)
    end = slot.offset + slot.length
  }
  return result + source.slice(end)
}
