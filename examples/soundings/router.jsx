import {
  createRootRoute,
  createRoute,
  createRouter,
  retainSearchParams,
  useBlocker,
  useLocation,
} from '@tanstack/react-router'
import { useLayoutEffect } from 'react'
import { ContentProvider, routes as pagePaths, useContent, useRecord } from 'virtual:aux/react'
import { ImageDefaults } from './Picture.jsx'
import { Issue } from './Issue.jsx'
import { metadata } from './metadata.js'

function activeRecord({ pathname, search }) {
  if (pathname.replace(/\/$/, '') === '/admin')
    return JSON.stringify([
      search.aux_page,
      search.aux_record,
      search.aux_collection,
      search.aux_id,
      search.aux_section,
    ])
  const keys = search.aux_record
  return search.aux_editor?.[0] !== 'closed' && keys?.length === 1 ? keys[0] : undefined
}

function LiveIssue({ path }) {
  const record = useLocation({ select: activeRecord })
  useBlocker({
    shouldBlockFn: ({ current, next }) =>
      (current.pathname !== next.pathname || activeRecord(current) !== activeRecord(next)) &&
      !window.dispatchEvent(new Event('auxiliary:before-navigate', { cancelable: true })),
    enableBeforeUnload: false,
  })
  if (path === '/admin') return null
  return <ContentProvider path={path} record={record}><Page path={path} /></ContentProvider>
}

function Page({ path }) {
  const { pages: view } = useContent()
  const site = useRecord('site')
  const images = useRecord('images')
  useLayoutEffect(() => {
    const { title, description, url, social } = metadata(view, site, path)
    document.title = title
    function update(attr, name, value) {
      const link = attr === 'rel'
      const tag = link ? 'link' : 'meta'
      let element = document.head.querySelector(`${tag}[${attr}="${name}"]`)
      if (!element) {
        element = document.createElement(tag)
        element.setAttribute(attr, name)
        document.head.append(element)
      }
      element.setAttribute(link ? 'href' : 'content', value)
    }
    update('rel', 'canonical', url)
    update('name', 'description', description)
    for (const [key, value] of Object.entries(social)) update('property', 'og:' + key, value)
  }, [path, view, site])

  return (
    <ImageDefaults value={images ?? {}}>
      <Issue path={path} />
    </ImageDefaults>
  )
}

function Magazine() {
  const path = useLocation({ select: (location) => location.pathname.replace(/\/$/, '') || '/' })
  return import.meta.hot ? <LiveIssue path={path} /> : <Page path={path} />
}

export function magazineRouter(history) {
  const root = createRootRoute({
    component: Magazine,
    search: { middlewares: import.meta.env.DEV ? [retainSearchParams(['aux_editor'])] : [] },
  })
  const routes = pagePaths.map((path) => createRoute({ getParentRoute: () => root, path }))
  if (import.meta.env.DEV) routes.push(createRoute({ getParentRoute: () => root, path: '/admin' }))
  return createRouter({
    history,
    routeTree: root.addChildren(routes),
    trailingSlash: 'always',
    // Soundings uses ordinary repeated query keys, including on shared links.
    parseSearch: (search) => {
      const values = Object.create(null)
      for (const [key, value] of new URLSearchParams(search)) (values[key] ??= []).push(value)
      return values
    },
    stringifySearch: (values) => {
      const params = new URLSearchParams()
      for (const [key, value] of Object.entries(values)) {
        if (value !== undefined) for (const item of [value].flat()) params.append(key, item)
      }
      return params.size ? '?' + params : ''
    },
  })
}
