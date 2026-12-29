import { element } from './element'
import { useEffect, useMemo, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Check, RotateCcw, SlidersHorizontal } from 'lucide-react'
import Editor from '../editor/Editor'
import { useSession } from '../editor/session'
import { Button } from '../editor/Button'
import '../editor/style.css'
import { InlineLayout } from './studies/InlineLayout'
import type { Group } from './studies/layout'
import './trial.css'

function LayoutTrial() {
  const session = useSession()
  const [active, arrange] = useState(false)
  const [plan, setPlan] = useState<Group<string>[]>()
  const fields = session.disk?.fields ?? []
  const initial = useMemo<Group<string>[]>(
    () => [
      {
        fields: fields.map(({ key }) => ({
          field: key,
          width: key === 'featured' || key === 'cover' ? 'half' : 'full',
        })),
      },
    ],
    [fields],
  )
  const groups = plan ?? initial
  const unavailable =
    !session.ready || !!session.draft || !!session.error || !!session.storageError || session.saving
  const arranging = active && !unavailable
  useEffect(() => {
    if (unavailable) arrange(false)
  }, [unavailable])
  const reason = session.draft ? 'Finish content edits before arranging fields' : undefined
  return (
    <Editor
      session={session}
      layout={(controls) => (
        <>
          <div className="trial-actions button-group">
            <small>{arranging ? 'Layout lasts until reload' : 'Save writes to sample.md'}</small>
            {reason && <small className="trial-reason">{reason}</small>}
            {arranging && (
              <Button
                variant="ghost"
                size="icon"
                title="Reset layout"
                aria-label="Reset layout"
                disabled={!plan}
                onClick={() => setPlan(undefined)}
              >
                <RotateCcw />
              </Button>
            )}
            <Button
              variant="outline"
              aria-pressed={arranging}
              title={reason}
              aria-description={reason}
              focusableWhenDisabled
              disabled={unavailable}
              onClick={() => arrange(!arranging)}
            >
              {arranging ? (
                <Check data-icon="inline-start" />
              ) : (
                <SlidersHorizontal data-icon="inline-start" />
              )}
              {arranging ? 'Done' : 'Arrange'}
            </Button>
          </div>
          <InlineLayout
            groups={groups}
            setGroups={(next) => {
              if (arranging) setPlan(next)
            }}
            arranging={arranging}
            fullWidth={(key) => key === 'body'}
            label={(key) =>
              fields.find((item) => item.key === key)?.label ??
              (key === 'body' ? 'Markdown' : key === 'title' ? 'Title' : key)
            }
            control={(key) => controls.get(key)}
            changed={(key) => Object.hasOwn(session.draft?.value ?? {}, key)}
          />
        </>
      )}
    />
  )
}

createRoot(element('root')).render(<LayoutTrial />)
