import { Check, LoaderCircle } from 'lucide-react'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { Button } from './Button'

// A quick disk write still gets a visible turn of the spinner. Only the
// feedback waits. New edits and failures interrupt it immediately.
export function SaveButton({
  saving,
  saved,
  disabled,
  idleAction,
  action = 'Save',
}: {
  saving: boolean
  saved: boolean
  idleAction?: ReactNode
  action?: string
  disabled: boolean
}) {
  const started = useRef(0)
  const [phase, setPhase] = useState<'idle' | 'saving' | 'saved'>('idle')
  useEffect(() => {
    if (saving) {
      started.current = performance.now()
      setPhase('saving')
    } else if (saved) {
      const remaining = Math.max(0, 300 - (performance.now() - started.current))
      const confirm = setTimeout(() => setPhase('saved'), remaining)
      const reset = setTimeout(() => setPhase('idle'), remaining + 1400)
      return () => {
        clearTimeout(confirm)
        clearTimeout(reset)
      }
    } else setPhase('idle')
    return undefined
  }, [saving, saved])

  const state = saving ? 'saving' : saved ? phase : 'idle'
  if (state === 'idle' && idleAction) return idleAction
  const label = state === 'saving' ? 'Saving' : state === 'saved' ? 'Saved' : action
  return (
    <>
      <Button
        className="save"
        type="submit"
        disabled={saving || disabled}
        aria-label={label}
        data-state={state}
      >
        {state === 'saved' && <Check aria-hidden="true" data-icon="inline-start" />}
        {state === 'saving' && <LoaderCircle aria-hidden="true" className="spinner" />}
        <span>{state === 'saved' ? 'Saved' : action}</span>
      </Button>
      <span role="status" className="sr-only">
        {state === 'idle' ? '' : label}
      </span>
    </>
  )
}
