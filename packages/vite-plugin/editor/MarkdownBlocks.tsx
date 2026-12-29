import { usePickerSession, type Outline } from './PickerSession'
import { lazy, Suspense, useImperativeHandle, type Ref, type RefObject, useLayoutEffect, useRef, useState } from 'react'
import {
  ChevronRight,
  Code,
  FileText,
  GripVertical,
  Images,
  Heading1,
  Heading2,
  Heading3,
  Heading4,
  Heading5,
  Heading6,
  List,
  Minus,
  Quote,
  TextAlignStart,
  Undo2,
  X,
} from 'lucide-react'
import { toMarkdown } from 'mdast-util-to-markdown'
import { BlockOptions } from './BlockOptions'
import { Segments } from './Segments'
import { MediaLoading } from './Spinner'
import { Field } from '@base-ui/react/field'
import { Switch } from './Options'
import { Input } from './Input'
import { Button } from './Button'
import { FieldScope, ScopedContext } from './ContextButton'
import { FocusTextArea } from './FocusField'
import { AddStrip, Gap, reveal, useInsert } from './blocksInsert'
import { insertAt, join, matches, reparse, sameBlock, split, without, type Document, type Row } from './markdownRows'
import './markdown-blocks.css'

const BlockText = lazy(() =>
  import('./BlockText').catch(() => ({
    default: () => <span role="alert">Couldn’t load rich text. Use Markdown to edit this block</span>,
  })),
)

import { useEditorLocation } from './location'
import { articleMedia, mediaFence, mediaValue } from '../src/article-media'
import type { ImageView } from '../src/image-fields'
const CollectionField = lazy(() => import('./CollectionField'))

const kinds = {
  heading: { label: 'Heading', icon: <Heading2 data-icon="inline-start" />, prefix: '## ' },
  paragraph: { label: 'Text', icon: <TextAlignStart data-icon="inline-start" />, prefix: '' },
  blockquote: { label: 'Quote', icon: <Quote data-icon="inline-start" />, prefix: '> ' },
}
const mediaKind = { label: 'Media', icon: <Images data-icon="inline-start" />, prefix: mediaFence('[]') }
const headings = [Heading1, Heading2, Heading3, Heading4, Heading5, Heading6]
const blocks: Record<string, { label: string; icon: React.ReactNode }> = {
  ...kinds,
  list: { label: 'List', icon: <List /> },
  code: { label: 'Code', icon: <Code /> },
  thematicBreak: { label: 'Divider', icon: <Minus /> },
}
const other = { label: 'Markdown', icon: <FileText /> }
type Kind = keyof typeof kinds | 'media'
type Card = Row & { blank?: Exclude<Outline[number], number> | undefined }

function blank(kind: Exclude<Outline[number], number>, key: string): Card {
  if (kind === 'media') return { key, blank: kind, type: 'code', raw: mediaKind.prefix }
  if (kind === 'subheading') return { key, blank: kind, type: 'heading', depth: 3, raw: '### ' }
  return { key, blank: kind, type: kind, raw: kinds[kind].prefix, depth: kind === 'heading' ? 2 : undefined }
}

type Props = {
  outline: RefObject<{ source: string; slots: Outline } | null>
  media?: ImageView | undefined
  checkArticle: Ref<() => boolean>
  value: string
  onChange: (value: string) => void
}

function summary(row: Row) {
  return row.text?.trim().split('\n', 1)[0]?.slice(0, 90) || blocks[row.type]?.label || 'Markdown'
}

export default function MarkdownBlocks(props: Props) {
  const returning = usePickerSession()?.resume?.block
  const [view, set] = useState(() => {
    const saved = props.outline.current
    const shape = returning?.outline ?? (saved?.source === props.value ? saved.slots : undefined)
    const doc = split(props.value, new Set(shape?.filter(kind => typeof kind === 'number')))
    return { source: props.value, doc, version: 0 }
  })
  if (view.source !== props.value)
    set({ source: props.value, doc: split(props.value), version: view.version + 1 })
  if (!view.doc)
    return <p role="status">Use Markdown for this article to preserve its source and references</p>
  return (
    <Cards
      key={view.version}
      doc={view.doc}
      outline={props.outline}
      source={view.source}
      media={props.media}
      checkArticle={props.checkArticle}
      change={(doc) => {
        const source = join(doc)
        set({ ...view, source, doc })
        props.onChange(source)
      }}
    />
  )
}

