// Type-checked by tests/types.test.mjs. Never run.
// A site can take its types from the functions themselves. Those still read `fields` as a list of names.
import { auxiliary } from '../../packages/vite-plugin/dist/index.js'
import { openFile } from '../../packages/vite-plugin/dist/files.js'

type Site = Parameters<typeof auxiliary>[0]
export function publicSite({ pages }: Extract<Site, { pages: unknown }>) {
  return auxiliary({
    pages: Object.fromEntries(
      Object.entries(pages).map(([route, page]) => [
        route,
        { file: page.file, fields: page.fields.filter((key) => key !== 'internal') },
      ]),
    ),
  })
}
export function fieldsForScript(file: Parameters<typeof openFile>[1]) {
  return file.fields.map((key) => key.toUpperCase())
}

// A site that lists its fields may pass an object carrying a property of its own. `sources` is one such name.
const mine = { file: 'post.md', fields: ['title'], sources: ['issues', 'stories'] }
export const listed = auxiliary(mine)
const several = { pages: { '/': { file: 'post.md', fields: ['title'] } }, sources: ['issues', 'stories'] }
export const listedPages = auxiliary(several)
