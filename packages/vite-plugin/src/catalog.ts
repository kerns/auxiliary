import { readFile } from 'node:fs/promises'
import { isAbsolute, resolve } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { applyEdits, findNodeAtLocation, modify } from 'jsonc-parser'
import {
  checkThumbnails,
  mediaHasher,
  imageFile,
  imageRules,
  parseCatalog,
  scanCatalog,
  mediaFiles,
  mediaUses,
  readMediaFile,
} from './images.js'
import { object } from './json.js'
import { pictureKind, type AlternateImage } from './image-fields.js'
import { operation } from './log.js'
import { Conflict, decode, digest, sourceFile } from './source.js'
import { randomUUID } from 'node:crypto'
import { preparePhoto } from './photo.js'
import type { Sharp } from './media.js'
import { writePhoto, writeRevision } from './writer.js'
import type { MediaSource } from './placements.js'

type LiveComponent = Omit<MediaSource, 'views' | 'kind' | 'alternate'> & { kind: 'Live' }
type Alternate = AlternateImage | NonNullable<MediaSource['alternate']> | null
type AlternateApproval = Approval & { mediaRevision: string }
type Approval = { revision: string; nextRevision: string }
const coverage = 'Checks declared media and uses. The site must verify its renderers.'

// Append one record without serializing its neighbors (including large integers).
function append(bytes: Buffer, name: 'assets' | 'sources', item: unknown) {
  const source = decode(bytes, '.json')
  if (!source.tree) throw Error('Expected a JSON catalog')
  const { tree, text, bom, revision, newline } = source
  const array = findNodeAtLocation(tree, [name])
  if (array && array.type !== 'array') throw Error('Expected a media array')
  const parent = array ?? tree
  const last = parent.children?.at(-1)
  const offset = last ? last.offset + last.length : parent.offset + 1
  const indent = last && text.slice(0, last.offset).match(/\n([ \t]*)$/)?.[1]
  const gap = indent === undefined ? (last ? ' ' : '') : newline + indent
  const json = JSON.stringify(item)
  const addition = (last ? ',' : '') + gap + (array ? json : JSON.stringify(name) + ': [' + json + ']')
  const content = bom + text.slice(0, offset) + addition + text.slice(offset)
  const next = parseCatalog(Buffer.from(content))
  return { content, revision, nextRevision: next.revision }
}

function proposal(bytes: Buffer, component: LiveComponent) {
  const { content, revision, nextRevision } = append(bytes, 'sources', component)
  return { content, report: { revision, nextRevision, component } }
}

// Reuse the catalog reader on the proposed bytes. Never serialize neighboring
// records, change the primary crop revision or remove a file from public.
function alternateEdit(bytes: Buffer, id: string, alternate: Alternate) {
  if (alternate !== null && !object(alternate)) throw Error('Supply an alternate or null to detach it')
  const current = parseCatalog(bytes)
  const group = current.assets.some(a => a.id === id) ? 'assets' : 'sources'
  const index = current[group].findIndex(item => item.id === id)
  const item = current[group][index]
  if (!item) throw Error('Unknown media ID')
  const previous = item.alternate ?? null
  const { text, bom, revision } = decode(bytes, '.json')
  const path = [group, index, 'alternate']
  const content = isDeepStrictEqual(previous, alternate)
    ? bom + text
    : bom + applyEdits(text, modify(text, path, alternate ?? undefined, {}))
  const next = parseCatalog(Buffer.from(content))
  const proposed = next[group][index]?.alternate ?? null
  if (!isDeepStrictEqual(proposed, alternate)) throw Error('Invalid alternate')

  // Only a catalog reference is removed on detach. Even a missing file can
  // be detached. For a replacement, pin both sides of the comparison.
  const paths = new Set<string>()
  if (proposed) {
    for (const picture of [item, previous, proposed]) {
      if (!picture) continue
      if ('src' in picture) paths.add(picture.src)
      if (picture.thumbnail) paths.add(picture.thumbnail)
    }
  }
  async function mediaRevision(root: string) {
    const hashes = []
    if (paths.size) {
      const hash = await mediaHasher(root)
      for (const path of paths) hashes.push([path, await hash(path)])
    }
    return digest(JSON.stringify([id, hashes]))
  }
  return { content, revision, nextRevision: next.revision, previous, alternate: proposed, mediaRevision }
}

