import { DeclarationFile, operationFailure } from './errors.js'
import { parseJson, object, text } from './json.js'
import { AsyncLocalStorage } from 'node:async_hooks'
import type { DraftEvent } from './protocol.js'
import { createHash } from 'node:crypto'
import { constants } from 'node:fs'
import { lstat, mkdir, open, readdir, realpath, unlink } from 'node:fs/promises'
import { homedir } from 'node:os'
import { isAbsolute, join, relative, resolve, sep } from 'node:path'

export const operations = {
  read: 'read',
  inspect: 'read',
  check: 'read',
  preview: 'preview',
  save: 'write',
  doctor: 'read',
  'setup.inspect': 'read',
  'ids.inspect': 'read',
  'scaffold.preview': 'preview',
  'scaffold.create': 'write',
  'collections.scan': 'read',
  'collections.create': 'write',
  'collections.preview': 'preview',
  'collections.publish': 'write',
  'collections.trash': 'write',
  'collections.restore': 'write',
  'admin.list': 'read',
  'refs.inspect': 'read',
  'refs.impact': 'read',
  'refs.check': 'read',
  'images.check': 'read',
  'media.list': 'read',
  'media.inspect': 'read',
  'media.check': 'read',
  'media.preview': 'preview',
  'media.register': 'write',
  'media.alternate.preview': 'preview',
  'media.alternate.set': 'write',
  'media.import': 'write',
  'media.original': 'read',
  'media.review': 'read',
  'media.render': 'read',
  'types.generate': 'write',
  'serve.configure': 'read',
  'build.configure': 'read',
  'build.verify': 'read',
} as const satisfies Record<string, 'read' | 'preview' | 'write'>
export type Operation = keyof typeof operations
export type Write = { [K in Operation]: (typeof operations)[K] extends 'write' ? K : never }[Operation]
type Action =
  | Operation
  | 'cli'
  | 'lock.release'
  | 'media.uses'
  | `draft.${DraftEvent}`
  | `http.${number}`
  | `file.${'change' | 'add' | 'unlink'}`
type Caller = {
  channel: 'api' | 'editor' | 'cli' | 'vite'
  actor: 'unknown' | 'person' | 'agent' | 'system'
  write?: Write | undefined
}
const caller = new AsyncLocalStorage<Caller>()
export class ActorRequired extends Error {
  readonly action: Write
  constructor(action: Write) {
    super('Declare who is writing')
    this.action = action
  }
}

export function withCaller<T>(
  channel: Caller['channel'],
  actor: Caller['actor'],
  work: () => T,
  write?: Write,
) {
  if (channel === 'cli' && write && actor !== 'person' && actor !== 'agent') throw new ActorRequired(write)
  return caller.run({ channel, actor, write }, work)
}

// Detached callbacks must not inherit permission to write after the operation returns.
const active = new AsyncLocalStorage<{
  root: string
  file: string | undefined
  action: Operation
  done: boolean
}>()
export function requireWrite(root: string, file: string, action?: Write) {
  const scope = active.getStore()
  if (
    !scope ||
    scope.done ||
    scope.root !== root ||
    scope.file !== file ||
    (action && scope.action !== action) ||
    operations[scope.action] !== 'write'
  )
    throw Error('A file change requires a logged core write')
}

type Result = 'ok' | 'unchanged' | 'error' | 'conflict' | 'invalid-reference' | 'locked' | 'rejected' | 'observed'
type Entry = Caller & {
  time: string
  pid: number
  action: Action
  file?: string | undefined
  result: Result
  ms?: number | undefined
  count?: number | undefined
}

// No payload, personal identifiers, CLI arguments, exception text or user-defined metadata.
const pending = new Map<string, Entry[]>()
const day = (time = Date.now()) => new Date(time).toISOString().slice(0, 10)
const maxBytes = 8 * 1024 * 1024
let queued = 0
let writing: Promise<void> | undefined
let warned = false
export let warn = (message: string) => console.warn(message)
// Machine-readable CLI errors need a single JSON document even on log failure.
export function onOperationWarning(handler: (message: string) => void) {
  warn = handler
}
let flushBatch: (() => void) | undefined

function unavailable() {
  if (!warned) warn('Auxiliary log incomplete. Check capacity and permissions under ~/.auxiliary/logs')
  warned = true
}

async function directory(root: string) {
  const project = await realpath(root)
  const key = createHash('sha256').update(project).digest('hex')
  let dir = await realpath(homedir())
  for (const part of ['.auxiliary', 'logs', key]) {
    dir = join(dir, part)
    const rel = relative(project, dir)
    if (!isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + sep)) throw Error('Log inside site')
    await mkdir(dir, { mode: 0o700 }).catch((e) => {
      if (e.code !== 'EEXIST') throw e
    })
    const info = await lstat(dir)
    if (!info.isDirectory() || (process.platform !== 'win32' && info.mode & 0o077))
      throw Error('Expected private log directory')
  }
  return dir
}

async function logFile(dir: string, name: string, append: boolean) {
  const mode = append ? constants.O_APPEND | constants.O_CREAT | constants.O_WRONLY : constants.O_RDONLY
  const handle = await open(join(dir, name), mode | constants.O_NOFOLLOW | constants.O_NONBLOCK, 0o600)
  try {
    const stat = await handle.stat()
    if (
      !stat.isFile() ||
      stat.nlink !== 1 ||
      stat.size > maxBytes + 1024 * 1024 ||
      (process.platform !== 'win32' && stat.mode & 0o077)
    )
      throw Error('Invalid log file')
    return { handle, size: stat.size }
  } catch (error) {
    await handle.close()
    throw error
  }
}

