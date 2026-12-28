// Soundings owns this template and its imports. Auxiliary owns the catalog write.
import { lstat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { openCatalog } from 'vite-plugin-auxiliary/media'

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { create: { type: 'boolean' } },
})
const [id, label] = positionals
if (positionals.length !== 2 || !/^[a-z][a-z0-9-]{0,62}$/.test(id))
  throw Error('Use node new-live-component.mjs short-id "Display name" [--create]')

const root = import.meta.dirname
const file = 'LiveComponent-' + id + '.jsx'
const path = join(root, file)
const { revision, nextRevision } = await openCatalog(root).preview({ kind: 'Live', id, label })
if (
  await lstat(path).catch((error) => {
    if (error.code !== 'ENOENT') throw error
  })
)
  throw Error(file + ' already exists')

const source = `export default function LiveComponent() {
  return <strong data-live="">{${JSON.stringify(label)}}</strong>
}
`
if (values.create) await writeFile(path, source, { flag: 'wx' })
console.log(
  JSON.stringify(
    {
      created: !!values.create,
      file,
      source,
      viewImport: `import LiveComponent from './${file}'`,
      viewEntry: `['${id}', LiveComponent]`,
      register: [
        'aux',
        'media',
        'register',
        'live',
        '--if-match',
        revision,
        '--if-next',
        nextRevision,
        '--',
        id,
        label,
      ],
    },
    null,
    2,
  ),
)
