import { useId, type ComponentProps } from 'react'
import { ChangeDot } from './ChangeDot'
import { Switch as BaseSwitch } from '@base-ui/react/switch'
import { ChevronDown } from 'lucide-react'

export function Select(props: ComponentProps<'select'>) {
  return (
    <span className="select">
      <select data-slot="input" {...props} />
      <ChevronDown size={16} aria-hidden="true" />
    </span>
  )
}

export function Choice({
  label,
  changed,
  value,
  options,
  optionLabel,
  emptyLabel = 'None',
  clearable,
  disabled,
  onChange,
}: {
  disabled?: boolean
  /** The field may be empty. Offer that as a choice. */
  clearable?: boolean
  label: string
  changed?: boolean
  value: string
  options: readonly string[]
  optionLabel?: (key: string) => string
  emptyLabel?: string | undefined
  onChange: (value: string) => void
}) {
  const description = useId()
  return (
    <label className="group">
      <span>
        {label}
        <ChangeDot changed={changed} />
      </span>
      {changed && (
        <span id={description} hidden>
          Unsaved change
        </span>
      )}
      <Select
        aria-describedby={changed ? description : undefined}
        disabled={disabled}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        {clearable && <option value="">{emptyLabel}</option>}
        {!options.includes(value) && !(clearable && !value) && (
          <option value={value} disabled>
            {value || '(empty)'} · unavailable
          </option>
        )}
        {options.map((x) => (
          <option key={x} value={x}>
            {optionLabel ? optionLabel(x) : x}
          </option>
        ))}
      </Select>
    </label>
  )
}

type SwitchProps = Omit<ComponentProps<typeof BaseSwitch.Root>, 'children' | 'className'> & {
  size?: 'default' | 'xs'
}

export function Switch({ size = 'default', ...props }: SwitchProps) {
  return (
    <BaseSwitch.Root {...props} className="track" data-size={size}>
      <BaseSwitch.Thumb />
    </BaseSwitch.Root>
  )
}

export function Toggle({
  label,
  changed,
  value,
  disabled,
  onChange,
}: {
  disabled?: boolean
  label: string
  changed?: boolean
  value: boolean
  onChange: (b: boolean) => void
}) {
  const description = useId()
  return (
    <label className="toggle">
      <span>
        {label}
        <ChangeDot changed={changed} />
      </span>
      {changed && (
        <span id={description} hidden>
          Unsaved change
        </span>
      )}
      <Switch
        aria-describedby={changed ? description : undefined}
        disabled={disabled}
        checked={value}
        onCheckedChange={onChange}
      />
    </label>
  )
}
