import { element } from '../element'
import { useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Switch } from '../../editor/Options'
import {
  ChevronRight,
  GalleryHorizontal,
  GripVertical,
  Heading2,
  Image,
  Images,
  List,
  Quote,
  TextAlignStart,
  Undo2,
  X,
} from 'lucide-react'
import { Section } from '../../editor/FieldLayout'
import { coastPictures, CoastMedia, pictureFolders } from './CoastMedia'
import { MediaCollection, type Placement } from '../../editor/MediaCollection'
import { Button } from '../../editor/Button'
import { EditAction } from '../../editor/EditAction'
import { ChangeDot } from '../../editor/ChangeDot'
import { Shell } from '../../editor/Shell'
import { usePreviewTheme } from '../PreviewTheme'
import { pictureAt, Art, usePictures } from '../Pictures'
import { ArticlePreview, type Block, type Content } from './ArticlePreview'
import { BlockFields, BlockSettings } from './BlockFields'
import { AddStrip, Gap, reveal, useInsert } from '../../editor/blocksInsert'
import '../../editor/style.css'
import './blocks.css'

const kinds = {
  heading: {
    label: 'Heading',
    icon: <Heading2 data-icon="inline-start" />,
    start: { type: 'Heading', sub: false, text: '' },
  },
  text: {
    label: 'Text',
    icon: <TextAlignStart data-icon="inline-start" />,
    start: { type: 'Text', text: '', columns: 1, rule: false },
  },
  image: {
    label: 'Image',
    icon: <Image data-icon="inline-start" />,
    start: { type: 'Image', items: [], text: '', size: 'Wide' },
  },
  media: {
    label: 'Media',
    icon: <GalleryHorizontal data-icon="inline-start" />,
    start: { type: 'Media', placements: [], text: '' },
  },
  gallery: {
    label: 'Gallery',
    icon: <Images data-icon="inline-start" />,
    start: { type: 'Gallery', items: [], layout: 'Strip', text: '' },
  },
  points: { label: 'Points', icon: <List data-icon="inline-start" />, start: { type: 'Points', text: '' } },
  quote: {
    label: 'Quote',
    icon: <Quote data-icon="inline-start" />,
    start: { type: 'Quote', text: '', by: '' },
  },
} satisfies Record<string, { label: string; icon: React.ReactNode; start: Content }>
type Kind = keyof typeof kinds

