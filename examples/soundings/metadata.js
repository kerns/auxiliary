import { cardFor } from './sharing/cards.js'
import { plainText } from 'vite-plugin-auxiliary/text'
import { sections, titleFormats } from './catalog.js'

const base = new URL(import.meta.env.VITE_SOUNDINGS_ORIGIN || 'https://soundings.example')
if (!['https:', 'http:'].includes(base.protocol) || base.href !== base.origin + '/')
  throw Error('VITE_SOUNDINGS_ORIGIN must be an HTTP(S) origin without a path, credentials or query')

export const canonical = (path) => new URL(path === '/' ? path : path + '/', base).href

export function metadata(pages, site, path) {
  const page = pages[path]
  const name = site.siteName.trim() || pages['/'].title
  const format = titleFormats.includes(site.titleFormat) ? site.titleFormat : titleFormats[0]
  const title =
    path === '/'
      ? name
      : format.replace(/\{(title|site)\}/g, (_, key) =>
          key === 'site' ? name : (page?.title ?? 'Page not found'),
        )
  const intro = page?.intro || ''
  const description = (Object.values(sections).some(url => url === path) ? plainText(intro).trim() : intro) || site.description
  const card = cardFor(pages, path)
  const image = new URL(card.src, base).href
  const url = canonical(path)
  return {
    title,
    description,
    url,
    card,
    social: {
      title,
      description,
      url,
      image,
      type: path.startsWith('/journal/') ? 'article' : 'website',
      site_name: name,
    },
  }
}
