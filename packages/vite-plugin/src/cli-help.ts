import type { Write } from './log.js'
import type { inspectSetup } from './files.js'

// CLI vocabulary only. Handlers and the file operations decide whether an edit is safe.
export const options = {
  help: { type: 'boolean', short: 'h', description: 'Show help without opening the site' },
  actor: { type: 'string', description: 'Declare person or agent for the log. Overrides AUXILIARY_ACTOR' },
  json: { type: 'boolean', description: 'Write machine-readable results and diagnostics' },
  'dry-run': { type: 'boolean', description: 'Preview the change without saving' },
  id: { type: 'string', description: 'Draft UUID from an add entry preview' },
  extension: { type: 'string', description: 'File extension to scan (.md, .mdx or .json)' },
  identity: { type: 'string', description: 'Top-level permanent ID field (default id)' },
  thumbnail: { type: 'string', description: 'Existing public image path, for example /tide.svg' },
  stdin: { type: 'boolean', description: 'Read UTF-8 text from a pipe or file instead of VALUE' },
  boolean: { type: 'boolean', description: 'Use true or false for an existing boolean field' },
  'show-edits': { type: 'boolean', description: 'Include exact source fragments with --dry-run --json. These can contain private text or a whole article.' },
  'if-match': { type: 'string', description: 'Require the input hash from revision' },
  'if-next': { type: 'string', description: 'Require the reviewed result or creation plan to match nextRevision' },
  'if-refs': { type: 'string', description: 'Require declared references to match referenceRevision' },
} as const

type Flag = keyof typeof options
export const setupRecovery = 'If the reply is lost, repeat the preview without --if-next. Check existing files and review any remaining creates. A conflict can mean later edits.'
export const entryRecovery = 'If the reply is lost, run aux inspect FILE id --json on the preview path and compare the original ID. Check for moves and later edits. A new preview generates a different ID and can lead to a duplicate.'
export const globalFlags: Flag[] = ['help', 'json', 'actor']
type Command = {
  name: string
  usage: string
  summary: string
  details: string
  result: string
  examples: string[]
  flags?: Flag[]
  write?: Write
}

export function setupGuide(report: Awaited<ReturnType<typeof inspectSetup>>) {
  const { found, unknown, mentions } = report
  const steps = []
  if (unknown.length) steps.push('Resolve the unchecked paths before changing setup.')
  if (found.includes('auxiliary.refs.json') || found.includes('auxiliary.images.json'))
    steps.push('Run aux doctor to check declared references and media. Resolve failures before making changes.')
  if (found.some(path => path.startsWith('auxiliary/')) || found.includes('content/pages'))
    steps.push('Compare existing pages, declarations and templates with their bindings. Resume only missing work.')
  const config = found.some(path => path.startsWith('vite.config.'))
  if (config)
    steps.push('Follow the Vite config and its imports. Reuse existing plugin and field bindings.')
  else
    steps.push('Confirm the site root and locate the build configuration. Check for a parent workspace or custom config.')
  if (found.includes('index.html') && !config)
    steps.push('If this is plain HTML, follow the Plain HTML sites recipe. Check the existing pages and links before adding Vite.')
  if (!unknown.length && !found.length)
    steps.push('If starting a new site, preview a page with aux add page about --json or a collection with aux add collection projects --json.')
  steps.push(
    'Trace the requested field to its source. For JSON, Markdown or MDX use aux inspect FILE and aux check FILE.',
    'For an existing collection, confirm its directory, extension and identity field. See aux help ids for a read-only inventory.',
    'Keep IDs, links and URLs. Stop on ambiguous or duplicate IDs. If the requested setup already works, leave it unchanged.',
    'After changes, verify preview, save, reload and visitor build. See skills/auxiliary/SKILL.md in the installed package.',
  )
  const gaps = [
    'Only common paths here were checked. Existing setup may be elsewhere.',
    ...(mentions.length ? ['Package mentions alone cannot confirm active bindings.'] : []),
    'Check IDs, bindings and routes separately.',
  ]
  const example = `import { auxiliary } from 'vite-plugin-auxiliary'

auxiliary({
  admin: true,
  pages: {
    '/about': { file: 'content/pages/about.json', fields: ['title', 'intro'], editor: { fields: ['title', 'intro'] } },
  },
})`
  return { ...report, gaps, steps, ...(!unknown.length && !found.length ? { example } : {}) }
}