/** Local media operations. Never load a site config or run a renderer. */
export function openCatalog(root: string) {
  if (!isAbsolute(root)) throw Error('Use an absolute project root')
  const file = resolve(root, imageFile)
  const missing =
    'Expected auxiliary.images.json. For live components only, declare {"assets":[],"placements":{},"sources":[],"collections":{"page.json":"items"}} with your own file and field.'
  const load = async () => {
    const rules = await imageRules(root)
    if (!rules) throw Error(missing)
    return rules
  }
  const catalogItems = ({ assets, sources }: Awaited<ReturnType<typeof load>>) => [
    ...assets.map(({ id, src, alternate }) => ({ id, kind: pictureKind(src), src, ...(alternate && { alternate }) })),
    ...sources,
  ]
  function liveComponent(input: LiveComponent): LiveComponent {
    if (input?.kind !== 'Live') throw Error('Register a live component with kind Live')
    if (Object.keys(input).some((key) => !['kind', 'id', 'label', 'thumbnail'].includes(key)))
      throw Error('Unsupported live component option')
    const { id, label, thumbnail } = input
    if (typeof label !== 'string' || /^(?:[\\/]|\.{1,2}[\\/]|~[\\/]|[a-z]:[\\/]|[a-z]+:\/\/)/i.test(label.trimStart()))
      throw Error('Use a display label. Supply the thumbnail separately')
    if (thumbnail !== undefined && !/\.(?:avif|gif|jpe?g|png|svg|webp)$/i.test(thumbnail))
      throw Error('Expected an image thumbnail under public')
    return { id, label, ...(thumbnail === undefined ? {} : { thumbnail }), kind: 'Live' }
  }
  return {
    list: () =>
      operation(root, 'media.list', imageFile, async () => {
        const rules = await load()
        return { revision: rules.revision, items: catalogItems(rules) }
      }),
    inspect: (id: string) =>
      operation(
        root,
        'media.inspect',
        imageFile,
        async () => {
          if (typeof id !== 'string' || !id.trim() || /[\r\n\0]/.test(id))
            throw Error('Expected a media ID')
          const rules = await load()
          const item = catalogItems(rules).find((item) => item.id === id)
          const uses: { file: string; key: string; placement?: string; view?: string }[] = []
          const unreadable: string[] = []
          for (const file of await mediaFiles(root, rules)) {
            try {
              const { data } = await readMediaFile(root, rules, file, true)
              mediaUses(rules, file, data, (ref, key, placement, view) => {
                if (ref === id) uses.push({ file, key, ...(placement && { placement }), ...(view && { view }) })
              })
            } catch {
              unreadable.push(file)
            }
          }
          return {
            revision: rules.revision,
            id,
            item: item ?? null,
            status: item ? 'registered' : 'missing',
            uses,
            unreadable,
            complete: !unreadable.length,
            coverage:
              'Declared media fields on disk only. Excludes drafts, code, prose links and content references. An omitted view is site-defined. Run media check for view IDs, original files and crops.',
          }
        },
        (r) => r.uses.length,
        (r) => (r.complete && r.item ? 'ok' : 'error'),
      ),
    check: () =>
      operation(root, 'media.check', imageFile, async () => {
        const rules = await load()
        const snapshot = await scanCatalog(root, rules)
        return { revision: rules.revision, snapshot, coverage }
      }),
    previewAlternate(id: string, alternate: Alternate) {
      return operation(root, 'media.alternate.preview', imageFile, async () => {
        await sourceFile(root, file, []).checkFile()
        const edit = alternateEdit(await readFile(file), id, alternate)
        return {
          id, previous: edit.previous, alternate: edit.alternate,
          revision: edit.revision, nextRevision: edit.nextRevision,
          mediaRevision: await edit.mediaRevision(root),
          coverage: 'Checks catalog declarations and file bytes. Verify actual dimensions and alignment separately.',
        }
      })
    },
    setAlternate(id: string, alternate: Alternate, approval: AlternateApproval) {
      return operation(root, 'media.alternate.set', imageFile, async () => {
        const { revision, nextRevision, mediaRevision } = approval
        await writeRevision(root, file, revision, async bytes => {
          const edit = alternateEdit(bytes, id, alternate)
          if (edit.nextRevision !== nextRevision) throw new Conflict('Pairing changed. Preview again')
          const guard = async () => {
            if (await edit.mediaRevision(root) !== mediaRevision)
              throw new Conflict('Media changed. Preview again')
          }
          await guard()
          return revision === nextRevision ? {} : { content: edit.content, guard }
        })
        return { revision: nextRevision, changed: revision !== nextRevision }
      }, undefined, result => result.changed ? 'ok' : 'unchanged')
    },
    importPhoto(input: { bytes: Buffer; revision: string; publicCopy: true }, sharp: Sharp) {
      return operation(root, 'media.import', imageFile, async () => {
        if (input?.publicCopy !== true) throw Error('Confirm the full photo can be public')
        const { revision, bytes } = input
        const current = await load()
        if (!current.defaults || current.revision !== revision) throw new Conflict()
        const photo = await preparePhoto(bytes, sharp)
        const key = 'photo-' + randomUUID()
        const src = '/photos/' + key + '.' + photo.format
        const asset = {
          key,
          id: (photo.format === 'svg' ? 'SVG ' : 'Photo ') + key.slice(-12),
          src,
          ...(photo.format === 'webp' && { thumbnail: '/photos/' + key + '-thumb.webp' }),
          width: photo.width,
          height: photo.height,
          optionalDefaults: true as const,
        }
        await writePhoto(root, imageFile, revision, key, photo, async (snapshot) =>
          append(snapshot, 'assets', asset),
        )
        return asset
      })
    },
    preview(input: LiveComponent) {
      return operation(root, 'media.preview', imageFile, async () => {
        const component = liveComponent(input)
        await sourceFile(root, file, [])
          .checkFile()
          .catch((error) => {
            if (error.code === 'ENOENT') throw Error(missing)
            throw error
          })
        const { report } = proposal(await readFile(file), component)
        await checkThumbnails(root, [component])
        return report
      })
    },
    register(input: LiveComponent, approval: Approval) {
      return operation(root, 'media.register', imageFile, async () => {
        const { revision, nextRevision } = approval
        const component = liveComponent(input)
        await writeRevision(root, file, revision, async (bytes) => {
          const { content, report } = proposal(bytes, component)
          if (report.nextRevision !== nextRevision) throw new Conflict('Registration changed. Preview again')
          return { content, guard: () => checkThumbnails(root, [component]) }
        })
        return { revision: nextRevision, component }
      })
    },
  }
}
