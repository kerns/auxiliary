// The magazine keeps its reading order. Auxiliary resolves the public addresses.
import { photos } from './photos.js'
import images from './auxiliary.images.json' with { type: 'json' }
import { basename } from 'node:path'
import { auxiliary } from 'vite-plugin-auxiliary'
import { inspect } from './issue.mjs'
import { sections, storyPath } from './catalog.js'

export default async function config() {
  const snapshot = await inspect()
  if (snapshot.diagnostics.length) throw Error(JSON.stringify(snapshot.diagnostics))
  const pages = {
    '/': { file: 'content/issue.json', fields: ['title', 'edition', 'season', 'lead', 'layout'] },
    '/collections': { file: 'content/collections.json', fields: ['title', 'intro'] },
    '/about': { file: 'content/about.md', fields: ['title', 'cover', 'body'] },
  }
  for (const route of ['/journal', ...Object.values(sections)]) {
    pages[route] = {
      file: 'content' + route + '.json',
      fields: {
        title: { type: 'text' }, intro: { type: 'text' }, layout: { type: 'text' },
        order: { type: 'text' }, storyIds: { type: 'pick', many: true, from: 'entries' },
      },
    }
  }
  return {
    build: { outDir: 'dist/site' },
    plugins: [
      photos(images.assets),
      auxiliary({
        pages,
        sources: { entries: () => snapshot.candidates.map(({ id, title }) => ({ id, label: title })) },
        collections: {
          stories: {
            directory: 'content/stories',
            extension: '.md',
            routeFields: ['published'],
            route: ({ file, data }) => (data.published === true ? storyPath(basename(file, '.md')) : null),
            fields: ['title', 'intro', 'author', 'date', 'collection', 'cover', 'body', 'sequence'],
            editor: { fields: [{ key: 'title', label: 'Headline' }] },
          },
        },
        records: {
          site: {
            file: 'content/site.json',
            label: 'Site settings',
            fields: ['footerLabel', 'siteName', 'titleFormat', 'description', 'socialImage'],
          },
        },
      }),
      {
        name: 'soundings-trial',
        async buildEnd(error) {
          if (
            !error &&
            this.meta.watchMode === false &&
            JSON.stringify(await inspect()) !== JSON.stringify(snapshot)
          )
            throw Error('Stories changed during build. Rebuild before publishing')
        },
      },
    ],
  }
}
