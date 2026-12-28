import { RouterProvider } from '@tanstack/react-router'
import { createRoot, hydrateRoot } from 'react-dom/client'
import { magazineRouter } from './router.jsx'

const router = magazineRouter()
const issue = document.querySelector('#issue')
const app = <RouterProvider router={router} />

if (import.meta.hot) {
  window.addEventListener('auxiliary:navigate', (event) => {
    event.preventDefault()
    const { adminUrl, origin, replace } = event.detail
    if (adminUrl) {
      const url = new URL(adminUrl)
      const search = Object.create(null)
      for (const [key, value] of url.searchParams) (search[key] ??= []).push(value)
      void router.navigate({
        to: url.pathname,
        search,
        hash: url.hash.slice(1),
        replace,
        // A trip through admin breaks the adjacent page → record history pair.
        state: (previous) => ({ ...previous, auxOrigin: origin, auxFromPage: undefined }),
        resetScroll: false,
      })
      return
    }
    const { page, mode, search: editorSearch, record } = event.detail
    const { state, search } = router.state.location
    const entering = record && !search.aux_record && search.aux_editor?.[0] !== 'closed'
    // Only pop a page we pushed ourselves. A direct link may have no previous page.
    if (!page && !record && search.aux_record && state.auxFromPage === mode) {
      router.history.back()
      return
    }
    void router.navigate({
      to: page ?? router.state.location.pathname,
      search: (current) => ({
        ...(page ? {} : current),
        ...editorSearch,
      }),
      replace: !page && !entering,
      hash: page ? undefined : true,
      state: page
        ? undefined
        : (previous) => ({
            ...previous,
            auxFromPage: entering
              ? (search.aux_editor?.[0] ?? 'panel')
              : record
                ? previous.auxFromPage
                : undefined,
          }),
      resetScroll: !!page,
    })
  })
  router.subscribe('onResolved', ({ toLocation }) => {
    // When Back is blocked, the address bar can still show the rejected destination.
    window.dispatchEvent(new CustomEvent('auxiliary:location', { detail: toLocation.href }))
  })
}

if (issue.hasChildNodes()) {
  await router.load()
  // The static issue may have been built last year.
  issue.querySelector('footer time').textContent = String(new Date().getFullYear())
  hydrateRoot(issue, app)
} else createRoot(issue).render(app)
