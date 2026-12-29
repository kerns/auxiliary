import { parseTree, type Node, type ParseError } from 'jsonc-parser'
import { object, parseJson } from './json.js'
import { rejectDuplicates } from './placements.js'
import { Refused } from './describe.js'

export interface PanelOptions {
  /** Trusted module path relative to the project root. */
  module: string
  /** Validate and return only the editable, public portion of a JSON object. */
  project: (input: unknown) => unknown
  /** Offer the record beside matching single picks. */
  pick?: { from: string; id: string }
}

const refuse = (): never => { throw new Refused('Check the component settings and try again') }
const own = (o: Record<string, unknown>, k: string) => Object.hasOwn(o, k) ? o[k] : undefined

// Projected values are a single conflict unit. Never take source text from the panel.
// Keep the original spelling, order and trivia of surviving nodes, even on a move.
export function structured(text: string, root: Node, project: PanelOptions['project']) {
  const raw = (n: Node) => text.slice(n.offset, n.offset + n.length)
  function view(input: unknown) {
    try {
      const result = project(input)
      if (!object(result)) return refuse()
      return JSON.stringify(result)
    } catch { return refuse() }
  }
  const value = view(parseJson(raw(root)))
  function render(node: Node, old: unknown, next: unknown): string {
    if (JSON.stringify(old) === JSON.stringify(next)) return raw(node)
    const children = node.children ?? []
    const slice = (a: Node, b: Node) => text.slice(a.offset + a.length, b.offset)
    const first = children[0], last = children.at(-1)
    const gap = first ? text.slice(node.offset + 1, first.offset) : ''
    const end = last ? text.slice(last.offset + last.length, node.offset + node.length - 1) : ''
    const sep = first && children[1] ? slice(first, children[1]) : ',' + (gap || ' ')
    function join(parts: string[]) {
      return parts.map((p, i) => {
        if (!i) return p
        const a = children[i - 1], b = children[i]
        return (a && b ? slice(a, b) : sep) + p
      }).join('')
    }
    if (object(old) && object(next) && node.type === 'object') {
      const parts: string[] = []
      const seen = new Set<string>()
      for (const prop of children) {
        const key: unknown = prop.children?.[0]?.value
        const child = prop.children?.[1]
        if (typeof key !== 'string' || !child) return refuse()
        seen.add(key)
        if (!Object.hasOwn(old, key)) {
          if (Object.hasOwn(next, key)) return refuse()
          parts.push(raw(prop))
        } else if (Object.hasOwn(next, key)) {
          parts.push(text.slice(prop.offset, child.offset) + render(child, old[key], next[key]))
        }
      }
      for (const [k, item] of Object.entries(next))
        if (!seen.has(k)) parts.push(JSON.stringify(k) + ': ' + JSON.stringify(item))
      return '{' + gap + join(parts) + end + '}'
    }
    if (Array.isArray(old) && Array.isArray(next) && node.type === 'array') {
      if (children.length !== old.length) return refuse()
      const index = new Map<string, number>()
      const keyed = [...old, ...next].some(object)
      function id(item: unknown) {
        const key = object(item) && own(item, 'id')
        return typeof key === 'string' && key ? key : refuse()
      }
      if (keyed) {
        old.forEach((v, i) => index.set(id(v), i))
        if (index.size !== old.length || new Set(next.map(id)).size !== next.length) return refuse()
      }
      const parts = next.map((item, i) => {
        const at = keyed ? index.get(id(item)) : i
        const child = at === undefined ? undefined : children[at]
        return child && at !== undefined ? render(child, old[at], item) : JSON.stringify(item)
      })
      return '[' + gap + join(parts) + end + ']'
    }
    if (object(old) || Array.isArray(old)) return refuse()
    return JSON.stringify(next)
  }
  return {
    value, from: root.offset, to: root.offset + root.length,
    encode(sent: unknown) {
      if (typeof sent !== 'string') return refuse()
      const errors: ParseError[] = []
      const tree = parseTree(sent, errors, { disallowComments: true, allowTrailingComma: false })
      if (!tree || errors.length) return refuse()
      rejectDuplicates(tree)
      const next = parseJson(sent)
      if (view(next) !== sent) return refuse()
      const result = render(root, parseJson(value), next)
      if (view(parseJson(result)) !== sent) return refuse()
      return result
    },
  }
}
