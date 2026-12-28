import { lazy, Suspense, useLayoutEffect, useRef } from 'react'
import { micromark } from 'micromark'
import { FocusField } from '../editor/FocusField'

// Parse into inert template contents. No image request or link navigation
// should leave the sketch, including when a user pastes remote Markdown.
export function MarkdownPreview({ value }: { value: string }) {
  const host = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const template = document.createElement('template')
    template.innerHTML = micromark(value)
    for (const img of template.content.querySelectorAll('img')) img.replaceWith(img.alt || '[Image]')
    for (const anchor of template.content.querySelectorAll('a')) anchor.removeAttribute('href')
    host.current?.replaceChildren(template.content)
  }, [value])
  return <div ref={host} className="md-preview" aria-label="Markdown preview" />
}

export type Props = { label?: string; value: string; change: (text: string) => void; changed: boolean }

const WritingArea = lazy(() => import('./WritingArea'))

export function MarkdownField({ label = 'Text', ...props }: Props) {
  return (
    <FocusField label={label}>
      <Suspense fallback={<div className="md-preview">{props.value}</div>}>
        <WritingArea {...props} />
      </Suspense>
    </FocusField>
  )
}