function Cards({
  doc,
  outline,
  source,
  media,
  change,
  checkArticle,
}: {
  doc: Document
  outline: Props['outline']
  source: string
  media?: ImageView | undefined
  change: (doc: Document) => void
  checkArticle: Props['checkArticle']
}) {
  const { placement } = useEditorLocation()
  const link = placement ? JSON.stringify([placement.focus, placement.use, placement.ref]) : null
  const picker = usePickerSession()
  const returning = picker?.resume?.block
  const [slots, stage] = useState(() => {
    const saved = returning?.outline ?? (outline.current?.source === source ? outline.current.slots : undefined)
    if (!saved || saved.filter(kind => typeof kind === 'number').length !== doc.rows.length) return []
    return saved.flatMap((kind, index) => typeof kind === 'string' ? [{ index, row: blank(kind, 'slot-' + index) }] : [])
  })
  // Only real rows have Markdown separators. All controls use the interleaved
  // order, and only the source operations below translate back to real rows.
  const rows: Card[] = doc.rows.slice()
  // Both return paths require identical source (the picker checks a draft
  // fingerprint). Never reuse these offsets for an edited document.
  const starts: number[] = []
  join(doc, starts)
  const shape: Outline = starts
  for (const { index, row } of slots) {
    if (!row.blank) continue
    rows.splice(index, 0, row)
    shape.splice(index, 0, row.blank)
  }
  useLayoutEffect(() => {
    outline.current = { source, slots: shape }
  })
  function arrange(next: Card[]) {
    stage(next.flatMap((row, index) => row.blank ? [{ index, row }] : []))
  }
  const real = (row: Card) => !row.blank
  const position = (row: Card) => rows.slice(0, rows.indexOf(row)).filter(real).length
  const target = returning && rows[returning.index]
  const resume = returning && target && shape[returning.index] === returning.outline[returning.index] &&
    (target.blank === 'media' || target.language === 'aux-media')
  const [opened, open] = useState(resume ? target?.key : undefined)
  useLayoutEffect(() => {
    if (returning && !resume) picker?.finish(false)
  }, [returning])
  const [undo, setUndo] = useState<{ before: Document; after: Document; row: Row; index: number; hidden?: boolean }>()
  const fresh = useRef<string>(null)
  const [message, tell] = useState('')
  const [warning, warn] = useState('')
  const list = useRef<HTMLDivElement>(null)
  const focus = useRef<string>(null)
  const serial = useRef(0)
  const edited = useRef<string>(null)
  // The article reader rejects duplicate placement keys across fences. Resolve
  // once per navigation, against the draft, without re-opening a collapsed card.
  const visited = useRef<string | null>(null)
  useLayoutEffect(() => {
    if (returning) {
      visited.current = link
      return
    }
    if (visited.current === link) return
    visited.current = link
    if (!media?.collection || placement?.focus !== media.collection) return
    try {
      const source = join(doc)
      const group = articleMedia(source).find((g) =>
        g.rows.some(({ key, ref }) => key === placement.use && ref === placement.ref),
      )
      const row = group && doc.rows.find((r) => r.raw === source.slice(group.from, group.to))
      if (row) {
        open(row.key)
        return
      }
    } catch {
      // Keep ambiguous or malformed sources available for manual review.
    }
    warn('Couldn’t locate this use in the article')
  }, [link, media, doc])
  useLayoutEffect(() => {
    const target = focus.current && list.current?.querySelector<HTMLElement>(focus.current)
    focus.current = null
    if (target) {
      target.focus({ preventScroll: true })
      reveal(target.closest('[data-block]') ?? target)
    }
  })
  function commit(next: Document, message: string) {
    if (next.rows.some((row) => row.unsafe)) {
      warn('Check the formatting in Markdown before moving blocks')
      return false
    }
    if (!matches(next)) {
      warn('This would change neighboring blocks. Use Markdown instead')
      return false
    }
    warn('')
    tell(message)
    change(next)
    return true
  }
  function move(key: string, to: number) {
    const from = rows.findIndex((row) => row.key === key)
    if (from < 0 || to < 0 || from === to || to >= rows.length) return
    const next = rows.slice()
    next.splice(to, 0, ...next.splice(from, 1))
    const ordered = next.filter(real)
    const message = 'Moved to ' + (to + 1) + ' of ' + rows.length
    if (ordered.every((row, i) => row === doc.rows[i])) tell(message)
    else if (!commit({ ...doc, rows: ordered }, message)) return
    arrange(next)
    focus.current = '[data-block="' + key + '"] [data-aux-grip]'
  }
  const insert = useInsert<Kind>({
    list,
    count: rows.length,
    move: (key, gap) => move(key, gap > rows.findIndex((row) => row.key === key) ? gap - 1 : gap),
    place: (i) => tell('Insert at position ' + (i + 1)),
    add(kind, index) {
      const key = 'new-' + ++serial.current
      const next = rows.slice()
      next.splice(index, 0, blank(kind, key))
      arrange(next)
      fresh.current = key
      if (kind === 'heading') focus.current = '[data-block="' + key + '"] input'
      open(key)
      tell('')
    },
  })
  function remove(row: Card) {
    const index = rows.indexOf(row)
    if (!row.blank) {
      const next = without(doc, position(row))
      if (!commit(next, 'Block removed')) return
      setUndo({ before: doc, after: next, row, index })
      focus.current = '[data-undo]'
    } else {
      const neighbor = rows[index + 1] ?? rows[index - 1]
      focus.current = neighbor ? '[data-block="' + neighbor.key + '"] button' : null
    }
    arrange(rows.filter(other => other !== row))
    if (opened === row.key) open(undefined)
  }
  function toggle(row: Card, on: boolean) {
    const index = position(row)
    const next = { rows: doc.rows.slice(), gaps: doc.gaps.slice() }
    // Each hidden paragraph needs its own fence, including in recovered drafts.
    const group = !on && row.type === 'paragraph' && row.raw.includes('\n') && split(row.raw, false)
    if (group && group.rows.length > 1) {
      const hidden = group.rows.map(part => ({ ...part, off: '~~~', key: 'new-' + ++serial.current }))
      next.rows.splice(index, 1, ...hidden)
      next.gaps.splice(index + 1, 0, ...group.gaps.slice(1, -1))
      if (!commit(next, 'Block hidden')) return
      const at = rows.indexOf(row)
      arrange(rows.toSpliced(at, 1, ...hidden))
      setUndo({ before: doc, after: next, row, index: at, hidden: true })
      if (opened === row.key) open(undefined)
      return
    }
    next.rows[index] = { ...row, off: on ? undefined : '~~~' }
    commit(next, on ? 'Block shown' : 'Block hidden')
  }
  function restore() {
    if (!undo) return
    // Empty cards may have moved since removal. Keep the restored row between
    // its original source neighbors, as close as possible to its old position.
    const index = undo.before.rows.indexOf(undo.row)
    const before = undo.before.rows[index - 1]
    const after = undo.before.rows[index + 1]
    const next = rows.filter(row => row.blank || !undo.hidden || undo.before.rows.includes(row))
    const low = before ? next.indexOf(before) + 1 : 0
    const high = after ? next.indexOf(after) : next.length
    next.splice(Math.max(low, Math.min(high, undo.index)), 0, undo.row)
    arrange(next)
    focus.current = '[data-block="' + undo.row.key + '"] button'
    change(undo.before)
    setUndo(undefined)
    open(undefined)
    tell('Block restored')
  }
  function edit(row: Card, raw: string, text?: string, safe = true, depth: Row['depth'] = row.depth) {
    if (row.blank && (!raw.trim() || (row.blank === 'blockquote' && /^(> *\n?)+$/.test(raw)))) return
    const index = position(row)
    const updated: Card = { ...row, blank: undefined, raw, text, depth, unsafe: !safe }
    edited.current = row.key
    warn('')
    tell('')
    // Keep boundaries fixed while typing. The draft always contains the current source.
    if (row.blank) {
      stage(slots.filter(slot => slot.row !== row))
      change(insertAt(doc, index, updated))
    } else {
      change({ ...doc, rows: doc.rows.with(index, updated) })
    }
  }
  function heading(row: Card, text: string, depth: NonNullable<Row['depth']>) {
    if (row.blank && !text.trim()) {
      const next = blank(depth === 3 ? 'subheading' : 'heading', row.key)
      arrange(rows.with(rows.indexOf(row), { ...next, text }))
      return
    }
    const raw = toMarkdown({ type: 'heading', depth, children: [{ type: 'text', value: text }] }).trimEnd()
    const result = split(raw)?.rows[0]
    edit(row, raw, text, result?.depth === depth && result.text === text, depth)
  }
  // A new paragraph within the edited row is fine. A fence that swallows
  // the next row is not. Keep the whole draft available in Markdown either way.
  function check() {
    if (doc.rows.some((row) => row.unsafe)) {
      warn('Check the formatting in Markdown before saving')
      return false
    }
    const index = doc.rows.findIndex((row) => row.key === edited.current)
    if (index < 0) return true
    const parsed = reparse(doc)
    const count = (parsed?.rows.length ?? 0) - doc.rows.length + 1
    if (
      !parsed ||
      count < 0 ||
      !doc.rows.every((row, i) => {
        if (i === index) return true
        const next = parsed.rows[i < index ? i : i + count - 1]
        return sameBlock(row, next)
      })
    ) {
      warn('This edit changes other blocks. Review it in Markdown before saving')
      return false
    }
    edited.current = null
    warn('')
    const previous = doc.rows[index]
    if (!matches(doc, parsed) || !previous?.text) {
      for (const [i, row] of parsed.rows.entries()) {
        // A split must retire the old editor with its multi-paragraph buffer.
        const old =
          i < index
            ? doc.rows[i]
            : i >= index + count
              ? doc.rows[i - count + 1]
              : count === 1 && row.type === previous?.type
                ? previous
                : undefined
        row.key = old?.key ?? 'new-' + ++serial.current
      }
      const at = rows.findIndex(row => row.key === previous?.key)
      const next = rows.slice()
      next.splice(at, 1, ...parsed.rows.slice(index, index + count))
      arrange(next)
      change(parsed)
    }
    return true
  }
  useImperativeHandle(checkArticle, () => check)
  const emptyGap = !rows.length && insert.gap(0)
  return (
    <div className="article-blocks">
      <div className="block-list" ref={list}>
        {emptyGap && (
          <div className="block-empty">
            {emptyGap === 'idle' ? 'No content' : <Gap mode={emptyGap} />}
          </div>
        )}
        <ol>
          {rows.map((row, i) => {
            const active = opened === row.key
            let collection
            if (media && row.type === 'code') {
              try {
                collection = mediaValue(row.raw) ?? (row.language === 'aux-media' ? null : undefined)
              } catch {
                collection = null
              }
            }
            const { label, icon } = collection !== undefined ? mediaKind : (blocks[row.type] ?? other)
            const depth = row.depth
            const HeadingIcon = depth && headings[depth - 1]
            const name = collection !== undefined ? 'Media collection' : summary(row)
            const scope = active && !row.blank ? {
              block: { position: position(row) + 1, type: collection !== undefined ? 'media' : row.type, hidden: !!row.off },
            } : {}
            const card = (
              <li>
                <Gap mode={insert.gap(i)} />
                <div
                  className="block-card"
                  data-block={row.key}
                  data-off={!!row.off || undefined}
                  data-expanded={active || undefined}
                  data-moving={insert.moving?.key === row.key || undefined}
                >
                  <div className="block-head button-group">
                    <button
                      type="button"
                      aria-expanded={active}
                      aria-label={active || label === name ? label : label + ', ' + name}
                      onClick={() => {
                        fresh.current = null
                        open(active ? undefined : row.key)
                        focus.current = '[data-block="' + row.key + '"] button'
                      }}
                    >
                      <ChevronRight />
                      {HeadingIcon ? <HeadingIcon /> : icon}
                      <span>
                        <strong>
                          <span>{active ? label : name}</span>
                        </strong>
                      </span>
                    </button>
                    {active && !row.blank && <ScopedContext subject={label + ' block'} />}
                    {active && (row.depth === 2 || row.depth === 3) && (
                      <BlockOptions label="Heading settings">
                        <Segments
                          compact
                          label="Level"
                          options={['Heading', 'Subheading']}
                          value={row.depth === 3 ? 'Subheading' : 'Heading'}
                          onChange={(level) => heading(row, row.text ?? '', level === 'Subheading' ? 3 : 2)}
                        />
                      </BlockOptions>
                    )}
                    <Switch
                      size="xs"
                      aria-label={'Show ' + name + ' on the page'}
                      checked={!row.off}
                      disabled={!!row.blank}
                      onCheckedChange={(on) => toggle(row, on)}
                    />
                    <Button
                      variant="ghost"
                      size="icon"
                      data-aux-grip
                      title="Drag or use the up and down arrow keys"
                      aria-label={'Reorder ' + name}
                      aria-keyshortcuts="ArrowUp ArrowDown"
                      {...insert.grip(row.key, name)}
                      onKeyDown={(event) => {
                        if (!['ArrowUp', 'ArrowDown'].includes(event.key)) return
                        event.preventDefault()
                        move(row.key, i + (event.key === 'ArrowUp' ? -1 : 1))
                      }}
                    >
                      <GripVertical />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={'Remove ' + name}
                      onClick={() => remove(row)}
                    >
                      <X />
                    </Button>
                  </div>
                  {active && (
                    <div
                      className="block-body"
                      onBlur={(e) => {
                        if (!e.currentTarget.contains(e.relatedTarget)) check()
                      }}
                    >
                      {collection === null ? (
                        <p role="alert">Check the media fence in Markdown</p>
                      ) : media && collection !== undefined ? (
                        <Suspense fallback={<MediaLoading />}>
                          <CollectionField
                            block={{ index: i, outline: shape }}
                            view={media}
                            value={collection}
                            onChange={(v) => edit(row, mediaFence(v))}
                          />
                        </Suspense>
                      ) : depth ? (
                        <Input
                          aria-label="Heading"
                          value={row.text ?? ''}
                          onValueChange={(text) => heading(row, text, depth)}
                        />
                      ) : (
                        <Suspense fallback={<span role="status">Loading editor…</span>}>
                          <BlockText
                            row={row}
                            label={label}
                            added={fresh.current === row.key}
                            change={(raw, text, safe) => edit(row, raw, text, safe)}
                            fallback={
                              <details>
                                <summary>Edit Markdown source</summary>
                                <Field.Root>
                                  <FocusTextArea
                                    label={label}
                                    aria-label={label}
                                    rows={3}
                                    value={row.raw}
                                    onValueChange={(raw) => edit(row, raw)}
                                  />
                                </Field.Root>
                              </details>
                            }
                          />
                        </Suspense>
                      )}
                    </div>
                  )}
                </div>
              </li>
            )
            return <FieldScope key={row.key} context={scope}>{card}</FieldScope>
          })}
        </ol>
        {!!rows.length && <Gap mode={insert.gap(rows.length)} />}
        {undo?.after === doc && (
          <Button
            data-undo
            variant="ghost"
            onClick={restore}
          >
            <Undo2 data-icon="inline-start" />
            {undo.hidden ? 'Undo hide' : 'Undo removal'}
          </Button>
        )}
      </div>
      <div role="status" className={warning ? 'block-warning' : 'sr-only'}>
        {warning || message}
      </div>
      <AddStrip kinds={{ ...kinds, media: { ...mediaKind, hidden: !media } }} insert={insert} />
    </div>
  )
}
