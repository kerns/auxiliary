import { createContext, useContext, useRef, type ReactNode } from 'react'
import { CalendarDays, X } from 'lucide-react'
import { colorHex } from '../src/theme'
import { Input } from './Input'
import { Button } from './Button'

export const ColorMode = createContext<{ changed: boolean; toggle: ReactNode } | null>(null)

// A native color change always supplies hex. Stay in HSL when the author
// chose that format and use the shortest precision that keeps the picked RGB.
function pickedColor(hex: string, previous: string) {
  if (!/^\s*hsla?\(/i.test(previous)) return hex
  const channel = (i: number) => parseInt(hex.slice(i, i + 2), 16) / 255
  const r = channel(1), g = channel(3), b = channel(5)
  const max = Math.max(r, g, b), min = Math.min(r, g, b)
  const d = max - min
  const l = (max + min) / 2
  const s = d ? d / (1 - Math.abs(2 * l - 1)) : 0
  const h = !d ? 0 : max === r ? (g - b) / d : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  function format(precision: number) {
    const round = (n: number) => Number(n.toFixed(precision))
    return `hsl(${round((h + 6) % 6 * 60)} ${round(s * 100)}% ${round(l * 100)}%)`
  }
  const short = format(0)
  return colorHex(short) === hex ? short : format(1)
}

// The text box owns the value. Never submit the browser's fallback or let
// an incomplete date in the picker block a save.
export function NativePicker({ kind, label, value, required, readOnly, onValueChange }: {
  kind: 'color' | 'date'
  label: string
  value: string
  required: boolean
  readOnly: boolean
  onValueChange: (value: string) => void
}) {
  const text = useRef<HTMLInputElement>(null)
  const ref = useRef<HTMLInputElement>(null)
  const mode = useContext(ColorMode)
  const color = kind === 'color'
  const swatch = color ? colorHex(value) : undefined
  const clear = 'Clear ' + kind + ' for ' + label
  const action = 'Pick ' + kind + ' for ' + label
  function open() {
    const input = ref.current
    if (!input) return
    if (input.showPicker) input.showPicker()
    else input.click()
  }
  const picker = (
    <span className="native-picker">
      <Button variant="ghost" size="icon" aria-label={action} title={action}
        disabled={readOnly} onClick={open}>
        {color ? (
          <span className="field-chip" data-empty={!swatch || undefined} aria-hidden="true" style={{ backgroundColor: swatch }} />
        ) : <CalendarDays aria-hidden="true" />}
      </Button>
      <input ref={ref} type={kind} aria-hidden="true" tabIndex={-1} form="" disabled={readOnly}
        value={color ? swatch ?? '#000000' : /^\d{4}-\d\d-\d\d$/.test(value) ? value : ''}
        onChange={event => {
          const input = event.currentTarget
          if (!input.validity.badInput) onValueChange(color ? pickedColor(input.value, value) : input.value)
        }}
      />
    </span>
  )
  return (
    <div className={color ? 'picker-row color-input' : 'picker-row'}>
      {color && picker}
      <Input ref={text} aria-label={label} value={value} onValueChange={onValueChange} readOnly={readOnly} autoComplete="off"
        placeholder={color ? (required ? 'Hex or HSL' : 'Default') : 'YYYY-MM-DD'} />
      <span className="picker-actions button-group">
        {color ? mode?.toggle : picker}
        {!required && value !== '' && !readOnly && (
          <Button variant="ghost" size="icon" aria-label={clear} title={clear}
            onClick={event => {
              onValueChange('')
              if (event.detail === 0) text.current?.focus()
            }}>
            <X aria-hidden="true" />
          </Button>
        )}
      </span>
    </div>
  )
}