const names = async (dir: string) =>
  (await readdir(dir))
    .filter((file) => /^\d{4}-\d{2}-\d{2}\.ndjson$/.test(file))
    .sort()
    .reverse()
const pruned = new Map<string, string>()
async function append(root: string, entries: Entry[]) {
  const dir = await directory(root)
  const today = day()
  if (pruned.get(dir) !== today) {
    const oldest = day(Date.now() - 6 * 86400000)
    for (const name of await names(dir)) {
      if (name < oldest)
        await unlink(join(dir, name)).catch((error) => {
          if (error.code !== 'ENOENT') unavailable()
        })
    }
    pruned.set(dir, today)
  }
  // One append syscall per batch. Processes never rename a shared active log.
  const { handle, size } = await logFile(dir, today + '.ndjson', true)
  try {
    const data = Buffer.from(entries.map((entry) => JSON.stringify(entry) + '\n').join(''))
    if (size + data.length > maxBytes || (await handle.write(data)).bytesWritten !== data.length)
      unavailable()
  } finally {
    await handle.close()
  }
}

async function drain() {
  while (pending.size) {
    const next = pending.entries().next()
    if (next.done) break
    const [root, entries] = next.value
    pending.delete(root)
    queued -= entries.length
    await append(root, entries).catch(unavailable)
  }
  writing = undefined
}

export function record(
  root: string,
  action: Action,
  file: string | undefined,
  result: Result,
  ms?: number,
  count?: number,
) {
  if (queued >= 1024) return unavailable()
  if (file && (isAbsolute(file) || file.split(/[\\/]/).includes('..') || file.length > 512)) file = undefined
  const batch = pending.get(root) ?? []
  const { channel, actor } = caller.getStore() ?? { channel: 'api', actor: 'unknown' }
  batch.push({
    channel,
    actor,
    time: new Date().toISOString(),
    pid: process.pid,
    action,
    file,
    result,
    ms,
    count,
  })
  pending.set(root, batch)
  queued++
  // A referenced timer also keeps short-lived Node scripts alive until their last batch.
  writing ??= new Promise<void>((done) => {
    const timer = setTimeout(done, 25)
    flushBatch = () => {
      clearTimeout(timer)
      done()
    }
  }).then(() => {
    flushBatch = undefined
    return drain()
  })
}

// An adapter should only record a rejection if it failed before entering an operation.
const reported = new WeakSet<Error>()
export const wasLogged = (error: unknown) => error instanceof Error && reported.has(error)

export async function operation<T>(
  root: string,
  action: Operation,
  file: string | undefined,
  work: () => Promise<T>,
  size?: (output: T) => number,
  status?: (output: T) => Result,
): Promise<T> {
  const scope = { root, file, action, done: false }
  const start = performance.now()
  let result: Result = 'ok'
  let count
  try {
    // A read or dry run cannot acquire write access through a different handler.
    const source = caller.getStore()
    if (source?.channel === 'cli' && operations[action] === 'write' && source.write !== action)
      throw Error('Unexpected CLI write')
    const output = await active.run(scope, work)
    count = size?.(output)
    result = status?.(output) ?? result
    return output
  } catch (error) {
    if (error instanceof Error) reported.add(error)
    result = error instanceof DeclarationFile ? 'rejected' : operationFailure(error)?.code ?? 'error'
    throw error
  } finally {
    scope.done = true
    record(root, action, file, result, Math.round((performance.now() - start) * 100) / 100, count)
  }
}

export function flushLog() {
  flushBatch?.()
  return writing
}

// Older local logs predate attribution. Never guess authorship or forward extra payload fields.
function readEntry(line: string) {
  const entry = parseJson(line)
  if (!object(entry)) throw Error('Malformed log entry')
  const { time, pid, action, result, file, ms, count, actor = 'unknown', channel = 'unknown' } = entry
  if (
    !text(time) ||
    typeof pid !== 'number' ||
    !text(action) ||
    !text(result) ||
    (file !== undefined && !text(file)) ||
    (ms !== undefined && typeof ms !== 'number') ||
    (count !== undefined && typeof count !== 'number') ||
    !text(actor) ||
    !['unknown', 'person', 'agent', 'system'].includes(actor) ||
    !text(channel) ||
    !['unknown', 'api', 'cli', 'vite', 'editor'].includes(channel)
  )
    throw Error('Malformed log entry')
  return { time, pid, channel, actor, action, result, file, ms, count }
}

export async function recent(root: string) {
  await flushLog()
  const dir = await directory(resolve(root))
  const events: ReturnType<typeof readEntry>[] = []
  for (const name of await names(dir)) {
    const { handle } = await logFile(dir, name, false)
    try {
      const lines = (await handle.readFile('utf8')).split('\n').reverse()
      for (const line of lines) {
        if (!line) continue
        try {
          events.push(readEntry(line))
        } catch {
          unavailable()
        }
        if (events.length === 100) return events
      }
    } finally {
      await handle.close()
    }
  }
  return events
}
