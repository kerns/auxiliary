import { previewFor } from './sharing/preview.js'
import { designs, inherit } from './sharing/cards.js'
import sharp from 'sharp'
import { photos } from './photos.js'
import images from './auxiliary.images.json' with { type: 'json' }
import { defineConfig } from 'vite'
import storyDefinition from './auxiliary/collections/stories.json' with { type: 'json' }
import { draftCollection, inspectReferences, openFile } from 'vite-plugin-auxiliary/files'
import { auxiliary, mediaSourceFields, type PageOptions, type DescribedPageOptions, type PickSource } from 'vite-plugin-auxiliary'
import { sections, curatedSection, storyPath, titleFormats, newestFirst, readingOrder } from './catalog.js'

const cover = { key: 'cover', label: 'Illustration', choices: images.assets.map(({ id }) => id) }
const coverFields = [
  cover,
  'coverCrop',
  'coverFocus',
  'coverBase',
  { key: 'coverAlt', label: 'Alt text', width: 'half', wrap: true },
  { key: 'coverCaption', label: 'Caption', width: 'half', wrap: true },
] as const
const coverKeys = coverFields.map((field) => (typeof field === 'string' ? field : field.key))
const imageFields = images.assets.flatMap((asset) =>
  ['Crop', 'Focus', 'Base', 'Credit', 'Title'].map((suffix) => asset.key + suffix),
)
imageFields.push('mediaFolders', ...images.sources.flatMap(mediaSourceFields))
const pages: Record<string, PageOptions | DescribedPageOptions> = {
  '/': {
    file: 'content/issue.json',
    fields: {
      title: { type: 'text', label: 'Masthead' },
      edition: { type: 'text', label: 'Issue' },
      season: { type: 'text', label: 'Season' },
      lead: { type: 'pick', required: true, label: 'Cover story', from: 'Journal' },
      layout: { type: 'choice', label: 'Cover layout', options: ['Picture left', 'Picture right', 'Wide'] },
    },
    editor: {
      fields: [
        'title',
        { key: 'edition', width: 'half' },
        { key: 'season', width: 'half' },
        { key: 'lead', width: 'half' },
        { key: 'layout', width: 'half' },
      ],
    },
  },
  '/about': {
    file: 'content/about.md',
    fields: ['title', ...coverKeys, 'body'],
    editor: { fields: ['title', ...coverFields, 'body'] },
  },
}

pages['/collections'] = {
  file: 'content/collections.json',
  fields: ['title', 'intro'],
  editor: { fields: ['title', { key: 'intro', label: 'Introduction', wrap: true }] },
}

const address = (file: string) => storyPath(file.slice('content/stories/'.length, -'.md'.length))

const contextFiles = [
  'sharing/folio.ts', 'sharing/cards.ts', 'social.ts', 'sharing/preview.ts',
  'metadata.js', 'prerender.jsx', 'vite.config.ts',
]

// Coast can feature any published story. Islands follows the story's own section.
const sources: Record<string, PickSource> = {}
for (const [group, path] of Object.entries({ Journal: '/journal', ...sections })) {
  const journal = path === '/journal'
  const curated = group === curatedSection
  sources[group] = async () => {
    const { targets } = await inspectReferences(import.meta.dirname)
    const published = targets.filter(row => row.kind === 'stories' && row.eligible)
    const rows = await Promise.all(published.map(async ({ id, file, revision }) => {
      const current = await openFile(import.meta.dirname, {
        file, fields: ['title', 'collection', 'date', 'cover', 'sequence'],
      }).read()
      if (current.revision !== revision) throw Error('Story changed. Check the list again')
      const { data } = current
      if (!journal && !curated && data.collection !== group) return []
      const poster = images.assets.find(asset => asset.id === data.cover)?.src
      return [{ id, label: String(data.title).trim() || id, editPage: address(file),
        ...(poster && { poster }), date: data.date, sequence: data.sequence }]
    }))
    const items = rows.flat().sort((a, b) => readingOrder(
      { sequence: a.sequence, path: a.editPage }, { sequence: b.sequence, path: b.editPage },
    ))
    return { items, orders: { 'Newest first': [...items].sort(newestFirst).map(row => row.id) } }
  }
  pages[path] = {
    file: 'content' + path + '.json',
    fields: {
      title: { type: 'text', label: 'Title' },
      intro: { type: 'text', label: 'Introduction', long: true, ...(!journal && { format: 'inline' as const }) },
      layout: { type: 'choice', label: 'Story layout', required: true, options: ['Grid', 'Feature', 'List'] },
      order: { type: 'choice', label: 'Story order', required: true, options: ['Manual', 'Newest first'] },
      storyIds: { type: 'pick', label: 'Stories', many: true, from: group },
      ...(!journal && { sharing: { type: 'choice', label: 'Section template', required: true, options: designs } as const }),
      // The registered media field supplies its own array reader and control.
      ...(journal && { voyage: { type: 'text', long: true, label: 'Media collection' } as const }),
    },
    editor: {
      fields: [
        'title', 'intro',
        { key: 'layout', width: 'half' },
        { key: 'order', width: 'half' },
        ...(!journal ? [{
          label: 'Sharing', collapsible: false,
          fields: ['sharing'], contextFiles,
          preview: previewFor(group),
        }] : []),
        { key: 'storyIds', curated, orderBy: { field: 'order', manual: 'Manual' } },
      ],
    },
  }
}

