// The disposable site decides which sources a field may use.
const sources = new Map([
  ['night-crossing', { picture: 'Night crossing', href: '#islands' }],
  ['green-cape', { picture: 'Cape' }],
  ['sunrise', { video: '/rising.mp4' }],
  ['tide', { live: true }],
])

export function resolveMedia(items, picturesOnly = false) {
  const keys = new Set()
  return items.map((item) => {
    const source = sources.get(item.ref)
    if (!source || (picturesOnly && !source.picture)) throw Error('Unavailable media at ' + item.key)
    if (typeof item.key !== 'string' || !item.key || keys.has(item.key)) throw Error('Check placement keys')
    if (!source.picture && (item.frame || item.alt !== undefined || item.decorative !== undefined))
      throw Error('Picture settings on ' + item.key)
    keys.add(item.key)
    return { ...item, source }
  })
}
