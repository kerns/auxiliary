import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Reorder, useDragControls, useReducedMotion } from 'motion/react'
import { GripVertical } from 'lucide-react'
import { useDragGuard } from './useDragGuard'
import { Button } from './Button'
import './sortable.css'

type Key = string | number
type Props<K extends Key> = {
  items: K[]
  name: (key: K) => string
  onChange: (keys: K[]) => void
  children: (key: K, grip: ReactNode) => ReactNode
}

// Motion only handles collapsed rows. Expanded content has no transformed ancestors.
export function Sortable<K extends Key>({ items, name, onChange, children }: Props<K>) {
  const [moving, setMoving] = useState<K | null>(null)
  const [message, announce] = useState('')
  const order = useRef(items)
  function report(key: K, next: K[]) {
    announce(name(key) + ' moved to ' + (next.indexOf(key) + 1) + ' of ' + next.length)
  }
  function step(key: K, by: number) {
    const index = items.indexOf(key)
    const to = index + by
    if (moving !== null || to < 0 || to >= items.length) return
    const next = [...items]
    next.splice(index, 1)
    next.splice(to, 0, key)
    onChange(next)
    report(key, next)
  }
  return (
    <>
      <Reorder.Group axis="y" className="sortable" values={items} onReorder={onChange}>
        {items.map((key) => (
          <Row
            key={key}
            id={key}
            name={name(key)}
            sorting={moving !== null}
            begin={() => {
              order.current = items
              setMoving(key)
            }}
            finish={(cancel) => {
              setMoving(null)
              if (cancel) {
                onChange(order.current)
                announce('Move canceled')
              } else if (items.indexOf(key) !== order.current.indexOf(key)) report(key, items)
            }}
            step={(by) => step(key, by)}
          >
            {(grip) => children(key, grip)}
          </Row>
        ))}
      </Reorder.Group>
      <span className="sr-only" role="status">
        {message}
      </span>
    </>
  )
}

function Row({
  id,
  name,
  sorting,
  begin,
  finish,
  step,
  children,
}: {
  id: Key
  name: string
  sorting: boolean
  begin: () => void
  finish: (cancel: boolean) => void
  step: (by: number) => void
  children: (grip: ReactNode) => ReactNode
}) {
  const controls = useDragControls()
  const protect = useDragGuard()
  const still = useReducedMotion()
  const active = useRef(false)
  const handle = useRef<HTMLButtonElement>(null)
  const [dragging, setDragging] = useState(false)
  function end(cancel = false) {
    if (!active.current) return
    active.current = false
    if (cancel) controls.stop()
    setDragging(false)
    finish(cancel)
  }
  useEffect(() => {
    if (!dragging) return
    function key(event: KeyboardEvent) {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      end(true)
    }
    function cancel() {
      end(true)
    }
    window.addEventListener('keydown', key, true)
    window.addEventListener('pointercancel', cancel, true)
    window.addEventListener('blur', cancel)
    return () => {
      window.removeEventListener('keydown', key, true)
      window.removeEventListener('pointercancel', cancel, true)
      window.removeEventListener('blur', cancel)
    }
  }, [dragging])
  const grip = (
    <Button
      variant="ghost"
      size="icon"
      className="sort-handle"
      data-aux-grip
      ref={handle}
      aria-label={'Reorder ' + name}
      title="Drag or use the up and down arrow keys"
      aria-keyshortcuts="ArrowUp ArrowDown"
      onPointerDown={(event) => {
        if (!event.isPrimary || event.button !== 0 || sorting) return
        event.preventDefault()
        event.currentTarget.focus({ preventScroll: true })
        protect(event)
        controls.start(event)
      }}
      onKeyDown={(event) => {
        if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
        event.preventDefault()
        step(event.key === 'ArrowUp' ? -1 : 1)
        requestAnimationFrame(() => handle.current?.focus())
      }}
    >
      <GripVertical />
    </Button>
  )
  const spring = { type: 'spring', stiffness: 500, damping: 40 } as const
  return (
    <Reorder.Item
      value={id}
      tabIndex={undefined}
      dragListener={false}
      dragControls={controls}
      data-lifted={dragging || undefined}
      onDragStart={() => {
        active.current = true
        setDragging(true)
        begin()
      }}
      onDragEnd={() => end()}
      transition={
        still
          ? { duration: 0, layout: { duration: 0 } }
          : { ...spring, layout: sorting ? spring : { duration: 0 } }
      }
    >
      {children(grip)}
    </Reorder.Item>
  )
}
