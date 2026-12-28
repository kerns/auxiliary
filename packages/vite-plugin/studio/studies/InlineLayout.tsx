import { useId, useLayoutEffect, useRef, useState, type ReactNode, type PointerEvent } from 'react'
import { Popover } from '@base-ui/react/popover'
import { ChevronDown, GripVertical, Check } from 'lucide-react'
import { Button } from '../../editor/Button'
import { ChangeDot } from '../../editor/ChangeDot'
import { useDragGuard } from '../../editor/useDragGuard'
import type { Group, Placement, Width } from './layout'
import '../grid.css'
import './inline-layout.css'

const widths = ['full', 'half', 'third'] as const
const sizes = { full: 'Full', half: 'Half', third: 'Third' }
function Icon({ width }: { width: Width }) {
  return <span aria-hidden="true" className="width-icon" data-size={width} />
}

// Indices are in the original, unchanged layout until release.
type Slot = { group: number; field?: number; after?: boolean; across?: boolean }
function same(a: Slot | undefined, b: Slot) {
  return a?.group === b.group && a.field === b.field
}

// In Arrange, cells stretch to the tallest field in their row. A gap between
// rows precedes the next row. Space beside a field belongs to that row.
function gapAt(grid: Element, group: number, x: number, y: number): Slot | undefined {
  let after: Slot | undefined
  for (const cell of grid.querySelectorAll<HTMLElement>(':scope > [data-spot]')) {
    const rect = cell.getBoundingClientRect()
    if (rect.bottom < y) continue
    const field = Number(cell.dataset.spot)
    if (rect.top > y) return after ?? { group, field }
    if (rect.left > x) return after ?? { group, field, across: true }
    after = { group, field, across: true, after: true }
  }
  return after
}

type Props<K extends string> = {
  groups: Group<K>[]
  setGroups: (next: Group<K>[]) => void
  arranging: boolean
  label: (key: K) => string
  control: (key: K) => ReactNode
  fullWidth?: (key: K) => boolean
  visible?: (item: Placement<K>) => boolean
  changed: (key: K) => boolean
}

