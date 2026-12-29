import { useId, useState, type ReactNode } from 'react'
import { Dialog } from './Dialog'
import { Button } from './Button'

type Props = {
  label: string
  question: string
  description?: ReactNode
  variant?: 'outline' | 'ghost'
  confirm: string
  disabled?: boolean
  onConfirm: () => void
}

export function ConfirmAction({ label, question, description, variant = 'ghost', confirm, disabled, onConfirm }: Props) {
  const [open, setOpen] = useState(false)
  const detail = useId()
  return (
    <>
      <Button variant={variant} aria-haspopup="dialog" disabled={disabled} onClick={() => setOpen(true)}>
        {label}
      </Button>
      {open && (
        <Dialog title={question} descriptionId={description ? detail : undefined} alert cancel={() => setOpen(false)}>
          <strong>{question}</strong>
          {description && <p id={detail}>{description}</p>}
          <div className="actions button-group">
            <Button data-dialog-focus variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={disabled}
              onClick={() => {
                setOpen(false)
                onConfirm()
              }}
            >
              {confirm}
            </Button>
          </div>
        </Dialog>
      )}
    </>
  )
}
