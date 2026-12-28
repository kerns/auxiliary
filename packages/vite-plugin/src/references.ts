import { imageRules } from './images.js'
import { placements } from './placements.js'
import { DuplicateKey, ReferenceProblem, type Problem } from './errors.js'
export { ReferenceProblem } from './errors.js'
import type { Mention } from './mentions.js'
import { describe, isLinkField, Refused, shownRows, type Rules } from './describe.js'
import { articleLinks, linkIdentity, reserved } from './inline-links.js'
import { parseJson, object, array } from './json.js'
import { lstat, readFile } from 'node:fs/promises'
import { extname, isAbsolute, resolve } from 'node:path'
import { operation } from './log.js'
import { Conflict, decode, digest, projectFile, sourceFile, sources, validIdentity as valid } from './source.js'
import { root as openRoot } from '@openclaw/fs-safe/root'
import { FsSafeError } from '@openclaw/fs-safe/errors'
import type { Values } from './fields.js'

export const rulesFile = 'auxiliary.refs.json'
type Publication = string | { field: string; equals: string }
type Group = { directory: string; extension: string; identity?: string; published?: Publication }
type Rule = { file: string; field: string; kind: string }
type List = Rule & { role: 'selection' | 'order' }
type LinkSource = { file: string } | { kind: string }
type LinkField = LinkSource & { field: string; many: boolean }
type Target = { kind: string; id: string; file: string; revision: string; eligible: boolean }

export async function hasRules(root: string) {
  return lstat(resolve(root, rulesFile)).then(
    () => true,
    (error) => {
      if (error.code === 'ENOENT') return false
      throw error
    },
  )
}

const relativePath = (s: unknown): s is string =>
  valid(s) &&
  !isAbsolute(s) &&
  !s.includes('\\') &&
  s.split('/').every((part) => !!part && part !== '.' && part !== '..')

type IdentityRow =
  | { file: string; status: 'present' | 'duplicate'; id: string }
  | { file: string; status: 'missing'; reason: 'no-front-matter' | 'absent' }
  | { file: string; status: 'invalid'; reason: 'not-text' | 'invalid-text' }
  | { file: string; status: 'unreadable'; reason: 'too-large' | 'read-failed' | 'duplicate-key' | 'invalid-document' }

/** Before declarations exist, check one explicit collection scope without inferring membership. */
export function inspectIdentities(root: string, scope: {
  directory: string; extension: '.md' | '.mdx' | '.json'; identity?: string
}) {
  return operation(root, 'ids.inspect', undefined, async () => {
    const { directory, extension, identity = 'id' } = scope
    if (!isAbsolute(root) || !relativePath(directory))
      throw Error('Choose a directory relative to the project root')
    if (!['.md', '.mdx', '.json'].includes(extension) || !valid(identity) ||
        (identity === 'body' && extension !== '.json'))
      throw Error('Choose .md, .mdx or .json and a top-level identity field outside Markdown prose')
    const project = await openRoot(root, { symlinks: 'reject', hardlinks: 'reject' })
    const rows: IdentityRow[] = []
    const owners = new Map<string, Extract<IdentityRow, { id: string }>>()
    for await (const path of sources(root, resolve(root, directory), extension)) {
      const { path: file } = projectFile(root, path)
      // Check the opened file. A path refusal invalidates the entire report.
      const input = await project.read(file).catch((error: unknown) => {
        if (error instanceof FsSafeError && ['read-failed', 'permission-denied', 'too-large'].includes(error.code)) {
          rows.push({ file, status: 'unreadable', reason: error.code === 'too-large' ? 'too-large' : 'read-failed' })
          return undefined
        }
        throw Error('Cannot safely read ' + JSON.stringify(file) + '. Check the path and retry.')
      })
      if (!input) continue
      let document
      try {
        document = decode(input.buffer, extension)
      } catch (error) {
        rows.push({ file, status: 'unreadable', reason: error instanceof DuplicateKey ? 'duplicate-key' : 'invalid-document' })
        continue
      }
      const entry = document.entries().find(([key]) => key === identity)
      if (!entry) {
        rows.push({ file, status: 'missing', reason: document.hasFrontMatter === false ? 'no-front-matter' : 'absent' })
        continue
      }
      const id = entry[1]
      if (!valid(id)) {
        rows.push({ file, status: 'invalid', reason: typeof id === 'string' ? 'invalid-text' : 'not-text' })
        continue
      }
      const first = owners.get(id)
      const row: IdentityRow = { file, id, status: first ? 'duplicate' : 'present' }
      if (first) first.status = 'duplicate'
      else owners.set(id, row)
      rows.push(row)
    }
    const status = !rows.length ? 'empty'
      : rows.some(row => row.status === 'unreadable') ? 'incomplete'
      : rows.some(row => row.status !== 'present') ? 'issues' : 'ok'
    return { directory, extension, identity, status, rows } as const
  }, report => report.rows.length, report => report.status === 'ok' ? 'ok' : 'rejected')
}

