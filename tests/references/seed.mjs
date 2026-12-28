import { readFile, writeFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'

const stories = {
  'North Head': 'north-head',
  'Evening ferry': 'last-boat',
  'The causeway': 'low-water',
  'The inlet': 'shelter',
  'Stone pier': 'morning',
  'The paint tin': 'red-island',
}

// Give this disposable trial its own publication and order metadata.
export async function seed(root) {
  const content = join(root, 'content')
  const directory = join(content, 'stories')
  const issue = join(content, 'issue.json')
  const source = await readFile(issue, 'utf8')
  const draft = join(directory, 'outer-harbor.md')
  await writeFile(draft, (await readFile(draft, 'utf8')).replace(/^---\n/, '---\npublished: false\norder: "0"\n'))
  const targets = new Map()
  for (const [label, slug] of Object.entries(stories)) {
    const id = process.env.CATALOG_KEYS ? label : randomUUID()
    const file = join(directory, slug + '.md')
    const story = await readFile(file, 'utf8')
    await writeFile(
      file,
      story.replace(/^id: .*$/m, `id: ${JSON.stringify(id)}\npublished: true\norder: "${targets.size}"`),
    )
    targets.set(label, id)
  }
  const lead = targets.get(JSON.parse(source).lead)
  if (!lead) throw Error('Unknown lead in sample')
  await writeFile(issue, source.replace(/"lead": "[^"]+"/, `"lead": ${JSON.stringify(lead)}`))
  return targets
}
