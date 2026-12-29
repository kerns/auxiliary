import {
  createContext,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
  type CSSProperties,
  type ReactNode,
} from 'react'
import { flushSync } from 'react-dom'
import { Field } from '@base-ui/react/field'
import { AArrowDown, AArrowUp, Copy, Maximize2 } from 'lucide-react'
import { ChangeDot } from './ChangeDot'
import { Button } from './Button'
import { CopyButton, ScopedContext } from './ContextButton'
import { setView, useEditorLocation } from './location'
import './focus-field.css'

// The shell answers by giving its frame the whole browser viewport.
export const FocusSurface = createContext<(expanded: boolean) => void>(() => {})

const duration = 240
const reduced = matchMedia('(prefers-reduced-motion: reduce)')

// Safari zooms into fields with text smaller than 16px.
const text = { key: 'auxiliary:focus-text', min: 16, max: 28, start: 18, step: 2 }
function storedSize() {
  try {
    const size = Number(localStorage.getItem(text.key))
    return size >= text.min && size <= text.max ? size : text.start
  } catch {
    return text.start
  }
}

// Entering and leaving the top layer moves focus. Put it back and bring the caret into view.
function keepCaret(target: HTMLElement, change: () => void) {
  const selection = getSelection()
  const { anchorNode, anchorOffset = 0, focusNode, focusOffset = 0 } = selection ?? {}
  change()
  if (!target.isContentEditable) {
    // A text field reveals its own caret when it gains focus.
    target.blur()
    target.focus()
    return
  }
  target.focus({ preventScroll: true })
  // Safari drops a rich editor's selection as focus leaves it.
  if (!anchorNode || !focusNode || !target.contains(anchorNode) || !target.contains(focusNode)) return
  selection?.setBaseAndExtent(anchorNode, anchorOffset, focusNode, focusOffset)
  const line = focusNode instanceof Element ? focusNode : focusNode.parentElement
  line?.scrollIntoView({ block: 'nearest' })
}

type Props = {
  label: string
  focusKey?: string | undefined
  // Other controls supply their own layout and keep Save in the parent form.
  panel?: { changed: boolean; attention: boolean }
  // Offer Copy when the control has no copy button of its own.
  copy?: string
  children: ReactNode
  message?: ReactNode
}

