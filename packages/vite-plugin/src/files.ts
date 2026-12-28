import { isAbsolute, resolve, sep } from 'node:path'
import type { Description, FieldDescription } from './describe.js'
import { pageFields, type DescribedPageOptions, type PageOptions, type Values } from './fields.js'
import { Conflict, pageStore } from './page.js'

type Discovery = { file: string; fields?: never }
type Listed = Pick<PageOptions, 'file' | 'fields'>
type Either = Pick<PageOptions | DescribedPageOptions, 'file' | 'fields'>

// File edits use source strings for lists and picks. A read can still contain a retired choice.
type EditValue<F extends FieldDescription> =
  F extends { edit: false } ? never :
  F extends { type: 'switch' } ? boolean :
  F extends { type: 'choice' } ? F['options'][number] | (F extends { required: true } ? never : '') :
  string

/** Proposed edits to a described file. The store checks the actual values and revision. */
export type FieldChanges<D extends Description> = string extends keyof D
  ? Values
  : { -readonly [K in keyof D]?: EditValue<D[K]> }

type FileHandle = ReturnType<typeof open>
type DescribedFile<D extends Description> = Omit<FileHandle, 'preview' | 'save'> & {
  preview(changes: FieldChanges<D>, revision?: string): ReturnType<FileHandle['preview']>
  save(changes: FieldChanges<D>, options: Parameters<FileHandle['save']>[1]): ReturnType<FileHandle['save']>
}

// Intersect with Description to keep excess property checks on inline field options.
/** Trusted local scripts only. This file-level API does not load the site's Vite configuration. */
export function openFile(root: string, page: Discovery): Pick<FileHandle, 'path' | 'inspect' | 'check'>
export function openFile<const D extends Description>(
  root: string, page: { file: string; fields: D & Description },
): DescribedFile<D>
export function openFile(root: string, page: Either): ReturnType<typeof open>
// Last, so a type a script derives from the function's parameters still reads `fields` as a list of names.
export function openFile(root: string, page: Listed): ReturnType<typeof open>
export function openFile(root: string, page: Either | Discovery) {
  const { file, fields } = page
  const handle = open(root, file, fields)
  if (fields !== undefined) return handle
  const { path, inspect, check } = handle
  return { path, inspect, check }
}

function open(root: string, file: string, fields: Either['fields'] | undefined) {
  if (!isAbsolute(root)) throw Error('Use an absolute project root')
  if (isAbsolute(file) || file.split(sep).includes('..')) throw Error('Use a path relative to the site root')
  if (Array.isArray(fields) && (!fields.length || fields.some((key) => typeof key !== 'string' || !key)))
    throw Error('Choose the fields to read or edit')
  // The same description a site gives the plugin works here, without the site's Vite config.
  const { keys, rules, readonly } = pageFields({ fields: fields === undefined ? [] : fields })
  const store = pageStore(resolve(root), resolve(root, file), [...keys], rules, readonly)
  return {
    path: store.path,
    inspect: store.inspect,
    check: store.check,
    read: store.read,
    preview: store.preview,
    /** Recheck a related input under the source lock. Keep this local and read-only.
     * Returning anything except true refuses the write. Other files are not locked. */
    save(
      changes: Values,
      options: {
        revision: string
        nextRevision?: string
        referenceRevision?: string
        verify?: () => Promise<boolean>
      },
    ) {
      const verify = options?.verify
      return store.save(
        changes,
        options?.revision,
        verify === undefined
          ? undefined
          : async () => {
              if ((await verify()) !== true) throw new Conflict('Related data changed. Preview again')
            },
        { referenceRevision: options?.referenceRevision, nextRevision: options?.nextRevision },
      )
    },
  }
}

export { diagnoseProject } from './doctor.js'
export { inspectIdentities, inspectReferences, referenceImpact, ReferenceProblem } from './references.js'
export { draftCollection, inspectSetup, previewSetup, applySetup, addEntry } from './scaffold.js'
