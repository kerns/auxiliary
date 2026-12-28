import { applyEdits, modify, parseTree, type ParseError } from 'jsonc-parser'
import { object, parseJson } from './json.js'
import { rejectDuplicates } from './placements.js'

export const folderKey = 'mediaFolders'
export type Folders = { folders: Map<string, string>; filed: Map<string, string>; trash: Map<string, string> }
export const cleanName = (name: string) => name.trim().replace(/\s+/gu, ' ').normalize('NFC')

function entries(value: unknown) {
  if (!object(value)) throw Error('Expected a folder map')
  const result = new Map<string, string>()
  for (const [id, label] of Object.entries(value)) {
    if (
      !id.trim() ||
      /[\r\n]/.test(id) ||
      ['__proto__', 'constructor', 'prototype'].includes(id) ||
      typeof label !== 'string'
    )
      throw Error('Invalid folder entry')
    result.set(id, label)
  }
  return result
}

// The empty scalar means the optional field is absent. Membership uses the
// catalog ID across all media kinds, independent of paths and display names.
export function readFolders(raw: unknown): Folders {
  if (raw === '') return { folders: new Map(), filed: new Map(), trash: new Map() }
  if (typeof raw !== 'string' || raw !== raw.trim()) throw Error('Expected mediaFolders object')
  const errors: ParseError[] = []
  const tree = parseTree(raw, errors, { disallowComments: true, allowTrailingComma: false })
  if (tree?.type !== 'object' || errors.length) throw Error('Invalid mediaFolders JSON')
  rejectDuplicates(tree)
  const value = parseJson(raw)
  if (!object(value)) throw Error('Expected mediaFolders object')
  const folders = entries(value.folders)
  const filed = entries(value.filed)
  const names = new Set<string>()
  for (const label of folders.values()) {
    const name = cleanName(label).toLowerCase()
    if (!name || cleanName(label) !== label || names.has(name)) throw Error('Choose a unique folder name')
    names.add(name)
  }
  for (const id of filed.values()) if (!folders.has(id)) throw Error('Unknown folder in mediaFolders')
  return { folders, filed, trash: value.trash === undefined ? new Map() : entries(value.trash) }
}

export type FolderIndex = Pick<Folders, 'folders' | 'filed'>

export function home(index: FolderIndex | undefined, id: string) {
  return index?.folders.get(index.filed.get(id) ?? '')
}

const maps = ['folders', 'filed', 'trash'] as const
// Apply only the changed memberships and names, including on an explicit
// rebase. Changes outside these maps belong to the site.
export function writeFolders(base: string, next: Folders, current = base) {
  const before = readFolders(base)
  const disk = current === base ? before : readFolders(current)
  let result = current || '{"folders":{},"filed":{}}'
  for (const map of maps) {
    for (const id of new Set([...before[map].keys(), ...next[map].keys()])) {
      const was = before[map].get(id)
      const want = next[map].get(id)
      const now = disk[map].get(id)
      if (want === was || want === now) continue
      if (now !== was) throw Error('Conflicting folder changes')
      result = applyEdits(result, modify(result, [map, id], want, {}))
    }
  }
  const verified = readFolders(result)
  if (disk.trash.size && !verified.trash.size)
    result = applyEdits(result, modify(result, ['trash'], undefined, {}))
  const parsed = parseJson(result)
  return !verified.folders.size && object(parsed) && Object.keys(parsed).length === 2 ? '' : result
}
