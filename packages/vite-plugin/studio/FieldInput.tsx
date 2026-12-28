import { useRef } from 'react'
import { CalendarDays, X } from 'lucide-react'
import { Input } from '../editor/Input'
import { useFieldError } from '../editor/StatusNote'
import { Button } from '../editor/Button'
import './field-input.css'

// The native date control remains the click target and owns local date entry.
export function FieldInput({
  label,
  type = 'text',
  value,
  onChange,
  readOnly,
  error,
}: {
  label: string
  type?: string
  value: string
  onChange?: ((value: string) => void) | undefined
  readOnly?: boolean
  error?: string | undefined
}) {
  const ref = useRef<HTMLInputElement>(null)
  const validation = useFieldError(error ?? false)
  return (
    <>
      <div className="field-input">
        <Input
          {...validation.input}
          ref={ref}
          type={type}
          readOnly={readOnly}
          value={value}
          onValueChange={onChange}
        />
        {type === 'date' ? (
          <CalendarDays size={16} aria-hidden="true" />
        ) : (
          value &&
          onChange &&
          !readOnly && (
            <Button
              variant="ghost"
              size="icon"
              aria-label={'Clear ' + label}
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => {
                onChange('')
                ref.current?.focus()
              }}
            >
              <X />
            </Button>
          )
        )}
      </div>
      {error !== undefined && validation.note}
    </>
  )
}
