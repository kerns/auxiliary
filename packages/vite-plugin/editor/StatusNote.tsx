import { useId, type ReactNode } from 'react'

// Keep a field's live region mounted while typing. A failed operation
// gets an immediate alert instead. Actions stay outside the announcement.
export function StatusNote({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <div
      id={id}
      role={id ? undefined : 'alert'}
      aria-live={id ? 'polite' : undefined}
      aria-atomic="true"
      className={children ? 'status-note' : 'sr-only'}
    >
      {children && <span className="sr-only">Error: </span>}
      {children}
    </div>
  )
}

export function useFieldError(message: string | false) {
  const id = useId()
  return {
    input: message ? { 'aria-invalid': true, 'aria-describedby': id } : {},
    note: <StatusNote id={id}>{message}</StatusNote>,
  }
}
