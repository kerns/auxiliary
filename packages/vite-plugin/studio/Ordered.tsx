import { useRef, useState, type ReactNode } from 'react'
import { ArrowDown, ArrowUp, X } from 'lucide-react'
import { Sortable } from '../editor/Sortable'
import { Button } from '../editor/Button'

export function Ordered<T>({
  items,
  identify,
  name,
  onChange,
  children,
}: {
  items: T[]
  identify: (item: T) => string | number
  name: (item: T) => string
  onChange: (rows: T[]) => void
  children?: (item: T) => ReactNode
}) {
  const list = useRef<HTMLDivElement>(null)
  const rows = new Map(items.map((item) => [identify(item), item]))
  function row(id: string | number) {
    const item = rows.get(id)
    if (item === undefined) throw Error('Missing item ' + id)
    return item
  }
  const ids = Array.from(rows.keys())
  const [notice, announce] = useState('')
  function move(i: number, by: number) {
    const rows = [...items]
    const [item] = rows.splice(i, 1)
    if (item === undefined) return
    if (by) rows.splice(i + by, 0, item)
    onChange(rows)
    announce(by ? name(item) + ' moved to ' + (i + by + 1) + ' of ' + rows.length : name(item) + ' removed')
    // A move may disable the button that had focus. Keep focus in the same row.
    requestAnimationFrame(() => {
      const index = Math.min(i + by, rows.length - 1)
      const row = list.current?.querySelector('.sortable')?.children[index]
      const target =
        row?.querySelector<HTMLButtonElement>('button[data-by="' + by + '"]:enabled') ??
        row?.querySelector<HTMLButtonElement>('button:enabled') ??
        list.current
      target?.focus()
    })
  }
  return (
    <>
      <div className="ordered" ref={list} tabIndex={-1}>
        <Sortable
          items={ids}
          name={(id) => name(row(id))}
          onChange={(next) => onChange(next.map((id) => row(id)))}
        >
          {(id, grip) => {
            const item = row(id)
            const i = ids.indexOf(id)
            return (
              <>
                <div className="row item">
                  <span className="grow">{name(item)}</span>
                  <Button
                    variant="ghost"
                    size="icon"
                    data-by="-1"
                    aria-label={'Move up ' + name(item)}
                    disabled={!i}
                    onClick={() => move(i, -1)}
                  >
                    <ArrowUp />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    data-by="1"
                    aria-label={'Move down ' + name(item)}
                    disabled={i === items.length - 1}
                    onClick={() => move(i, 1)}
                  >
                    <ArrowDown />
                  </Button>
                  {grip}
                  <Button
                    variant="ghost"
                    size="icon"
                    data-by="0"
                    aria-label={'Remove ' + name(item)}
                    onClick={() => move(i, 0)}
                  >
                    <X />
                  </Button>
                </div>
                {children?.(item)}
              </>
            )
          }}
        </Sortable>
      </div>
      <span className="sr-only" role="status">
        {notice}
      </span>
    </>
  )
}