const stories = draftCollection('stories', storyDefinition, ({ file, data }) => {
  if (data.state === 'trash') return null
  if (data.state !== 'published') throw Error('Check story state in ' + file)
  return address(file)
})
const article = {
  fields: stories.fields,
  editor: {
    fields: [
      { key: 'title', label: 'Headline', width: 'half' },
      { key: 'date', label: 'Publication date', input: 'date', width: 'half' },
      { key: 'intro', label: 'Summary', wrap: true },
      { key: 'author', label: 'Byline', width: 'half' },
      { key: 'collection', label: 'Collection', choices: Object.keys(sections), width: 'half' },
      ...coverFields,
      { key: 'body', blocks: true },
      {
        label: 'Sharing', collapsible: false,
        fields: [{ key: 'sharing', label: 'Template', choices: [inherit, ...designs] }],
        contextFiles: [...contextFiles, ...Object.values(sections).map(path => 'content' + path + '.json')],
        preview: previewFor('story'),
      },
    ],
  },
} satisfies Omit<PageOptions, 'file'>

function visitorPage(page: PageOptions | DescribedPageOptions): PageOptions | DescribedPageOptions {
  const { file, fields } = page
  function listed(keys: typeof fields): keys is readonly string[] {
    return Array.isArray(keys)
  }
  return listed(fields)
    ? { file, fields: fields.filter(key => key !== 'coverBase') }
    : { file, fields }
}

const origin = process.env.AUXILIARY_PREVIEW_ORIGIN
export default defineConfig(({ command }) => ({
  plugins: [
    photos(images.assets),
    auxiliary({
      admin: true,
      types: true,
      inlineLinks: {
        stories: true,
        magazine: [
          { id: 'about', label: 'About the magazine', href: '/about/' },
          { id: 'shelves', label: 'Collection shelves', href: '/collections/#shelves' },
        ],
      },
      sources,
      collections: {
        stories: {
          directory: stories.directory,
          extension: stories.extension,
          ...(command === 'serve'
            ? { ...article, draftTemplate: stories.draftTemplate }
            : { fields: article.fields.filter(key => key !== 'coverBase') }),
          routeFields: stories.routeFields,
          publication: { draft: storyDefinition.draft, trash: 'trash' },
          route: stories.route,
          draft: stories.draft,
        },
      },
      ...(command === 'serve' && { photoImport: { sharp } }),
      // Visitor rendering needs the coordinates, never the source fingerprint.
      pages:
        command === 'serve'
          ? pages
          : Object.fromEntries(Object.entries(pages).map(([route, page]) => [route, visitorPage(page)])),
      records: {
        images: {
          label: 'Media',
          file: images.defaults,
          fields:
            command === 'serve'
              ? imageFields
              : imageFields.filter((key) => key.endsWith('Crop') || key.endsWith('Focus')),
          editor: command === 'serve' ? { fields: imageFields } : undefined,
        },
        site: {
          label: 'Site settings',
          file: 'content/site.json',
          fields: {
            footerLabel: { type: 'text', label: 'Footer link' },
            siteName: { type: 'text', label: 'Site name' },
            accent: { type: 'text', label: 'Accent color · Light' },
            accentDark: { type: 'text', label: 'Accent color · Dark' },
            titleFormat: { type: 'choice', label: 'Title format', options: titleFormats },
            description: { type: 'text', label: 'Description', long: true },
            socialImage: { type: 'text', label: 'Social image' },
            ...(command === 'serve' && {
              socialImageCrop: { type: 'text' },
              socialImageFocus: { type: 'text' },
              socialImageBase: { type: 'text' },
            }),
          },
          editor:
            command === 'serve'
              ? {
                  fields: [
                    {
                      label: 'Site name and titles', collapsible: false,
                      fields: [
                        { key: 'siteName', width: 'half' },
                        { key: 'titleFormat', width: 'half' },
                        { key: 'accent', input: 'color', dark: 'accentDark' },
                        { key: 'accentDark', input: 'color' },
                      ],
                    },
                    {
                      label: 'Open Graph', collapsible: false,
                      card: { image: 'socialImage', description: 'description', title: 'siteName' },
                      fields: [
                        'description',
                        'socialImage',
                        'socialImageCrop',
                        'socialImageFocus',
                        'socialImageBase',
                      ],
                    },
                    {
                      label: 'Footer', collapsible: false,
                      contextFiles: ['Issue.jsx'],
                      fields: ['footerLabel'],
                    },
                  ],
                }
              : undefined,
        },
      },
    }),
  ],
  build: {
    outDir: 'dist/site',
    rolldownOptions: {
      onwarn(message, warn) {
        if (message.code === 'MODULE_LEVEL_DIRECTIVE' && message.message.includes('use client')) return
        warn(message)
      },
    },
  },
  server: {
    host: '127.0.0.1',
    strictPort: true,
    cors: false,
    allowedHosts: origin ? [new URL(origin).hostname] : [],
  },
}))
