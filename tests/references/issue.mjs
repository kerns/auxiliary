import { createHash } from 'node:crypto'
import { readdir, realpath } from 'node:fs/promises'
import { join, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { openFile } from 'vite-plugin-auxiliary/files'

const root = await realpath(fileURLToPath(new URL('.', import.meta.url)))
const issue = openFile(root, { file: 'content/issue.json', fields: ['lead'] })
const directory = join(root, 'content/stories')
const rule = { source: issue.path, field: 'lead', target: 'story', published: true }
const digest = (...parts) => createHash('sha256').update(JSON.stringify(parts)).digest('hex')

export async function inspect() {
  const {
    data: { lead },
    revision,
  } = await issue.read()
  if (typeof lead !== 'string') throw Error('Expected text in ' + issue.path + ' → lead')
  const byId = new Map()
  const diagnostics = []
  const candidates = []
  for (const name of (await readdir(directory, { recursive: true })).sort()) {
    if (!name.toLowerCase().endsWith('.md')) continue
    const store = openFile(root, {
      file: join('content/stories', name),
      fields: ['id', 'title', 'published', 'order'],
    })
    const { data, revision } = await store.read().catch(() => {
      throw Error(store.path + ' needs readable id, title, published and order fields')
    })
    const { id, title, published, order } = data
    const slug = name.split(sep).at(-1).slice(0, -3)
    if (
      typeof id !== 'string' ||
      !id.trim() ||
      id.trim() !== id ||
      id === 'issue' ||
      typeof order !== 'string' ||
      !/^\d+$/.test(order) ||
      typeof title !== 'string' ||
      typeof published !== 'boolean' ||
      !/^[a-z0-9-]+$/.test(slug)
    )
      throw Error('Invalid story in ' + store.path)
    if (!byId.has(id)) byId.set(id, [])
    byId.get(id).push({ id, title, published, order, slug, file: store.path, revision })
  }
  for (const [id, matches] of byId) {
    if (matches.length > 1) diagnostics.push({ code: 'duplicate', id, files: matches.map((s) => s.file) })
    else if (matches[0].published) candidates.push(matches[0])
  }
  candidates.sort((a, b) => Number(a.order) - Number(b.order))
  const matches = byId.get(lead)
  let problem
  if (lead === 'issue') problem = 'wrong-kind'
  else if (!matches) problem = 'missing'
  else if (matches.length > 1) problem = 'ambiguous'
  else if (!matches[0].published) problem = 'unpublished'
  if (problem) diagnostics.push({ code: problem, file: issue.path, field: rule.field, id: lead })
  return {
    revision,
    lead,
    diagnostics,
    candidates,
    uses: [{ file: issue.path, field: rule.field, target: lead }],
    coverage: 'Only content/issue.json → lead. Site code and browser drafts are outside this check.',
  }
}

function target(report, id) {
  const story = report.candidates.find((s) => s.id === id)
  if (!story) throw Error('Choose a unique, published story by ID')
  return story
}

export async function propose(id) {
  const report = await inspect()
  const story = target(report, id)
  if (report.diagnostics.some((d) => d.code === 'duplicate'))
    throw Error('Resolve duplicate IDs before repairing the lead')
  const patch = await issue.preview({ lead: id }, report.revision)
  if (!patch.edits.length) throw Error('Story is already the lead')
  // A previously missing lead may have returned since preview.
  const previous = report.candidates.find((s) => s.id === report.lead) ?? report.diagnostics[0]
  return { ...rule, previous, story, ...patch, token: digest(root, rule, previous, patch, story) }
}

export async function apply(id, token) {
  const plan = await propose(id)
  if (token !== plan.token) throw Error('Preview changed. Inspect and preview again')
  const revision = await issue.save(
    { lead: id },
    {
      revision: plan.revision,
      verify: async () => (await propose(id)).token === token,
    },
  )
  // An outside editor may have raced the replacement. Never roll it back.
  try {
    const after = await inspect()
    if (
      after.revision === revision &&
      revision === plan.nextRevision &&
      after.lead === id &&
      !after.diagnostics.length &&
      digest(target(after, id)) === digest(plan.story)
    )
      return { saved: true, revision }
  } catch {
    /* Treat unreadable state as uncertain too. */
  }
  throw Error('Issue written but verification failed. Inspect both files before retrying')
}
