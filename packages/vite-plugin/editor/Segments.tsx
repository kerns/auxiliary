import type { KeyboardEvent, ReactNode } from 'react'
import { Button } from './Button'

export function Segments<T extends string>({
  label,
  options,
  optionLabel,
  compact,
  disabled,
  icons,
  roving,
  value,
  onChange,
}: {
  label: string
  options: readonly T[]
  optionLabel?(key: T): string
  compact?: boolean
  disabled?: T | undefined
  roving?: boolean
  icons?: Record<T, ReactNode>
  value: T
  onChange: (choice: T) => void
}) {
  const index = options.indexOf(value)
  const width = 100 / options.length
  function move(event: KeyboardEvent<HTMLDivElement>) {
    const enabled = options.filter(choice => choice !== disabled)
    const current = enabled.indexOf(value)
    const last = enabled.length - 1
    let next: number
    switch (event.key) {
      case 'Home':
        next = 0
        break
      case 'End':
        next = last
        break
      case 'ArrowLeft':
        next = current === 0 ? last : current - 1
        break
      case 'ArrowRight':
        next = current === last ? 0 : current + 1
        break
      default:
        return
    }
    event.preventDefault()
    event.currentTarget.querySelectorAll<HTMLButtonElement>('button:enabled')[next]?.focus({ preventScroll: true })
    const choice = enabled[next]
    if (choice !== value && choice !== undefined) onChange(choice)
  }
  return (
    <div
      className="segments"
      data-compact={compact || !!icons || undefined}
      role="group"
      aria-label={label}
      onKeyDown={roving ? move : undefined}
    >
      {index >= 0 && (
        <span aria-hidden="true" style={{ width: width + '%', insetInlineStart: index * width + '%' }} />
      )}
      {options.map((choice) => (
        <Button
          key={choice}
          variant="ghost"
          aria-label={icons ? label + ' ' + choice : undefined}
          disabled={choice === disabled}
          aria-pressed={choice === value}
          className={roving ? 'touch-target' : undefined}
          tabIndex={roving && choice !== value ? -1 : undefined}
          onClick={() => onChange(choice)}
        >
          {icons?.[choice] ?? optionLabel?.(choice) ?? choice}
        </Button>
      ))}
    </div>
  )
}
