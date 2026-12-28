// Adapt to the site's public routes. Keep the IDs stable when titles or URLs change.
export const works = [
  { id: 'a1', page: '/works/dunes' },
  { id: 'a2', page: '/works/tide' },
]

// These choices belong to this site. Remove any you don't need.
export const sorts = {
  'Newest first': (a, b) => b.work.date.localeCompare(a.work.date),
  'Title A–Z': (a, b) => a.work.title.localeCompare(b.work.title, 'en'),
}

// Pass virtual:aux/pages or the same map with preview edits applied.
export function galleryItems(pages, listing = '/gallery') {
  const { order, workIds } = pages[listing]
  const rows = works.map(({ id, page }) => ({ id, page, work: pages[page] }))
  if (Object.hasOwn(sorts, order)) return rows.sort(sorts[order])

  const remaining = new Map(rows.map(row => [row.id, row]))
  const ordered = []
  for (const id of workIds) {
    const row = remaining.get(id)
    if (row) ordered.push(row)
    remaining.delete(id)
  }
  return [...ordered, ...remaining.values()]
}