export const commands: Command[] = [
  {
    name: 'help',
    usage: 'help [COMMAND...]',
    summary: 'Find a command or look up its options',
    details: 'Use help media for the group or help media register for one command. With no arguments Auxiliary shows the command list.',
    result: 'version, topic, commands, globalFlags, options, exits and protocol',
    examples: ['help --json', 'help media register', 'set --help'],
  },
  {
    name: 'init',
    usage: 'init',
    summary: 'Inspect a new or existing site and suggest how to start or resume setup',
    details: 'Read-only. Run from the site root. Checks common paths and looks for the package name in package.json and standard Vite configs without running them. Coverage is always partial. Check unknown paths before making changes. Use doctor to validate declared references and media.',
    result: 'coverage, found, absent, unknown, mentions, gaps and steps. Includes a starter example only when found and unknown are empty. Unknown paths exit 1 with the report on stdout',
    examples: ['init', 'init --json --actor agent'],
  },
  {
    name: 'add page',
    usage: 'add page NAME',
    write: 'scaffold.create',
    summary: 'Start a JSON page and show its binding',
    details: 'Preview by default. Choose a simple name such as about. Apply with the returned nextRevision. Existing files are kept. Add the binding to your site yourself. ' + setupRecovery,
    flags: ['dry-run', 'if-next'],
    result: 'binding, next and either files with contents, recovery, dryRun, applyRequiresActor and nextRevision or created paths',
    examples: ['add page about --json', 'add page about --actor agent --if-next "$nextRevision"'],
  },
  {
    name: 'add collection',
    usage: 'add collection NAME',
    write: 'scaffold.create',
    summary: 'Start a Markdown collection with a private draft template',
    details: 'Preview by default. Creates an empty content directory, template and declaration. Keep these outside public directories. Apply with the returned nextRevision. Add the binding to your site. If unclear, ask whether all, some or no entries should open their own page. For each entry return null for private content, "list" for public content without a page, or a real page path. Read public entries from virtual:aux/entries. ' + setupRecovery,
    flags: ['dry-run', 'if-next'],
    result: 'binding, next and either files with contents, recovery, dryRun, applyRequiresActor and nextRevision or created paths',
    examples: ['add collection projects --json', 'add collection projects --actor agent --if-next "$nextRevision"'],
  },
  {
    name: 'add entry',
    usage: 'add entry COLLECTION',
    write: 'collections.create',
    summary: 'Create one private draft in a named collection',
    details: 'Preview by default. Use the exact collection key from auxiliary/collections/COLLECTION.json. The site must use the same draftCollection declaration and keep drafts private. Apply with the returned id and nextRevision. Restart a running Vite server to refresh membership. No URL is needed to create a draft. Keep its ID if you add a page later. ' + entryRecovery,
    flags: ['dry-run', 'id', 'if-next'],
    result: 'id, file, next and either recovery, dryRun, applyRequiresActor and nextRevision or the written revision',
    examples: ['add entry projects --json', 'add entry projects --actor agent --id "$id" --if-next "$nextRevision"'],
  },
  {
    name: 'doctor',
    usage: 'doctor',
    summary: 'Check the project’s declared references and media',
    details: 'Read each check. Missing declarations are skipped. A single passing check can give an overall ok. A failed or entirely unchecked project exits 1 with a report. Routes, bindings, browser drafts and undeclared links need separate checks.',
    result: 'status, checks, gaps and a suggestion when unchecked',
    examples: ['doctor --json'],
  },
  {
    name: 'inspect',
    usage: 'inspect FILE [FIELD]',
    summary: 'Discover fields or read one value',
    details: 'Omit FIELD to list top-level names and types without values. A stored type does not guarantee editability. Naming a field can reveal private text. Markdown prose uses body. MDX exposes only front matter.',
    result: 'file, revision and either fields or a field and its value',
    examples: ['inspect content/story.md', 'inspect content/story.md title --json'],
  },
  {
    name: 'check',
    usage: 'check FILE [FIELD...]',
    summary: 'Validate one file and any named fields',
    details: 'Check syntax, any named fields and applicable image rules in a content file. Use refs for declared links, media check for the catalog and doctor for both.',
    result: 'file and revision',
    examples: ['check content/story.md title body'],
  },
  {
    name: 'set',
    write: 'save',
    usage: 'set FILE FIELD [VALUE]',
    summary: 'Preview or replace one existing field',
    details: 'Inline values may appear in shell history and process lists. Use --stdin for private or multiline UTF-8 text. Preview with --dry-run. Saving requires --if-match. Repeat the input with --if-next to pin reviewed bytes (required for --stdin, including an intentional empty value). Add --if-refs when the preview returns referenceRevision. Check site-only choices first. Use the site publication workflow for declared publication fields. If the reply is lost, compare revision from aux inspect FILE --json with nextRevision before retrying.',
    flags: ['dry-run', 'stdin', 'boolean', 'show-edits', 'if-match', 'if-next', 'if-refs'],
    result: 'file, field, revision and changed. A preview adds dryRun, applyRequiresActor, nextRevision and, when applicable, referenceRevision and edits.',
    examples: [
      'set content/story.md title "First light" --dry-run --json --show-edits',
      'set content/story.md title "First light" --actor agent --if-match "$revision" --if-next "$nextRevision" --if-refs "$referenceRevision"',
      'set content/story.md featured true --boolean --dry-run',
      'set content/story.md body --stdin --dry-run < prose.md',
      'set content/story.md title --dry-run -- "-5 degrees"',
    ],
  },
  {
    name: 'ids',
    usage: 'ids DIRECTORY --extension EXT [--identity FIELD]',
    summary: 'Check permanent IDs in one collection before setup',
    details: 'Read-only. Supply --extension with the leading dot. Scans matching files recursively, including drafts. No declarations required. Output includes paths and valid strings from the selected field, which may be private. Confirm the identity field first (default id). Missing means the field is absent. Invalid means it fails the permanent string ID rules. Try aux check FILE for unreadable documents. Use aux refs KIND ID for declared uses.',
    flags: ['extension', 'identity'],
    result: 'directory, extension, identity, status and rows. Each row is present, duplicate, missing, invalid or unreadable. Missing, invalid and unreadable rows include a reason. Check no-front-matter files for collection membership. Only ok exits 0. Read stdout on exit 1 for issues, incomplete or empty. Unsafe traversal stops without a report.',
    examples: ['ids content/stories --extension .md --json --actor agent', 'ids content/projects --extension .json --identity projectId'],
  },
  {
    name: 'refs',
    usage: 'refs [KIND ID]',
    summary: 'Check declared content links or find uses of one record',
    details: 'Requires auxiliary.refs.json. Omit both arguments to check required links. Diagnostics exit 1. For one ID, also inspect declared lists and internal Markdown links. Missing or ambiguous targets and incomplete scans exit 1 with a report. An excluded target still resolves. Check status, problems and coverage before acting. Site code and browser drafts are outside the scan.',
    result: 'targets, uses and diagnostics, or a target status, uses and related problems for KIND ID',
    examples: ['refs --json', 'refs stories first --json'],
  },
  {
    name: 'media list',
    usage: 'media list',
    summary: 'List registered media source IDs',
    details: 'Reads auxiliary.images.json. Use an existing ID when the source is already registered.',
    result: 'revision and items',
    examples: ['media list --json'],
  },
  {
    name: 'media inspect',
    usage: 'media inspect ID',
    summary: 'Find a media source and its saved placements',
    details: 'A missing source or incomplete scan exits 1 with a report. Complete means all declared files were read. A missing ID may still have uses. Each use includes its explicit view ID even if retired. If absent, consult the site renderer. Run media check to validate stored IDs. An empty list of uses does not prove removal is safe. Check code, prose and browser drafts separately before removing anything.',
    result: 'id, revision, status, item, uses, complete, unreadable and coverage',
    examples: ['media inspect buoy --json'],
  },
  {
    name: 'media check',
    usage: 'media check',
    summary: 'Validate the media catalog, files and placements',
    details: 'Checks declared media, including original files, thumbnails and crops. Verify live renderer bindings in the site build.',
    result: 'revision, snapshot and coverage',
    examples: ['media check --json'],
  },
  {
    name: 'media register',
    write: 'media.register',
    usage: 'media register live ID LABEL [--thumbnail /IMAGE]',
    summary: 'Preview or register a live component in the existing catalog',
    details: 'Only live components are supported here. No files are imported. Choose a permanent ID independent of the display label. Use an existing AVIF, GIF, JPEG, PNG, SVG or WebP under public as an optional thumbnail. Preview with --dry-run, then repeat the same arguments with both revisions. The site supplies its own component and binding. This command writes only the catalog. If the reply is lost, compare revision from aux media list --json with nextRevision before retrying.',
    flags: ['thumbnail', 'dry-run', 'if-match', 'if-next'],
    result: 'revision and component. A preview also returns nextRevision and applyRequiresActor.',
    examples: [
      'media register live tide "Tide table" --thumbnail /tide.svg --dry-run --json',
      'media register live tide "Tide table" --thumbnail /tide.svg --actor agent --if-match "$revision" --if-next "$nextRevision"',
    ],
  },
  {
    name: 'log',
    usage: 'log',
    summary: 'Read the last 100 local events for this project',
    details: 'Events include time, pid, channel, actor, action and result, with file, duration in ms or count when available. A save that leaves the file untouched reports unchanged. Logs omit field values and arguments. Recover content from a separate backup.',
    result: 'events',
    examples: ['log --json'],
  },
]

