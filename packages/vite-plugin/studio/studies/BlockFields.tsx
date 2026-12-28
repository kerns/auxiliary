import { BlockOptions } from '../../editor/BlockOptions'
import { Button } from '../../editor/Button'
import { ChangeDot } from '../../editor/ChangeDot'
import { Input } from '../../editor/Input'
import { Toggle } from '../../editor/Options'
import { MarkdownField } from '../MarkdownField'
import type { usePictures } from '../Pictures'
import { PaintField } from './PaintField'
import { BlockPictures } from './BlockPictures'
import type { Block } from './ArticlePreview'
import { MediaCollection } from '../../editor/MediaCollection'
import { coast, coastFolders } from './CoastMedia'
import '../grid.css'

type Props = { block: Block; base?: Block | undefined; change: (value: Block) => void }

function Options<T extends string | number>({
  label,
  options,
  value,
  change,
}: {
  label: string
  options: readonly T[]
  value: T
  change: (next: T) => void
}) {
  return (
    <fieldset className="block-columns-field">
      <legend>{label}</legend>
      <div>
        {options.map((item) => (
          <Button
            className="touch-target"
            key={item}
            variant="ghost"
            aria-pressed={item === value}
            onClick={() => change(item)}
          >
            {item}
          </Button>
        ))}
      </div>
    </fieldset>
  )
}

export function BlockSettings({ block, change }: Props) {
  let options
  switch (block.type) {
    case 'Heading':
      options = (
        <Options
          label="Level"
          options={['Heading', 'Subheading']}
          value={block.sub ? 'Subheading' : 'Heading'}
          change={(next) => change({ ...block, sub: next === 'Subheading' })}
        />
      )
      break
    case 'Text':
      options = (
        <>
          <Options
            label="Columns"
            options={[1, 2, 3]}
            value={block.columns}
            change={(columns) => change({ ...block, columns })}
          />
          {block.columns > 1 && (
            <Toggle label="Line between" value={block.rule} onChange={(rule) => change({ ...block, rule })} />
          )}
        </>
      )
      break
    case 'Image':
      options = (
        <Options
          label="Size"
          options={['Small', 'Column', 'Wide'] as const}
          value={block.size}
          change={(size) => change({ ...block, size })}
        />
      )
      break
    case 'Gallery':
      options = (
        <Options
          label="Gallery"
          options={['Strip', 'Large strip', 'Grid'] as const}
          value={block.layout}
          change={(layout) => change({ ...block, layout })}
        />
      )
      break
    default:
      return null
  }
  return <BlockOptions label={block.type + ' settings'}>{options}</BlockOptions>
}

export function BlockFields({
  block,
  base,
  change,
  catalog,
}: Props & { catalog: ReturnType<typeof usePictures> }) {
  const changed = block.text !== (base?.text ?? '')
  const text = (text: string) => change({ ...block, text })
  function line(label: string) {
    return (
      <label className="group">
        <span>
          {label}
          <ChangeDot changed={changed} />
        </span>
        <Input value={block.text} onValueChange={text} />
      </label>
    )
  }
  switch (block.type) {
    case 'Heading':
      return line('Heading')
    case 'Media':
      return (
        <MediaCollection
          folders={coastFolders}
          entries={coast}
          value={block.placements}
          onChange={(placements) => change({ ...block, placements })}
        />
      )
    case 'Custom':
      return <pre>{block.text}</pre>
    case 'Image':
    case 'Gallery':
      return (
        <>
          <BlockPictures
            catalog={catalog}
            alt={block.alt ?? {}}
            onAlt={(picture, value) => {
              const alt = { ...block.alt }
              if (!value.decorative && !value.text) delete alt[picture]
              else alt[picture] = value
              change({ ...block, alt: Object.keys(alt).length ? alt : undefined })
            }}
            items={block.items}
            multiple={block.type === 'Gallery'}
            change={(items) => change({ ...block, items })}
          />
          {line(block.type === 'Gallery' && block.layout !== 'Grid' ? 'Gallery label' : 'Caption')}
          {(block.type === 'Image' || block.layout === 'Grid') && (
            <div className="field-grid block-mats" role="group" aria-label="Picture background">
              {(['light', 'dark'] as const).map((mode) => (
                <PaintField
                  key={mode}
                  label={mode === 'light' ? 'Light' : 'Dark'}
                  value={block[mode] ?? ''}
                  clearable
                  changed={block[mode] !== (base && 'items' in base ? base[mode] : undefined)}
                  onChange={(value) => change({ ...block, [mode]: value || undefined })}
                />
              ))}
              {block.type === 'Image' && (
                <Toggle
                  label="Shadow"
                  value={!!block.shadow}
                  changed={block.shadow !== (base?.type === 'Image' ? base.shadow : undefined)}
                  onChange={(value) => change({ ...block, shadow: value || undefined })}
                />
              )}
            </div>
          )}
        </>
      )
    default:
      return (
        <>
          <MarkdownField label={block.type} value={block.text} changed={changed} change={text} />
          {block.type === 'Quote' && (
            <label className="group">
              <span>
                Attribution
                <ChangeDot changed={block.by !== (base?.type === 'Quote' ? base.by : '')} />
              </span>
              <Input value={block.by} onValueChange={(by) => change({ ...block, by })} />
            </label>
          )}
        </>
      )
  }
}
