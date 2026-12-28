// Type-checked by tests/types.test.mjs. Never run.
import { auxiliary, type CollectionOptions, type Description, type EditorGroup, type PageOptions, type Values } from '../../packages/vite-plugin/dist/index.js'
import { addEntry, openFile, type FieldChanges } from '../../packages/vite-plugin/dist/files.js'

// A site written before fields could be described treats them as a list of names.
const pages: Record<string, PageOptions> = { '/': { file: 'home.json', fields: ['title', 'internal'] } }
const posts: CollectionOptions = {
  directory: 'posts',
  extension: '.md',
  fields: ['title'],
  route: ({ id }) => '/posts/' + id,
}
export const listed = auxiliary({
  pages: Object.fromEntries(
    Object.entries(pages).map(([route, page]) => [
      route,
      { file: page.file, fields: page.fields.filter((key) => key !== 'internal') },
    ]),
  ),
  collections: { posts: { ...posts, fields: posts.fields.map((key) => key) } },
})

// The same options take a description of each field.
export const described = auxiliary({
  pages: { '/': { file: 'home.md', fields: { title: { type: 'text', required: true }, tags: { type: 'list' } } } },
  collections: {
    posts: { ...posts, fields: { title: { type: 'text' }, cover: { type: 'pick', from: 'library' } } },
  },
  records: { site: { label: 'Site', file: 'site.md', fields: { name: { type: 'text' } } } },
  sources: { library: () => [{ id: 'harbor' }] },
})
export const scoped = auxiliary({ file: 'home.json', fields: ['title'], editorPaths: ['/', '/index.html'] as const })
// @ts-expect-error A page map already defines where to edit.
auxiliary({ pages, editorPaths: ['/'] })
export const one = auxiliary({ editorPaths: ['/news/'], file: 'home.md', fields: { title: { type: 'text' } } })
export const file = openFile('/site', { file: 'home.md', fields: { title: { type: 'text' } } })
const discovery = openFile('/site', { file: 'home.md' })
discovery.inspect()
discovery.check()
// @ts-expect-error Discovery alone cannot edit a file.
discovery.save({ title: 'Unreviewed' }, { revision: 'stale' })

const fields = {
  caption: { type: 'text' },
  show: { type: 'switch' },
  layout: { type: 'choice', required: true, options: ['Wide', 'Stack'] },
  scale: { type: 'choice', options: ['Linear', 'Log'] },
  credit: { type: 'text', edit: false },
  items: { type: 'pick', from: 'charts', many: true },
} as const satisfies Description
const chart = openFile('/site', { file: 'chart.json', fields })
const changes: FieldChanges<typeof fields> = { show: false, layout: 'Wide', scale: '' }
changes.caption = 'Monthly rainfall'
chart.preview(changes)
chart.save({ items: '["a"]' }, { revision: 'r' })
// @ts-expect-error A switch needs a boolean.
chart.preview({ show: 'false' })
// @ts-expect-error A required choice cannot be cleared.
chart.preview({ layout: '' })
// @ts-expect-error Save checks the same choices as preview.
chart.save({ layout: 'Diagonal' }, { revision: 'r' })
// @ts-expect-error A read-only field cannot be bundled with an editable one.
chart.preview({ caption: 'Rain', credit: 'Editor' })
// @ts-expect-error A fresh object literal must use known keys.
chart.preview({ layuot: 'Wide' })
// @ts-expect-error Inline descriptions retain their own option checks.
openFile('/site', { file: 'chart.json', fields: { caption: { type: 'text', reqired: true } } })
// @ts-expect-error Inline option literals stay narrow without an assertion.
openFile('/site', { file: 'chart.json', fields: { mode: { type: 'choice', options: ['A'] } } }).preview({ mode: 'B' })

export function dynamic(description: Description, edits: Values) {
  const handle: ReturnType<typeof openFile> = chart
  handle.preview(edits)
  return openFile('/site', { file: 'chart.json', fields: description }).preview(edits)
}

export async function createDraft(root: string): Promise<string> {
  const preview = await addEntry(root, 'projects')
  const saved = await addEntry(root, 'projects', preview)
  // @ts-expect-error A saved entry cannot authorize another write.
  await addEntry(root, 'projects', saved)
  return saved.revision
}

export const sharing = {
  label: 'Sharing', fields: ['template'], contextFiles: ['src/card.ts'],
  preview: { path: '/render', fields: ['title', 'template'] },
} as const satisfies EditorGroup
// @ts-expect-error A group has one preview, either a placement or a host-rendered image.
export const twoPreviews: EditorGroup = { ...sharing, card: { image: 'art', description: 'title' } }

const article = { file: 'article.md', fields: ['title', 'body'] }
const heading = { key: 'title', width: 'third' } as const
const body = { key: 'body', blocks: true } as const
auxiliary({
  pages: { '/': { ...article, editor: { fields: [
    { label: 'Article', fields: [heading, { ...body, width: 'full' }] },
  ] } } },
})
auxiliary({
  pages: { '/': { ...article, editor: { fields: [
    // @ts-expect-error A block editor needs a full row, even inside a group.
    { label: 'Article', fields: [heading, { ...body, width: 'third' }] },
  ] } } },
})
