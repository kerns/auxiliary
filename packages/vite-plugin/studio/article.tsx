import { element } from './element'
import { createRoot } from 'react-dom/client'
import page from 'virtual:aux/page'
import { Print, prints } from './Print'
import './article.css'

let saved = page
const root = createRoot(element('root'))
function show(story: typeof page) {
  const index = prints.findIndex((p) => p.title === story.cover)
  root.render(
    <main className="article">
      <header>
        <strong>Auxiliary</strong>
        <a href="/studio">Studio ↗</a>
      </header>
      <article>
        <small>{story.featured ? 'Featured　 /　 ' : ''}Field journal　 01</small>
        <h1>{story.title}</h1>
        {index >= 0 && <Print index={index} />}
        <p>{story.body}</p>
      </article>
      <footer>Save writes to sample.md</footer>
    </main>,
  )
}
show(saved)
// The usual / editor is injected by the plugin. This route owns its one frame.
if (location.pathname.startsWith('/try-layout')) {
  const panel = document.createElement('iframe')
  panel.title = 'Auxiliary'
  panel.src = '/try-layout/editor'
  panel.style.cssText = 'position:fixed;z-index:2147483646;right:0;bottom:0;border:0;width:0;height:0'
  document.body.append(panel)
}
if (import.meta.hot) {
  window.addEventListener('auxiliary:preview', (event) =>
    show({ ...saved, ...(event as CustomEvent).detail.values }),
  )
  import.meta.hot.accept('virtual:aux/page', (next) => {
    if (next) show((saved = next.default))
    window.dispatchEvent(new Event('auxiliary:refresh'))
  })
  window.dispatchEvent(new Event('auxiliary:refresh'))
}