export function InlineLayout<K extends string>({
  groups,
  setGroups,
  arranging,
  label,
  control,
  changed,
  fullWidth,
  visible = () => true,
}: Props<K>) {
  const [closed, close] = useState<string[]>([])
  const [notice, announce] = useState('')
  const [moving, show] = useState<{ from: Slot; to?: Slot | undefined }>()
  const root = useRef<HTMLDivElement>(null)
  const protect = useDragGuard()
  const cancelDrag = useRef<() => void>(undefined)
  useLayoutEffect(() => () => cancelDrag.current?.(), [groups, arranging, closed])
  const prefix = useId()

  function apply(next: Group<K>[], where: Slot, message: string) {
    setGroups(next)
    announce(message)
    requestAnimationFrame(() => {
      const index = where.field === undefined ? 'group' : where.field
      root.current
        ?.querySelector<HTMLButtonElement>('[data-grip="' + where.group + '-' + index + '"]')
        ?.focus()
    })
  }
  function move(from: Slot, to: Slot) {
    if (same(from, to)) return
    const next = groups.map((group) => ({ ...group, fields: group.fields.slice() }))
    if (from.field === undefined) {
      const [group] = next.splice(from.group, 1)
      if (!group) return
      const at = to.group + Number(!!to.after) - Number(to.group > from.group)
      next.splice(at, 0, group)
      apply(next, { group: at }, group.label + ' moved to position ' + (at + 1))
    } else {
      const target = next[to.group]
      const [item] = next[from.group]?.fields.splice(from.field, 1) ?? []
      if (!item || !target) return
      const fields = target.fields
      const at =
        to.field === undefined
          ? fields.length
          : to.field + Number(!!to.after) - Number(from.group === to.group && from.field < to.field)
      fields.splice(at, 0, item)
      const group = target.label
      if (group) close((now) => now.filter((key) => key !== group))
      apply(
        next,
        { group: to.group, field: at },
        label(item.field) + ' moved to ' + (group ?? 'position') + ' ' + (at + 1),
      )
    }
  }

  function begin(event: PointerEvent<HTMLButtonElement>, from: Slot) {
    if (!event.isPrimary || event.button !== 0) return
    event.preventDefault()
    const { pointerId, currentTarget: handle } = event
    cancelDrag.current?.()
    handle.setPointerCapture(pointerId)
    const release = protect(event)
    const stop = new AbortController()
    const options = { signal: stop.signal }
    const scroll = handle.closest('.shell > main') ?? document.scrollingElement ?? document.documentElement
    let position = { x: event.clientX, y: event.clientY }
    let frame = 0
    let to: Slot | undefined
    function locate() {
      const { x, y } = position
      const hit = document.elementFromPoint(x, y)
      const section = hit?.closest<HTMLElement>('[data-layout-group]')
      to = undefined
      if (section && root.current?.contains(section)) {
        const group = Number(section.dataset.layoutGroup)
        const cell = hit?.closest<HTMLElement>('[data-spot]')
        const rect = (from.field !== undefined && cell ? cell : section).getBoundingClientRect()
        if (from.field === undefined) to = { group, after: y > rect.top + rect.height / 2 }
        else if (cell) {
          const across = rect.width < section.clientWidth * 0.8
          to = {
            group,
            field: Number(cell.dataset.spot),
            across,
            after: across ? x > rect.left + rect.width / 2 : y > rect.top + rect.height / 2,
          }
        } else {
          if (hit?.classList.contains('layout-grid')) to = gapAt(hit, group, x, y)
          if (!to && group !== from.group) to = { group, after: true }
        }
      }
      show({ from, to })
    }
    function tick() {
      const bounds =
        scroll === document.scrollingElement
          ? { top: 0, bottom: innerHeight }
          : scroll.getBoundingClientRect()
      const delta = Math.min(0, position.y - bounds.top - 44) + Math.max(0, position.y - bounds.bottom + 44)
      if (delta) {
        const before = scroll.scrollTop
        scroll.scrollTop += Math.max(-14, Math.min(14, delta / 3))
        if (scroll.scrollTop !== before) locate()
      }
      frame = requestAnimationFrame(tick)
    }
    function cancel() {
      cancelDrag.current = undefined
      stop.abort()
      release()
      cancelAnimationFrame(frame)
      show(undefined)
      if (handle.hasPointerCapture(pointerId)) handle.releasePointerCapture(pointerId)
    }
    cancelDrag.current = cancel
    const startWidth = innerWidth
    window.addEventListener(
      'resize',
      () => {
        if (innerWidth !== startWidth) cancel()
      },
      options,
    )
    document.addEventListener('visibilitychange', cancel, options)
    window.addEventListener(
      'pointercancel',
      (e) => {
        if (e.pointerId === pointerId) cancel()
      },
      options,
    )
    window.addEventListener(
      'pointermove',
      (e) => {
        if (e.pointerId !== pointerId) return
        position = { x: e.clientX, y: e.clientY }
        if (!frame) frame = requestAnimationFrame(tick)
        locate()
      },
      options,
    )
    window.addEventListener(
      'pointerup',
      (e) => {
        if (e.pointerId !== pointerId) return
        if (frame) {
          position = { x: e.clientX, y: e.clientY }
          locate()
        }
        cancel()
        if (to) move(from, to)
      },
      options,
    )
    handle.addEventListener('lostpointercapture', cancel, options)
    window.addEventListener('blur', cancel, options)
    window.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'Escape') {
          e.preventDefault()
          e.stopPropagation()
          cancel()
        }
      },
      { ...options, capture: true },
    )
  }

  function grip(slot: Slot, name: string) {
    const { group, field } = slot
    return (
      <Button
        variant="ghost"
        size="icon"
        data-aux-grip
        data-grip={group + '-' + (field ?? 'group')}
        aria-label={'Move ' + name}
        title="Drag or use the arrow keys"
        onPointerDown={(event) => begin(event, slot)}
        onKeyDown={(e) => {
          if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) return
          e.preventDefault()
          const after = e.key === 'ArrowDown' || e.key === 'ArrowRight'
          const at = (field ?? group) + (after ? 1 : -1)
          if (at < 0 || at >= (field === undefined ? groups.length : (groups[group]?.fields.length ?? 0))) return
          move(slot, field === undefined ? { group: at, after } : { group, field: at, after })
        }}
      >
        <GripVertical />
      </Button>
    )
  }

  function marker(slot: Slot) {
    if (same(moving?.from, slot)) return 'lift'
    if (same(moving?.to, slot)) return moving?.to?.after ? 'after' : 'before'
    return undefined
  }
  return (
    <div ref={root} className="inline-layout" data-arranging={arranging || undefined}>
      {groups.map(({ label: title, fields }, group) => {
        if (!arranging && !fields.some(visible)) return null
        const hidden = !!title && closed.includes(title)
        return (
          <section
            key={title ?? group}
            data-layout-group={group}
            data-group={title}
            data-mark={marker({ group })}
          >
            {title && (
              <div className="layout-heading">
                {arranging && grip({ group }, title)}
                <button
                  type="button"
                  aria-expanded={!hidden}
                  aria-controls={prefix + group}
                  onClick={() => close(hidden ? closed.filter((key) => key !== title) : [...closed, title])}
                >
                  {title}
                  <ChangeDot changed={fields.some((item) => changed(item.field))} />
                  <ChevronDown size={16} />
                </button>
              </div>
            )}
            <div className="layout-grid" id={prefix + group} hidden={hidden}>
              {fields.map((item, field) => {
                const key = item.field
                if (!arranging && !visible(item)) return null
                const slot = { group, field }
                const fixed = fullWidth?.(key)
                return (
                  <div
                    key={key}
                    data-field={key}
                    data-spot={field}
                    data-width={fixed ? 'full' : item.width}
                    data-mark={marker(slot)}
                    data-across={moving?.to?.across || undefined}
                    data-when={item.when}
                    data-inactive={!visible(item) || undefined}
                  >
                    {arranging && (
                      <div className="layout-tools" key="tools">
                        {grip(slot, label(key))}
                        {(!fixed || groups.length > 1) && (
                          <Popover.Root>
                            <Popover.Trigger
                              className="button ghost layout-size"
                              aria-label={'Layout for ' + label(key)}
                              title={sizes[item.width]}
                            >
                              <Icon width={item.width} />
                            </Popover.Trigger>
                            <Popover.Portal>
                              <Popover.Positioner sideOffset={4} align="end" className="layout-float">
                                <Popover.Popup
                                  className="layout-options"
                                  aria-label={label(key) + ' layout'}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Escape') e.stopPropagation()
                                  }}
                                >
                                  {!fixed && (
                                    <div>
                                      {widths.map((width) => (
                                        <Popover.Close
                                          key={width}
                                          className="button ghost"
                                          aria-pressed={width === item.width}
                                          onClick={() =>
                                            setGroups(
                                              groups.map((g) => ({
                                                ...g,
                                                fields: g.fields.map((f) =>
                                                  f === item ? { ...f, width } : f,
                                                ),
                                              })),
                                            )
                                          }
                                        >
                                          <Icon width={width} />
                                          {sizes[width]}
                                        </Popover.Close>
                                      ))}
                                    </div>
                                  )}
                                  {groups.length > 1 &&
                                    groups.map(({ label: target }, i) => (
                                      <Popover.Close
                                        key={target ?? i}
                                        className="button ghost"
                                        disabled={i === group}
                                        onClick={() => move(slot, { group: i })}
                                      >
                                        {i === group ? <Check size={14} /> : null}
                                        {target}
                                      </Popover.Close>
                                    ))}
                                </Popover.Popup>
                              </Popover.Positioner>
                            </Popover.Portal>
                          </Popover.Root>
                        )}
                      </div>
                    )}
                    <div key="control" inert={arranging || undefined}>
                      {control(key)}
                    </div>
                    {arranging && item.when && <small>When {label(item.when)}</small>}
                  </div>
                )
              })}
              {!fields.length && <small>Drop a field here</small>}
            </div>
          </section>
        )
      })}
      <span role="status" className="sr-only">
        {notice}
      </span>
    </div>
  )
}
