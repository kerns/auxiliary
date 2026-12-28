export const sections = /** @type {const} */ ({ Coast: '/collections/coast', Islands: '/collections/islands' })
export const curatedSection = 'Coast'
export const illustrations = [
  'North Head',
  'Night crossing',
  'Low water',
  'Green cape',
  'Cold morning',
  'Red island',
]
export const titleFormats = [
  '{title} — {site}',
  '{site} — {title}',
  '{title} | {site}',
  '{site} | {title}',
  '{title}',
]
export const socialPath = (name) => '/social/' + name.toLowerCase().replaceAll(' ', '-') + '.png'
export const storyPath = (slug) => '/journal/' + slug
export const navigation = { Journal: '/journal', Collections: '/collections', About: '/about' }

export function publicationDay({ date }) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return ''
  const day = new Date(date)
  return Number.isFinite(day.getTime()) && day.toISOString().startsWith(date) ? date : ''
}

// Both the visitor page and the editor use the same date rule. Ties keep issue order.
export function newestFirst(a, b) {
  return publicationDay(b).localeCompare(publicationDay(a))
}

// Unnumbered stories follow the issue, with a stable tie break in every environment.
export function readingOrder(a, b) {
  const x = a.sequence || '~'
  const y = b.sequence || '~'
  if (x !== y) return x < y ? -1 : 1
  return a.path === b.path ? 0 : a.path < b.path ? -1 : 1
}
