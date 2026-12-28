import { Select } from '../../editor/Options'
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { Check, ChevronDown, Folder, Images, Search, X } from 'lucide-react'
import { Button } from '../../editor/Button'
import { Input } from '../../editor/Input'
import { Choice } from '../../editor/Options'
import { pictureAt, Art, PickFile, usePictures } from '../Pictures'
import { prints } from '../Print'
import { Framed, previewFrame, type Framing } from './Framing'
import { readMediaView, writeMediaView, type MediaView } from './mediaLocation'
import { CarriedStack, useCarry } from '../../editor/mediaCarry'
import { Back, MediaDetail, count, type Placement } from './mediaDetail'
import { Levels, useTravel, type Depth } from './mediaLevels'
import './study.css'
import './media-library.css'

// The root is a destination too. No folder is required to add a picture.
const root = 'Unfiled'
const folders = ['Coast', 'Islands', 'Archive', root]
const filters = ['All', 'Used', 'Unused']
// The same width as the split in media-library.css.
const split = 680

const seeds: Placement[] = [
  {
    id: 'light-cover',
    asset: 0,
    page: 'The last light',
    spot: 'Cover',
    shape: 'Wide',
    caption: 'North head, just before dusk',
    alt: 'A lighthouse above a calm bay',
  },
  {
    id: 'light-gallery-1',
    asset: 0,
    page: 'The last light',
    spot: 'Gallery 1',
    shape: 'Square',
    caption: 'The evening we arrived',
    alt: 'The lighthouse at dusk',
  },
  {
    id: 'light-gallery-3',
    asset: 0,
    page: 'The last light',
    spot: 'Gallery 3',
    shape: 'Square',
    caption: 'One more before bed',
    alt: 'The same lighthouse, a little later',
  },
  {
    id: 'notes-cover',
    asset: 2,
    page: 'Field notes',
    spot: 'Cover',
    shape: 'Wide',
    caption: 'Crossing at night',
    alt: 'Moonlight on dark water',
  },
  {
    id: 'notes-inset',
    asset: 1,
    page: 'Field notes',
    spot: 'Inset',
    shape: 'Square',
    caption: 'Low tide',
    alt: 'Red rocks at low tide',
  },
]
const flip = <T,>(list: T[], item: T) =>
  list.includes(item) ? list.filter((other) => other !== item) : [...list, item]

