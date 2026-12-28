import images from './auxiliary.images.json'
import { renderSharing } from './social.js'
import { Suspense } from 'react'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { renderToStaticMarkup, renderToString } from 'react-dom/server'
import pages from 'virtual:aux/pages'
import { createMemoryHistory, RouterProvider } from '@tanstack/react-router'
import { magazineRouter } from './router.jsx'
import records from 'virtual:aux/records'
import { canonical, metadata } from './metadata.js'

import { checkViews } from './Voyage.jsx'

checkViews()

// Keep Vite's client entry on every page. Direct links also work without JavaScript.
const output = 'dist/site'
const template = await readFile(output + '/index.html', 'utf8')
for (const path of Object.keys(pages)) {
  const router = magazineRouter(createMemoryHistory({ initialEntries: [path === '/' ? path : path + '/'] }))
  await router.load()
  // The client RouterProvider wraps its matches in Suspense.
  const { title, description, url, social, card } = metadata(pages, records.site, path)
  if (card.issue) throw Error(card.issue)
  if (card.folio) {
    const png = await renderSharing(process.cwd(), images.assets, card)
    await mkdir(output + card.src.slice(0, card.src.lastIndexOf('/')), { recursive: true })
    await writeFile(output + card.src, png)
  }
  const html = template
    .replace('<title>Soundings</title>', () =>
      renderToStaticMarkup(
        <>
          <title>{title}</title>
          <meta name="description" content={description} />
          <link rel="canonical" href={url} />
          {Object.entries(social).map(([key, value]) => (
            <meta key={key} property={'og:' + key} content={value} />
          ))}
        </>,
      ),
    )
    .replace('<div id="issue"></div>', () =>
      renderToString(
        <div id="issue">
          <Suspense>
            <RouterProvider router={router} />
          </Suspense>
        </div>,
      ),
    )
  const directory = output + path
  await mkdir(directory, { recursive: true })
  await writeFile(directory + '/index.html', html)
}

const locations = Object.keys(pages).map((path) =>
  renderToStaticMarkup(
    <url>
      <loc>{canonical(path)}</loc>
    </url>,
  ),
)
await writeFile(
  output + '/sitemap.xml',
  '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    locations.join('\n') +
    '\n</urlset>\n',
)