function shape(obj: unknown, keys: string[]): obj is Record<string, unknown> {
  return (
    object(obj) && Object.keys(obj).every((k) => keys.includes(k))
  )
}

function publication(rule: unknown): Publication | undefined {
  if (rule === undefined || valid(rule)) return rule
  if (!shape(rule, ['field', 'equals']) || !valid(rule.field) || !valid(rule.equals))
    throw Error('Expected a boolean field name or a text field and equals in ' + rulesFile)
  return { field: rule.field, equals: rule.equals }
}

const publicationField = (rule?: Publication) => typeof rule === 'string' ? rule : rule?.field

function eligible(rule: Publication, value: unknown, path: string) {
  if (typeof rule === 'string') {
    if (typeof value === 'boolean') return value
  } else if (valid(value)) return value === rule.equals
  throw Error('Check visibility in ' + path)
}

// A private draft must also stay out of any declared set of published targets.
export async function checkDraftTarget(
  root: string, path: string, identity: string, field: (name: string) => { value: unknown },
) {
  if (!(await hasRules(root))) return
  const { groups } = await rules(root)
  for (const [, group] of groups) {
    if (!path.startsWith(group.directory + '/') || !path.endsWith(group.extension)) continue
    const key = publicationField(group.published)
    if ((group.identity ?? 'id') !== identity || !group.published || !key ||
        eligible(group.published, field(key).value, path))
      throw Error('Reference rules must exclude drafts in ' + group.directory)
  }
}

export async function rulesRevision(root: string) {
  if (!(await hasRules(root))) return undefined
  const file = resolve(root, rulesFile)
  await sourceFile(root, file, []).checkFile()
  return digest(await readFile(file))
}

