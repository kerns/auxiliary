import * as React from 'react'
import * as jsxRuntime from 'react/jsx-runtime'
import type { PanelProps, SliderProps } from '../src/panel'
import { parseJson } from '../src/json'
import { Button } from './Button'
import { ChangeDot } from './ChangeDot'
import { Section } from './FieldLayout'
import { Input } from './Input'
import { NativePicker } from './NativePicker'
import { Choice, Toggle } from './Options'
import { ScrollingSegments } from './ScrollingSegments'
import { Sortable } from './Sortable'

function Slider({ label, value, min, max, step, unit, original, onChange }: SliderProps) {
  const [typing, set] = React.useState<string>()
  const changed = original !== undefined && original !== value
  const id = React.useId()
  return <div className="group">
    <div className="slider-title">
      <label htmlFor={id}>{label}<ChangeDot changed={changed} /></label>
      {changed && <Button variant="ghost" aria-label={'Reset ' + label} onClick={() => onChange(original)}>Reset</Button>}
    </div>
    <div className="slider-pair">
      <input id={id} type="range" min={min} max={max} step={step} value={value}
        aria-valuetext={String(value) + (unit || '')} onChange={event => onChange(event.target.valueAsNumber)} />
      <span>
        <Input aria-label={label + ' value'} type="number" step={step} min={min} max={max}
          value={typing ?? value} onFocus={event => event.currentTarget.select()}
          onChange={event => {
            const field = event.currentTarget
            set(field.value)
            if (field.value && field.validity.valid) onChange(field.valueAsNumber)
          }}
          onKeyDown={event => {
            if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur() }
          }}
          onBlur={() => set(undefined)} />
        <small>{unit}</small>
      </span>
    </div>
  </div>
}

const ui: PanelProps['ui'] = {
  Button, Sortable, Toggle, Slider, Choice,
  Segments: props => <ScrollingSegments {...props} compact={props.options.length > 4} />,
  Section: props => <Section {...props} lazy />,
  Text: ({ label, value, changed, onChange }) => <label className="group">
    <span>{label}<ChangeDot changed={!!changed} /></span>
    <Input value={value} onValueChange={onChange} />
  </label>,
  Color: ({ label, value, changed, onChange }) => <div className="group">
    <span>{label}<ChangeDot changed={!!changed} /></span>
    <NativePicker kind="color" label={label} value={value} required={false} readOnly={false} onValueChange={onChange} />
  </div>,
}

// A draft can outlive a schema change. Try again once the value changes.
class Boundary extends React.Component<{ value: string; children: React.ReactNode }> {
  override state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  override componentDidUpdate(previous: { value: string }) {
    if (this.state.failed && previous.value !== this.props.value) this.setState({ failed: false })
  }
  override render() {
    return this.state.failed ? <p role="alert">Cannot display this panel. Check the site module and reload.</p> : this.props.children
  }
}

type Factory = (react: typeof React, runtime: typeof jsxRuntime) => React.ComponentType<PanelProps>
export default function SitePanel({ name, value, saved, disabled, edit }: {
  name: string; value: string; saved: string; disabled: boolean; edit(value: string): void
}) {
  const Panel = React.useMemo(() => React.lazy(async () => {
    const url = '/__auxiliary/panels/' + encodeURIComponent(name) + '.js'
    const module: { default: Factory } = await import(/* @vite-ignore */ url)
    return { default: module.default(React, jsxRuntime) }
  }), [name])
  return <Boundary value={value}><React.Suspense fallback={<p>Loading panel…</p>}>
    <fieldset className="site-panel" disabled={disabled}>
      <Panel ui={ui} value={parseJson(value)} saved={parseJson(saved)} disabled={disabled}
        onChange={next => { if (!disabled) edit(JSON.stringify(next)) }} />
    </fieldset>
  </React.Suspense></Boundary>
}