export default function MediaLibrary() {
  const { pictures, add } = usePictures()
  const [homes, setHomes] = useState(prints.map((print, i) => (i === 5 ? root : print.group)))
  const [placements, setPlacements] = useState(seeds)
  const [opened, setOpened] = useState<string[]>([])
  // A search opens every folder it finds something in. These were closed again.
  const [shut, setShut] = useState<string[]>([])
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('All')
  // An empty list is still choosing. Nothing is chosen outside of that mode.
  const [chosen, setChosen] = useState<number[] | null>(null)
  const [defaults, setDefaults] = useState<Record<number, Framing>>({})
  const [view, setView] = useState(() => readMediaView(seeds))
  const { selected } = view
  function navigate(next: MediaView) {
    setView(next)
    writeMediaView(next)
  }
  const [replacing, setReplacing] = useState<string>()
  const [notice, setNotice] = useState<{
    text: string
    review?: string
    undo?: () => void
  }>()
  const [wide, setWide] = useState(false)
  const still = useReducedMotion()
  const main = useRef<HTMLElement>(null)
  const anchor = useRef<number>(undefined)

  useEffect(() => {
    function restore() {
      setView(readMediaView(placements))
      setReplacing(undefined)
      setNotice(undefined)
      setChosen(null)
    }
    window.addEventListener('popstate', restore)
    return () => window.removeEventListener('popstate', restore)
  }, [placements])

  const picture = selected === undefined ? undefined : pictures[selected]
  const target = placements.find((item) => item.id === replacing)
  const depth: Depth = target ? 2 : picture ? 1 : 0
  const { trip, travel } = useTravel(depth, wide)

  useLayoutEffect(() => {
    const element = main.current
    if (!element) return
    const measure = () => setWide(element.clientWidth >= split)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  // Beside the list, the details keep their own scroll. A new picture starts at its top.
  useLayoutEffect(() => {
    main.current?.querySelector('[data-level="detail"]')?.scrollTo(0, 0)
  }, [selected])

  // Focus the first of these still on screen. On phones one level replaces the other.
  const next = useRef<{ to: string[]; reveal?: boolean }>(undefined)
  useLayoutEffect(() => {
    if (!next.current) return
    const { to, reveal } = next.current
    next.current = undefined
    const found = to
      .map((selector) => main.current?.querySelector<HTMLElement>(selector))
      .find((element) => element?.getClientRects().length && !element.closest('[inert]'))
    if (!found) return
    found.focus({ preventScroll: true })
    const { top, bottom } = found.getBoundingClientRect()
    if (reveal && (top < 0 || bottom > window.innerHeight))
      found.scrollIntoView({ block: 'center', behavior: 'instant' })
  })
  const focus = (...to: string[]) => (next.current = { to })

  const query = search.trim().toLowerCase()
  const narrowed = query !== '' || filter !== 'All'
  const uses = (asset: number) => placements.filter((item) => item.asset === asset)
  const sections = folders.map((name) => {
    const inside = pictures.flatMap((_, asset) => (homes[asset] === name ? [asset] : []))
    const named = name.toLowerCase().includes(query)
    const found = inside.filter(
      (asset) =>
        (named || pictureAt(pictures, asset).title.toLowerCase().includes(query)) &&
        (filter === 'All' || (filter === 'Used') === uses(asset).length > 0),
    )
    return {
      name,
      inside,
      found,
      open: narrowed ? !shut.includes(name) : opened.includes(name),
      listed: !narrowed || found.length > 0 || (query !== '' && named && filter === 'All'),
    }
  })
  const listed = sections.filter((section) => section.listed)
  const order = listed.flatMap((section) => (section.open ? section.found : []))
  const picks = chosen ?? []

  const canDrop = (ids: number[], folder: string) => ids.some((id) => homes[id] !== folder)
  const carry = useCarry(main, {
    parseId: Number,
    chosen: picks,
    canDrop,
    onDrop: move,
    onKeep(ids) {
      anchor.current = ids[0]
      setChosen(ids)
    },
  })

  const selection = carry.stack?.ids ?? chosen
  const highlighted = selection && new Set(selection)

  function narrow(change: { search?: string; filter?: string }) {
    if (change.search !== undefined) setSearch(change.search)
    if (change.filter !== undefined) setFilter(change.filter)
    setShut([])
    // Never act on a picture the new results may have hidden.
    setChosen(chosen && [])
  }
  function reveal(folder: string) {
    setOpened((all) => (all.includes(folder) ? all : [...all, folder]))
    setShut((all) => all.filter((name) => name !== folder))
  }
  function toggle(name: string, head: HTMLElement) {
    // Closing from a header that is stuck to the top starts by bringing its
    // own place there, so the header stays under the pointer.
    const section = head.closest('[data-drop]')
    if (section) {
      const past = section.getBoundingClientRect().top - head.getBoundingClientRect().top
      if (past < -1) window.scrollBy({ top: past, behavior: 'instant' })
    }
    if (narrowed) setShut(flip(shut, name))
    else setOpened(flip(opened, name))
  }
  function close() {
    if (selected === undefined) return
    // Its place in the list, or wherever it has been moved to since.
    next.current = {
      to: [`[data-picture="${selected}"]`, `[data-folder="${homes[selected]}"]`, '[type="search"]'],
      reveal: true,
    }
    if (homes[selected] !== undefined) reveal(homes[selected])
    travel(0)
    navigate({})
    setReplacing(undefined)
    setNotice(undefined)
  }
  function replace(id?: string) {
    if (id) focus('.replacing h2')
    else focus(`[data-replace="${replacing}"]`, '.detail h2')
    travel(id ? 2 : 1)
    setReplacing(id)
    setChosen(null)
    setNotice(undefined)
  }
  function edit(id: string, change: Partial<Placement>) {
    setPlacements((all) => all.map((item) => (item.id === id ? { ...item, ...change } : item)))
  }
  function frame(id: string, framing: Framing) {
    // Undoing a replacement must never discard framing saved on the new picture.
    if (notice?.review === id) setNotice(undefined)
    edit(id, { framing })
  }
  function choose(asset: number) {
    travel(1)
    if (!target) {
      focus(`[data-picture="${asset}"]`, '.detail h2')
      navigate({ selected: asset })
      setNotice(undefined)
      return
    }
    const { id, asset: before, framing, spot } = target
    // Frames are immutable values. Later changes to the default leave every use alone.
    edit(id, { asset, framing: defaults[asset] })
    navigate({ selected: asset, use: id })
    focus('.notice')
    setReplacing(undefined)
    setNotice({
      text: `${spot} now shows ${pictureAt(pictures, asset).title}. Check its caption and alt text.`,
      review: id,
      undo() {
        focus(`[data-replace="${id}"]`, '.detail h2')
        navigate({ selected: before })
        edit(id, { asset: before, framing })
        setNotice({ text: spot + ' restored' })
      },
    })
  }
  function move(all: number[], folder: string) {
    const ids = all.filter((id) => homes[id] !== folder)
    if (!ids.length) return
    const before = new Map(ids.map((id) => [id, homes[id]]))
    const name =
      ids.length === 1 && ids[0] !== undefined
        ? pictureAt(pictures, ids[0]).title
        : count(ids.length, 'picture')
    setHomes((now) => now.map((home, id) => (before.has(id) ? folder : home)))
    setChosen(null)
    focus('.notice')
    setNotice({
      text: `${name} moved to ${folder}`,
      undo() {
        // Each picture returns to the folder it came from, not to one shared folder.
        setHomes((now) => now.map((home, id) => before.get(id) ?? home))
        focus('.notice')
        setNotice({ text: name + ' moved back' })
      },
    })
  }

  function press(event: MouseEvent, asset: number) {
    if (carry.spent(event)) return
    if (target) return choose(asset)
    const from = anchor.current === undefined ? -1 : order.indexOf(anchor.current)
    if (event.shiftKey && from >= 0) {
      const to = order.indexOf(asset)
      const run = order.slice(Math.min(from, to), Math.max(from, to) + 1)
      setChosen([...new Set([...picks, ...run])])
      return
    }
    anchor.current = asset
    if (chosen || event.shiftKey || event.metaKey || event.ctrlKey) setChosen(flip(picks, asset))
    else choose(asset)
  }
  function space(event: KeyboardEvent, asset: number) {
    if (event.key !== ' ' || target) return
    // The click that Space makes of a button would open the picture.
    event.preventDefault()
    if (event.type !== 'keydown' || event.repeat) return
    anchor.current = asset
    setChosen(flip(picks, asset))
  }

  const browse = (
    <section className="browse" aria-label="Browse" data-picking={target ? true : undefined}>
      {target && picture && (
        <div className="bar replacing">
          {!wide && <Back to={picture.title} onClick={() => replace()} />}
          <div>
            <h2 tabIndex={-1}>Choose a picture</h2>
            <small>
              For {target.spot} in {target.page} only
            </small>
          </div>
          {wide && (
            <Button variant="outline" onClick={() => replace()}>
              Cancel
            </Button>
          )}
        </div>
      )}
      <div className="find">
        <div className="seek">
          <Search aria-hidden="true" />
          <Input
            type="search"
            aria-label="Search pictures"
            placeholder="Search"
            value={search}
            onValueChange={(value) => narrow({ search: value })}
          />
          {search && (
            <Button
              variant="ghost"
              size="icon"
              aria-label="Clear search"
              onClick={() => {
                focus('[type="search"]')
                narrow({ search: '' })
              }}
            >
              <X />
            </Button>
          )}
        </div>
        <Choice
          label="Show"
          options={filters}
          value={filter}
          onChange={(value) => narrow({ filter: value })}
        />
        {!target && (
          <Button
            variant="outline"
            className="touch-target"
            data-select
            aria-pressed={chosen !== null}
            onClick={() => setChosen(chosen ? null : [])}
          >
            Select
          </Button>
        )}
      </div>

      {listed.map(({ name, inside, found, open }) => {
        const held = inside.filter((asset) => highlighted?.has(asset)).length
        return (
          <section
            key={name}
            className="folder"
            aria-label={name}
            data-drop={name}
            data-open={open || undefined}
            data-over={carry.stack?.over === name || undefined}
          >
            <h2>
              <button
                type="button"
                data-folder={name}
                aria-expanded={open}
                onClick={(event) => toggle(name, event.currentTarget)}
              >
                <span className="pile" aria-hidden="true">
                  {inside.slice(0, 3).map((asset) => (
                    <Art key={asset} picture={pictureAt(pictures, asset)} alt="" />
                  ))}
                  {!inside.length && (name === root ? <Images /> : <Folder />)}
                </span>
                <span className="name">
                  <b>{name}</b>
                  <small>
                    {narrowed ? `${found.length} of ${inside.length}` : count(inside.length, 'picture')}
                    {held > 0 && ` · ${held} selected`}
                  </small>
                </span>
                <ChevronDown aria-hidden="true" />
              </button>
            </h2>
            <AnimatePresence initial={false}>
              {open && (
                <motion.div
                  key="inside"
                  className="inside"
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: still ? 0 : 0.2, ease: [0.4, 0, 0.2, 1] }}
                >
                  {found.length ? (
                    <ul className="tiles">
                      {found.map((asset) => {
                        const used = uses(asset).length
                        const current = target?.asset === asset
                        return (
                          <li key={asset}>
                            <button
                              type="button"
                              className="tile"
                              data-picture={asset}
                              data-carried={(carry.stack && highlighted?.has(asset)) || undefined}
                              aria-pressed={highlighted?.has(asset)}
                              aria-current={selected === asset || undefined}
                              title={pictureAt(pictures, asset).title}
                              disabled={current}
                              onPointerDown={(event) => {
                                if (!target) carry.begin(event, asset)
                              }}
                              onClick={(event) => press(event, asset)}
                              onKeyDown={(event) => space(event, asset)}
                              onKeyUp={(event) => space(event, asset)}
                            >
                              <span className="frame">
                                {defaults[asset] ? (
                                  <Framed
                                    picture={pictureAt(pictures, asset)}
                                    crop={previewFrame(
                                      pictureAt(pictures, asset),
                                      defaults[asset] ?? {},
                                      4 / 3,
                                    )}
                                    alt=""
                                  />
                                ) : (
                                  <Art picture={pictureAt(pictures, asset)} alt="" />
                                )}
                                {highlighted && (
                                  <span className="mark" aria-hidden="true">
                                    {highlighted.has(asset) && <Check />}
                                  </span>
                                )}
                              </span>
                              <b>{pictureAt(pictures, asset).title}</b>
                              <small>{current ? 'Current' : used ? count(used, 'use') : 'Unused'}</small>
                            </button>
                          </li>
                        )
                      })}
                    </ul>
                  ) : (
                    <p className="empty">No pictures here yet</p>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </section>
        )
      })}
      {!listed.length && (
        <div className="empty">
          <p>Nothing matches</p>
          <Button
            variant="outline"
            onClick={() => {
              focus('[type="search"]')
              narrow({ search: '', filter: 'All' })
            }}
          >
            Show all
          </Button>
        </div>
      )}
      <PickFile
        add={(picture) => {
          add(picture)
          setHomes((all) => [...all, root])
          narrow({ search: '', filter: 'All' })
          reveal(root)
          if (!target && !chosen && selected === undefined) {
            choose(pictures.length)
            return
          }
          next.current = { to: [`[data-picture="${pictures.length}"]`], reveal: true }
          setNotice({ text: `${picture.title} added to ${root}` })
        }}
      />
    </section>
  )

  // Step within the folder or through the same ordered results shown in Browse.
  const neighbors =
    selected === undefined
      ? []
      : narrowed
        ? order
        : (sections.find((section) => section.name === homes[selected])?.inside ?? [])
  const position = selected === undefined ? -1 : neighbors.indexOf(selected)
  const stepping = !target && !chosen && !carry.stack && position >= 0 && neighbors.length > 1

  const detail =
    picture && selected !== undefined ? (
      <MediaDetail
        key={selected}
        picture={picture}
        view={view}
        onView={(panel) => navigate({ selected, ...panel })}
        framing={defaults[selected]}
        onDefault={(value) => setDefaults((current) => ({ ...current, [selected]: value }))}
        neighbors={
          stepping ? { previous: neighbors[position - 1], next: neighbors[position + 1] } : undefined
        }
        onStep={(to, direction) => {
          if (!stepping) return
          if (homes[to] !== undefined) reveal(homes[to])
          navigate({ selected: to })
          setNotice(undefined)
          focus(`[data-step="${direction}"]:enabled`, '[data-step]:enabled', '.detail h2')
        }}
        home={homes[selected] ?? root}
        folders={folders}
        used={uses(selected)}
        active={replacing ?? notice?.review}
        back={wide ? undefined : narrowed ? 'Results' : homes[selected]}
        onClose={close}
        onMove={(folder) => move([selected], folder)}
        onReplace={replace}
        onWords={(id, change) => {
          // Once the new picture has its own text, restoring just the old
          // picture would attach that text to the wrong one.
          if (notice?.review === id) setNotice(undefined)
          edit(id, change)
        }}
        onFrame={frame}
      />
    ) : (
      <p className="empty">Select a picture to see where it’s used</p>
    )

  return (
    <main
      className="study library"
      ref={main}
      data-carrying={carry.stack ? true : undefined}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !chosen) return
        // A field's own Escape comes first.
        if (!(event.target instanceof Element) || event.target.closest('input, select, textarea')) return
        if (event.target.closest('.dock')) focus('[data-select]')
        setChosen(null)
      }}
    >
      <h1 className="sr-only">Media</h1>
      <span className="sr-only" role="status">
        {stepping &&
          picture &&
          selected !== undefined &&
          `${picture.title}, ${homes[selected]}, ${position + 1} of ${neighbors.length}`}
      </span>
      <Levels
        trip={trip}
        wide={wide}
        browse={wide || depth !== 1 ? browse : undefined}
        detail={wide || depth === 1 ? detail : undefined}
      />
      <div className="dock">
        <div
          className="notice"
          tabIndex={-1}
          data-open={notice && !(view.crop && !view.use) ? true : undefined}
        >
          <span role="status">{notice?.text}</span>
          {notice?.review && (
            <Button
              className="touch-target"
              variant="ghost"
              onClick={() => {
                navigate({ selected, use: notice.review })
                next.current = { to: ['.uses [data-active] .field-heading'], reveal: true }
              }}
            >
              Review
            </Button>
          )}
          {notice?.undo && (
            <Button className="touch-target" variant="outline" onClick={notice.undo}>
              Undo
            </Button>
          )}
          <Button
            variant="ghost"
            size="icon"
            className="touch-target"
            aria-label="Dismiss"
            onClick={() => {
              focus('.detail h2', '[type="search"]')
              setNotice(undefined)
            }}
          >
            <X />
          </Button>
        </div>
        {chosen && (wide || depth !== 1) && (
          <div className="chosen" role="group" aria-label="Selected pictures">
            <span role="status">{picks.length} selected</span>
            <Select
              aria-label={`Move ${count(picks.length, 'picture')} to`}
              disabled={!picks.length}
              value=""
              onChange={(event) => move(picks, event.target.value)}
            >
              <option value="" disabled>
                Move {picks.length || ''} to…
              </option>
              {folders
                .filter((folder) => canDrop(picks, folder))
                .map((folder) => (
                  <option key={folder}>{folder}</option>
                ))}
            </Select>
            <Button
              variant="ghost"
              size="icon"
              className="touch-target"
              aria-label="Stop selecting"
              onClick={() => {
                focus('[data-select]')
                setChosen(null)
              }}
            >
              <X />
            </Button>
          </div>
        )}
      </div>
      <CarriedStack carry={carry} render={(id) => <Art picture={pictureAt(pictures, id)} alt="" />} />
    </main>
  )
}
