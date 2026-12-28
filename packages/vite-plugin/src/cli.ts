import { buffer } from 'node:stream/consumers'
import { parseArgs } from 'node:util'
import { DeclarationFile, operationFailure } from './errors.js'
import { addEntry, applySetup, inspectSetup, previewSetup, openFile, diagnoseProject, inspectIdentities, inspectReferences, referenceImpact } from './files.js'
import { ActorRequired, withCaller, flushLog, recent, record, onOperationWarning, wasLogged } from './log.js'
import { openCatalog } from './catalog.js'
import { entryRecovery, groups, setupRecovery, setupGuide, globalFlags, commandFor, commandName, help, options, unknownOption, UsageError } from './cli-help.js'

// Decide the diagnostic format even when strict argument parsing fails.
// Everything after -- is a literal, including a field value of "--json".
const argv = process.argv.slice(2)
const separator = argv.indexOf('--')
const switches = separator < 0 ? argv : argv.slice(0, separator)
const json = switches.includes('--json')

function parse() {
  try {
    return parseArgs({ options, allowPositionals: true, tokens: true })
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ERR_PARSE_ARGS_UNKNOWN_OPTION') {
      const bad = switches
        .filter((arg) => arg.startsWith('--'))
        .map((arg) => arg.slice(2).split('=')[0] ?? '')
        .find((name) => !Object.hasOwn(options, name))
      if (bad) {
        // Recover the command for a hint only. The failed parse can never reach a handler.
        const { positionals, values } = parseArgs({ options, allowPositionals: true, strict: false })
        throw unknownOption(bad, values.help ? 'help' : commandName(positionals))
      }
    }
    throw error
  }
}

