import { Popover } from '@base-ui/react/popover'
import { SlidersHorizontal } from 'lucide-react'
import type { ReactNode } from 'react'

export function BlockOptions({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Popover.Root>
      <Popover.Trigger className="button ghost icon" aria-label={label} title={label}>
        <SlidersHorizontal />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner align="end" sideOffset={4} className="block-layer">
          <Popover.Popup
            className="block-options"
            aria-label={label}
            onKeyDown={(e) => {
              if (e.key === 'Escape') e.stopPropagation()
            }}
          >
            {children}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}
