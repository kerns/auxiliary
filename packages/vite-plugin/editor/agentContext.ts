import { folderKey, type FolderIndex } from '../src/folders'
import type { ImageView } from '../src/image-fields'
import type { EntryIdentity } from '../src/protocol'
import type { MediaItem } from './MediaBrowser'

export type AgentContext = Record<string, unknown>

export function agentContext(context: AgentContext) {
  return JSON.stringify({ source: 'Auxiliary', ...context }, null, 2) + '\n\nRequest: '
}

// Only include locators. A record also contains private values, routes and revisions.
export function recordContext(file: string, fields: string[], entry: EntryIdentity | undefined, unsavedChanges: boolean) {
  return { file, fields, entry, unsavedChanges }
}

export function folderContext(
  file: string,
  id: string,
  folders: FolderIndex,
  assets: ImageView['assets'],
  items: MediaItem[],
  draft: boolean,
) {
  // Resolve the full folder at copy time, independent of filters and pagination.
  const paths = new Map(assets.map((asset) => [asset.id, 'public' + asset.src]))
  return {
    file,
    field: folderKey,
    folder: { id, name: folders.folders.get(id) },
    catalog: 'auxiliary.images.json',
    unsavedLibraryChanges: draft,
    items: items
      .filter((item) => !item.trashed && folders.filed.get(item.id) === id)
      .map(({ id, kind }) => ({ id, kind, file: paths.get(id) })),
  }
}

export function removalContext(
  images: ImageView,
  ids: string[],
  labels: Map<string, string>,
  draft: boolean,
) {
  const selected = new Set(ids)
  return {
    review:
      'Review how to remove these items from the media library. Check all references and report what would break before making changes.',
    catalog: 'auxiliary.images.json',
    unsavedLibraryChanges: draft,
    items: [
      ...images.assets
        .filter((a) => selected.has(a.id))
        .map(({ id, key }) => ({ id, key, label: labels.get(id), reason: 'In use' })),
      ...(images.sources ?? [])
        .filter((p) => selected.has(p.id))
        .map(({ id, kind, label }) => ({
          id,
          kind,
          label: labels.get(id) ?? label,
          reason: kind === 'Live' ? 'Managed in site code' : 'In use',
        })),
    ],
    savedUses: images.uses.filter((use) => selected.has(use.id)),
  }
}
