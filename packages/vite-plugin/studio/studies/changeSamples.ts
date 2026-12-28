// Disposable examples. Every layout reads the same before/after pair for each file.
export type Edit = { label?: string; before?: string; after?: string }
export type Group = { title: string; edits: Edit[]; before: string; after: string }

type MediaEdit = Edit & { key: string; map?: 'folders' | 'filed' | 'trash'; label: string }
const media: MediaEdit[] = [
  { map: 'folders', key: 'f04', label: 'Folder', after: 'Tedr' },
  { map: 'folders', key: 'f02', label: 'Folder', before: 'Ferries', after: 'Island ferries' },
  { map: 'filed', key: 'North Head', label: 'North Head', before: 'Coast', after: 'Tedr' },
  { map: 'filed', key: 'Low water', label: 'Low water', before: 'Coast' },
  { map: 'folders', key: 'f03', label: 'Folder', before: 'Outtakes' },
  { map: 'trash', key: 'Green cape', label: 'Green cape', after: 'Trash' },
  { map: 'folders', key: 'f05', label: 'Folder', after: 'Winter crossings' },
  { map: 'filed', key: 'Night crossing', label: 'Night crossing', after: 'Winter crossings' },
  { key: 'north-headTitle', label: 'North Head · Title', before: 'North Head', after: 'North Head light' },
  { key: 'night-crossingCredit', label: 'Night crossing · Credit', after: 'Finn Linde' },
  { key: 'low-waterTitle', label: 'Low water · Title', before: 'Low water', after: 'The causeway at low tide' },
  { key: 'cold-morningCredit', label: 'Cold morning · Credit', before: 'M. Vale', after: 'Mara Vale' },
]

const story = [
  ['Headline', 'title', 'A crossing at dusk', 'The last ferry home'],
  ['Summary', 'intro', 'On the last ferry of the day, the deck belongs to the regulars.', 'On the last ferry of the day, the deck belongs to the islanders.'],
  ['Article', 'body', 'The last boat left the quay at six. We watched the windows on the far shore turn gold, one at a time.', 'The boat left the quay at half past six. We watched the windows on the far shore turn gold, one by one.'],
  ['Article', 'body', '## The evening run', '## The evening crossing'],
  ['Article', 'body', 'There were seven of us along the rail. One man had a bicycle, another a box of pears.', 'There were nine of us along the rail. One man had a bicycle, another a crate of pears.'],
  ['Byline', 'author', 'Finn Linde', 'Finn Linde and Mara Vale'],
  ['Cover caption', 'coverCaption', '', 'The view from the upper deck, just before sunset.'],
  ['Collection', 'collection', 'Islands', 'Coast'],
] as const

export const examples = [
  { name: 'New folder', amount: 1, max: 8 },
  { name: 'Folder edits', amount: 3, max: 8 },
  { name: 'Story edits', amount: 4, max: story.length },
  { name: 'Mixed edits', amount: 3, max: media.length + story.length },
  { name: 'Media edits', amount: 10, max: media.length },
] as const

const json = (value: unknown) => JSON.stringify(value, null, 2)
function folders(count: number, draft: boolean) {
  const values: Record<'folders' | 'filed' | 'trash', Record<string, string>> = {
    folders: { f01: 'Coast' }, filed: {}, trash: {},
  }
  for (const [i, change] of media.entries()) {
    if (!change.map) continue
    const name = draft && i < count ? change.after : change.before
    if (!name) continue
    if (change.map === 'filed') {
      const id = Object.keys(values.folders).find((key) => values.folders[key] === name)
      if (!id) throw Error('Missing sample folder ' + name)
      values.filed[change.key] = id
    } else if (change.map === 'trash') values.trash[change.key] = 'green-cape'
    else values.folders[change.key] = name
  }
  return values
}

function storySample(count: number) {
  const groups: Group[] = []
  function source(n: number) {
    const fields = ['---']
    const body = []
    for (const [i, [, key, old, next]] of story.entries()) {
      const value = i < n ? next : old
      if (key === 'body') body.push(value)
      else fields.push(key + ': ' + (value || '""'))
    }
    return [...fields, '---', body.join('\n\n')].join('\n')
  }
  for (const title of new Set(story.slice(0, count).map(([field]) => field))) {
    const edits = story.slice(0, count).filter(([field]) => field === title)
      .map(([, , before, after]) => ({ before, after }))
    const field = (n: number) => story.flatMap(([label, , old, next], i) =>
      label === title ? [i < n ? next : old] : []).join('\n\n')
    groups.push({ title, edits, before: field(0), after: field(count) })
  }
  return { groups, before: source(0), after: source(count), path: 'content/stories/last-boat.md' }
}

function mediaSample(count: number) {
  const before = folders(count, false)
  const after = folders(count, true)
  const groups: Group[] = [{
    title: 'Media folders',
    edits: media.slice(0, count).filter((edit) => edit.map),
    before: json(before),
    after: json(after),
  }]
  const disk: Record<string, unknown> = { mediaFolders: before }
  const draft: Record<string, unknown> = { mediaFolders: after }
  for (const [i, edit] of media.entries()) {
    if (edit.map) continue
    const old = edit.before ?? ''
    const next = edit.after ?? ''
    disk[edit.key] = old
    draft[edit.key] = i < count ? next : old
    if (i < count) groups.push({
      title: edit.label,
      edits: [{ before: old, after: next }],
      before: json(old),
      after: json(next),
    })
  }
  return { groups, before: json(disk), after: json(draft), path: 'content/images.json' }
}

export function sample(name: (typeof examples)[number]['name'], count: number) {
  if (name === 'Story edits') return [storySample(count)]
  if (name !== 'Mixed edits' || count === 1) return [mediaSample(count)]
  const storyCount = Math.min(story.length, Math.floor(count / 2))
  return [storySample(storyCount), mediaSample(count - storyCount)]
}
