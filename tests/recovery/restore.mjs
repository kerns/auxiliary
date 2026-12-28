// A rehearsal with generated data only. No history is enabled in the plugin.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rename, rm, stat, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { install } from '../site.mjs'

// A caller that promised undo must make the prior bytes durable first.
// Interrupt only this disposable worker, on either side of the real save.
const worker = `
  import {open,readFile,stat} from 'node:fs/promises'
  import {openFile} from 'vite-plugin-auxiliary/files'
  const [dir,phase]=process.argv.slice(1)
  const file='stories/first.md'
  const fields=['key','title']
  const live=openFile(process.cwd(),{file,fields})
  const changes={title:'New'}
  const plan=await live.preview(changes)
  async function persist(path,bytes){
    const handle=await open(dir+'/'+path,'wx',0o600)
    try {await handle.writeFile(bytes); await handle.sync()} finally {await handle.close()}
  }
  await persist('before.md',await readFile(file))
  const copy=await openFile(dir,{file:'before.md',fields}).read()
  if(copy.revision!==plan.revision) throw Error('Input changed')
  const {dev,ino}=await stat(process.cwd(),{bigint:true})
  await persist('receipt.json',JSON.stringify({checkout:dev+'-'+ino,kind:'stories',id:copy.data.key,before:plan.revision,after:plan.nextRevision}))
  const folder=await open(dir,'r')
  await folder.sync()
  await folder.close()
  if(phase==='before') process.kill(process.pid,'SIGKILL')
  await live.save(changes,plan)
  process.kill(process.pid,'SIGKILL')
`

