import { Select } from '@base-ui/react/select'
import { Check, ChevronDown } from 'lucide-react'
import { useRef, type ReactNode } from 'react'
import './icon-select.css'

export function IconSelect<T extends string>({
  label,
  items,
  value,
  onChange,
}: {
  label: string
  items: { value: T; label: string; icon: ReactNode; hideTriggerIcon?: boolean }[]
  value: T
  onChange: (value: T) => void
}) {
  // A picker in a native modal must stay in that dialog's top layer.
  const container = useRef<HTMLElement | null>(null)
  const current = items.find((item) => item.value === value)
  return (
    <Select.Root<T>
      items={items}
      value={value}
      onValueChange={(next) => {
        if (next !== null) onChange(next)
      }}
    >
      <Select.Trigger
        ref={(node) => {
          if (node) container.current = node.closest('dialog') ?? node.ownerDocument.body
        }}
        data-slot="input"
        className="icon-select"
        aria-label={label}
      >
        {!current?.hideTriggerIcon && current?.icon}
        <Select.Value />
        <ChevronDown aria-hidden="true" size={16} />
      </Select.Trigger>
      <Select.Portal container={container}>
        <Select.Positioner
          className="icon-select-position"
          positionMethod="fixed"
          align="end"
          sideOffset={5}
          alignItemWithTrigger={false}
        >
          <Select.Popup className="icon-select-popup">
            <Select.List>
              {items.map((item) => (
                <Select.Item key={item.value} value={item.value} className="icon-select-item">
                  {item.icon}
                  <Select.ItemText>{item.label}</Select.ItemText>
                  <Select.ItemIndicator>
                    <Check size={16} aria-hidden="true" />
                  </Select.ItemIndicator>
                </Select.Item>
              ))}
            </Select.List>
          </Select.Popup>
        </Select.Positioner>
      </Select.Portal>
    </Select.Root>
  )
}