async function rules(root: string) {
  const file = resolve(root, rulesFile)
  await sourceFile(root, file, []).checkFile()
  const { text, revision } = decode(await readFile(file), '.json')
  const config = parseJson(text)
  if (
    !shape(config, ['targets', 'uses', 'lists', 'prose', 'linkFields']) ||
    (config.lists !== undefined && !array(config.lists)) ||
    (config.prose !== undefined && !array(config.prose)) ||
    (config.linkFields !== undefined && !array(config.linkFields)) ||
    !object(config.targets) ||
    !array(config.uses)
  )
    throw Error('Check targets and uses in ' + rulesFile)
  const groups = new Map<string, Group>()
  for (const [kind, group] of Object.entries(config.targets)) {
    if (!shape(group, ['directory', 'extension', 'identity', 'published']))
      throw Error('Check target group in ' + rulesFile)
    const published = publication(group.published)
    const field = publicationField(published)
    if (
      !/^[a-zA-Z][a-zA-Z0-9_-]*$/.test(kind) ||
      typeof group.extension !== 'string' ||
      !relativePath(group.directory) ||
      !['.md', '.mdx', '.json'].includes(group.extension) ||
      (group.extension !== '.json' && (group.identity === 'body' || field === 'body')) ||
      (group.identity !== undefined && !valid(group.identity)) ||
      field === (group.identity ?? 'id')
    )
      throw Error('Check target group in ' + rulesFile)
    groups.set(kind, {
      directory: group.directory,
      extension: group.extension,
      ...(group.identity && { identity: group.identity }),
      ...(published && { published }),
    })
  }
  const uses: Rule[] = []
  const seen = new Set<string>()
  for (const use of config.uses) {
    if (
      !shape(use, ['file', 'field', 'kind']) ||
      !relativePath(use.file) ||
      !valid(use.field) ||
      (use.field === 'body' && extname(use.file).toLowerCase() !== '.json') ||
      typeof use.kind !== 'string' ||
      !groups.has(use.kind)
    )
      throw Error('Check use in ' + rulesFile)
    const key = JSON.stringify([use.file, use.field])
    if (seen.has(key)) throw Error('Duplicate use in ' + rulesFile)
    seen.add(key)
    uses.push({ file: use.file, field: use.field, kind: use.kind })
  }
  const lists: List[] = []
  for (const list of config.lists ?? []) {
    if (!shape(list, ['file', 'field', 'kind', 'role']) ||
        !relativePath(list.file) || !list.file.endsWith('.json') || !valid(list.field) ||
        !valid(list.kind) || !groups.has(list.kind) || (list.role !== 'selection' && list.role !== 'order'))
      throw Error('Check list in ' + rulesFile)
    const key = JSON.stringify([list.file, list.field])
    if (seen.has(key)) throw Error('Duplicate use in ' + rulesFile)
    seen.add(key)
    lists.push({ file: list.file, field: list.field, kind: list.kind, role: list.role })
  }
  const prose: LinkSource[] = []
  const folders = new Set<string>()
  const files = new Set<string>()
  for (const source of config.prose ?? []) {
    if (shape(source, ['file']) && relativePath(source.file) && source.file.endsWith('.md') && !files.has(source.file)) {
      files.add(source.file)
      prose.push({ file: source.file })
    } else if (shape(source, ['kind']) && valid(source.kind)) {
      const group = groups.get(source.kind)
      if (group?.extension !== '.md' || folders.has(group.directory)) throw Error('Check prose kind in ' + rulesFile)
      folders.add(group.directory)
      prose.push({ kind: source.kind })
    } else throw Error('Check prose in ' + rulesFile)
  }
  for (const folder of folders)
    for (const file of files)
      if (file.startsWith(folder + '/')) throw Error('Duplicate prose source in ' + rulesFile)
  const linkFields: LinkField[] = []
  for (const item of config.linkFields ?? []) {
    if (!shape(item, ['file', 'kind', 'field', 'many']) || !valid(item.field) || item.field === '__proto__' ||
        (item.many !== undefined && typeof item.many !== 'boolean'))
      throw Error('Check link field in ' + rulesFile)
    const field = item.field
    const many = item.many === true
    let extension: string
    if (relativePath(item.file) && !('kind' in item)) {
      extension = extname(item.file).toLowerCase()
      const key = JSON.stringify([item.file, field])
      if (seen.has(key)) throw Error('Duplicate use in ' + rulesFile)
      seen.add(key)
      linkFields.push({ file: item.file, field, many })
    } else if (valid(item.kind) && !('file' in item)) {
      const group = groups.get(item.kind)
      if (!group || linkFields.some(source => 'kind' in source && source.kind === item.kind && source.field === field))
        throw Error('Check link field kind in ' + rulesFile)
      extension = group.extension
      linkFields.push({ kind: item.kind, field, many })
    } else throw Error('Check link field source in ' + rulesFile)
    if (!['.json', '.md', '.mdx'].includes(extension) || (extension === '.json' ? many : field === 'body'))
      throw Error('Check link field format in ' + rulesFile)
  }
  for (const source of linkFields) {
    if (!('kind' in source)) continue
    const group = groups.get(source.kind)
    if (group && [...uses, ...lists, ...linkFields].some(other => 'file' in other && other.field === source.field &&
        other.file.startsWith(group.directory + '/') && extname(other.file).toLowerCase() === group.extension))
      throw Error('Duplicate link field source in ' + rulesFile)
  }
  return { groups, uses, lists, prose, linkFields, revision }
}

// The CLI scans declarations on disk without loading Vite. Check both directions
// so a retired field cannot keep reporting uses and a new one cannot go unseen.
export function checkLinkFields(
  references: { linkFields: readonly LinkField[] }, source: LinkSource, rules: Rules | undefined,
) {
  const expected = new Map<string, boolean>()
  for (const item of references.linkFields) {
    if ('file' in source ? 'file' in item && item.file === source.file : 'kind' in item && item.kind === source.kind)
      expected.set(item.field, item.many)
  }
  const owner = 'file' in source ? source.file : source.kind
  for (const [field, rule] of rules ?? []) {
    if (!isLinkField(rule)) continue
    if (expected.get(field) !== (rule.kind === 'list'))
      throw Error('Check linkFields in ' + rulesFile + ' for ' + owner + ' → ' + field)
    expected.delete(field)
  }
  if (expected.size)
    throw Error('Unexpected linkFields in ' + rulesFile + ' for ' + owner + ': ' + [...expected.keys()].join(', '))
}

