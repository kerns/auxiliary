import { memo, useState } from 'react'
import { diffLines, diffWordsWithSpace } from 'diff'
import { articleMedia } from '../src/article-media'
import { placements } from '../src/placements'
import { readFolders } from '../src/folders'
import { ChevronDown, CodeXml } from 'lucide-react'
import { Patch, limits } from './Patch'
import { Button } from './Button'

// Compare only for display. Saving and rebasing always use the original field values.
function Context({ text }: { text: string }) {
  const [expanded, expand] = useState(false)
  if (expanded || !text.trim()) return <span className="diff-context">{text}</span>
  const lines = text.replace(/\n$/, '').split('\n').length
  if (lines < 3 && text.length < 120) return <span className="diff-context">{text}</span>
  return (
    <Button variant="ghost" onClick={() => expand(true)}>
      Show {lines} unchanged {lines === 1 ? 'line' : 'lines'}
    </Button>
  )
}

// Show a media list one entry at a time. Always offer the exact source, including
// placement keys. A key-only change or an unreadable block falls back to source.
export type Comparison = {
  before: string
  after: string
  heading?: string
  patch?: boolean
  media: 'article' | 'collection' | 'folders' | undefined
}
function readable(value: string, media: Comparison['media']) {
  function list(rows: ReturnType<typeof placements>) {
    return rows
      .map(({ ref, key: _key, ...fields }) =>
        [
          'Media · ' + ref,
          ...Object.entries(fields).map(([field, v]) => field + ' · ' + JSON.stringify(v)),
        ].join('\n'),
      )
      .join('\n')
  }
  if (media === 'collection') return list(placements(value, 'read'))
  let result = ''
  let start = 0
  for (const { from, to, rows } of articleMedia(value)) {
    result += value.slice(start, from) + list(rows)
    start = to
  }
  return result + value.slice(start)
}

// Compare IDs before resolving names. Renaming a folder doesn't move its contents.
function folderChanges(before: string, after: string, unified: boolean) {
  const disk = readFolders(before)
  const draft = readFolders(after)
  const rows = []
  for (const kind of ['folders', 'filed', 'trash'] as const) {
    const from = disk[kind]
    const to = draft[kind]
    for (const id of new Set([...from.keys(), ...to.keys()])) {
      if (from.get(id) === to.get(id)) continue
      const label = (state: typeof disk) => {
        const value = state[kind].get(id)
        if (value === undefined) return
        if (kind === 'filed') return state.folders.get(value)
        return kind === 'trash' ? 'Trash' : value
      }
      const old = label(disk)
      const next = label(draft)
      if (old === next) return // Only the underlying keys differ. Show source.
      const subject = kind === 'folders' ? 'Folder' : id
      if (unified) {
        rows.push(
          <div className="folder-pair" key={kind + ':' + id}>
            {old && <del><b>{subject}</b> · {old}</del>}
            {next && <ins><b>{subject}</b> · {next}</ins>}
          </div>,
        )
        continue
      }
      rows.push(
        <div key={kind + ':' + id}>
          <span>{subject}</span>
          <div>
            {old && <del>{old}</del>}
            {next && <ins>{next}</ins>}
          </div>
        </div>,
      )
    }
  }
  if (unified) return rows.length ? rows : undefined
  return rows.length ? <div className="folder-changes">{rows}</div> : undefined
}

function comparison({ before, after, media, heading }: Comparison) {
  if (!media || before.length + after.length > 64000) return
  try {
    if (media === 'folders') return folderChanges(before, after, !!heading)
    const a = readable(before, media)
    const b = readable(after, media)
    if (a !== b && (a !== before || b !== after)) return renderDiff(a, b)
  } catch {
    // Invalid source must still be reviewable.
  }
  return undefined
}

function changes(before: string, after: string) {
  if (before.length + after.length > 64000) return
  const lines = diffLines(before, after, limits)
  if (!lines || lines.length > 100) return
  return lines.map(({ value, added, removed }, i) => {
    if (!added && !removed) return <Context key={i} text={value} />
    const other = lines[removed ? i + 1 : i - 1]
    const paired = removed ? other?.added : other?.removed
    // Keep word matching bounded even for one long paragraph or a serialized collection.
    const words =
      paired && other && lines.length < 20 && value.length + other.value.length < 12000
        ? diffWordsWithSpace(removed ? value : other.value, removed ? other.value : value, {
            maxEditLength: 100,
            timeout: 4,
          })
        : undefined
    const Mark = removed ? 'del' : 'ins'
    return (
      <Mark key={i}>
        {words?.some(word => !word.added && !word.removed && word.value.trim())
          ? words.map((word, n) =>
              (removed ? word.added : word.removed) ? null : word.added || word.removed ? (
                <strong key={n}>{word.value}</strong>
              ) : (
                word.value
              ),
            )
          : value}
      </Mark>
    )
  })
}

function renderDiff(before: string, after: string) {
  return (
    changes(before, after) ?? (
      <>
        <del>{before}</del>
        <ins>{after}</ins>
      </>
    )
  )
}

export default memo(function DraftDiff(props: Comparison) {
  const [source, showSource] = useState(false)
  const [open, expand] = useState(true)
  const { before, after, heading, patch } = props
  const formatted = !patch && open && comparison(props)
  const toggle = formatted && (
    <Button className="diff-source" variant="ghost" aria-pressed={source}
      aria-label={source ? 'Show media' : 'Show source'} onClick={() => showSource(!source)}>
      {heading && <CodeXml aria-hidden="true" />}
      {heading ? (source ? 'Preview' : 'Source') : (source ? 'Show media' : 'Show source')}
    </Button>
  )
  return (
    <>
      {heading ? (
        <div className="field-bar">
          <Button variant="ghost" aria-expanded={open} onClick={() => expand(!open)}>
            <ChevronDown aria-hidden="true" />
            {heading}
          </Button>
          {toggle}
        </div>
      ) : toggle}
      {open && (patch ? <Patch before={before} after={after} /> :
        !source && formatted ? formatted : renderDiff(before, after))}
    </>
  )
})
