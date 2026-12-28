// @ts-check
import { useContent, usePage, useRecord } from 'virtual:aux/react'
import { Link } from '@tanstack/react-router'
import { micromark } from 'micromark'
import { navigation, sections, curatedSection, readingOrder, publicationDay, newestFirst } from './catalog.js'
import { Text } from 'vite-plugin-auxiliary/react'
import { colorHex } from 'vite-plugin-auxiliary/theme'
import { useLayoutEffect, useState } from 'react'
import Picture, { MagazineTheme } from './Picture.jsx'
import Voyage from './Voyage.jsx'

/** @typedef {AuxiliaryContent.Pages} Pages */
/** @typedef {ReturnType<typeof contents>} Catalog */

// Fields listed by name have no declared value type.
/** @param {unknown} value */
const text = value => typeof value === 'string' ? value : ''

/** @param {Pages[string]} page */
const asStory = page => page && 'author' in page ? page : undefined

/**
 * @param {Pages} pages
 * @param {AuxiliaryContent.Links['stories']} links
 */
function contents(pages, links) {
  // A page and its address can arrive in separate hot updates.
  const rows = [...links].flatMap(([id, path]) => {
    const story = asStory(pages[path])
    return story ? [{ id, path, story, sequence: story.sequence }] : []
  }).sort(readingOrder)
  const stories = new Map(rows.map(({ id, path }) => [id, path]))
  return { stories, rows, issueOrder: rows.map(row => row.path) }
}

const dateLabel = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'UTC',
})

/**
 * @param {Pick<Pages['/journal'], 'storyIds' | 'order'>} page
 * @param {Catalog} catalog
 * @param {string} [group]
 */
function storyList(page, { stories, rows }, group) {
  const selected = new Set(page.storyIds.map(id => stories.get(id)).filter(path => path !== undefined))
  const members = rows.filter(({ path, story }) =>
    group === curatedSection ? selected.has(path) : !group || story.collection === group,
  )
  // The issue sequence controls article navigation and breaks ties between dates.
  if (page.order === 'Newest first')
    return members.sort((a, b) => newestFirst(a.story, b.story)).map(row => row.path)
  const remaining = new Set(members.map(row => row.path))
  const result = []
  for (const path of selected) {
    if (remaining.delete(path)) result.push(path)
  }
  return [...result, ...remaining]
}

/** @param {{ story: { date: unknown } }} props */
function Published({ story }) {
  const day = publicationDay(story)
  return day ? <time dateTime={day}>{dateLabel.format(new Date(day))}</time> : null
}

function Tide() {
  return (
    <svg className="tide" width="46" height="32" viewBox="0 0 46 32" aria-hidden="true">
      <path d="M12 14a11 11 0 0 1 22 0q-6-4-11 0t-11 0Z" fill="var(--sun)" />
      <path
        d="M1 17q5-4 11 0t11 0 11 0 11 0M1 23q5-4 11 0t11 0 11 0 11 0M1 29q5-4 11 0t11 0 11 0 11 0"
        stroke="currentColor"
        strokeWidth="1.8"
        fill="none"
      />
    </svg>
  )
}

/** @param {{ paths: string[], pages: Pages, layout?: string }} props */
function Cards({ paths, pages, layout = 'Grid' }) {
  if (!paths.length) return <p>No stories in this collection yet.</p>
  return (
    <div className="cards" data-layout={layout}>
      {paths.map((path, index) => {
        // Preview the card in place. Both lists sort on the saved date until Save entry.
        const item = asStory(pages[path])
        if (!item) return null
        let slot = 'card'
        if (layout === 'Feature') slot = index === 0 ? 'cover' : 'half'
        if (layout === 'List') slot = 'thumb'
        return (
          <Link className="card" to={path} key={path}>
            <Picture story={item} slot={slot} />
            <div className="summary">
              <h3>{text(item.title)}</h3>
              <p>{text(item.intro)}</p>
              <small>
                By {text(item.author)} in {text(item.collection)}
                <Published story={item} />
              </small>
            </div>
          </Link>
        )
      })}
    </div>
  )
}

