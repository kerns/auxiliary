import type { AdminRow } from './protocol.js'

// Editor copy only. Neither names nor headings are used to resolve URLs.
export const frontPageLabel = 'Front page'

export function fallbackName(route: string) {
  if (route.startsWith(':')) return route.slice(route.indexOf(':', 1) + 1)
  if (!route.startsWith('/')) return route
  if (route === '/') return frontPageLabel
  return route.slice(1).split('/').map(segment => {
    const words = segment.replace(/[-_]+/g, ' ').trim() || segment
    return words.charAt(0).toUpperCase() + words.slice(1)
  }).join(' / ')
}

export function pageName(route: string, title?: string) {
  return route === '/' ? frontPageLabel : title?.trim() || fallbackName(route)
}

export function pageDetail(row: AdminRow) {
  if (row.route === '/') return row.title === frontPageLabel ? '/' : row.title
  return row.path
}