function resolveUses(groups: Map<string, Group>, targets: Target[], uses: (Rule & { id: string })[]) {
  const index = new Map<string, Target[]>()
  const diagnostics: Problem[] = []
  for (const target of targets) {
    const matches = index.get(target.id) ?? []
    matches.push(target)
    index.set(target.id, matches)
  }
  for (const [id, matches] of index) {
    for (const kind of new Set(matches.map((item) => item.kind))) {
      const candidates = matches.filter((item) => item.kind === kind).map((item) => item.file)
      if (candidates[0] !== undefined && candidates.length > 1)
        diagnostics.push({
          code: 'duplicate',
          kind,
          id,
          file: candidates[0],
          field: groups.get(kind)?.identity ?? 'id',
          candidates,
        })
    }
  }
  const resolved = uses.map((use) => {
    const all = index.get(use.id) ?? []
    const matches = all.filter((t) => t.kind === use.kind)
    const code = !all.length
      ? 'missing'
      : !matches[0]
        ? 'wrong-kind'
        : matches.length > 1
          ? 'ambiguous'
          : !matches[0].eligible
            ? 'unpublished'
            : undefined
    if (code)
      diagnostics.push({ ...use, code, candidates: (matches.length ? matches : all).map((t) => t.file) })
    return { ...use, target: code ? null : matches[0]?.file ?? null }
  })
  return { uses: resolved, diagnostics }
}

// Rebuild from source. Never execute site code, follow a guessed slug or persist a second index.
type Patch = { file: string; changes: Values; publication?: string | undefined }
async function scan(root: string, patch?: Patch, declared?: Awaited<ReturnType<typeof rules>>) {
  const config = declared ?? await rules(root)
  const targets: Target[] = []
  const revisions = [config.revision]
  const proposed: Target[] = []
  const owners = new Set<string>()
  for (const [kind, { directory, extension, identity = 'id', published }] of config.groups) {
    const field = publicationField(published)
    for await (const file of sources(root, resolve(root, directory), extension)) {
      const source = sourceFile(root, file, field ? [identity, field] : [identity])
      if (owners.has(source.path)) throw Error('Overlapping reference groups at ' + source.path)
      owners.add(source.path)
      const { data, revision } = await source.read()
      revisions.push(source.path, revision)
      const id = data[identity]
      if (!valid(id)) throw Error('Check identity in ' + source.path)
      const target = {
        kind,
        file: source.path,
        id,
        revision,
        eligible: published && field ? eligible(published, data[field], source.path) : true,
      }
      targets.push(target)
      if (patch?.file === source.path) {
        if (Object.hasOwn(patch.changes, identity) && patch.changes[identity] !== id)
          throw Error('Permanent IDs are read-only')
        if (published && field && Object.hasOwn(patch.changes, field)) {
          if (patch.changes[field] !== data[field] && patch.publication !== field)
            throw new Refused('Use the site’s publication workflow to change ' + field)
          proposed.push({ ...target, eligible: eligible(published, patch.changes[field], source.path) })
          continue
        }
      }
      proposed.push(target)
    }
  }
  // Multiple fields in one file must be read from the same bytes.
  const inputs = new Map<string, string[]>()
  for (const { file, field } of config.uses) {
    const keys = inputs.get(file) ?? []
    keys.push(field)
    inputs.set(file, keys)
  }
  const records = new Map<string, Values>()
  const targetRevisions = new Map(targets.map((t) => [t.file, t.revision]))
  for (const [file, fields] of inputs) {
    const { data, revision } = await sourceFile(root, resolve(root, file), fields).read()
    if (targetRevisions.has(file) && targetRevisions.get(file) !== revision)
      throw new Conflict('Source changed while resolving references')
    revisions.push(file, revision)
    records.set(file, data)
  }
  const uses = []
  for (const rule of config.uses) {
    const { file, field } = rule
    const data = records.get(file)
    if (!data || !valid(data[field])) throw Error('Expected reference text in ' + file)
    uses.push({ ...rule, id: data[field] })
  }
  const before = resolveUses(config.groups, targets, uses)
  if (patch) {
    const after = resolveUses(
      config.groups,
      proposed,
      uses.map((use) => {
        if (use.file !== patch.file || !Object.hasOwn(patch.changes, use.field)) return use
        const id = patch.changes[use.field]
        if (!valid(id)) throw Error('Expected a permanent reference ID')
        return { ...use, id }
      }),
    )
    const existing = new Set(before.diagnostics.map((p) => JSON.stringify(p)))
    const introduced = after.diagnostics.find((p) => !existing.has(JSON.stringify(p)))
    if (introduced) throw new ReferenceProblem(introduced)
  }
  return {
    rulesRevision: config.revision,
    groups: Object.fromEntries(config.groups),
    lists: config.lists,
    linkFields: config.linkFields,
    revision: digest(JSON.stringify(revisions)),
    coverage: 'Declared top-level fields on disk only',
    targets,
    ...before,
  }
}

