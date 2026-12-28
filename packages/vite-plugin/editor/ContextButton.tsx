import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { Check, CircleAlert, Sparkles, type LucideIcon } from 'lucide-react'
import { agentContext, type AgentContext } from './agentContext'
import { Button } from './Button'

export const CopyScope = createContext<AgentContext | undefined>(undefined)

export function FieldScope({ context, children }: { context: AgentContext; children: ReactNode }) {
  const parent = useContext(CopyScope)
  return <CopyScope.Provider value={parent && { ...parent, ...context }}>{children}</CopyScope.Provider>
}

export function ScopedContext({ subject, context }: { subject: string; context?: AgentContext }) {
  const parent = useContext(CopyScope)
  return parent && <ContextButton subject={subject} context={{ ...parent, ...context }} />
}

// Call the clipboard in the click itself. Safari needs the original user gesture.
function useCopy(success: string, failure: string) {
  const [message, setMessage] = useState('')
  useEffect(() => {
    if (!message) return
    const timeout = setTimeout(() => setMessage(''), 1800)
    return () => clearTimeout(timeout)
  }, [message])
  async function copy(element: HTMLElement, text: string) {
    try {
      const owner = element.ownerDocument.defaultView
      if (!owner?.navigator.clipboard) throw Error()
      await owner.navigator.clipboard.writeText(text)
      setMessage(success)
    } catch {
      setMessage(failure)
    }
  }
  return { copy, message, feedback: !message ? undefined : message === success ? Check : CircleAlert }
}

export function useContextCopy() {
  const { copy, ...status } = useCopy('Context copied', 'Couldn’t copy context')
  return {
    ...status,
    copy: (element: HTMLElement, context: AgentContext) => copy(element, agentContext(context)),
  }
}

export function ContextButton({
  context,
  subject,
  showLabel,
}: {
  context: AgentContext
  subject?: string | undefined
  showLabel?: boolean
}) {
  const { copy, message, feedback } = useContextCopy()
  return (
    <CopyControl
      copy={(element) => copy(element, context)}
      message={message}
      icon={feedback ?? Sparkles}
      className="context-token"
      caption={showLabel ? 'Copy context' : undefined}
      label={subject ? 'Copy context for ' + subject : 'Copy context for an agent'}
    />
  )
}

type Options = {
  icon: LucideIcon
  label: string
  className?: string
  caption?: string | undefined
}

export function CopyButton({
  text,
  success,
  failure,
  ...props
}: Options & { text: string; success: string; failure: string }) {
  const { copy, message, feedback } = useCopy(success, failure)
  return (
    <CopyControl
      {...props}
      copy={(element) => copy(element, text)}
      message={message}
      icon={feedback ?? props.icon}
    />
  )
}

function CopyControl({
  copy,
  message,
  icon: Icon,
  label,
  className,
  caption,
}: Options & { copy: (element: HTMLElement) => void; message: string }) {
  return (
    <>
      <Button
        className={className}
        variant="ghost"
        size={caption ? 'default' : 'icon'}
        aria-label={message || label}
        title={message || label}
        onPointerDown={(event) => event.stopPropagation()}
        onClick={(event) => {
          event.stopPropagation()
          copy(event.currentTarget)
        }}
      >
        <Icon aria-hidden="true" data-icon={caption ? 'inline-start' : undefined} />
        {caption && (message || caption)}
      </Button>
      <span className="sr-only" role="status">
        {message}
      </span>
    </>
  )
}
