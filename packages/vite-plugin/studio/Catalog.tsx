import { element } from './element'
import { lazy, Suspense, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowLeft, Info, Maximize2, Minimize2 } from 'lucide-react'
import { studies } from './registry'
import { usePointerFocus } from '../editor/usePointerFocus'
import './catalog.css'

const path = location.pathname.replace(/\/+$/, '')
const current = studies.find((item) => path === '/studio/sketches/' + item.slug)
const Study = current && lazy(current.load)
const date = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })

// Standalone sketches have no host page to supply the editor palette.
const palette = matchMedia('(prefers-color-scheme: dark)')
function followSystem() {
  document.documentElement.dataset.theme = palette.matches ? 'dark' : 'light'
}
followSystem()
palette.addEventListener('change', followSystem)
if (import.meta.hot) import.meta.hot.dispose(() => palette.removeEventListener('change', followSystem))

function Studio() {
  usePointerFocus()
  const [info, setInfo] = useState(false)
  const [bare, setBare] = useState(new URLSearchParams(location.search).get('bare') === 'true')
  function toggleBar() {
    history.replaceState(null, '', bare ? path : path + '?bare=true')
    setBare(!bare)
  }
  document.title = (current?.title ?? 'Sketches') + ' · Auxiliary Studio'
  const back = current ? '/studio' : '/'
  return (
    <>
      {(!current || !bare) && (
        <header className="studio-bar">
          <nav aria-label="Studio">
            <a className="back" aria-label={current ? 'Back to sketches' : 'Back to editor'} href={back}>
              <ArrowLeft />
            </a>
            <b>Studio</b>
            <a href="/studio" aria-current={current ? 'location' : 'page'}>
              Sketches
            </a>
            {current && (
              <>
                <span>{current.title}</span>
                <button
                  type="button"
                  aria-label="About this sketch"
                  aria-expanded={info}
                  onClick={() => setInfo(!info)}
                >
                  <Info />
                </button>
                <button onClick={toggleBar} aria-label="Hide Studio bar">
                  <Maximize2 />
                </button>
              </>
            )}
          </nav>
          {current && info && <p>{current.note}</p>}
        </header>
      )}
      {current && bare && (
        <button className="studio-return" aria-label="Show Studio bar" onClick={toggleBar}>
          <Minimize2 size={14} />
        </button>
      )}
      {current && Study ? (
        <Suspense fallback={null}>
          <Study />
        </Suspense>
      ) : (
        <main className="catalog">
          <h1 className="visually-hidden">Sketches</h1>
          {[...new Set(studies.map((item) => item.section))].map((section) => (
            <section key={section}>
              <h2>{section}</h2>
              <ul>
                {studies
                  .filter((item) => item.section === section)
                  .map((item) => (
                    <li key={item.slug}>
                      <a href={'/studio/sketches/' + item.slug}>
                        <img alt="" src={'/cards/' + item.slug + '.png'} width="640" height="400" />
                        <div>
                          {item.title}
                          <time dateTime={item.date}>{date.format(new Date(item.date))}</time>
                        </div>
                      </a>
                    </li>
                  ))}
              </ul>
            </section>
          ))}
        </main>
      )}
    </>
  )
}
createRoot(element('root')).render(<Studio />)