// The caller logs the complete operation, including any consistency reread.
export async function readReferences(root: string) {
  if (!isAbsolute(root)) throw Error('Use an absolute project root')
  if (!(await hasRules(root))) throw Error('Declare targets and uses in ' + rulesFile)
  return scan(root)
}

export function inspectReferences(root: string) {
  return operation(
    root,
    'refs.inspect',
    rulesFile,
    () => readReferences(root),
    (r) => r.targets.length,
    (r) => (r.diagnostics.length ? 'invalid-reference' : 'ok'),
  )
}

// Optional occurrences inform the editor. They never add a publication constraint
// or put unrelated list and article reads on every save.
async function occurrences(
  root: string, config: Awaited<ReturnType<typeof rules>>, report: Awaited<ReturnType<typeof scan>>,
  kind: string, id: string,
) {
  const owners = new Map(report.targets.map(t => [t.file, t]))
  const checked = config.uses.filter(rule => rule.kind === kind).map(rule => rule.file + ' → ' + rule.field)
  const incomplete: string[] = []
  const mentions: Mention[] = []
  const excludedKinds = new Set<string>()
  const revisions = new Map<string, string>()
  async function read(
    file: string, location: string, visit: (source: ReturnType<typeof decode>) => void, fields?: Rules, media?: string,
  ) {
    try {
      const path = resolve(root, file)
      const source = sourceFile(root, path, [])
      await source.checkFile()
      const data = decode(await readFile(path), source.format, media, undefined, fields)
      const pinned = revisions.get(file) ?? owners.get(file)?.revision
      if (pinned && pinned !== data.revision) throw new Conflict('Sources changed. Check uses again')
      revisions.set(file, data.revision)
      visit(data)
      checked.push(location)
    } catch (error) {
      if (error instanceof Conflict) throw error
      incomplete.push(location)
    }
  }

  for (const { file, field, role, kind: group } of config.lists) {
    if (group !== kind) continue
    await read(file, file + ' → ' + field, ({ text }) => {
      const data = parseJson(text)
      const rows = object(data) && data[field]
      if (!array(rows)) throw Error()
      const excluded = owners.get(file)?.eligible === false
      rows.forEach((value, index) => {
        if (value === id) mentions.push({ file, field, role, index, excluded })
      })
      if (!rows.every(valid)) throw Error()
    })
  }
  for (const source of config.prose) {
    const files = 'file' in source ? [source.file] : report.targets.filter(t => t.kind === source.kind).map(t => t.file)
    for (const file of files) {
      await read(file, file, ({ field }) => {
        const excluded = owners.get(file)?.eligible === false
        for (const { ref, line, hidden } of articleLinks(String(field('body').value)).uses) {
          const target = linkIdentity(ref)
          if (!config.groups.has(target.kind)) excludedKinds.add(target.kind)
          if (target.kind === kind && target.id === id) mentions.push({ file, role: 'link', line, hidden, excluded })
        }
      })
    }
  }
  // The media declaration is also the CLI's source of truth for card destinations.
  const catalog = await imageRules(root)
  const linkedCollections = Object.entries(catalog?.destinations ?? {})
  for (const [file, field] of linkedCollections) {
    await read(file, file + ' → ' + field, data => {
      const rows = placements(String(data.field(field).value), 'read')
      rows.forEach(({ destination }, index) => {
        if (!destination || !reserved(destination)) return
        const target = linkIdentity(destination)
        if (!config.groups.has(target.kind)) excludedKinds.add(target.kind)
        if (target.kind === kind && target.id === id)
          mentions.push({ file, field, index, role: 'link', hidden: false, excluded: owners.get(file)?.eligible === false })
      })
    }, undefined, field)
  }
  for (const source of config.linkFields) {
    const { field, many } = source
    const { rules } = describe({ [field]: { type: 'link', many } })
    const rule = rules.get(field)
    const files = 'file' in source ? [source.file] : report.targets.filter(t => t.kind === source.kind).map(t => t.file)
    for (const file of files) {
      await read(file, file + ' → ' + field, data => {
        const value = data.field(field)
        if (value.problem || typeof value.value !== 'string') throw Error()
        const excluded = owners.get(file)?.eligible === false
        function visit(href: string, index?: number) {
          if (!reserved(href)) return
          const target = linkIdentity(href)
          if (!config.groups.has(target.kind)) excludedKinds.add(target.kind)
          if (target.kind === kind && target.id === id)
            mentions.push({ file, role: 'link', field, ...(index !== undefined && { index }), hidden: false, excluded })
        }
        if (rule?.kind !== 'list') return visit(value.value)
        shownRows(value.value, rule).forEach((row, index) => {
          if (typeof row !== 'string' && typeof row.href === 'string') visit(row.href, index)
        })
      }, rules)
    }
  }
  // Recheck the same inputs before reporting. A complete answer is for these bytes only.
  if (catalog?.revision !== (await imageRules(root))?.revision) throw new Conflict('Media declarations changed')
  if (config.lists.length || config.prose.length || config.linkFields.length || linkedCollections.length) {
    for (const [file, revision] of revisions) {
      const path = resolve(root, file)
      try {
        await sourceFile(root, path, []).checkFile()
        if (digest(await readFile(path)) !== revision) throw new Conflict()
      } catch {
        throw new Conflict('Sources changed. Check uses again')
      }
    }
    if ((await readReferences(root)).revision !== report.revision) throw new Conflict('Sources changed. Check uses again')
  }
  return {
    mentions, checked, incomplete, complete: !incomplete.length, excludedKinds: [...excludedKinds],
    impactRevision: digest(JSON.stringify([report.revision, catalog?.revision, ...revisions, incomplete])),
  }
}

