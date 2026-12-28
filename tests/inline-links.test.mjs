import { test } from 'node:test'
import assert from 'node:assert/strict'
import { describe, isDescribed, problem } from '../packages/vite-plugin/dist/describe.js'
import { validLink } from '../packages/vite-plugin/dist/link-address.js'
import { articleLinks, checkLinkField, projectLinkField, checkLinks, linkIdentity, linkTargets, reference } from '../packages/vite-plugin/dist/inline-links.js'
import { projectMedia } from '../packages/vite-plugin/dist/article-media.js'

test('internal destinations have unique identities within groups and local, unambiguous addresses', () => {
  const id = 'West / 海#(5)%'
  const ref = reference('birds', id)
  assert.deepEqual(linkIdentity(ref), { kind: 'birds', id })
  const item = { id, label: 'Wetlands', href: '/parks/#west' }
  const routes = { birds: new Map([[id, '/birds/swift']]) }
  const targets = linkTargets({ birds: true, parks: [item] }, routes)
  assert.equal(targets[ref].href, '/birds/swift')
  assert.equal(targets[reference('parks', id)].href, item.href)
  assert.throws(() => linkTargets({ birds: [item] }, routes))
  assert.throws(() => linkTargets({ parks: [item, item] }))
  assert.throws(() => linkTargets({ unknown: true }, routes))
  for (const href of ['//elsewhere', 'javascript:example', '/_REF', '/_ref/a/b', '/a/../b'])
    assert.throws(() => linkTargets({ parks: [{ ...item, href }] }))
  for (const bad of ['/_ref', '/_REF/a/b', '/_ref/a/%', '/_ref/a/%41', '/_ref/a/b/c', '/_ref/a/b?c', '/_ref/a/b#c#d', '/_ref/a/b#'])
    assert.throws(() => articleLinks('[x](' + bad + ')', {}))
  for (const raw of ['<a href="/_ref">', '[x][ref]\n\n[ref]: /_ref/a/b', '[**![x](/_ref/a/b)**](/_ref/a/c)'])
    assert.throws(() => articleLinks(raw, {}))
})

test('retired links keep formatted words in context, including around media and inside hidden blocks', () => {
  const ref = '/_ref/archives/closed'
  const link = '[1. hello](' + ref + ')'
  const off = '~~~aux-off\r\n' + link + '\r\n~~~'
  assert.deepEqual(articleLinks('First\r\n\r\n' + off).uses, [{ ref, line: 4, hidden: true }])
  assert.throws(() => projectMedia(off.replace(ref, '/_ref/a/%'), true, undefined, {}), /valid internal link/)
  checkLinks(off, link, {})
  assert.throws(() => checkLinks(link, link + '\n\n' + off, {}), /available/)
  assert.equal(articleLinks(link, {}).markdown, '1\\. hello')
  assert.equal(articleLinks('[*a*](' + ref + ')*b*', {}).markdown, '*a*_b_')
  const quote = '> [a\n> b](' + ref + ')'
  const source = quote + '\n\n```aux-media\n[]\n```\n\n' + link
  assert.deepEqual(projectMedia(source, true, undefined, {}), [
    { markdown: '> a\n> b\n\n' }, { media: [] }, { markdown: '\n\n1\\. hello' },
  ])
  assert.equal(projectMedia(link, true), link)
})

test('link fields resolve only explicit choices and never expose unavailable references', () => {
  const { rules } = describe({ one: { type: 'link' }, many: { type: 'link', many: true } })
  const one = rules.get('one'), many = rules.get('many')
  assert.ok(isDescribed(one) && isDescribed(many))
  assert.equal(isDescribed({ ...many, of: {} }), false)
  const base = reference('places', 'Sea#west')
  const anchored = base + '#hours'
  const targets = linkTargets({ places: [{ id: 'Sea#west', label: 'Pier', href: '/pier' },
    { id: 'fixed', label: 'Tide', href: '/pier#tide' }] })
  assert.deepEqual(linkIdentity(anchored), { kind: 'places', id: 'Sea#west' })
  assert.equal(articleLinks('[Open](' + anchored + ')', targets).markdown, '[Open](/pier#hours)')
  assert.equal(projectLinkField(one, anchored, targets), '/pier#hours')
  assert.equal(projectLinkField(one, anchored), '')
  assert.equal(projectLinkField(one, '/_ref/places/%', targets), '')
  assert.equal(projectLinkField(one, '/_ref/places/fixed#extra', targets), '')
  assert.throws(() => checkLinkField(one, '', '/_ref/places/fixed#extra', targets), /available/)
  const literal = { href: '/pier?x=1#hours' }
  const gone = { label: 'My label', href: '/_ref/places/gone' }
  const old = JSON.stringify([gone, literal])
  assert.deepEqual(projectLinkField(many, JSON.stringify([{ ...gone, secret: 'private' }, literal]), targets),
    [{ label: 'My label', href: '' }, literal])
  checkLinkField(many, old, JSON.stringify([literal, { ...gone, label: 'Changed' }]), targets)
  assert.throws(() => checkLinkField(many, old, JSON.stringify([gone, gone]), targets), /available/)
  assert.throws(() => checkLinkField(one, base, anchored, {}), /available/)
  for (const bad of ['//host', 'https://', 'https:///host', 'javascript:alert(1)', 'mailto:', 'tel:word', '/\\bad']) {
    assert.ok(!validLink(bad), bad)
    assert.ok(problem(one, bad))
    assert.ok(problem(many, JSON.stringify([{ href: bad }])))
  }
  for (const good of ['https://localhost:3333/a#b', '/', '#top', 'mailto:hi@site.example',
    'mailto:a@x.com,b@y.com?subject=Hi', 'mailto:?subject=Hello', 'tel:+4512345678']) {
    assert.ok(validLink(good), good)
    assert.equal(problem(one, good), undefined)
  }
})