/** @param {{ pages: Pages, catalog: Catalog }} props */
function Cover({ pages, catalog }) {
  const issue = usePage('/')
  const path = catalog.stories.get(issue.lead)
  const lead = path && asStory(pages[path])
  return (
    <>
      {lead ? (
        <Link to={path} className="cover" data-layout={issue.layout}>
          <Picture story={lead} slot={issue.layout === 'Wide' ? 'wide' : 'cover'} />
          <div>
            <small>Cover story</small>
            <h1>{text(lead.title)}</h1>
            <p>{text(lead.intro)}</p>
            <span className="read">Start reading</span>
          </div>
        </Link>
      ) : (
        <p>Cover story unavailable</p>
      )}
      <div className="rule">
        <h2>From the journal</h2>
        <Link to="/journal/">All stories</Link>
      </div>
      <Cards pages={pages} paths={storyList(pages['/journal'], catalog).filter((item) => item !== path).slice(0, 3)} />
    </>
  )
}

/** @param {{ pages: Pages, path: string, catalog: Catalog }} props */
function Index({ pages, path, catalog }) {
  const page = usePage(path)
  if (!page || !('intro' in page) || 'body' in page) return null
  const group = Object.entries(sections).find(([, url]) => url === path)?.[0]
  return (
    <>
      <header className="intro">
        {group && (
          <Link className="back" to="/collections/">
            ← Collections
          </Link>
        )}
        <h1>{text(page.title)}</h1>
        <p>{group ? <Text value={text(page.intro)} /> : text(page.intro)}</p>
      </header>
      {'voyage' in page && <Voyage items={page.voyage} />}
      {!('storyIds' in page) ? (
        <div className="shelves" id="shelves">
          {Object.entries(sections).map(([key, url]) => {
            const members = storyList(pages[url], catalog, key)
            return (
              <Link to={url} key={key}>
                <div className="pair">
                  {members.slice(0, 2).map((path) => {
                    const item = asStory(pages[path])
                    return item && <Picture key={path} story={item} slot="pair" />
                  })}
                </div>
                <h2>{pages[url].title}</h2>
                <p><Text value={pages[url].intro} links={false} /></p>
              </Link>
            )
          })}
        </div>
      ) : (
        <Cards pages={pages} paths={storyList(page, catalog, group)} layout={page.layout} />
      )}
    </>
  )
}

/** @param {{ pages: Pages, path: string, issueOrder: string[] }} props */
function Article({ pages, path, issueOrder }) {
  const story = usePage(path)
  if (!story || !('body' in story)) return null
  const entry = asStory(story)
  const intro = text(entry?.intro)
  const caption = text(story.coverCaption)
  const collection = text(entry?.collection)
  const section = Object.entries(sections).find(([name]) => name === collection)?.[1]
  const i = issueOrder.indexOf(path)
  const neighbors = [
    ['prev', 'Previous story', issueOrder[i - 1]],
    ['next', 'Next story', issueOrder[i + 1]],
  ]
  return (
    <article>
      <header className="intro">
        {i >= 0 && (
          <Link className="back" to="/journal/">
            ← Journal
          </Link>
        )}
        <h1>{text(story.title)}</h1>
        {intro && <p>{intro}</p>}
        {i >= 0 && entry && (
          <small>
            By {text(entry.author)} in{' '}
            {section ? <Link to={section}>{collection}</Link> : collection}
            <Published story={entry} />
          </small>
        )}
      </header>
      <Picture story={story} />
      {caption && <small className="print-caption">{caption}</small>}
      {(Array.isArray(story.body) ? story.body : [{ markdown: story.body }]).map((part, index) =>
        'media' in part ? (
          <Voyage key={part.media[0]?.key ?? index} items={part.media} />
        ) : (
          <div key={index} className="prose" dangerouslySetInnerHTML={{ __html: micromark(part.markdown) }} />
        ),
      )}
      {i >= 0 && (
        <nav className="story-nav" aria-label="More stories">
          {neighbors.map(
            ([rel, label, to]) =>
              to && (
                <Link key={rel} className={rel} rel={rel} to={to}>
                  <small>{label}</small> <span>{text(pages[to]?.title)}</span>
                </Link>
              ),
          )}
        </nav>
      )}
    </article>
  )
}