async function run({ values, positionals, tokens }: ReturnType<typeof parse>) {
  const seen = new Set<string>()
  for (const token of tokens) {
    if (token.kind !== 'option') continue
    if (seen.has(token.name)) throw Error('Repeated option --' + token.name)
    seen.add(token.name)
  }
  const [command = '', file, ...args] = positionals
  const showHelp = values.help || !positionals.length || command === 'help' || (groups.includes(command) && file === undefined)
  const name = commandName(positionals)
  const spec = showHelp ? undefined : commandFor(name)
  for (const key of seen) {
    if (!globalFlags.some((flag) => flag === key) && !spec?.flags?.some((flag) => flag === key))
      throw Error('Unexpected option --' + key + '. See aux help')
  }
  if (showHelp) {
    const topic = command === 'help' && !values.help ? positionals.slice(1).join(' ') : name ?? ''
    return console.log(help(topic, json))
  }
  const usage = (hint = '') => {
    const topic = spec ?? commandFor(name)
    const suggestion = 'aux help ' + topic.name
    return new UsageError(['Use aux ' + topic.usage + '.', hint, 'See ' + suggestion + '.'].filter(Boolean).join(' '), suggestion)
  }
  for (const name of ['if-match', 'if-next', 'if-refs'] as const) {
    const hash = values[name]
    if (hash !== undefined && !/^[0-9a-f]{64}$/.test(hash))
      throw Error('Expected a SHA-256 revision for --' + name)
  }
  const expected = values['if-match']
  const preview = values['dry-run']
  if (values['show-edits'] && (!preview || !values.json))
    throw Error('Use --show-edits only with set --dry-run --json')
  const next = values['if-next']
  if (command === 'add' && next && preview) throw Error('Omit --if-next for a preview')
  if (command !== 'add' && (next || values['if-refs']) && (preview || !expected))
    throw Error('Use revision pins with --if-match on apply')

  // Validate arguments before asking for an actor, and authorize before consuming stdin.
  const apply = <T>(work: () => T) => preview ? work() : withCaller('cli', actor, work, spec?.write)
  const show = (value: unknown) => console.log(JSON.stringify(value, null, values.json ? undefined : 2))
  if (command === 'init') {
    if (positionals.length !== 1) throw usage()
    const report = setupGuide(await inspectSetup(process.cwd()))
    if (report.unknown.length) process.exitCode = 1
    if (json) return show(report)
    console.log('Setup · read-only · partial coverage')
    console.log('Found · ' + (report.found.join(', ') || 'No matches'))
    if (report.mentions.length) console.log('Mentions vite-plugin-auxiliary · ' + report.mentions.join(', '))
    if (report.unknown.length) console.log('Unchecked · ' + report.unknown.join(', '))
    if (report.absent.length) console.log('Absent · ' + report.absent.length + ' paths (see --json)')
    console.log(report.gaps.join(' ') + '\n')
    for (const step of report.steps) console.log('• ' + step)
    if (report.example)
      console.log('\nExample for a new page only\n' + report.example)
    return
  }
  if (command === 'add') {
    const [target] = args
    if (!target || args.length !== 1) throw usage()
    const root = process.cwd()
    const { id } = values
    if (file === 'entry') {
      if (next && id) return show(await apply(() => addEntry(root, target, { id, nextRevision: next })))
      if (next || id !== undefined) throw Error('Preview first, then supply both --id and --if-next')
    } else if (file === 'page' || file === 'collection') {
      if (next) return show(await apply(() => applySetup(root, { kind: file, name: target }, next)))
    } else throw Error('See aux help add')
    const result = file === 'entry' ? await addEntry(root, target) : await previewSetup(root, { kind: file, name: target })
    show({
      ...result, dryRun: true, applyRequiresActor: true,
      recovery: 'id' in result ? entryRecovery : setupRecovery,
    })
    if (!json) console.log('\nTo apply, run aux ' + name + ' ' + target +
      ('id' in result ? ' --id ' + result.id : '') + ' --if-next ' + result.nextRevision +
      ' --actor ' + (actor === 'unknown' ? 'person' : actor))
    return
  }
  if (command === 'doctor') {
    if (positionals.length !== 1) throw usage()
    const report = await diagnoseProject(process.cwd())
    if (report.status !== 'ok') process.exitCode = 1
    const suggestion = report.status === 'unchecked' ? 'aux init' : undefined
    if (values.json) return show({ ...report, suggestion })
    console.log('Declared checks · ' + report.status)
    for (const [name, check] of Object.entries(report.checks))
      console.log(name + ' · ' + check.status + ' · ' + check.message)
    for (const gap of report.gaps) console.log('Outside this check · ' + gap)
    if (suggestion) console.log('For read-only setup discovery run ' + suggestion)
    return
  }
  if (command === 'media') {
    const catalog = openCatalog(process.cwd())
    if (file === 'register') {
      const [kind, id, label] = args
      if (kind !== 'live' || !id || !label || args.length !== 3)
        throw usage('Only live components can be registered here. No files are imported.')
      const component = { kind: 'Live' as const, id, label, ...(values.thumbnail === undefined ? {} : { thumbnail: values.thumbnail }) }
      if (preview && expected === undefined && next === undefined) return show({ ...(await catalog.preview(component)), applyRequiresActor: true })
      if (!preview && expected && next)
        return show(await apply(() => catalog.register(component, { revision: expected, nextRevision: next })))
      throw Error('Preview with --dry-run, then pass --if-match REVISION and --if-next NEXT_REVISION')
    }
    if (file === 'list' && !args.length) return show(await catalog.list())
    if (file === 'inspect' && args.length === 1 && args[0] !== undefined) {
      const report = await catalog.inspect(args[0])
      if (!report.complete || report.status === 'missing') process.exitCode = 1
      return show(report)
    }
    if (file === 'check' && !args.length) return show(await catalog.check())
    throw usage()
  }
  if (command === 'ids') {
    const { extension, identity = 'id' } = values
    if (!file || args.length || (extension !== '.md' && extension !== '.mdx' && extension !== '.json'))
      throw usage('Choose .md, .mdx or .json.')
    const directory = file.replace(/^\.\//, '').replace(/\/$/, '')
    const report = await inspectIdentities(process.cwd(), { directory, extension, identity })
    if (report.status !== 'ok') process.exitCode = 1
    if (json) return show(report)
    console.log('IDs · ' + report.status + ' · ' + report.rows.length + ' files · field ' + JSON.stringify(identity))
    for (const row of report.rows)
      console.log(row.status, JSON.stringify(row.file), 'id' in row ? JSON.stringify(row.id) : row.reason)
    return
  }
  if (command === 'refs') {
    if (file && args.length === 1 && args[0] !== undefined) {
      const report = await referenceImpact(process.cwd(), file, args[0])
      if (!report.complete || report.status === 'missing' || report.status === 'ambiguous') process.exitCode = 1
      return show(report)
    }
    if (positionals.length !== 1) throw usage()
    const report = await inspectReferences(process.cwd())
    if (report.diagnostics.length) process.exitCode = 1
    if (values.json) return console.log(JSON.stringify(report))
    console.log(report.coverage)
    for (const t of report.targets)
      console.log(JSON.stringify(t.kind + ' ' + t.id), JSON.stringify(t.file), t.eligible ? '' : '(excluded)')
    for (const u of report.uses)
      console.log(
        JSON.stringify(u.file + ' → ' + u.field),
        JSON.stringify(u.kind + ' ' + u.id),
        JSON.stringify(u.target),
      )
    for (const d of report.diagnostics) console.error(d.code, JSON.stringify(d))
    return
  }
  if (command === 'log') {
    if (positionals.length !== 1) throw usage()
    const events = await recent(process.cwd())
    return console.log(
      values.json
        ? JSON.stringify({ events })
        : events
            .map((e) =>
              [
                e.time,
                e.channel,
                e.actor,
                e.action,
                e.result,
                e.file && JSON.stringify(e.file),
                e.ms !== undefined && e.ms + 'ms',
                e.count !== undefined && '(' + e.count + ')',
              ]
                .filter(Boolean)
                .join(' '),
            )
            .join('\n') || 'No recent operations',
    )
  }
  if (!file || !['check', 'inspect', 'set'].includes(command)) throw usage()
  const [field = '', input] = args
  const root = process.cwd()
  const print = (result: Record<string, unknown>) =>
    console.log(
      values.json
        ? JSON.stringify(result)
        : Object.entries(result)
            .map(([k, v]) => k + ': ' + v)
            .join('\n'),
    )

  if (command !== 'set') {
    if (command === 'inspect' && args.length > 1) throw usage('Inspect one field at a time.')
    if (command === 'inspect' && args.length === 0) {
      const { revision, fields } = await openFile(root, { file }).inspect()
      if (values.json) return print({ file, revision, fields })
      print({ file, revision })
      console.log('fields:')
      // Quote unusual names so a line break can't look like another field.
      for (const [name, type] of Object.entries(fields))
        console.log('  ' + (/^[\w-]+$/.test(name) ? name : JSON.stringify(name)) + ': ' + type)
      return
    }
    if (command === 'check') {
      const store = args.length ? openFile(root, { file, fields: args }) : openFile(root, { file })
      return print({ file, ...(await store.check()) })
    }
    const { revision, data } = await openFile(root, { file, fields: [field] }).read()
    return print({ file, revision, field, value: data[field] })
  }

  if (!field || args.length !== (values.stdin ? 1 : 2)) throw usage('Supply a field and either VALUE or --stdin.')
  const store = openFile(root, { file, fields: [field] })
  const writeRevision = preview ? null : expected
  if (writeRevision === undefined) throw Error('Inspect first and pass --if-match REVISION or use --dry-run')
  if (values.stdin && !preview && !next)
    throw Error('Preview stdin with --dry-run, then supply both --if-match and --if-next')
  if (values.stdin && process.stdin.isTTY) throw Error('Pipe text or redirect a file to --stdin')
  if (values.boolean && (values.stdin || (input !== 'true' && input !== 'false')))
    throw Error('Use --boolean with true or false')
  return apply(async () => {
    const value = values.boolean
      ? input === 'true'
      : values.stdin
        ? new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(await buffer(process.stdin))
        : input
    if (value === undefined) throw Error('Supply a value or --stdin')
    if (writeRevision === null) {
      const { revision, nextRevision, referenceRevision, edits } = await store.preview(
        { [field]: value },
        expected,
      )
      return print({
        file,
        field,
        dryRun: true,
        applyRequiresActor: true,
        revision,
        nextRevision,
        ...(referenceRevision ? { referenceRevision } : {}),
        changed: revision !== nextRevision,
        ...(values['show-edits'] ? { edits } : {}),
      })
    }
    const revision = await store.save({ [field]: value }, {
      revision: writeRevision,
      ...(values['if-refs'] && { referenceRevision: values['if-refs'] }),
      ...(next && { nextRevision: next }),
    })
    print({ file, field, revision, changed: expected !== revision })
  })
}

function diagnostic(error: unknown, conflict: boolean) {
  if (error instanceof ActorRequired) return 'Declare who is writing with --actor person or --actor agent'
  if (error instanceof DeclarationFile && error.kind !== 'collection')
    return error.message + '. Check with ' + (error.kind === 'references' ? 'aux refs' : 'aux media check')
  if (!(error instanceof Error)) return 'Command failed. Check the project and try again'
  if (conflict) return error.message || 'File changed. Inspect it again and reconcile your edit'
  if ('syscall' in error && 'code' in error && typeof error.syscall === 'string' && typeof error.code === 'string')
    return error.code + ' during ' + error.syscall + '. Check the project path and permissions'
  return error.message || 'Command failed. Check the project and try again'
}

let warning: string | undefined
onOperationWarning((message) => {
  warning = warning ? warning + '. ' + message : message
})
let actor: 'agent' | 'person' | 'unknown' = 'unknown'
async function main() {
  const args = parse()
  const declared = args.values.actor ?? process.env.AUXILIARY_ACTOR
  if (declared !== undefined) {
    if (declared !== 'agent' && declared !== 'person') throw Error('Use --actor person or --actor agent')
    actor = declared
  }
  return withCaller('cli', actor, () => run(args))
}
main()
  .then(async () => {
    await flushLog()
    if (warning) console.warn(json ? JSON.stringify({ code: 'warning', message: warning }) : warning)
  })
  .catch(async (error) => {
    if (!wasLogged(error)) {
      const action = error instanceof ActorRequired ? error.action : 'cli'
      withCaller('cli', actor, () => record(process.cwd(), action, undefined, 'rejected'))
    }
    await flushLog()
    const failure = operationFailure(error)
    const conflict = failure?.code === 'conflict'
    const message = diagnostic(error, conflict)
    const code = error instanceof ActorRequired ? 'actor-required'
      : failure?.code ?? 'error'
    if (!json && warning) console.warn(warning)
    console.error(
      json
        ? JSON.stringify({
            code,
            message,
            warning,
            suggestion: error instanceof UsageError ? error.suggestion : undefined,
            problem: failure?.code === 'invalid-reference' ? failure.problem : undefined,
          })
        : message,
    )
    process.exitCode = conflict ? 2 : 1
  })