test('a promised undo can recover an interrupted save and restore selected fields after a move', async (t) => {
  const { root, file, createServer, npm } = await install(t)
  const privateRoot = await mkdtemp(join(tmpdir(), 'aux-recovery-'))
  t.after(() => rm(privateRoot, { recursive: true, force: true }))
  const archive = () => mkdtemp(join(privateRoot, 'undo-'))
  const story = file('stories/first.md')
  const original =
    '\uFEFF---\r\nkey: story-5\r\ntitle: Old # retain\r\npublic: true\r\nother: [1, 2]\r\n---\r\nOriginal prose\r\n'
  const bytes = (path) => readFile(path, 'utf8')
  await mkdir(file('stories'))
  await writeFile(story, original)
  await writeFile(
    file('auxiliary.refs.json'),
    JSON.stringify({
      targets: { stories: { directory: 'stories', extension: '.md', identity: 'key', published: 'public' } },
      uses: [],
    }),
  )
  await writeFile(file('api.mjs'), "export * from 'vite-plugin-auxiliary/files'")
  const { openFile, referenceImpact } = await import(pathToFileURL(file('api.mjs')))
  const run = (dir, phase) =>
    spawnSync(process.execPath, ['--input-type=module', '-e', worker, dir, phase], {
      cwd: root,
      env: { ...process.env, HOME: privateRoot },
      encoding: 'utf8',
    })
  const readPlan = async (dir) => JSON.parse(await bytes(join(dir, 'receipt.json')))
  async function locate({ checkout, kind, id, before, after }, current = root) {
    // Conservative local check for a different directory at the same path.
    // Device and inode can be reused. This is not a permanent project ID.
    const { dev, ino } = await stat(current, { bigint: true })
    if (dev + '-' + ino !== checkout) throw Error('Different checkout')
    const { targets } = await referenceImpact(current, kind, id)
    if (targets.length !== 1) throw Error('Resolve identity first')
    const [{ file, revision }] = targets
    const state = revision === before ? 'before' : revision === after ? 'after' : 'diverged'
    return { file, revision, state }
  }

  // This rehearsal requires a preexisting private archive. An absent location fails closed.
  assert.match(run(join(privateRoot, 'unavailable'), 'after').stderr, /ENOENT/)
  assert.equal(await bytes(story), original)
  const blocked = await archive()
  await writeFile(join(blocked, 'before.md'), 'existing')
  const failed = run(blocked, 'after')
  assert.match(failed.stderr, /EEXIST/)
  assert.equal(await bytes(story), original)
  assert.equal(await bytes(join(blocked, 'before.md')), 'existing')
  const dir = await archive()
  for (const phase of ['before', 'after']) {
    const folder = phase === 'before' ? await archive() : dir
    const started = performance.now()
    const exit = run(folder, phase)
    const retained =
      (await stat(join(folder, 'before.md'))).size + (await stat(join(folder, 'receipt.json'))).size
    t.diagnostic(
      phase +
        ' interrupt including Node startup ' +
        Math.round(performance.now() - started) +
        ' ms, ' +
        retained +
        ' bytes retained',
    )
    assert.equal(exit.signal, 'SIGKILL', exit.stderr)
    assert.equal((await locate(await readPlan(folder))).state, phase)
    assert.equal((await stat(folder)).mode & 0o077, 0)
    for (const entry of ['before.md', 'receipt.json'])
      assert.equal((await stat(join(folder, entry))).mode & 0o077, 0)
    assert.equal(await bytes(join(folder, 'before.md')), original)
    assert.equal(await bytes(story), phase === 'before' ? original : original.replace('Old', '\"New\"'))
  }

  const receipt = await readPlan(dir)
  const privateLog = spawnSync(file('node_modules/.bin/aux'), ['log', '--json'], {
    cwd: root,
    env: { ...process.env, HOME: privateRoot },
    encoding: 'utf8',
  })
  assert.equal(privateLog.status, 0)
  assert.doesNotMatch(privateLog.stdout, /Original prose|# retain|undo-/)
  const server = await createServer({
    root,
    appType: 'mpa',
    server: { host: '127.0.0.1', port: 0 },
    logLevel: 'silent',
  })
  try {
    await server.listen()
    for (const entry of ['before.md', 'receipt.json']) {
      for (const suffix of ['', '?raw']) {
        const response = await fetch(server.resolvedUrls.local[0] + '@fs/' + join(dir, entry) + suffix)
        assert.ok([403, 404].includes(response.status))
      }
    }
  } finally {
    await server.close()
  }
  npm('run', 'build')

  const other = join(privateRoot, 'other')
  await mkdir(other)
  await assert.rejects(locate(receipt, other), /Different checkout/)
  const moved = file('stories/renamed.md')
  await rename(story, moved)
  await writeFile(story, original)
  await assert.rejects(locate(receipt), /Resolve identity/)
  await writeFile(story, original.replace('story-5', 'other'))
  const current = original.replace('Old', '\"New\"').replace('true', 'false').replace('Original', 'Revised')
  await writeFile(moved, current)
  assert.equal((await locate(receipt)).state, 'diverged')

  // Only restore the approved title. Never offer an automatic replay of a third version.
  async function preview() {
    const copy = await openFile(dir, { file: 'before.md', fields: ['key', 'title'] }).read()
    assert.equal(copy.revision, receipt.before, 'Invalid history')
    assert.equal(copy.data.key, receipt.id)
    const { file, revision } = await locate(receipt)
    const target = openFile(root, { file, fields: ['title'] })
    const changes = { title: copy.data.title }
    const plan = await target.preview(changes, revision)
    return () => target.save(changes, plan)
  }
  await writeFile(moved, current.replace('title:', 'heading:'))
  await assert.rejects(preview(), /title/)
  await writeFile(moved, current)
  const stale = await preview()
  const latest = current.replace('[1, 2]', '[3, 4]')
  await writeFile(moved, latest)
  await assert.rejects(stale(), { name: 'Conflict' })
  assert.equal(await bytes(moved), latest)
  const restore = await preview()
  await restore()
  assert.equal(await bytes(moved), latest.replace('New', 'Old'))
  assert.equal(await bytes(story), original.replace('story-5', 'other'))
  await writeFile(join(dir, 'before.md'), original.replace('Old', 'Wrong'))
  await assert.rejects(preview(), /Invalid history/)
  await rm(join(dir, 'before.md'))
  await symlink(moved, join(dir, 'before.md'))
  await assert.rejects(preview(), /unlinked/)
  await rm(moved)
  await assert.rejects(locate(receipt), /Resolve identity/)
})