export const exits = {
  0: 'Completed. Read lookup status and coverage before relying on the result.',
  1: 'A check or lookup reported problems on stdout, or an error prevented a result and went to stderr.',
  2: 'Conflict. Inspect the current state and preview again.',
}

export const protocol = [
  'Run aux from the site root with project-relative paths. The CLI does not load the Vite config.',
  'Writes require --actor agent for automation or --actor person for manual work. A process can set AUXILIARY_ACTOR instead. Reads and dry runs allow omission. This label is self-reported.',
  'Use --json for one JSON result on stdout. Errors use one JSON object on stderr with code, message and an optional suggestion. Suggestions never run. A warning can accompany a result on stderr. Check the exit code.',
  'After a conflict, read again and reconcile. After a lost reply, follow the command help before retrying. For add commands, nextRevision identifies a creation plan, not a file digest. For a locked file, see “Interrupted saves” in the plugin README.',
  'Use -- before a literal value that starts with a dash. Put all options before that separator.',
]

export function flagLabel(name: string, option: (typeof options)[Flag]) {
  if (name === 'extension') return '--extension EXT'
  if (name === 'identity') return '--identity FIELD'
  const value = name === 'actor' ? ' ACTOR' : name === 'id' ? ' UUID' : name === 'thumbnail' ? ' /IMAGE' : option.type === 'string' ? ' HASH' : ''
  return ('short' in option ? '-' + option.short + ', ' : '') + '--' + name + value
}

