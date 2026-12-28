// Use in vite.config only. Pass the site's Vite root, not its public directory.
import { openFile } from 'vite-plugin-auxiliary/files'
import { works, sorts } from './gallery.mjs'

export function galleryEditor(root) {
  const pages = {
    // A homepage hero needs only drag handles and its own ordered IDs.
    '/': {
      file: 'content/home.json',
      fields: { workIds: { type: 'pick', label: 'Hero', many: true, from: 'works' } },
      editor: { fields: [{ key: 'workIds', orderBy: 'manual' }] },
    },
    '/gallery': {
      file: 'content/gallery.json',
      fields: {
        order: { type: 'choice', label: 'Order', required: true, options: ['Manual', ...Object.keys(sorts)] },
        workIds: { type: 'pick', label: 'Works', many: true, from: 'works' },
      },
      editor: { fields: [
        'order',
        { key: 'workIds', orderBy: { field: 'order', manual: 'Manual' } },
      ] },
    },
  }
  for (const { id, page } of works) {
    pages[page] = {
      file: 'content/' + id + '.json',
      fields: ['title', 'date'],
      editor: { fields: ['title', { key: 'date', label: 'Date (YYYY-MM-DD)' }] },
    }
  }

  // Point at an existing still, or omit it. No media import or new image ID needed.
  const posters = new Map([['a1', '/dunes.svg']])
  async function entries() {
    const rows = await Promise.all(works.map(async ({ id, page }) => {
      const { data: work } = await openFile(root, pages[page]).read()
      return { id, page, work }
    }))
    const items = rows.map(({ id, page, work }) => ({
      id, editPage: page, label: String(work.title ?? '').trim() || id, poster: posters.get(id),
    }))
    const orders = Object.fromEntries(Object.entries(sorts).map(([name, compare]) =>
      [name, [...rows].sort(compare).map(row => row.id)]
    ))
    return { items, orders }
  }
  return { pages, sources: { works: entries } }
}