// The same ID can exist in several kinds. Wrong-kind candidates are evidence,
// not links to the requested target. Use the same resolver as build and save.
export function referenceImpact(root: string, kind: string, id: string) {
  return operation(
    root,
    'refs.impact',
    rulesFile,
    async () => {
      if (!valid(id)) throw Error('Expected a permanent reference ID')
      if (!isAbsolute(root)) throw Error('Use an absolute project root')
      if (!(await hasRules(root))) throw Error('Declare targets and uses in ' + rulesFile)
      const config = await rules(root)
      const report = await scan(root, undefined, config)
      if (!Object.hasOwn(report.groups, kind)) throw Error('Undeclared reference kind')
      const same = (entry: { kind: string; id: string }) => entry.kind === kind && entry.id === id
      const targets = report.targets.filter(same)
      const problems = report.diagnostics.filter(same)
      const uses = report.uses.filter(same).map((use) => ({
        ...use,
        status:
          problems.find((d) => d.code !== 'duplicate' && d.file === use.file && d.field === use.field)
            ?.code ?? 'ok',
      }))
      const wrongKind = report.diagnostics.filter(
        (d) => d.id === id && d.kind !== kind && d.code === 'wrong-kind' && targets.length,
      )
      const status = !targets[0]
        ? 'missing'
        : targets.length > 1
          ? 'ambiguous'
          : targets[0].eligible
            ? 'eligible'
            : 'excluded'
      return {
        kind,
        id,
        status,
        targets,
        uses,
        problems,
        wrongKind,
        otherProblems: report.diagnostics.length - problems.length - wrongKind.length,
        revision: report.revision,
        publicationRule: report.groups[kind]?.published ?? null,
        ...await occurrences(root, config, report, kind, id),
        coverage:
          'Declared fields, lists and internal links in Markdown, link fields and media destinations on disk only. Excludes automatic membership, ordinary URLs, undeclared groups, site code and browser drafts.',
      }
    },
    (result) => result.uses.length + result.mentions.length,
    (r) => (!r.complete || r.status === 'missing' || r.status === 'ambiguous' ? 'error' : 'ok'),
  )
}

export async function checkReferences(root: string, file: string, changes: Values, publication?: string) {
  return operation(root, 'refs.check', file, async () => (await scan(root, { file, changes, publication })).revision)
}
