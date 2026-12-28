import { object, parseJson, text } from '../src/json'

// This is the text before Apply. It must never enter a record save implicitly.
export type Buffer = {
  revision: string
  field: string
  key: string
  ref: string
  caption: string | undefined
  alt: string | undefined
  decorative: boolean | undefined
  view: string | undefined
  destination?: string
  selection?: number[]
}
export function readBuffer(id?: string): Buffer | undefined {
  if (!id) return
  try {
    const data = parseJson(sessionStorage.getItem('auxiliary:placement:' + id) ?? 'null')
    if (!object(data)) return
    const { revision, field, key, ref, caption, alt, decorative, view, destination, selection } = data
    if (
      !text(revision) ||
      !text(field) ||
      !text(key) ||
      !text(ref) ||
      !(caption === undefined || text(caption)) ||
      !(alt === undefined || text(alt)) ||
      !(destination === undefined || text(destination)) ||
      !(view === undefined || text(view)) ||
      !(decorative === undefined || typeof decorative === 'boolean')
    )
      return
    return {
      revision,
      field,
      key,
      ref,
      caption,
      alt,
      decorative,
      view,
      ...(destination !== undefined && { destination }),
      ...(Array.isArray(selection) && selection.every(Number.isSafeInteger) && { selection }),
    }
  } catch {
    return
  }
}

export function storeBuffer(id: string, value?: Buffer) {
  const name = 'auxiliary:placement:' + id
  if (value) sessionStorage.setItem(name, JSON.stringify(value))
  else sessionStorage.removeItem(name)
  window.dispatchEvent(new Event('auxiliary:placement'))
}
