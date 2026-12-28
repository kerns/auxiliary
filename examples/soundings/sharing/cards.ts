import { illustrations, sections, socialPath } from '../catalog.js'

export const designs = ['Illustration', 'Folio'] as const
export const inherit = 'Section default'
export type Section = keyof typeof sections
type Page = { title: string; sharing?: string; collection?: string; cover?: string }
type Pages = Record<string, Page>
export const isSection = (value: unknown): value is Section => typeof value === 'string' && Object.hasOwn(sections, value)

// A typo in a direct edit must leave the page readable. The build and the
// editor preview surface the problem instead of publishing an unintended card.
const fallback = (issue?: string) => ({ src: socialPath('default'), cover: 'default', issue })

// The section page chooses a design for itself and its stories. Featuring a
// story elsewhere (e.g. on Coast) never changes the card for its own URL.
export function cardFor(pages: Pages, path: string): {
  src: string; cover: string; issue?: string | undefined; folio?: { title: string; section: Section }
} {
  const page = pages[path]
  if (!page) return fallback()
  const story = path.startsWith('/journal/') ? page : undefined
  const section = story ? story.collection : Object.keys(sections).find(key => isSection(key) && sections[key] === path)
  if (story && !isSection(section)) return fallback('Check the section for ' + path)
  const owner = isSection(section) ? pages[sections[section]] : undefined
  const design = story && story.sharing && story.sharing !== inherit ? story.sharing : owner?.sharing
  const cover = page.cover && illustrations.includes(page.cover) ? page.cover : 'default'
  if (isSection(section)) {
    if (design === 'Folio') {
      if (!/^\/(journal|collections)(?:\/[a-zA-Z0-9_-]+)+$/.test(path)) return fallback('Check the card path for ' + path)
      return { src: '/social' + path + '.png', cover, folio: { title: page.title, section } }
    }
    if (design !== 'Illustration') return fallback('Check the sharing template for ' + path)
  }
  return { src: socialPath(cover), cover }
}
