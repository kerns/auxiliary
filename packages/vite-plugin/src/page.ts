import { DeclarationFile } from './errors.js'
import type { Destinations } from './inline-links.js'
import { hiddenBlocks } from './article-blocks.js'
import { projectMedia } from './article-media.js'
import { isSourceMetadata } from './image-fields.js'
import { folderKey } from './folders.js'
import { imageFile, imageRules, mediaKey, optionalFields, checkImages, checkTrash } from './images.js'
import { mixedEndings, type Values } from './fields.js'
import { projectLinkField } from './inline-links.js'
import { isLinkField, listRows, listValue, problem, publicRows, Refused, sameValue, type Rules } from './describe.js'
import { parseJson } from './json.js'
import type { Edit } from './markdown.js'
import { resolve } from 'node:path'
import { checkReferences, hasRules, rulesFile } from './references.js'
import { draftDeclaration, existing } from './project-paths.js'
import { writeRevision } from './writer.js'
import { readFile } from 'node:fs/promises'
import { Conflict, decode, digest, fieldProblem, sourceFile } from './source.js'
import { parseTree } from 'jsonc-parser'
import { rejectDuplicates } from './placements.js'
import { operation } from './log.js'
export { Conflict } from './source.js'

// Only explicitly declared multi-picks are intersected with a collection's public IDs.
export type PublicLists = (file: string, field: string) => ReadonlySet<string> | undefined

type Pins = { referenceRevision?: string | undefined; nextRevision?: string | undefined }