// Try one insertion, deletion, substitution or transposition. Never run a correction.
function near(input: string, word: string): boolean {
  if (input === word || input.length < 2 || Math.abs(input.length - word.length) > 1) return false
  let i = 0
  while (i < input.length && input[i] === word[i]) i++
  if (input.length > word.length) return input.slice(i + 1) === word.slice(i)
  if (word.length > input.length) return input.slice(i) === word.slice(i + 1)
  if (input.slice(i + 1) === word.slice(i + 1)) return true
  return input[i] === word[i + 1] && input[i + 1] === word[i] && input.slice(i + 2) === word.slice(i + 2)
}

export class UsageError extends Error {
  readonly suggestion: string | undefined
  constructor(message: string, suggestion?: string) {
    super(message)
    this.suggestion = suggestion
  }
}

function spelling(input: string, choices: string[]) {
  const matches = choices.filter((choice) => near(input, choice))
  return matches.length === 1 ? matches[0] : undefined
}

function typo(kind: string, suggestion?: string) {
  return new UsageError('Unknown ' + kind + '. ' + (suggestion ? 'Did you mean ' + suggestion + '?' : 'See aux help.'), suggestion)
}

export const groups = ['media', 'add']

export function commandName([command = '', subcommand]: string[]) {
  return groups.includes(command) && subcommand !== undefined ? command + ' ' + subcommand : command
}