const samples: Content[] = [
  { type: 'Heading', sub: false, text: 'The first boat out' },
  {
    type: 'Text',
    columns: 1,
    rule: false,
    text: 'We left before the bakery opened. The harbor was **flat and silver**, and the only sound was a rope tapping the mast.',
  },
  { type: 'Image', items: [4], size: 'Wide', text: 'Cold morning, looking east' },
  { type: 'Heading', sub: true, text: 'What we carried' },
  {
    type: 'Text',
    columns: 2,
    rule: true,
    text: 'Two flasks, a paper chart and a loaf of rye. The chart was older than the lighthouse and half the names had changed.\n\nBy noon we had stopped checking it. The white posts along the cliff were easier to follow, and the wind kept folding the corners.',
  },
  { type: 'Gallery', items: [5, 0, 2], layout: 'Grid', text: 'Red island at low tide' },
  { type: 'Text', columns: 1, rule: false, text: 'The last ferry leaves at six. *Nobody runs for it.*' },
  { type: 'Custom', text: '<TideChart station="harbor" />' },
]
const initial: Block[] = samples.map((sample, i) => ({
  ...sample,
  key: 'sample-' + i,
  on: sample.type !== 'Custom' && sample.type !== 'Gallery',
}))
const article = { blocks: initial, cover: [] as Placement[] }
const context = { source: 'Auxiliary Studio', sketch: 'Article blocks', mode: 'In memory' }
const blockContext = ({ key, type }: Block) => ({ ...context, block: { key, type } })
const label = (block: Block) => (block.type === 'Heading' && block.sub ? 'Subheading' : block.type)
export default function Blocks() {
  const theme = usePreviewTheme()
  // The catalog outlives each picker, removed block and saved snapshot.
  const catalog = usePictures()
  const { pictures } = catalog
  function summary(block: Block) {
    if (block.type === 'Media')
      return block.placements.length + (block.placements.length === 1 ? ' item' : ' items')
    if (block.type === 'Gallery')
      return block.items.length + ' ' + (block.items.length === 1 ? 'picture' : 'pictures')
    if (block.type === 'Image' && !block.text && block.items[0] !== undefined) return pictureAt(pictures, block.items[0]).title
    return block.text.replace(/[*_`]/g, '').trim()
  }
  const name = (block: Block) => summary(block) || label(block)

  const [draft, update] = useState(article)
  const [saved, save] = useState(article)
  const { blocks, cover } = draft
  const setBlocks = (blocks: Block[]) => update({ ...draft, blocks })
  const [opened, open] = useState<ReadonlySet<string>>(new Set())
  const [removed, setRemoved] = useState<{ block: Block; index: number }[]>([])
  const [message, announce] = useState('')
  const list = useRef<HTMLDivElement>(null)
  const serial = useRef(0)
  const focus = useRef<string | null>(null)

  const keys = blocks.map((block) => block.key)
  function find(key: string) {
    const item = blocks.find((block) => block.key === key)
    if (!item) throw Error('Missing block ' + key)
    return item
  }
  const base = (key: string) => saved.blocks.find((block) => block.key === key)
  const coverChanged = JSON.stringify(cover) !== JSON.stringify(saved.cover)
  const dirty = coverChanged || JSON.stringify(blocks) !== JSON.stringify(saved.blocks)
  const last = removed.at(-1)

  // Removing or moving a row can drop focus. Restore it once the new row exists.
  useLayoutEffect(() => {
    if (!focus.current) return
    const target = document.querySelector<HTMLElement>(focus.current)
    focus.current = null
    target?.focus({ preventScroll: true })
    const card = target?.closest('[data-block]')
    if (card) reveal(card)
  })

  const at = (key: string, control: string) => `[data-block="${key}"] ${control}`
  function toggle(key: string) {
    const next = new Set(opened)
    if (!next.delete(key)) next.add(key)
    focus.current = at(key, '[data-toggle]')
    open(next)
  }
  function editFromPage(key: string, show: () => void) {
    // A new set renders even if the card is already open, so focus always returns to it.
    focus.current = at(key, '[data-toggle]')
    open((now) => new Set(now).add(key))
    show()
  }
  function change(next: Block) {
    setBlocks(blocks.map((block) => (block.key === next.key ? next : block)))
  }
  function add(kind: Kind, index: number) {
    const key = 'new-' + ++serial.current
    setBlocks([...blocks.slice(0, index), { ...kinds[kind].start, key, on: true }, ...blocks.slice(index)])
    open(new Set(opened).add(key))
    focus.current = at(key, '[data-toggle]')
    announce(`${kinds[kind].label} added at ${index + 1} of ${blocks.length + 1}`)
  }
  function remove(block: Block) {
    setRemoved([...removed, { block, index: keys.indexOf(block.key) }])
    setBlocks(blocks.filter((item) => item !== block))
    focus.current = '.block-undo'
    announce(name(block) + ' removed')
  }
  function undo() {
    if (!last) return
    const index = Math.min(last.index, blocks.length)
    setBlocks([...blocks.slice(0, index), last.block, ...blocks.slice(index)])
    setRemoved(removed.slice(0, -1))
    focus.current = at(last.block.key, '[data-toggle]')
    announce(name(last.block) + ' restored')
  }
  function move(key: string, to: number) {
    const from = keys.indexOf(key)
    if (from === to || to < 0 || to >= keys.length) return
    const next = blocks.slice()
    next.splice(to, 0, ...next.splice(from, 1))
    focus.current = at(key, '.sort-handle')
    setBlocks(next)
    announce(name(find(key)) + ' moved to ' + (to + 1) + ' of ' + keys.length)
  }

  const insert = useInsert<Kind>({
    list,
    count: blocks.length,
    add,
    // A gap belongs to the original list, before we remove the moving block.
    move: (key, gap) => move(key, gap > keys.indexOf(key) ? gap - 1 : gap),
    place: (index) => announce(blocks[index] ? 'Before ' + name(blocks[index]) : 'At the end'),
  })

  function row(key: string) {
    const block = find(key)
    const active = opened.has(key)
    const original = base(key)
    const changed = !original || JSON.stringify(original) !== JSON.stringify(block)
    const details = [
      !active && label(block),
      !active && block.type === 'Text' && block.columns > 1 && block.columns + ' columns',
      !active && block.type === 'Gallery' && block.layout,
      !block.on && 'Off',
    ].filter(Boolean)
    return (
      <>
        <Gap mode={insert.gap(keys.indexOf(key))} />
        <div
          className="block-card"
          data-block={key}
          data-moving={insert.moving?.key === key || undefined}
          data-expanded={active || undefined}
          data-off={!block.on || undefined}
        >
          <div className="block-head button-group">
            <button
              type="button"
              data-toggle={key}
              aria-expanded={active}
              aria-description={changed ? 'Unsaved change' : undefined}
              onClick={() => toggle(key)}
            >
              <ChevronRight />
              {!active && 'items' in block && block.items.length > 0 && (
                <span className="block-thumbs">
                  {block.items.slice(0, 4).map((index) => (
                    <Art key={index} picture={pictureAt(pictures, index)} alt="" />
                  ))}
                </span>
              )}
              <span>
                <strong>
                  <span>{active ? label(block) : summary(block) || 'Empty'}</span>
                  <ChangeDot changed={changed} />
                </strong>
                {details.length > 0 && <small>{details.join(' · ')}</small>}
              </span>
            </button>
            {active && <BlockSettings block={block} base={original} change={change} />}
            <Switch
              size="xs"
              aria-label={'Show ' + name(block) + ' on the page'}
              checked={block.on}
              onCheckedChange={(on) => change({ ...block, on })}
            />
            <Button
              variant="ghost"
              size="icon"
              className="sort-handle"
              data-aux-grip
              aria-label={'Reorder ' + name(block)}
              title="Drag or use the up and down arrow keys"
              aria-keyshortcuts="ArrowUp ArrowDown"
              {...insert.grip(key, name(block))}
              onKeyDown={(event) => {
                if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
                event.preventDefault()
                move(key, keys.indexOf(key) + (event.key === 'ArrowUp' ? -1 : 1))
              }}
            >
              <GripVertical />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              data-remove={key}
              aria-label={'Remove ' + name(block)}
              title="Remove"
              onClick={() => remove(block)}
            >
              <X />
            </Button>
          </div>
          {active && (
            <div className="block-body">
              <BlockFields catalog={catalog} block={block} base={original} change={change} />
            </div>
          )}
        </div>
      </>
    )
  }

  return (
    <Shell
      editLinks
      dirty={dirty}
      context={context}
      onSave={() => save(draft)}
      apart={
        last ? (
          <div className="block-removed">
            <small>Removed</small>
            <Button
              className="block-undo touch-target"
              variant="ghost"
              aria-label={'Undo removing ' + name(last.block)}
              onClick={undo}
            >
              <Undo2 data-icon="inline-start" />
              Undo
            </Button>
          </div>
        ) : (
          <div className="block-note">
            {theme.toggle}
            <small>In memory</small>
          </div>
        )
      }
      actions={
        <>
          <Button
            variant="ghost"
            disabled={!dirty}
            onClick={() => {
              update(saved)
              setRemoved([])
            }}
          >
            Discard
          </Button>
          <Button disabled={!dirty} onClick={() => save(draft)}>
            Save
          </Button>
        </>
      }
      preview={(show, links) =>
        createPortal(
          <article className="block-page">
            <header>
              <span>Soundings</span>
              <EditAction subject="blocks" dirty={dirty} context={context} onEdit={show} />
            </header>
            <h1>Between the islands</h1>
            {!!cover.length && <CoastMedia items={cover} grid={cover.length > 1} />}
            <ArticlePreview
              dark={theme.dark}
              blocks={blocks}
              pictures={pictures}
              action={
                links
                  ? (block, index) => (
                      <EditAction
                        link
                        subject={label(block).toLowerCase() + ' block ' + (index + 1)}
                        context={blockContext(block)}
                        onEdit={() => editFromPage(block.key, show)}
                      />
                    )
                  : undefined
              }
            />
          </article>,
          element('page', window.parent.document),
        )
      }
    >
      <Section label="Cover pictures" expanded={false} changed={coverChanged}>
        <MediaCollection
          folders={pictureFolders}
          entries={coastPictures}
          value={cover}
          onChange={(cover) => update({ ...draft, cover })}
        />
      </Section>
      <div className="block-editor">
        <div ref={list} className="block-list">
          {keys.length ? (
            <>
              <ol>
                {keys.map((key) => (
                  <li key={key}>{row(key)}</li>
                ))}
              </ol>
              <Gap mode={insert.gap(blocks.length)} />
            </>
          ) : (
            <span className="block-empty" data-gap={insert.gap(0)}>
              {insert.landing ? 'Drop here' : 'No content'}
            </span>
          )}
        </div>
        <AddStrip kinds={kinds} insert={insert} />
        <span className="sr-only" role="status">
          {message}
        </span>
      </div>
    </Shell>
  )
}
