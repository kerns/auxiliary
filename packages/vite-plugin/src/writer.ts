import { randomUUID } from 'node:crypto'
import { readFile, readlink } from 'node:fs/promises'
import { hostname } from 'node:os'
import { FsSafeError } from '@openclaw/fs-safe/errors'
import { root as openRoot } from '@openclaw/fs-safe/root'
import { relative, resolve } from 'node:path'
import { replaceFileAtomic } from '@openclaw/fs-safe/atomic'
import { acquireFileLock } from '@openclaw/fs-safe/file-lock'
import { Conflict, digest, projectFile, sourceFile } from './source.js'
import { record, requireWrite, warn } from './log.js'
import { Locked } from './errors.js'
import { object } from './json.js'

export const declarationFile = 'src/auxiliary.generated.d.ts'

// Only local processes in the same PID namespace can establish liveness.
async function localOwner() {
  const host = hostname()
  if (!host) return
  if (process.platform !== 'linux') return digest(process.platform + ':' + host)
  try {
    const boot = (await readFile('/proc/sys/kernel/random/boot_id', 'utf8')).trim()
    const namespace = await readlink('/proc/self/ns/pid')
    if (boot && namespace) return digest([host, boot, namespace].join(':'))
  } catch {
    // Without procfs we can still lock, but cannot reclaim.
  }
  return undefined
}

async function lockFile(root: string, name: string) {
  const owner = await localOwner()
  function abandoned({ payload }: { payload: unknown }) {
    if (!owner || !object(payload) || payload.auxiliary !== owner) return false
    const pid = payload.pid
    if (typeof pid !== 'number' || !Number.isInteger(pid) || pid <= 0 || pid > 0x7fffffff) return false
    try {
      process.kill(pid, 0)
      return false
    } catch (error) {
      return object(error) && error.code === 'ESRCH'
    }
  }
  try {
    return await acquireFileLock(name, {
      payload: () => ({ pid: process.pid, auxiliary: owner }),
      reentrantOwner: randomUUID(),
      timeoutMs: 1500,
      staleRecovery: 'remove-if-unchanged',
      shouldReclaim: snapshot => !snapshot.heldByThisProcess && abandoned(snapshot),
      shouldRemoveStaleLock: abandoned,
    })
  } catch (error) {
    if (object(error) && (error.code === 'file_lock_timeout' || error.code === 'file_lock_stale'))
      throw new Locked(relative(root, name))
    throw error
  }
}

type Prepare = (bytes: Buffer) => Promise<{ content?: string; guard?: () => Promise<void> }>

// One lock order and one replacement path for page edits and catalog additions.
// The optional second file protects a related snapshot, never a second write.
export async function writeRevision(
  root: string,
  file: string,
  revision: string,
  prepare: Prepare,
  related?: string,
) {
  const generated = file === resolve(root, declarationFile)
  const { path, checkFile } = generated ? projectFile(root, file) : sourceFile(root, file, [])
  requireWrite(root, path, generated ? 'types.generate' : undefined)
  if (!revision) throw Error('Missing revision')
  await checkFile()
  const lock = await lockFile(root, file)
  let projectLock: Awaited<ReturnType<typeof lockFile>> | undefined
  try {
    if (related && related !== file) {
      await sourceFile(root, related, []).checkFile()
      projectLock = await lockFile(root, related)
    }
    await checkFile()
    const bytes = await readFile(file)
    if (digest(bytes) !== revision) throw new Conflict()
    const { content, guard } = await prepare(bytes)
    if (content === undefined) return revision
    await replaceFileAtomic({
      filePath: file,
      content,
      dirMode: 'preserve',
      preserveExistingMode: true,
      syncTempFile: true,
      syncParentDir: true,
      destinationHardlinks: 'reject',
      beforeRename: async () => {
        await guard?.()
        if (projectLock && !(await projectLock.verifyStillHeld())) throw new Conflict()
        if (!(await lock.verifyStillHeld())) throw new Conflict()
        await checkFile()
        if (digest(await readFile(file)) !== revision) throw new Conflict()
        requireWrite(root, path)
      },
    })
    return digest(content)
  } finally {
    // Cleanup errors must not turn a committed edit into a retry.
    for (const held of [projectLock, lock])
      await held?.release().catch(() => {
        record(root, 'lock.release', path, 'error')
        warn('Could not release the edit lock')
      })
  }
}

// Only generated images may accompany a media import. The existing catalog
// lock serializes publication, and readers see the new reference last.
export async function writePhoto(
  root: string,
  catalog: string,
  revision: string,
  key: string,
  photo: { format: 'webp'; data: Buffer; thumbnail: Buffer } | { format: 'svg'; data: Buffer },
  prepare: Prepare,
) {
  const authorize = () => requireWrite(root, catalog, 'media.import')
  authorize()
  if (catalog !== 'auxiliary.images.json' || !/^photo-[a-f0-9-]{36}$/.test(key))
    throw Error('Invalid photo destination')
  const project = await openRoot(root, {
    symlinks: 'reject',
    hardlinks: 'reject',
    maxBytes: 64 * 1024 * 1024,
    assertBeforeMutation: authorize,
  })
  const created = new Map<string, Buffer>()
  const create = async (suffix: string, data: Buffer) => {
    const path = 'public/photos/' + key + suffix
    try {
      await project.create(path, data, { atomic: true, mkdir: true, durable: true })
      created.set(path, data)
    } catch (error) {
      // A failed create gives no proof of ownership. Leave that destination alone.
      warn('Could not confirm photo creation. Check public/photos for an incomplete import')
      throw error
    }
  }
  try {
    await writeRevision(root, resolve(root, catalog), revision, async (bytes) => {
      const proposed = await prepare(bytes)
      if (!proposed.content) throw Error('Missing photo registration')
      if (photo.format === 'svg') await create('.svg', photo.data)
      else {
        await create('.webp', photo.data)
        await create('-thumb.webp', photo.thumbnail)
      }
      return proposed
    })
  } catch (error) {
    // A durability error can arrive after rename. Never remove referenced or replaced bytes.
    if (created.size) {
      try {
        if (!(await project.readBytes(catalog)).includes(key)) {
          for (const [path, data] of created)
            if ((await project.readBytes(path)).equals(data)) await project.remove(path)
        }
      } catch {
        warn('Check public/photos for an incomplete import')
      }
    }
    throw error
  }
}

// Never replace or clean up an uncertain destination. Setup and generated types can add directories.
export async function createSource(root: string, path: string, content: string, action: 'collections.create' | 'scaffold.create' | 'types.generate') {
  const authorize = () => requireWrite(root, path, action)
  authorize()
  const project = await openRoot(root, {
    symlinks: 'reject',
    hardlinks: 'reject',
    assertBeforeMutation: authorize,
  })
  try {
    await project.create(path, content, { atomic: true, mkdir: action !== 'collections.create', durable: true })
  } catch (error) {
    if (error instanceof FsSafeError && error.code === 'already-exists')
      throw new Conflict('File already exists. Check ' + path + ' before trying again')
    throw error
  }
}
