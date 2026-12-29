import { useContext, useRef, useState } from 'react'
import { Link2, Plus, X } from 'lucide-react'
import { reserved, resolveReference } from '../src/inline-links'
import { Button } from './Button'
import { ChangeDot } from './ChangeDot'
import { LinkEditor, linkLabel } from './LinkEditor'
import { LinkContext } from './LinkContext'

type Link = { href: string; label?: string }
type Control = {
  link?: Link
  many?: boolean
  destination?: boolean
  remove?: () => void
  save: (href: string, label: string) => void
}

// Open a draft inside the dialog. Only its confirmation may create or replace a row.
export function LinkControl({ link, many, remove, save, destination = false }: Control) {
  const destinations = useContext(LinkContext)
  const [editing, edit] = useState<(Link & { anchor: HTMLElement }) | null>(null)
  const target = link && resolveReference(link.href, destinations)
  const address = link && reserved(link.href) ? target?.href ?? 'Unavailable destination' : link?.href
  const name = link?.label || target?.label || (address && linkLabel(address)) || 'Missing destination'
  return (
    <>
      {link ? (
        <div className="picker-row link-row" role="group" aria-label={name}>
          <button type="button" data-slot="input" className="link-edit" title={address}
            aria-label={destination ? 'Edit destination' : 'Edit link'} aria-haspopup="dialog" onClick={event => edit({ ...link, anchor: event.currentTarget })}>
            <span>{name}</span>
            <Link2 size={16} aria-hidden="true" />
          </button>
          {remove && (
            <span className="picker-actions button-group">
              <Button variant="ghost" size="icon" aria-label={destination ? 'Remove destination' : 'Remove link'} title={destination ? 'Remove destination' : 'Remove link'} onClick={remove}>
                <X />
              </Button>
            </span>
          )}
        </div>
      ) : (
        <Button variant="outline" className="list-add" aria-haspopup="dialog" onClick={event => edit({ href: '', anchor: event.currentTarget })}>
          <Plus data-icon="inline-start" /> {destination ? 'Choose destination' : 'Add link'}
        </Button>
      )}
      {editing && (
        <LinkEditor destination={destination} anchor={editing.anchor} mode={link ? 'edit' : 'add'} initial={editing.href}
          {...(many && { initialLabel: editing.label ?? '' })}
          stale={!!link && (editing.href !== link.href || editing.label !== link.label)}
          close={() => edit(null)}
          apply={(href, label) => {
            if (!link || link.href !== href || (link.label ?? '') !== label) save(href, label)
          }}
        />
      )}
    </>
  )
}

export default function LinkField({ name, label, value, changed, required, onChange }: {
  name: string
  label: string
  value: string
  changed: boolean
  required: boolean
  onChange: (href: string) => void
}) {
  const root = useRef<HTMLDivElement>(null)
  function change(href: string) {
    onChange(href)
    requestAnimationFrame(() => root.current?.querySelector('button')?.focus())
  }
  return (
    <div className="group link-field" data-aux-field={name} ref={root}>
      <span className="field-label">
        {label} <ChangeDot changed={changed} />
        {changed && <span className="sr-only">Unsaved change</span>}
      </span>
      <LinkControl key={value ? 'edit' : 'add'} {...(value && { link: { href: value } })}
        {...(!required && { remove: () => change('') })} save={change} />
    </div>
  )
}
