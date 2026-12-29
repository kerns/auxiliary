import { useContext, useState } from 'react'
import { Field } from '@base-ui/react/field'
import { Combobox } from '@base-ui/react/combobox'
import { Search, Link2Off, X, Check } from 'lucide-react'
import { Button } from './Button'
import { Dialog } from './Dialog'
import { Input } from './Input'
import { StatusNote, useFieldError } from './StatusNote'
import { linkIdentity, reserved, resolveReference, splitReference, type Destinations } from '../src/inline-links'
import { validLink } from '../src/link-address'
import { LinkContext } from './LinkContext'
import './link-editor.css'

type Props = { destination?: boolean; anchor?: HTMLElement; initial: string; close: () => void } & (
  | { mode?: never; apply: (href: string | null) => void }
  | { mode: 'add' | 'edit'; initialLabel?: string; stale: boolean; apply: (href: string, label: string) => void }
)

const suggestion = 'Use a web address, email, phone number, /path or #anchor'

export function linkLabel(address: string) {
  return address.replace(/^https?:\/\//i, '')
}

// Show the proposed address before it enters the draft. Keep short numbers searchable.
function addressFor(input: string) {
  const value = input.trim()
  // Infer a scheme only for a dotted host, leaving paths and fragments literal.
  if (/^(?:[\p{L}\d](?:[\p{L}\d-]*[\p{L}\d])?\.)+(?:\p{L}{2,63}|xn--[a-z\d-]+)(?::\d+)?(?:[/?#]|$)/iu.test(value))
    return 'https://' + value
  if (/^tel:/i.test(value)) return value.replace(/\s/g, '')
  if (/^\+?[\d(). -]+$/.test(value) && value.replace(/\D/g, '').length >= 7)
    return 'tel:' + value.replace(/ /g, '')
  return /^[^@:/?#\s]+@[^@:/?#\s]+$/.test(value) ? 'mailto:' + value : value
}

export function LinkEditor(props: Props) {
  const destinations = useContext(LinkContext)
  if (props.mode || (destinations && Object.keys(destinations).length))
    return <LinkSearch {...props} destinations={destinations ?? {}} />

  return <InlineAddress {...props} />
}

// Prose without a site directory keeps its compact inline toolbar.
function InlineAddress({ initial, close, apply }: Extract<Props, { mode?: never }>) {
  const destinations = useContext(LinkContext)
  const internal = !!destinations && reserved(initial)
  const [link, setAddress] = useState(internal ? '' : initial)
  const [error, setError] = useState('')
  const address = useFieldError(error)
  function choose(href: string | null) {
    if (href !== initial) apply(href)
    close()
  }
  const href = addressFor(link)
  const changed = href !== '' && href !== initial
  function applyLink() {
    if (destinations && reserved(href)) return setError('No internal destinations available')
    if (!validLink(href)) return setError(suggestion)
    choose(href)
  }
  return (
    <Field.Root
      className="md-link button-group"
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return
        e.stopPropagation()
        if (!e.nativeEvent.isComposing) close()
      }}
    >
      <Input
        {...address.input}
        aria-label="Link destination"
        autoFocus
        placeholder={internal ? 'Unavailable destination' : 'https://'}
        onFocus={event => event.currentTarget.select()}
        value={link}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
          e.preventDefault()
          applyLink()
        }}
        onValueChange={(v) => {
          setAddress(v)
          setError('')
        }}
      />
      {initial && (
        <Button aria-label="Remove link" title="Remove link" variant="ghost" size="icon" onClick={() => choose(null)}>
          <Link2Off />
        </Button>
      )}
      {changed && (
        <Button aria-label="Apply link" size="icon" onClick={applyLink}>
          <Check />
        </Button>
      )}
      <Button aria-label="Cancel link" variant="ghost" size="icon" onClick={close}>
        <X />
      </Button>
      {address.note}
    </Field.Root>
  )
}

function LinkSearch(props: Props & { destinations: Destinations }) {
  const { initial, destinations, close, mode } = props
  const [query, setQuery] = useState(reserved(initial) ? '' : initial)
  const [selection, select] = useState(reserved(initial) ? initial : '')
  const [editingAnchor, setEditingAnchor] = useState(false)
  const [label, setLabel] = useState(mode ? props.initialLabel ?? '' : '')
  const input = addressFor(query)
  const { ref, fragment } = splitReference(selection)
  const target = destinations[ref]
  const canAnchor = target && !target.href.includes('#')
  const showAnchor = editingAnchor || !!fragment
  const literal = validLink(input) && !reserved(input)
  const candidate = literal ? input : selection
  const resolved = resolveReference(selection, destinations)
  const available = !!resolved || (selection !== '' && selection === initial)
  const ready = literal || available
  const invalidAnchor = target && !resolved && !available
  // Only picking a result opts into stable identity. A typed path remains literal on Enter.
  const search = query.trim()
  const hash = search.indexOf('#')
  const term = (hash > 0 ? search.slice(0, hash) : search).toLowerCase()
  const suffix = hash > 0 ? search.slice(hash) : ''
  const items = Object.entries(destinations)
    .filter(([id, item]) => !(mode && selection) && id + suffix !== candidate && !reserved(input) &&
      [item.label, item.href, linkIdentity(id).kind].some(value => value.toLowerCase().includes(term)) &&
      (!suffix || resolveReference(id + suffix, destinations)))
    .map(([id]) => id + suffix)
  if (candidate) {
    if (candidate === 'https://' + search) items.push(candidate)
    else items.unshift(candidate)
  }

  function pick(href: string | null) {
    if (props.mode) {
      if (!href) return
      setEditingAnchor(false)
      select(reserved(href) ? href : '')
      setQuery(reserved(href) ? '' : href)
      return
    }
    if (href !== initial) props.apply(href)
    close()
  }
  function confirm() {
    if (!props.mode || props.stale || !ready) return
    props.apply(candidate, label || (mode === 'add' ? resolved?.label ?? '' : ''))
    close()
  }
  return (
    <Dialog
      title={props.destination ? 'Destination' : mode === 'add' ? 'Add link' : mode === 'edit' ? 'Edit link' : 'Link to'}
      anchor={props.anchor}
      className="finder link-search"
      width={520}
      cancel={close}
      dismissOutside
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return
        event.preventDefault()
        if (!event.nativeEvent.isComposing) close()
      }}
    >
      <Combobox.Root<string>
        inline
        open
        autoHighlight
        items={items}
        filter={null}
        value={null}
        inputValue={query}
        onInputValueChange={(value, details) => {
          // A result click can also ask to clear or fill the query. Only typing replaces the staged link.
          if (details.reason !== 'input-change') return
          setEditingAnchor(false)
          select('')
          setQuery(value)
        }}
        onValueChange={(value) => {
          if (value && items.includes(value)) pick(value)
        }}
      >
        <div className="finder-search">
          <Search size={18} aria-hidden="true" />
          <Combobox.Input
            render={<Input />}
            data-dialog-focus
            aria-label="Link destination"
            placeholder={selection ? 'Search to replace this link' : 'Search or paste a URL'}
            autoCapitalize="none"
            spellCheck={false}
            onFocus={event => event.currentTarget.select()}
            onKeyDown={event => {
              if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
              if (candidate && !event.currentTarget.getAttribute('aria-activedescendant')) {
                event.preventDefault()
                pick(candidate)
              }
            }}
          />
          <div className="button-group">
            {!mode && initial && (
              <Button aria-label="Remove link" title="Remove link" variant="ghost" size="icon" onClick={() => pick(null)}>
                <Link2Off />
              </Button>
            )}
            <Button aria-label="Cancel link" variant="ghost" size="icon" onClick={close}>
              <X />
            </Button>
          </div>
        </div>
        <Combobox.Empty>{input && 'No matches. '}{suggestion}</Combobox.Empty>
        <Combobox.List className="finder-results">
          {(href: string) => {
            const item = resolveReference(href, destinations)
            const url = !reserved(href)
            return (
              <Combobox.Item key={href} value={href} className="finder-item">
                <span className="finder-name">
                  {url ? 'Use this URL' : item?.label ?? 'Unavailable destination'}
                  {(url || item) && <small>{url ? href : item?.href}</small>}
                </span>
                {href === (selection || initial) && <Check size={16} aria-label="Current link" />}
              </Combobox.Item>
            )
          }}
        </Combobox.List>
      </Combobox.Root>
      {mode && (
        <div className="link-details" onKeyDown={event => {
          if (event.key === 'Enter' && !event.nativeEvent.isComposing && event.target instanceof HTMLInputElement) {
            event.preventDefault()
            confirm()
          }
        }}>
          {canAnchor && showAnchor && (
            <label data-slot="field">Anchor
              <Input autoFocus={editingAnchor} value={fragment.slice(1)} autoComplete="off" autoCapitalize="none" spellCheck={false}
                placeholder="Optional" aria-invalid={invalidAnchor || undefined}
                onValueChange={value => {
                  setEditingAnchor(true)
                  const part = value.replace(/^#/, '')
                  select(ref + (part ? '#' + part : ''))
                }} />
            </label>
          )}
          {invalidAnchor && <StatusNote>Use letters, numbers, hyphens or underscores for the anchor</StatusNote>}
          {props.initialLabel !== undefined && (
            <label data-slot="field">Link label
              <Input value={label} autoComplete="off" placeholder={resolved?.label || linkLabel(input) || 'Optional'}
                onValueChange={setLabel} />
            </label>
          )}
          {props.stale && <StatusNote>This field changed. Copy your edits and reopen it.</StatusNote>}
          <div className="link-actions button-group">
            {canAnchor && (
              <Button variant="ghost" aria-expanded={showAnchor} onClick={() => {
                if (showAnchor) select(ref)
                setEditingAnchor(!showAnchor)
              }}>
                {fragment ? 'Remove anchor' : showAnchor ? 'Hide anchor' : 'Add anchor'}
              </Button>
            )}
            <Button onClick={confirm} disabled={!ready || props.stale}>
              {props.destination ? 'Set destination' : mode === 'add' ? 'Add link' : 'Apply link'}
            </Button>
          </div>
        </div>
      )}
    </Dialog>
  )
}
