import { fromMarkdown } from 'mdast-util-from-markdown'
import { toMarkdown } from 'mdast-util-to-markdown'
import type { RootContent } from 'mdast'
import { hiddenBlocks } from './article-blocks.js'
import { reserved, validLink } from './link-address.js'
import { Refused, shownRows, type LinkRule } from './describe.js'
import { object, text } from './json.js'

export type Destinations = Record<string, { href: string; label: string }>
export { reserved } from './link-address.js'
const anchor = /^#[A-Za-z0-9_-]+$/
const group = /^[A-Za-z][A-Za-z0-9_-]*$/
const segment = (id: string) => encodeURIComponent(id).replace(/[!'()*]/g, c =>
  '%' + c.charCodeAt(0).toString(16).toUpperCase())

export function reference(kind: string, id: string) {
  if (!group.test(kind) || !id || id !== id.trim() || /[\r\n\0]/.test(id) || id === '.' || id === '..')
    throw Error('Use a collection name and permanent ID for an inline link')
  return '/_ref/' + kind + '/' + segment(id)
}

// The ID can contain an encoded #. Split the raw address before decoding it.
export function splitReference(url: string) {
  const at = url.indexOf('#')
  return at < 0 ? { ref: url, fragment: '' } : { ref: url.slice(0, at), fragment: url.slice(at) }
}

export function linkIdentity(url: string) {
  const { ref, fragment } = splitReference(url)
  if (fragment && !anchor.test(fragment)) throw new Refused('Choose a valid anchor')
  const [, , kind, encoded] = ref.split('/')
  try {
    if (kind && encoded) {
      const id = decodeURIComponent(encoded)
      if (reference(kind, id) === ref) return { kind, id }
    }
  } catch {
    // Refuse malformed escapes without echoing private text.
  }
  throw new Refused('Choose a valid internal link')
}

export function resolveReference(url: string, destinations?: Destinations) {
  const { ref, fragment } = splitReference(url)
  const target = destinations && Object.hasOwn(destinations, ref) ? destinations[ref] : undefined
  if (!target || (fragment && (target.href.includes('#') || !anchor.test(fragment)))) return
  return { label: target.label, href: target.href + fragment }
}

// Both the visitor module and the draft preview see only projected, described keys.
export function projectLinkField(rule: LinkRule, value: unknown, destinations?: Destinations) {
  function address(href: unknown) {
    if (!text(href) || !validLink(href)) return ''
    return reserved(href) ? resolveReference(href, destinations)?.href ?? '' : href
  }
  if (rule.kind === 'text') return address(value)
  return shownRows(value, rule).flatMap(row => text(row) ? [] : [{ ...row, href: address(row.href) }])
}

export function localDestination(href: string) {
  return !reserved(href) && /^\/(?:[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*\/?)?(?:#[A-Za-z0-9_-]+)?$/.test(href)
}

export function isDestinations(value: unknown): value is Destinations {
  return object(value) && Object.entries(value).every(([ref, item]) => {
    try {
      if (ref.includes('#')) return false
      linkIdentity(ref)
      return object(item) && text(item.href) && localDestination(item.href) && text(item.label)
    } catch {
      return false
    }
  })
}

type Use = { ref: string; line: number; hidden: boolean }

// Keep literal examples literal. Only an inline CommonMark link can name a destination.
export function articleLinks(source: string, destinations?: Destinations) {
  const uses: Use[] = []
  const tree = fromMarkdown(source)
  const hidden = hiddenBlocks(source, tree)
  let result = ''
  let start = 0
  for (const block of tree.children) {
    const off = hidden.get(block.position?.start.offset ?? -1)
    const count = uses.length
    function visit(node: RootContent, parent?: { children: RootContent[] }) {
      if (node.type === 'html' && /\/_ref(?:[/?#"'\s>]|$)/i.test(node.value))
        throw new Refused('Use inline Markdown for internal links')
      if ('children' in node) for (const child of [...node.children]) visit(child, node)
      if (!('url' in node) || !reserved(node.url)) return
      if (node.type !== 'link' || !parent) throw new Refused('Use internal links only in inline Markdown links')
      linkIdentity(node.url)
      uses.push({ ref: node.url, line: (node.position?.start.line ?? 1) +
        (off ? block.position?.start.line ?? 0 : 0), hidden: !!off })
      if (!destinations) return
      const target = resolveReference(node.url, destinations)
      if (target) node.url = target.href
      else parent.children.splice(parent.children.indexOf(node), 1, ...node.children)
    }
    visit(off?.node ?? block)
    if (!destinations || count === uses.length || off) continue
    const from = block.position?.start.offset
    const to = block.position?.end.offset
    if (from === undefined || to === undefined) throw Error('Missing link block offsets')
    result += source.slice(start, from) + toMarkdown(block).replace(/\n$/, '')
    start = to
  }
  return { uses, markdown: result + source.slice(start) }
}

// Exempt only the exact retired addresses already held in this field, once per use.
export function checkReferences(before: string[], after: string[], destinations?: Destinations) {
  const held = new Map<string, number>()
  for (const ref of before) held.set(ref, (held.get(ref) ?? 0) + 1)
  for (const ref of after) {
    if (resolveReference(ref, destinations)) continue
    const left = held.get(ref) ?? 0
    if (!left) throw new Refused('Choose an available internal link')
    held.set(ref, left - 1)
  }
}

export function checkLinks(before: string, after: string, destinations: Destinations) {
  let held: string[] = []
  try {
    held = articleLinks(before).uses.map(use => use.ref)
  } catch { /* No exemptions from an unreadable source. */ }
  checkReferences(held, articleLinks(after).uses.map(use => use.ref), destinations)
}

export function checkLinkField(rule: LinkRule, before: unknown, after: unknown, destinations?: Destinations) {
  function refs(value: unknown) {
    const addresses = rule.kind === 'text' ? [value] : shownRows(value, rule).map(row => !text(row) && row.href)
    return addresses.filter((href): href is string => text(href) && reserved(href))
  }
  const next = refs(after)
  for (const href of next) linkIdentity(href)
  checkReferences(refs(before), next, destinations)
}

export type InlineLinks = Readonly<Record<string, true | readonly { id: string; label: string; href: string }[]>>

export function linkTargets(config: InlineLinks, collections: Record<string, Map<string, string>> = {}) {
  const targets: Destinations = {}
  if (!object(config)) throw Error('Choose groups for inlineLinks')
  for (const [kind, items] of Object.entries(config)) {
    if (!group.test(kind)) throw Error('Choose a group name for inlineLinks')
    const routes = Object.hasOwn(collections, kind) && collections[kind]
    function add(id: string, label: string, href: string) {
      if (!label.trim() || /[\r\n\0]/.test(label) || !localDestination(href))
        throw Error('Use an ID, label and local path for each inline link')
      const ref = reference(kind, id)
      if (Object.hasOwn(targets, ref)) throw Error('Duplicate inline link ID in ' + kind)
      targets[ref] = { label, href }
    }
    if (items === true) {
      if (!routes) throw Error('Unknown inline link collection ' + kind)
      for (const [id, href] of routes) add(id, id, href)
    } else {
      if (routes || !Array.isArray(items)) throw Error('Choose a separate group for site destinations')
      for (const item of items) {
        if (!object(item) || !text(item.id) || !text(item.label) || !text(item.href))
          throw Error('Use an ID, label and local path for each inline link')
        add(item.id, item.label, item.href)
      }
    }
  }
  return targets
}