export function unknownOption(name: string, command: string) {
  const flags = commands.find(c => c.name === command)?.flags ?? []
  const match = spelling(name, [...globalFlags, ...flags])
  return typo('option', match && '--' + match)
}

export function commandFor(name: string, helpOnly = false) {
  const command = commands.find((c) => c.name === name)
  if (command) return command
  if (['new', 'create', 'add story', 'add item', 'add entries'].includes(name))
    throw new UsageError('To start a draft, see aux help add entry.', 'aux help add entry')
  if (name === 'get') throw new UsageError('Use aux inspect FILE [FIELD] to read content.', 'aux help inspect')
  if (name === 'media get') throw new UsageError('Use aux media inspect ID to find a source.', 'aux help media inspect')
  if (name === 'status') throw new UsageError('Use aux init for read-only setup discovery, aux inspect FILE for its revision and fields, aux check FILE to validate it, or aux doctor for declared checks.', 'aux init')
  if (name === 'edit') throw new UsageError('Preview a field change with aux set FILE FIELD VALUE --dry-run. See aux help set.', 'aux help set')
  // An unknown command can suggest help for a write, never the write itself.
  const match = spelling(name, [...groups, ...commands.map(c => c.name)])
  const group = groups.find(group => name.startsWith(group + ' '))
  if (!match && group) throw new UsageError('Unknown command. See aux help ' + group + '.', 'aux help ' + group)
  const topic = helpOnly || commands.some(c => c.name === match && c.write)
  throw typo('command', match && (topic ? 'aux help ' : 'aux ') + match)
}

export function help(topic: string, json: boolean) {
  const list = topic === '' ? commands : groups.includes(topic)
    ? commands.filter((c) => c.name.startsWith(topic + ' '))
    : [commandFor(topic === 'media register live' ? 'media register' : topic, true)]
  const names = new Set<Flag>([...globalFlags, ...list.flatMap((c) => c.flags ?? [])])
  if (json)
    return JSON.stringify({
      version: 1, topic, globalFlags,
      commands: list.map(({ write, ...command }) => write ? { ...command, writes: true, applyRequiresActor: true } : command),
      options: Object.fromEntries([...names].map((name) => [name, options[name]])), exits, protocol,
    })
  const command = list.length === 1 ? list[0] : undefined
  const usage = command ? command.usage : (topic ? topic + ' ' : '') + 'COMMAND'
  const lines = ['Usage: aux ' + usage + ' [OPTIONS]', '']
  if (command) {
    lines.push(command.summary, '', command.details, '', 'Result: ' + command.result, '', 'Examples')
    for (const example of command.examples) lines.push('  aux ' + example)
  } else {
    for (const command of list) lines.push('  ' + command.usage.padEnd(38) + '  ' + command.summary)
    lines.push('', 'Run aux help COMMAND for details and examples.')
  }
  lines.push('', 'Options')
  for (const name of names) {
    if (list.length > 1 && !globalFlags.includes(name)) continue
    lines.push('  ' + flagLabel(name, options[name]).padEnd(20) + options[name].description)
  }
  lines.push('', ...protocol, '', 'Exit codes')
  for (const [code, meaning] of Object.entries(exits)) lines.push('  ' + code + '  ' + meaning)
  return lines.join('\n')
}
