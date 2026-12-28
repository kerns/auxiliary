import type { ReactNode } from 'react'
import { CoastMedia } from './CoastMedia'
import type { Placement } from '../../editor/MediaCollection'
import { swatch } from './paintValue'
import { MarkdownPreview } from '../MarkdownField'
import { pictureAt, Art, type Picture } from '../Pictures'

// This study has no file format. An unrecognized component belongs to the host.
export type Description = { text: string; decorative: boolean }
type Photos = { items: number[]; alt?: Record<number, Description> | undefined; light?: string; dark?: string }
export type Content = { text: string } & (
  | { type: 'Media'; placements: Placement[] }
  | { type: 'Heading'; sub: boolean }
  | { type: 'Text'; columns: number; rule: boolean }
  | (Photos & { type: 'Image'; shadow?: boolean | undefined; size: 'Small' | 'Column' | 'Wide' })
  | (Photos & { type: 'Gallery'; layout: 'Strip' | 'Large strip' | 'Grid' })
  | { type: 'Quote'; by: string }
  | { type: 'Points' | 'Custom' }
)
export type Block = Content & { key: string; on: boolean }

type Props = {
  blocks: Block[]
  pictures: Picture[]
  dark: boolean
  action?: ((block: Block, index: number) => ReactNode) | undefined
}

// Keep the wrapper when actions are off, so toggling them never remounts a block.
export function ArticlePreview({ blocks, pictures, dark, action }: Props) {
  return blocks.map((block, index) => {
    const content = render(block, pictures, dark)
    return (
      content && (
        <div key={block.key} className="block-link">
          {action?.(block, index)}
          {content}
        </div>
      )
    )
  })
}

function render(block: Block, pictures: Picture[], dark: boolean) {
  if (!block.on) return null
  const { key, text } = block
  if (block.type === 'Media') return block.placements.length ? <CoastMedia items={block.placements} /> : null
  if (block.type === 'Image' || block.type === 'Gallery') {
    if (!block.items.length) return null
    const layout = block.type === 'Gallery' ? block.layout : undefined
    const mat = !layout || layout === 'Grid' ? block[dark ? 'dark' : 'light'] : undefined
    return (
      <figure data-entry={key} data-size={block.type === 'Image' ? block.size : undefined}>
        <div
          className="block-photos"
          data-gallery={layout}
          data-shadow={(block.type === 'Image' && block.shadow) || undefined}
          aria-label={layout ? text || 'Gallery' : undefined}
        >
          {block.items.map((index) => (
            <div key={index} className="block-photo" data-mat={!!mat || undefined} style={swatch(mat ?? '')}>
              <Art
                picture={pictureAt(pictures, index)}
                alt={block.alt?.[index]?.decorative ? '' : block.alt?.[index]?.text || undefined}
              />
            </div>
          ))}
        </div>
        {text && (!layout || layout === 'Grid') && <figcaption>{text}</figcaption>}
      </figure>
    )
  }
  if (!text.trim()) return null
  switch (block.type) {
    case 'Custom':
      return <pre data-entry={key}>{text}</pre>
    case 'Heading': {
      const Tag = block.sub ? 'h3' : 'h2'
      return <Tag data-entry={key}>{text}</Tag>
    }
    case 'Quote':
      return (
        <blockquote data-entry={key}>
          <MarkdownPreview value={text} />
          {block.by && <cite>{block.by}</cite>}
        </blockquote>
      )
    case 'Points':
      return (
        <div className="block-points" data-entry={key}>
          <MarkdownPreview value={text} />
        </div>
      )
    case 'Text':
      return (
        <div
          data-entry={key}
          className="block-text"
          data-columns={block.columns}
          data-rule={(block.columns > 1 && block.rule) || undefined}
        >
          <MarkdownPreview value={text} />
        </div>
      )
  }
}
