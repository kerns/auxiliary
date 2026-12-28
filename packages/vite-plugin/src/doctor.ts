import { isAbsolute } from 'node:path'
import { readImageRevision } from './images.js'
import { operation } from './log.js'
import { hasRules, readReferences } from './references.js'

type Check = {
  status: 'ok' | 'failed' | 'skipped'
  revision?: string
  message: string
}

const gaps = [
  'Undeclared files, nested fields and prose links',
  'Browser drafts and editor-only choices',
  'Site routes, publication policy and renderer bindings',
]

async function references(root: string): Promise<Check> {
  if (!(await hasRules(root))) return { status: 'skipped', message: 'No auxiliary.refs.json' }
  const { groups, revision, targets, uses, diagnostics } = await readReferences(root)
  const kinds = Object.keys(groups)
  if (!kinds.length) return { status: 'skipped', revision, message: 'No target groups declared' }
  const eligibility = kinds
    .filter((kind) => groups[kind]?.published)
    .map((kind) => {
      const candidates = targets.filter((t) => t.kind === kind)
      return kind + ' eligible ' + candidates.filter((t) => t.eligible).length + '/' + candidates.length
    })
  const unknown = kinds.filter((kind) => !groups[kind]?.published)
  return {
    status: diagnostics.length ? 'failed' : 'ok',
    revision,
    message: [
      `${targets.length} targets, ${uses.length} uses, ${diagnostics.length} problems`,
      ...eligibility,
      unknown.length ? 'No publication rule for ' + unknown.join(', ') : '',
      diagnostics.length ? 'Run aux refs' : '',
    ]
      .filter(Boolean)
      .join('. '),
  }
}

async function media(root: string): Promise<Check> {
  const revision = await readImageRevision(root)
  return revision
    ? { status: 'ok', revision, message: 'Declared sources, thumbnails and placements checked' }
    : { status: 'skipped', message: 'No auxiliary.images.json' }
}

async function examine(root: string) {
  async function check(read: (root: string) => Promise<Check>, action: string): Promise<Check> {
    try {
      return await read(root)
    } catch {
      // A low-level exception can include a private value or absolute path.
      return {
        status: 'failed',
        message: 'Stopped at the first error. Run aux ' + action + ' for details',
      }
    }
  }
  return { references: await check(references, 'refs'), media: await check(media, 'media check') }
}

/** Check declared disk inputs without loading Vite or executing a site's configuration. */
export function diagnoseProject(root: string) {
  if (!isAbsolute(root)) throw Error('Use an absolute project root')
  return operation(
    root,
    'doctor',
    undefined,
    async () => {
      const checks = await examine(root)
      // An edit to one group can finish while the other group is being scanned.
      // Recheck the inputs before reporting success. This is not a lock or a lease.
      if (!Object.values(checks).some((c) => c.status === 'failed')) {
        const after = await examine(root)
        for (const key of ['references', 'media'] as const) {
          if (checks[key].revision !== after[key].revision || checks[key].status !== after[key].status)
            checks[key] = {
              status: 'failed',
              message: 'Inputs changed during the check. Run aux doctor again',
            }
        }
      }
      const results = Object.values(checks)
      const status: 'failed' | 'ok' | 'unchecked' = results.some((c) => c.status === 'failed')
        ? 'failed'
        : results.some((c) => c.status === 'ok')
          ? 'ok'
          : 'unchecked'
      return { status, checks, gaps: [...gaps] }
    },
    undefined,
    (report) => (report.status === 'failed' ? 'error' : report.status === 'unchecked' ? 'rejected' : 'ok'),
  )
}
