import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { readRows, patchRowString } from '../navigation/rows.mjs'
import { Depth } from './Depth.mjs'

function checkUnit(unit) {
  if (unit !== 'm' && unit !== 'fathoms') throw Error('Expected m or fathoms')
  return unit
}

// The component, editable path and projection all belong to this site.
const components = new Map([
  [
    'depth',
    {
      render: (block) => createElement(Depth, { key: block.id, unit: checkUnit(block.options?.unit) }),
      setUnit: (source, id, unit) => patchRowString(source, 'blocks', id, ['options', 'unit'], checkUnit(unit)),
    },
  ],
])

const reserved = new Set(['__proto__', 'prototype', 'constructor', 'dangerouslySetInnerHTML', 'ref', 'key', 'children'])

function checkKeys(value) {
  if (!value || typeof value !== 'object') return
  for (const [key, child] of Object.entries(value)) {
    if (reserved.has(key) || /^on[A-Z]/.test(key)) throw Error('Unsafe key ' + key)
    checkKeys(child)
  }
}

export function setUnit(source, id, unit) {
  const block = readRows(source, 'blocks').find((row) => row.id === id)
  const component = components.get(block?.component)
  if (!component) throw Error('No editable depth at ' + id)
  checkKeys(block)
  return component.setUnit(source, id, unit)
}

export function render(source) {
  const diagnostics = []
  const elements = readRows(source, 'blocks').map((block) => {
    const component = components.get(block.component)
    if (!component) {
      diagnostics.push({ id: block.id, unknown: block.component })
      return null
    }
    checkKeys(block)
    return component.render(block)
  })
  return { html: renderToStaticMarkup(elements), diagnostics }
}
