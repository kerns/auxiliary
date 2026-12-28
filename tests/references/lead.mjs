import { inspect, propose, apply } from './issue.mjs'
import { parseArgs } from 'node:util'

const { values, positionals } = parseArgs({
  options: { json: { type: 'boolean' }, apply: { type: 'string' } },
  allowPositionals: true,
})
try {
  const [id] = positionals
  if (positionals.length > 1 || (values.apply !== undefined && !id))
    throw Error('Use node lead.mjs [story-id [--apply preview-token]] [--json]')
  const result = !id
    ? await inspect()
    : values.apply === undefined
      ? await propose(id)
      : await apply(id, values.apply)
  if (result.diagnostics?.length) process.exitCode = 1
  if (values.json) console.log(JSON.stringify(result))
  else if (!id) {
    console.log(result.coverage)
    console.log('Lead', result.lead)
    for (const problem of result.diagnostics) console.log(problem.code, problem.id, ...(problem.files ?? []))
    for (const story of result.candidates) console.log(story.id, story.title, story.file)
  } else if (result.saved) console.log('Saved', result.revision)
  else {
    console.log(result.source, result.field, '→', result.story.title, result.story.file)
    for (const { before, after } of result.edits) console.log('-', before, '\n+', after)
    console.log('To apply, repeat with --apply', result.token)
  }
} catch (error) {
  const message = error.message || 'Check the files and preview again'
  console.error(values.json ? JSON.stringify({ error: message }) : message)
  process.exitCode = 1
}
