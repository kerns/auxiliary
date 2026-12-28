import { element } from '../element'
import { createRoot } from 'react-dom/client'
import { lazy, Suspense } from 'react'

const params = new URLSearchParams(location.search)
const Study = lazy(
  params.has('blocks')
    ? () => import('./Blocks')
    : params.has('sections')
      ? () => import('./Sections')
      : () => import('../Sketch'),
)
if (window.parent !== window && window.parent.document.getElementById('page'))
  createRoot(element('root')).render(
    <Suspense fallback={null}>
      <Study />
    </Suspense>,
  )
