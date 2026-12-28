import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Collapsible } from '@base-ui/react/collapsible'
import { Check, ChevronDown, ChevronRight, Search, X } from 'lucide-react'
import { Button } from '../../editor/Button'
import { Input } from '../../editor/Input'
import { Toggle } from '../../editor/Options'
import { pictureAt, Art, PickFile, type Picture, type usePictures } from '../Pictures'
import type { Description } from './ArticlePreview'
import { Sortable } from '../../editor/Sortable'
import { reveal } from '../../editor/blocksInsert'
import './block-pictures.css'

const fold = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()

// Opens in place. A floating layer would compete with the panel for Escape and scrolling.
export function BlockPictures({
  items,
  multiple,
  change,
  catalog,
  alt,
  onAlt,
}: {
  items: number[]
  multiple: boolean
  change: (next: number[]) => void
  catalog: ReturnType<typeof usePictures>
  alt: Record<number, Description>
  onAlt: (picture: number, value: Description) => void
}) {
  const { pictures } = catalog
  const [open, setOpen] = useState(false)
  const [message, announce] = useState('')
  const [search, setSearch] = useState('')
  const [active, setActive] = useState<number>()
  const latest = useRef('')
  const field = useRef<HTMLInputElement>(null)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const removed = useRef<{ picture: number; index: number } | null>(null)
  const selected = multiple ? items : items.slice(0, 1)
  const first = selected[0]
  const count = selected.length
  const found = matches(search)
  // One tile is in the tab order. Arrow keys reach the others.
  const stop = [active, ...selected, found[0]].find((item) => item !== undefined && found.includes(item))

  useLayoutEffect(() => {
    if (open && root.current) reveal(root.current)
  }, [open])

  // Removing a row removes the focused button. Continue at the next row, or at the picture itself.
  useLayoutEffect(() => {
    const last = removed.current
    if (!last) return
    removed.current = null
    const rows = root.current?.querySelectorAll<HTMLElement>('[data-picture-remove]')
    const target =
      rows?.[Math.min(last.index, rows.length - 1)] ??
      root.current?.querySelector<HTMLElement>(`[data-picture="${last.picture}"]`) ??
      field.current
    target?.focus({ preventScroll: true })
  }, [items])

  function matches(value: string) {
    const words = fold(value).split(/\s+/).filter(Boolean)
    return pictures.flatMap(({ title, group }, picture) => {
      const text = fold(title + ' ' + group)
      return words.every((word) => text.includes(word)) ? [picture] : []
    })
  }
  function find(value: string) {
    latest.current = value
    setSearch(value)
    const total = matches(value).length
    announce(!value.trim() ? '' : total ? `${total} ${total === 1 ? 'picture' : 'pictures'}` : 'No matches')
  }
  function clear() {
    field.current?.focus({ preventScroll: true })
    find('')
  }
  function show(next: boolean) {
    setOpen(next)
    if (!next) find('')
  }
  function close() {
    trigger.current?.focus({ preventScroll: true })
    show(false)
  }
  // PickFile holds on to this function while it decodes, so `search` is what it was when the file was chosen.
  function add(picture: Parameters<typeof catalog.add>[0]) {
    catalog.add(picture)
    if (latest.current === search) find('')
    announce('Added to library: ' + picture.title)
  }
  function go(tile?: HTMLElement) {
    if (!tile) return
    tile.focus({ preventScroll: true })
    reveal(tile)
  }
  function steer(event: KeyboardEvent<HTMLElement>) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    const tiles = [...event.currentTarget.querySelectorAll<HTMLElement>('[data-picture]')]
    const index = tiles.indexOf(event.target as HTMLElement)
    if (index < 0) return
    const columns = tiles.filter((tile) => tile.offsetTop === tiles[0]?.offsetTop).length
    const targets: Record<string, number | undefined> = {
      ArrowLeft: index - 1,
      ArrowRight: index + 1,
      ArrowUp: index - columns,
      ArrowDown: index + columns,
      Home: 0,
      End: tiles.length - 1,
    }
    const to = targets[event.key]
    if (to === undefined) return
    event.preventDefault()
    go(tiles[to])
  }
  function pick(picture: number) {
    if (!multiple) {
      if (picture !== selected[0]) change([picture])
      close()
    } else if (selected.includes(picture)) {
      change(selected.filter((item) => item !== picture))
      announce(pictureAt(pictures, picture).title + ' removed')
    } else {
      change([...selected, picture])
      announce(`${pictureAt(pictures, picture).title} added at ${count + 1}`)
    }
  }
  function remove(picture: number) {
    removed.current = { picture, index: selected.indexOf(picture) }
    change(selected.filter((item) => item !== picture))
    announce(pictureAt(pictures, picture).title + ' removed')
  }

  return (
    <>
      <Collapsible.Root
        ref={root}
        className="block-pictures"
        open={open}
        onOpenChange={show}
        onKeyDown={(event) => {
          if (event.key !== 'Escape' || !open) return
          // Clear the search, then close the chooser. Leave the editor open.
          event.stopPropagation()
          if (event.nativeEvent.isComposing) return
          event.preventDefault()
          if (search) clear()
          else close()
        }}
      >
        <Collapsible.Trigger ref={trigger} className="block-pictures-trigger">
          {count > 0 && (
            <span className="block-pictures-thumbs">
              {selected.slice(0, 3).map((picture) => (
                <Art key={picture} picture={pictureAt(pictures, picture)} alt="" />
              ))}
            </span>
          )}
          <span className="block-pictures-name">
            {first === undefined ? (
              multiple ? (
                'Choose pictures'
              ) : (
                'Choose a picture'
              )
            ) : multiple ? (
              `${count} ${count === 1 ? 'picture' : 'pictures'}`
            ) : (
              <>
                <span className="sr-only">Picture: </span>
                {pictureAt(pictures, first).title}
              </>
            )}
          </span>
          <ChevronDown />
        </Collapsible.Trigger>
        <Collapsible.Panel className="block-pictures-panel">
          <div className="block-pictures-search">
            <Search aria-hidden="true" />
            <Input
              ref={field}
              type="search"
              aria-label="Search pictures"
              placeholder="Search"
              value={search}
              onValueChange={find}
              onKeyDown={(event) => {
                if (event.nativeEvent.isComposing || (event.key !== 'ArrowDown' && event.key !== 'Enter'))
                  return
                event.preventDefault()
                go(root.current?.querySelector<HTMLElement>('[data-picture]') ?? undefined)
              }}
            />
            {search && (
              <Button variant="ghost" size="icon" aria-label="Clear search" title="Clear" onClick={clear}>
                <X />
              </Button>
            )}
          </div>
          <div
            className="block-pictures-grid"
            role="group"
            aria-label={multiple ? 'Choose pictures' : 'Choose a picture'}
            aria-description="Use the arrow keys to move between pictures"
            onKeyDown={steer}
          >
            {found.map((picture) => {
              const { title } = pictureAt(pictures, picture)
              const index = selected.indexOf(picture)
              const chosen = index >= 0
              return (
                <button
                  key={picture}
                  type="button"
                  data-picture={picture}
                  tabIndex={picture === stop ? 0 : -1}
                  aria-label={title}
                  aria-pressed={chosen}
                  aria-description={multiple && chosen ? `${index + 1} of ${count}` : undefined}
                  title={title}
                  onFocus={() => setActive(picture)}
                  onClick={() => pick(picture)}
                >
                  <Art picture={pictureAt(pictures, picture)} alt="" />
                  {chosen && (
                    <span className="block-pictures-mark" aria-hidden="true">
                      {multiple ? index + 1 : <Check />}
                    </span>
                  )}
                </button>
              )
            })}
          </div>
          {!found.length && <p className="block-pictures-empty">No matches</p>}
          <PickFile label="Add a local picture" add={add} />
          {multiple && count > 0 && (
            <Sortable items={selected} name={(picture) => pictureAt(pictures, picture).title} onChange={change}>
              {(picture, grip) => (
                <div className="block-pictures-row" data-picture-row={picture}>
                  <Art picture={pictureAt(pictures, picture)} alt="" />
                  <span className="block-pictures-name">{pictureAt(pictures, picture).title}</span>
                  {grip}
                  <Button
                    variant="ghost"
                    size="icon"
                    data-picture-remove={picture}
                    aria-label={'Remove ' + pictureAt(pictures, picture).title}
                    title="Remove"
                    onClick={() => remove(picture)}
                  >
                    <X />
                  </Button>
                </div>
              )}
            </Sortable>
          )}
        </Collapsible.Panel>
        <span className="sr-only" role="status">
          {message}
        </span>
      </Collapsible.Root>
      {!multiple && first !== undefined && (
        <AltText
          key={selected[0]}
          picture={pictureAt(pictures, first)}
          value={alt[first]}
          change={(value) => onAlt(first, value)}
        />
      )}
      {multiple && count > 0 && (
        <details className="block-alts">
          <summary>
            <ChevronRight />
            Alt text
          </summary>
          <div>
            {selected.map((picture) => (
              <AltText
                key={picture}
                listed
                picture={pictureAt(pictures, picture)}
                value={alt[picture]}
                change={(value) => onAlt(picture, value)}
              />
            ))}
          </div>
        </details>
      )}
    </>
  )
}

// Decorative changes the preview, preserving the description even when the block closes.
function AltText({
  picture,
  value,
  listed,
  change,
}: {
  picture: Picture
  value?: Description | undefined
  listed?: boolean
  change: (value: Description) => void
}) {
  const id = useId()
  const { text = '', decorative = false } = value ?? {}
  return (
    <div className="block-alt" role="group" aria-label={picture.title}>
      <div>
        {listed && <Art picture={picture} alt="" />}
        <label htmlFor={id}>
          {listed ? (
            <>
              <span className="sr-only">Alt text for </span>
              {picture.title}
            </>
          ) : (
            'Alt text'
          )}
        </label>
        <Toggle
          label="Decorative"
          value={decorative}
          onChange={(decorative) => change({ text, decorative })}
        />
      </div>
      <Input
        id={id}
        disabled={decorative}
        placeholder={decorative ? 'Hidden from screen readers' : picture.title}
        value={text}
        onValueChange={(next) => change({ text: next.trim() ? next : '', decorative })}
      />
    </div>
  )
}