/** @param {{ mode: string }} props */
function ThemeMark({ mode }) {
  if (!mode) return <>Auto</>
  return (
    <svg viewBox="0 0 24 24">
      {mode === 'light' ? (
        <>
          <circle cx="12" cy="12" r="4.5" />
          <path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M5 19l1.4-1.4M17.6 6.4 19 5" />
        </>
      ) : (
        <path d="M20.5 14.3A9 9 0 0 1 9.7 3.5a9 9 0 1 0 10.8 10.8Z" />
      )}
    </svg>
  )
}

/** @param {{ theme: string, change: (mode: string) => void }} props */
function ThemeSwitch({ theme, change }) {
  const [previous, setPrevious] = useState(/** @type {string | null} */ (null))
  const name = theme === 'light' ? 'Light' : theme === 'dark' ? 'Dark' : 'Auto'
  function cycle() {
    // The first tap from Auto always changes the paper, even on a dark device.
    const system = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
    const opposite = system === 'dark' ? 'light' : 'dark'
    setPrevious(theme)
    change(!theme ? opposite : theme === opposite ? system : '')
  }
  return (
    <button type="button" className="appearance" onClick={cycle}
      aria-label={'Magazine theme, ' + name} title={'Change theme · ' + name}>
      <span className="theme-window" aria-hidden="true">
        <span key={theme} className="theme-reel">
          {previous !== null && <span><ThemeMark mode={previous} /></span>}
          <span><ThemeMark mode={theme} /></span>
        </span>
      </span>
    </button>
  )
}

/** @param {{ path: string }} props */
export function Issue({ path }) {
  const { pages, links, saved } = useContent()
  const [theme, setTheme] = useState('')
  useLayoutEffect(() => setTheme(document.documentElement.dataset.theme || ''), [])
  /** @param {string} mode */
  function changeTheme(mode) {
    if (mode) document.documentElement.dataset.theme = mode
    else delete document.documentElement.dataset.theme
    setTheme(mode)
    try {
      if (mode) localStorage.setItem('soundings-theme', mode)
      else localStorage.removeItem('soundings-theme')
    } catch { /* The choice still works for this visit. */ }
  }
  const site = useRecord('site')
  /** @type {import('react').CSSProperties & { '--accent-light'?: string, '--accent-dark'?: string }} */
  const style = {
    '--accent-light': colorHex(text(site.accent)),
    '--accent-dark': colorHex(text(site.accentDark)),
  }
  const catalog = contents(saved, links.stories)
  const withdrawn = path.startsWith('/journal/') && !catalog.issueOrder.includes(path)
  const issue = pages['/']
  return (
    <div className="paper" style={style}>
      <header className="masthead">
        <Link className="name" to="/">
          <Tide />
          {issue.title}
        </Link>
        <nav aria-label="Magazine">
          {Object.entries(navigation).map(([label, url]) => (
            <Link
              key={url}
              to={url}
              aria-current={path === url ? 'page' : path.startsWith(url + '/') ? 'location' : undefined}
            >
              {label}
            </Link>
          ))}
        </nav>
        <small>{issue.edition}<span>, </span>{issue.season}</small>
      </header>
      <MagazineTheme value={theme}>
        <main>
          {!pages[path] || withdrawn ? (
            <header className="intro">
              <h1>Page not found</h1>
              <Link to="/">Back to the issue</Link>
            </header>
          ) : path === '/' ? (
            <Cover pages={pages} catalog={catalog} />
          ) : Object.hasOwn(pages[path], 'body') ? (
            <Article pages={pages} path={path} issueOrder={catalog.issueOrder} />
          ) : (
            <Index pages={pages} path={path} catalog={catalog} />
          )}
        </main>
      </MagazineTheme>
      <footer>
        <div className="imprint">
          <Link to="/" aria-label={issue.title + ' home'}>
            <Tide />
          </Link>
          <small>© <time>{new Date().getFullYear()}</time></small>
        </div>
        <ThemeSwitch theme={theme} change={changeTheme} />
        <Link to="/about/">{text(site.footerLabel)}</Link>
      </footer>
    </div>
  )
}
