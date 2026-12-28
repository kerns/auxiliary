import { createContext, useContext, type Ref } from 'react'
import { Pencil } from 'lucide-react'
import { Button } from './Button'
import { ChangeDot } from './ChangeDot'
import type { AgentContext } from './agentContext'
import { ContextButton } from './ContextButton'

export const EditButtons = createContext(true)

type Props = {
  link?: boolean
  ref?: Ref<HTMLButtonElement>
  label?: string
  subject?: string
  context?: AgentContext | undefined
  dirty?: boolean
  onEdit: () => void
}

export function EditAction({ ref, link, label = 'Edit', subject, context, dirty, onEdit }: Props) {
  const visible = useContext(EditButtons)
  if (!link && !visible) return null
  return (
    <span className="edit-action button-pair" data-link={link || undefined}>
      <Button
        ref={ref}
        aria-label={subject ? label + ' ' + subject : undefined}
        aria-description={dirty ? 'Unsaved change' : undefined}
        onPointerDown={(event) => event.stopPropagation()}
        onClick={(event) => {
          event.stopPropagation()
          onEdit()
        }}
      >
        <Pencil data-icon="inline-start" aria-hidden="true" />
        {label}
        <ChangeDot changed={dirty} />
      </Button>
      {context && <ContextButton context={context} subject={subject} />}
    </span>
  )
}