/** fixed names the fields a description marks edit: false. Nothing writes them through this store. */
export function pageStore(
  root: string,
  file: string,
  selection: readonly string[] | { publication: string },
  described?: Rules,
  fixed?: ReadonlySet<string>,
  project?: import('./structured.js').PanelOptions['project'],
) {
  // Only the collection's publication workflow opens this single-field store.
  const publication = 'publication' in selection ? selection.publication : undefined
  const fields = 'publication' in selection ? [selection.publication] : selection
  const { path, format, checkFile, read } = sourceFile(root, file, fields, described, project)
  const referencesFor = (changes: Values) => checkReferences(root, path, changes, publication)

  function checkTarget() {
    if (/^auxiliary\/collections\/[^/]+\.json$/i.test(path)) throw new DeclarationFile('collection')
    if (path === rulesFile) throw new DeclarationFile('references')
    if (path === imageFile) throw new DeclarationFile('media')
  }

  function fieldsFor(rules: Awaited<ReturnType<typeof imageRules>>) {
    return [mediaKey(rules?.collections, path), optionalFields(rules, path)] as const
  }

  async function shape() {
    return fieldsFor(await imageRules(root))
  }

  // Discovery returns only names and types. Values stay in the file.
  async function inspect() {
    await checkFile()
    const [media, optional] = await shape()
    const { entries, revision } = decode(await readFile(file), format, media, optional)
    const fields = Object.fromEntries(
      entries()
        .filter(([key]) => format !== '.mdx' || key !== 'body')
        .map(([key, value]) => [
          key,
          key === media && format === '.json'
            ? 'media'
            : typeof value === 'string'
              ? 'string'
              : typeof value === 'boolean'
                ? 'boolean'
                : 'unsupported',
        ]),
    )
    return { revision, fields }
  }

  async function prepare(changes: Values, expected?: string, snapshot?: Buffer) {
    // One spelling per list, however the caller formatted it.
    for (const [key, rule] of described ?? []) {
      const sent = Object.hasOwn(changes, key) ? changes[key] : undefined
      if (rule.kind !== 'list' || typeof sent !== 'string') continue
      // A row that names a key twice proposes two values. Take neither.
      const tree = parseTree(sent)
      try {
        if (tree) rejectDuplicates(tree)
      } catch {
        throw new Refused('Check the rows: ' + key)
      }
      const rows = listRows(sent, rule)
      if (rows) changes[key] = listValue(rows)
    }
    const entries = Object.entries(changes)
    if (
      !entries.length ||
      entries.some(
        ([key, value]) => !fields.includes(key) || (typeof value !== 'string' && typeof value !== 'boolean'),
      )
    )
      throw Error('Invalid field')
    if (!snapshot) await checkFile()
    const bytes = snapshot ?? (await readFile(file))
    const revision = digest(bytes)
    if (expected !== undefined && revision !== expected) throw new Conflict()
    const rules = await imageRules(root)
    const media = mediaKey(rules?.collections, path)
    const optional = optionalFields(rules, path)
    const { field, text, bom, tree, newline, others } = decode(bytes, format, media, optional, described, project)
    if (format === '.md') hiddenBlocks(String(changes.body ?? field('body').value))
    const additions: string[] = []
    const cleared = new Set<number>()

    // All offsets refer to one snapshot. Apply right to left so earlier ranges stay valid.
    const edits: Edit[] = entries.flatMap(([key, value]): Edit[] => {
      const target = field(key)
      if (typeof target.value !== typeof value)
        throw Error('Expected ' + typeof target.value + ' for "' + key + '"')
      const rule = described?.get(key)
      if (!sameValue(rule, value, target.value)) {
        if (fixed?.has(key)) throw new Refused('This field is read-only: ' + key)
        if (target.locked) throw new Refused(target.locked + ': ' + key)
        const why = rule && problem(rule, value, target.value)
        if (why) throw new Refused(why + ': ' + key)
      }
      if (target.patch) {
        try {
          const edit = target.patch(value)
          return edit ? [edit] : []
        } catch (error) {
          // Every refusal names its field.
          if (error instanceof Refused && !error.message.endsWith(': ' + key) && !error.message.includes('"' + key + '"'))
            throw new Refused(error.message + ': ' + key)
          throw error
        }
      }
      if (
        format === '.md' &&
        key === 'body' &&
        target.value !== value &&
        (mixedEndings(String(target.value)) || mixedEndings(String(value)))
      )
        throw Error('Edit mixed or bare CR line endings directly in the Markdown file')
      if ('missing' in target) {
        if (value !== '') additions.push(JSON.stringify(key) + ': ' + target.encode(value))
        return []
      }
      if (
        value === '' &&
        target.value !== '' &&
        optional?.has(key) &&
        (path !== rules?.defaults || key === folderKey || key.endsWith('Title') || isSourceMetadata(key))
      ) {
        cleared.add(target.from)
        return []
      }
      return target.value === value ? [] : [{ from: target.from, to: target.to, text: target.encode(value) }]
    })
    // Remove consecutive properties as a run, taking just one adjoining comma.
    const props = tree?.children ?? []
    if (cleared.size) {
      if (!tree) throw Error('Expected JSON image defaults')
      const removed = (i: number) => cleared.has(props[i]?.children?.[1]?.offset ?? -1)
      for (let i = 0; i < props.length; i++) {
        const first = props[i]
        if (!first || !removed(i)) continue
        const prior = props[i - 1]
        while (i + 1 < props.length && removed(i + 1)) i++
        const after = props[i + 1]
        const last = props[i]
        if (!last) throw Error('Missing property')
        edits.push({
          from: prior ? prior.offset + prior.length : tree.offset + 1,
          to: !prior && after ? text.indexOf(',', last.offset + last.length) + 1 : last.offset + last.length,
          text: '',
        })
      }
    }
    if (additions.length && tree) {
      const at = tree.offset + 1
      const gap = newline + '  '
      edits.push({
        from: at,
        to: at,
        text: gap + additions.join(',' + gap) + (props.length > cleared.size ? ',' : ''),
      })
    }
    if (!edits.length) {
      await checkImages(root, path, field, rules ?? null)
      return { revision, nextRevision: revision }
    }
    let result = text
    let boundary = text.length
    // Two new keys can share a position. The one described first goes first.
    for (const edit of edits.sort(
      (a, b) => b.from - a.from || b.to - a.to || (b.rank ?? 0) - (a.rank ?? 0),
    )) {
      if (edit.to > boundary) throw Error('Overlapping fields')
      result = result.slice(0, edit.from) + edit.text + result.slice(edit.to)
      boundary = edit.from
    }
    const content = bom + result
    const next = decode(Buffer.from(content), format, media, optional, described, project)
    const changed = new Set(entries.map(([key]) => key))
    if (
      entries.some(([key, value]) => !sameValue(described?.get(key), next.field(key).value, value)) ||
      // Every other key must still read from the very same text, and the prose must be where it was.
      (others &&
        (JSON.stringify(others(changed)) !== JSON.stringify(next.others?.(changed)) ||
          (!changed.has('body') && field('body').value !== next.field('body').value)))
    )
      throw Error('Edit would change how the document is parsed')
    const images = await checkImages(root, path, next.field, rules ?? null)
    // A starter collection reserves state even before the site declares references.
    const collection = !publication && format === '.md' && Object.hasOwn(changes, 'state') &&
      changes.state !== field('state').value && /^content\/([a-zA-Z][a-zA-Z0-9_-]*)\//.exec(path)?.[1]
    const checkRelated = async () => {
      if (collection && await existing(root, draftDeclaration(collection)))
        throw new Refused('Use the site’s publication workflow to change state')
      if (rules && path === rules.defaults && entries.some(([key]) => key === folderKey))
        await checkTrash(root, rules, field(folderKey).value, next.field(folderKey).value)
    }
    await checkRelated()
    async function checkOriginals() {
      await checkRelated()
      if (images !== (await checkImages(root, path, next.field)))
        throw new Conflict('Image catalog changed. Review the picture')
    }
    return { content, checkOriginals, revision, nextRevision: next.revision, edits, text }
  }

  async function preview(changes: Values, expected?: string) {
    checkTarget()
    const { revision, nextRevision, edits, text } = await prepare(changes, expected)
    return {
      revision,
      nextRevision,
      referenceRevision: (await hasRules(root)) ? await referencesFor(changes) : undefined,
      edits:
        text === undefined
          ? []
          : edits.map((edit) => ({
              before: text.slice(edit.from, edit.to),
              after: edit.text,
            })),
    }
  }

  async function save(
    changes: Values,
    revision: string,
    guard?: () => Promise<void>,
    { referenceRevision, nextRevision }: Pins = {},
  ) {
    checkTarget()
    const references = await hasRules(root)
    return writeRevision(
      root,
      file,
      revision,
      async (bytes) => {
        const proposed = await prepare(changes, revision, bytes)
        if (nextRevision !== undefined && nextRevision !== proposed.nextRevision)
          throw new Conflict('Proposed result changed. Preview again')
        if (nextRevision !== undefined && references && referenceRevision === undefined)
          throw new Conflict('Supply the reference revision from preview as well')
        const { content, checkOriginals } = proposed
        const snapshot = references ? await referencesFor(changes) : undefined
        if (referenceRevision !== undefined && referenceRevision !== snapshot)
          throw new Conflict('References changed. Preview again')
        return {
          ...(content !== undefined && { content }),
          guard: async () => {
            await guard?.()
            await checkOriginals?.()
            if (references) {
              const current = await referencesFor(changes).catch(() => undefined)
              if (current !== snapshot) throw new Conflict('References changed. Preview again')
            } else if (await hasRules(root)) throw new Conflict('Reference rules changed')
          },
        }
      },
      references ? resolve(root, rulesFile) : undefined,
    )
  }
  return {
    read: () => operation(root, 'read', path, async () => read(...(await shape()))),
    project: (dev = false, links?: Destinations, lists?: PublicLists) =>
      operation(root, 'read', path, async () => {
        const catalog = await imageRules(root)
        const [key, optional] = fieldsFor(catalog)
        const { locked: _locked, problems, ...stored } = await read(key, optional)
        // Never publish a field the file can't supply. Keep the editor reachable to repair it.
        if (!dev && problems[0]) throw Error(path + ': ' + problems[0])
        const data: Record<string, unknown> = { ...stored.data }
        for (const [name, rule] of described ?? []) {
          if (!Object.hasOwn(data, name)) continue
          if (isLinkField(rule)) {
            data[name] = projectLinkField(rule, data[name], links)
            continue
          }
          if (rule.kind !== 'list') continue
          const rows = publicRows(parseJson(String(data[name])), rule) ?? []
          const ids = rule.from && lists?.(path, name)
          data[name] = ids ? rows.filter(id => typeof id === 'string' && ids.has(id)) : rows
        }
        const result = { ...stored, data }
        const markdown = format === '.md'
        const field = key ?? (markdown ? 'body' : undefined)
        if (!field || !Object.hasOwn(result.data, field)) return result
        try {
          const raw = String(result.data[field])
          const value = projectMedia(raw, markdown, key ? undefined : path, links, !!catalog?.destinations[path])
          return { ...result, data: { ...result.data, [field]: value } }
        } catch (error) {
          // Keep the dev editor reachable for source repairs. Never project broken media as code.
          if (!dev) throw error
          return { ...result, data: { ...result.data, [field]: markdown ? '' : [] } }
        }
      }),
    check: () =>
      operation(root, 'check', path, async () => {
        checkTarget()
        await checkFile()
        const { field, revision } = decode(await readFile(file), format, ...(await shape()), described, project)
        for (const key of fields) {
          const missing = fieldProblem(key, field(key), described?.get(key))
          if (missing) throw Error(missing)
        }
        if (format === '.md') hiddenBlocks(String(field('body').value))
        await checkImages(root, path, field)
        return { revision }
      }),
    inspect: () => operation(root, 'inspect', path, inspect),
    preview: (changes: Values, revision?: string) =>
      operation(root, 'preview', path, () => preview({ ...changes }, revision)),
    save: (changes: Values, revision: string, guard?: () => Promise<void>, pins?: Pins) =>
      operation(
        root,
        'save',
        path,
        () => save({ ...changes }, revision, guard, pins),
        undefined,
        (saved) => (saved === revision ? 'unchanged' : 'ok'),
      ),
    path,
    markdown: format === '.md',
    described: !!described,
    id: digest(file),
  }
}
