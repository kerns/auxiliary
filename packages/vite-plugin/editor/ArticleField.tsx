import { useEffect, useImperativeHandle, useRef, useState, type Ref, type ReactNode } from 'react'
import { Segments } from './Segments'
import { useEditorLocation } from './location'
import { ChangeDot } from './ChangeDot'
import type { Outline } from './PickerSession'
import type MarkdownBlocks from './MarkdownBlocks'

type Props = {
  checkArticle: Ref<() => boolean>
  media?: import('../src/image-fields').ImageView | undefined
  source: ReactNode
  value: string
  changed: boolean
  onChange: (value: string) => void
}

export function ArticleField({ checkArticle, source, value, onChange, changed, media }: Props) {
  const { focus, placement, mode: surface } = useEditorLocation()
  const [Blocks, setBlocks] = useState<typeof MarkdownBlocks>()
  // Switching views unmounts the cards. Reuse empty slots only for the same source.
  const outline = useRef<{ source: string; slots: Outline }>(null)
  const [failed, fail] = useState(false)
  const target = media?.collection && placement?.focus === media.collection ? placement.use : null
  const [mode, select] = useState<'Markdown' | 'Blocks'>('Blocks')
  const active = focus === 'body' ? 'Markdown' : mode
  // A recovered draft can open directly in review while Blocks is still loading.
  const checkBlocks = useRef<() => boolean>(null)
  useImperativeHandle(checkArticle, () => () =>
    active === 'Markdown' || (!!Blocks && checkBlocks.current?.() !== false), [active, Blocks])
  useEffect(() => {
    if (target) select('Blocks')
  }, [target])
  useEffect(() => {
    if (surface === 'closed' || active !== 'Blocks' || Blocks) return
    fail(false)
    import('./MarkdownBlocks')
      .then((module) => setBlocks(() => module.default))
      .catch(() => {
        fail(true)
        select('Markdown')
      })
  }, [active, Blocks, surface])
  return (
    <div className="article-field">
      <div className="article-tools">
        <Segments
          compact
          roving
          label="Article view"
          options={['Blocks', 'Markdown']}
          value={active}
          onChange={select}
        />
        <ChangeDot changed={changed} />
      </div>
      {failed && <p role="alert">Couldn’t load blocks. You can still edit the Markdown</p>}
      {active === 'Markdown' ? (
        source
      ) : Blocks ? (
        <Blocks outline={outline} media={media} checkArticle={checkBlocks} value={value} onChange={onChange} />
      ) : (
        <span role="status">Loading blocks…</span>
      )}
    </div>
  )
}