// Promote the live control into the top layer. A second copy would lose its caret and undo history.
export function FocusField({ label, panel, copy, children, focusKey, message }: Props) {
  const surface = useContext(FocusSurface)
  const view = useEditorLocation()
  const requested = !!focusKey && view.focus === focusKey
  const [open, setOpen] = useState(false)
  const [size, setSize] = useState(text.start)
  const slot = useRef<HTMLDivElement>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const motion = useRef<Animation[]>([])
  const closing = useRef(false)
  const typing = useRef(false)

  useLayoutEffect(() => {
    if (!open) return
    surface(true)
    return () => {
      // The field can unmount while expanded.
      stopMotion()
      surface(false)
    }
  }, [open, surface])

  // Reload and history restoration use the existing field without replaying a click.
  useLayoutEffect(() => {
    if (!focusKey || requested === open) return
    const node = dialog.current
    const holder = slot.current
    if (!node || !holder) return
    stopMotion()
    closing.current = typing.current = false
    if (requested) {
      holder.style.height = holder.offsetHeight + 'px'
      setSize(storedSize())
    } else {
      node.close()
      holder.style.height = ''
    }
    setOpen(requested)
  }, [requested, focusKey])

  useLayoutEffect(() => {
    const node = dialog.current
    if (requested && open && node && !node.open) node.showModal()
  }, [requested, open])

  // Rich text can switch editors while expanded, so look for the one on screen.
  const editable = () =>
    Array.from(body.current?.querySelectorAll<HTMLElement>('textarea, [contenteditable="true"]') ?? []).find((field) =>
      field.checkVisibility(),
    )

  function stopMotion() {
    for (const animation of motion.current) {
      animation.onfinish = null
      animation.cancel()
    }
    motion.current = []
  }

  // The dialog stays full size. Reveal its empty surface first so the writing
  // never scales or wraps during the move. Reverse an interrupted opening in place.
  function reveal(enter: boolean) {
    const [opening] = motion.current
    if (!enter && opening?.playState === 'running') {
      for (const animation of motion.current) animation.reverse()
      return opening
    }
    stopMotion()
    const node = dialog.current
    const holder = slot.current
    if (!node || !holder) return undefined
    const { top, right, bottom, left } = holder.getBoundingClientRect()
    const inset = [top, innerWidth - right, innerHeight - bottom, left].map((n) => Math.max(0, n) + 'px')
    const options = { duration, direction: enter ? 'normal' : 'reverse', fill: 'both' } as const
    const mask = node.animate(
      [
        {
          clipPath: 'inset(' + inset.join(' ') + ' round 8px)',
          opacity: enter ? 1 : 0,
          offset: 0,
          easing: 'cubic-bezier(.35,0,.2,1)',
        },
        { opacity: 1, offset: 0.25 },
        { clipPath: 'inset(0 round 0px)', offset: 0.72 },
        { clipPath: 'inset(0 round 0px)' },
      ],
      options,
    )
    motion.current = [
      mask,
      ...Array.from(node.children, (child) =>
        child.animate([{ opacity: 0, offset: 0 }, { opacity: 0, offset: 0.72 }, { opacity: 1 }], options),
      ),
    ]
    return mask
  }

  function expand() {
    const holder = slot.current
    if (!holder) return
    const active = document.activeElement
    const input = panel && (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) &&
      body.current?.contains(active) ? active : null
    typing.current = !panel && !!body.current?.contains(active)
    closing.current = false
    setSize(storedSize())
    // Hold the field's place so nothing in the panel moves.
    holder.style.height = holder.offsetHeight + 'px'
    flushSync(() => setOpen(true))
    const show = () => dialog.current?.showModal()
    const target = panel ? input : editable()
    if (target) keepCaret(target, show)
    else show()
    if (focusKey) setView(view.mode, { focus: focusKey })
    const opening = !reduced.matches && reveal(true)
    if (opening) opening.onfinish = stopMotion
  }

  function finish() {
    stopMotion()
    if (focusKey) setView(view.mode)
    const holder = slot.current
    if (!holder) return
    const restore = () => {
      dialog.current?.close()
      flushSync(() => setOpen(false))
      holder.style.height = ''
    }
    const target = typing.current && editable()
    if (target) keepCaret(target, restore)
    else {
      restore()
      trigger.current?.focus({ preventScroll: true })
    }
  }

  function close() {
    if (closing.current) return
    closing.current = true
    const animation = !reduced.matches && reveal(false)
    if (animation) animation.onfinish = finish
    else finish()
  }

  function resize(next: number) {
    setSize(next)
    try {
      localStorage.setItem(text.key, String(next))
    } catch {
      /* Optional preference */
    }
  }

  const title = panel?.changed ? (
    <>{label} <ChangeDot changed /><span className="sr-only">Unsaved change</span></>
  ) : label
  const expandButton = !open && (
    <Button
      ref={trigger}
      className={panel ? 'focus-expand touch-target' : 'focus-expand'}
      variant="ghost"
      size="icon"
      aria-label={'Expand ' + label}
      aria-haspopup="dialog"
      title="Expand"
      // Keep the caret where it is.
      onMouseDown={(event) => event.preventDefault()}
      onClick={expand}
    >
      <Maximize2 />
    </Button>
  )
  return (
    <div className="focus-slot" data-panel={panel && ''} ref={slot}>
      <dialog
        ref={dialog}
        className="focus-field"
        role={open ? undefined : 'presentation'}
        aria-label={open ? label : undefined}
        style={{ '--focus-size': size + 'px' } as CSSProperties}
        onKeyDown={(event) => {
          if (!open) return
          if (panel && !event.nativeEvent.isComposing) {
            // The form's submit button and save feedback are outside the modal.
            if ((event.key === 'Enter' && event.target instanceof HTMLInputElement) ||
              ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's')) {
              event.preventDefault()
              event.stopPropagation()
              return
            }
          }
          if (event.key !== 'Escape') return
          // The field closes before the panel. A nested control stops the key first.
          event.stopPropagation()
          if (event.nativeEvent.isComposing) return
          event.preventDefault()
          close()
        }}
        onCancel={(event) => {
          // Android's back gesture arrives here without a key.
          event.preventDefault()
          close()
        }}
        onClose={() => {
          // The browser can insist on closing even when cancel is prevented.
          if (open && !dialog.current?.open) finish()
        }}
      >
        {panel && !open && (
          <div className="focus-heading">
            <span>{title}</span>
            {expandButton}
          </div>
        )}
        {open && (
          <div className="focus-bar button-group" onMouseDown={(event) => event.preventDefault()}>
            <strong>{title}</strong>
            {!panel && (
              <>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Smaller text"
                  title="Smaller text"
                  focusableWhenDisabled
                  disabled={size <= text.min}
                  onClick={() => resize(size - text.step)}
                >
                  <AArrowDown />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Larger text"
                  title="Larger text"
                  focusableWhenDisabled
                  disabled={size >= text.max}
                  onClick={() => resize(size + text.step)}
                >
                  <AArrowUp />
                </Button>
              </>
            )}
            <ScopedContext subject={label} />
            {copy !== undefined && (
              <CopyButton
                text={copy}
                icon={Copy}
                label="Copy text"
                success="Text copied"
                failure="Couldn’t copy text"
              />
            )}
            <Button onClick={close}>Done</Button>
          </div>
        )}
        <div className="focus-body" ref={body}>
          {children}
          {!panel && expandButton}
        </div>
        {open && panel?.attention && <p role="alert">Choose Done to review a problem with this edit.</p>}
        {message}
      </dialog>
    </div>
  )
}

// Use inside a Base UI Field.Root, which connects the label and description.
export function FocusTextArea({
  label,
  focusKey,
  rows = 4,
  message,
  value,
  ...props
}: Omit<ComponentProps<typeof Field.Control>, 'render' | 'value'> & {
  label: string
  focusKey?: string | undefined
  message?: ReactNode
  rows?: number | undefined
  value: string
}) {
  return (
    <FocusField label={label} focusKey={focusKey} copy={value} message={message}>
      <Field.Control data-slot="input" render={<textarea rows={rows} />} value={value} {...props} />
    </FocusField>
  )
}
