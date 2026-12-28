import { useState } from 'react'
import { Popover } from '@base-ui/react/popover'
import { ArrowLeftRight, Ban, Copy, RotateCw } from 'lucide-react'
import { Button } from '../../editor/Button'
import { ChangeDot } from '../../editor/ChangeDot'
import { CopyButton } from '../../editor/ContextButton'
import { Input } from '../../editor/Input'
import { Segments } from '../../editor/Segments'
import { css, defaults, pickerColor, read, swatch, type Fill, type Mode } from './paintValue'
import './paint-field.css'

type Props = {
  label: string
  value: string
  onChange: (value: string) => void
  changed?: boolean
  modes?: readonly Mode[]
  clearable?: boolean
  inherited?: string | undefined
}

const native = Object.assign(document.createElement('input'), { type: 'color' }).type === 'color'
function inputColor(text: string) {
  const color = text.trim()
  const value = /^[\da-f]{3}([\da-f]{3})?$/i.test(color) ? '#' + color : color
  return pickerColor(value) ? value : null
}

const all: Mode[] = ['Solid', 'Linear', 'Radial']
export function PaintField({ label, value, onChange, changed, modes = all, clearable, inherited }: Props) {
  const [last, remember] = useState<{ value: string; fill: Fill }>()
  const [endpoint, select] = useState<'start' | 'end'>('start')
  const [draft, type] = useState<string>()
  const parsed = read(value)
  const fill =
    last?.value === value
      ? last.fill
      : !value
        ? { ...defaults, start: inherited ?? defaults.start, mode: modes[0] ?? defaults.mode }
        : (parsed ?? defaults)
  const supported = parsed && (!value || modes.includes(fill.mode))
  const gradient = fill.mode !== 'Solid'
  const slot = gradient ? endpoint : 'start'
  const color = fill[slot]
  const text = draft ?? (value ? color : '')
  // Let Base UI place the largest allowed mode even when its extra rows are absent.
  const reserve =
    Number(!gradient && modes.some((mode) => mode !== 'Solid')) +
    Number(fill.mode !== 'Linear' && modes.includes('Linear'))
  function update(patch: Partial<Fill>) {
    const next = { ...fill, ...patch }
    if (next.mode !== 'Solid') {
      const start = pickerColor(next.start)
      const end = pickerColor(next.end)
      if (!start || !end) return
      next.start = start
      next.end = end
    }
    const result = css(next)
    remember({ value: result, fill: next })
    type(undefined)
    onChange(result)
  }
  function finish() {
    const value = draft && inputColor(draft)
    if (value) update({ [slot]: value })
  }
  return (
    <div className="fill-row">
      <span className="field-name">
        {label}
        <ChangeDot changed={changed} />
      </span>
      <Popover.Root
        onOpenChange={(open, { reason }) => {
          if (!open) {
            if (reason !== 'close-press') finish()
            type(undefined)
          }
        }}
      >
        <Popover.Trigger
          className="fill-trigger"
          aria-label={label + ' color'}
          title={value || (inherited ? 'Use text color' : 'Unset')}
        >
          <span className="fill-chip" data-gradient={gradient || undefined} style={swatch(value)}>
            {!value && <Ban size={16} />}
          </span>
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Positioner
            align="end"
            sideOffset={6}
            collisionAvoidance={{ side: 'flip', align: 'shift', fallbackAxisSide: 'none' }}
            className="fill-layer"
            data-reserve={supported ? reserve : 0}
          >
            <Popover.Popup
              className="fill-popup"
              data-single={modes.length === 1 || undefined}
              initialFocus={false}
              aria-label={label + ' color'}
              onKeyDown={(event) => {
                if (event.key === 'Escape') event.stopPropagation()
              }}
            >
              {!supported ? (
                <>
                  <code>{value}</code>
                  <small>Edit this value in the source</small>
                </>
              ) : (
                <>
                  {modes.length > 1 && (
                    <Segments
                      compact
                      label="Fill type"
                      options={modes}
                      value={fill.mode}
                      onChange={(mode) => {
                        select('start')
                        if (mode !== fill.mode || !value) update({ mode })
                      }}
                    />
                  )}
                  <div className="fill-body">
                    {gradient && (
                      <div className="fill-stops">
                        {(['start', 'end'] as const).map((stop) => (
                          <button
                            type="button"
                            className="fill-end"
                            key={stop}
                            aria-pressed={slot === stop}
                            aria-label={stop === 'start' ? 'First color' : 'Second color'}
                            style={{ backgroundColor: fill[stop] }}
                            onClick={() => {
                              type(undefined)
                              select(stop)
                            }}
                          />
                        ))}
                        <input
                          type="range"
                          min="5"
                          max="95"
                          aria-label="Midpoint"
                          aria-valuetext={fill.midpoint + '%'}
                          title={'Midpoint ' + fill.midpoint + '%'}
                          value={fill.midpoint}
                          style={{ background: css({ ...fill, mode: 'Linear', angle: 90 }) }}
                          onDoubleClick={() => update({ midpoint: 50 })}
                          onChange={(e) => update({ midpoint: e.target.valueAsNumber })}
                        />
                      </div>
                    )}
                    <div className="fill-controls">
                      <span className="fill-native" style={{ backgroundColor: color }}>
                        {native && (
                          <input
                            type="color"
                            aria-label="Color picker"
                            value={pickerColor(color) ?? defaults[slot]}
                            onChange={(e) => update({ [slot]: e.target.value })}
                          />
                        )}
                      </span>
                      <Input
                        aria-label="CSS color"
                        title="Hex, RGB, HSL or OKLCH"
                        autoCapitalize="none"
                        spellCheck={false}
                        autoComplete="off"
                        placeholder={inherited ? 'Inherited' : 'CSS color'}
                        data-variant="plain"
                        value={text}
                        onFocus={({ currentTarget: input }) => {
                          // WebKit places the touch caret after focus and click.
                          requestAnimationFrame(() => {
                            if (input.matches(':focus') && input.value === text) input.select()
                          })
                        }}
                        onValueChange={(text) => {
                          const next = inputColor(text)
                          if (next && (next.endsWith(')') || next.length === 7)) update({ [slot]: next })
                          else type(text)
                        }}
                        aria-invalid={draft !== undefined && !inputColor(draft)}
                        onBlur={finish}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                            e.preventDefault()
                            finish()
                          }
                        }}
                      />
                      {text && (
                        <CopyButton
                          key={slot}
                          icon={Copy}
                          label="Copy color"
                          text={text}
                          success="Color copied"
                          failure="Couldn’t copy color"
                        />
                      )}
                      {gradient && (
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label="Swap colors"
                          onClick={() => update({ start: fill.end, end: fill.start })}
                        >
                          <ArrowLeftRight />
                        </Button>
                      )}
                      {clearable && (
                        <Popover.Close
                          className="button icon ghost fill-clear"
                          aria-label="Clear color"
                          title="Clear color"
                          disabled={!value}
                          onClick={() => {
                            type(undefined)
                            remember(undefined)
                            select('start')
                            onChange('')
                          }}
                        >
                          <Ban />
                        </Popover.Close>
                      )}
                    </div>
                    {fill.mode === 'Linear' && (
                      <div className="fill-controls">
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label="Rotate 45 degrees"
                          onClick={() => update({ angle: (fill.angle + 45) % 360 })}
                        >
                          <RotateCw />
                        </Button>
                        <input
                          aria-label="Angle"
                          type="range"
                          min="0"
                          max="360"
                          value={fill.angle}
                          onChange={(e) => update({ angle: e.target.valueAsNumber })}
                        />
                        <output>{fill.angle}°</output>
                      </div>
                    )}
                  </div>
                </>
              )}
            </Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      </Popover.Root>
    </div>
  )
}
