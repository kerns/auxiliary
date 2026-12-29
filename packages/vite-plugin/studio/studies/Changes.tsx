import { useState } from 'react'
import { diffWordsWithSpace } from 'diff'
import { Patch } from '../../editor/Patch'
import { ChevronDown, CodeXml, Minus, Plus } from 'lucide-react'
import { Button } from '../../editor/Button'
import { ChangeDot } from '../../editor/ChangeDot'
import { ChipTrack, useActiveTrack } from '../../editor/ChipTrack'
import { Select } from '../../editor/Options'
import { Segments } from '../../editor/Segments'
import { examples, sample, type Edit, type Group } from './changeSamples'
import '../../editor/controls.css'
import './changes.css'

const layouts = ['Unified', 'Split', 'Patch'] as const
type Layout = (typeof layouts)[number]

function Pair({ edit: { before, after, label }, split }: { edit: Edit; split: boolean }) {
  const words = before && after ? diffWordsWithSpace(before, after) : []
  const partial = words.some((word) => !word.added && !word.removed && word.value.trim())
  function line(added: boolean) {
    const value = added ? after : before
    if (!value) return split && <div className="missing" aria-hidden="true" />
    const Tag = added ? 'ins' : 'del'
    const sign = added ? '+' : '−'
    return (
      <Tag data-sign={added ? '+' : '-'}>
        <b aria-hidden="true">{sign}</b>
        <span className="sr-only">{added ? 'Added ' : 'Removed '}</span>
        <span>
          {label && <span className="subject">{label} <span>·</span> </span>}
          {!partial ? value : words.map((word, i) =>
            (added ? word.removed : word.added) ? null : word.added || word.removed
              ? <mark key={i}>{word.value}</mark> : word.value)}
        </span>
      </Tag>
    )
  }
  return <div className="pair">{line(false)}{line(true)}</div>
}

function Field({ group, split }: { group: Group; split: boolean }) {
  const [source, showSource] = useState(false)
  const [open, expand] = useState(true)
  return (
    <section className="review-field">
      <div className="field-bar">
        <Button variant="ghost" aria-expanded={open} onClick={() => expand(!open)}>
          <ChevronDown aria-hidden="true" />
          {group.title}
        </Button>
        {open && (
          <Button variant="ghost" aria-pressed={source} onClick={() => showSource(!source)}>
            <CodeXml aria-hidden="true" />
            {source ? 'Preview' : 'Source'}
          </Button>
        )}
      </div>
      {open && (source ? <Patch {...group} /> : (
        <>
          {split && <div className="sides"><span>On disk</span><span>Your changes</span></div>}
          {group.edits.map((edit, i) => <Pair edit={edit} key={i} split={split} />)}
        </>
      ))}
    </section>
  )
}

export function FileReview({ file, layout }: { file: ReturnType<typeof sample>[number]; layout: Layout }) {
  const { groups, path } = file
  const [open, expand] = useState(true)
  const [index, focus] = useState(0)
  const selected = Math.min(index, groups.length - 1)
  const track = useActiveTrack([layout, open, selected, groups.length].join(':'))
  const split = layout === 'Split'
  const count = groups.reduce((sum, group) => sum + group.edits.length, 0)
  const start = path.lastIndexOf('/') + 1
  return (
    <section className="review-file" aria-label={path}>
      <h2>
        <Button className="file-bar" variant="ghost" aria-expanded={open} onClick={() => expand(!open)}>
          <ChevronDown aria-hidden="true" />
          <span className="file-path"><span>{path.slice(0, start)}</span>{path.slice(start)}</span>
          <ChangeDot changed />
          <span className="file-count">{count} {count === 1 ? 'change' : 'changes'}</span>
        </Button>
      </h2>
      {open && (layout === 'Patch' ? <Patch {...file} /> : (
        <div className="review-body">
          {split && groups.length > 1 && (
            <ChipTrack label="Changed fields" spacing="standard" ref={track} className="field-list">
              {groups.map(({ title, edits }, i) => (
                <Button key={title} variant="ghost" aria-pressed={selected === i} onClick={() => focus(i)}>
                  {title}<span>{edits.length}</span>
                </Button>
              ))}
            </ChipTrack>
          )}
          <div className="review-fields">
            {groups.map((group, i) => (!split || selected === i) &&
              <Field key={layout + group.title} group={group} split={split} />)}
          </div>
        </div>
      ))}
    </section>
  )
}

const initial = 3

export function useExample(amount: number = examples[initial].amount) {
  const [preset, select] = useState(initial)
  const [count, setCount] = useState(amount)
  const current = examples[preset] ?? examples[initial]
  function adjust(n: number) {
    setCount(n)
    if (preset < 2) select(n === 1 ? 0 : 1)
  }
  const controls = (
    <div className="examples">
      <Select aria-label="Example" value={preset} onChange={(event) => {
        const n = Number(event.target.value)
        const example = examples[n]
        if (!example) return
        select(n)
        setCount(example.amount)
      }}>
        {examples.map(({ name }, i) => <option key={name} value={i}>{name}</option>)}
      </Select>
      <div className="stepper">
        <Button variant="ghost" size="icon" aria-label="Fewer changes" disabled={count === 1}
          onClick={() => adjust(count - 1)}><Minus /></Button>
        <output>{count} {count === 1 ? 'change' : 'changes'}</output>
        <Button variant="ghost" size="icon" aria-label="More changes" disabled={count === current.max}
          onClick={() => adjust(count + 1)}><Plus /></Button>
      </div>
    </div>
  )
  return { preset, count, files: sample(current.name, count), controls }
}

export default function Changes() {
  const [layout, choose] = useState<Layout>('Unified')
  const { preset, controls, files } = useExample()
  return (
    <main className="study change-study change-review">
      <div className="experiment">
        {controls}
        <Segments label="Layout" options={layouts} value={layout} onChange={choose} roving />
      </div>
      <section className="review" data-layout={layout}>
        <div className="review-heading">
          <h1>Unsaved changes</h1>
          <span>{files.length} {files.length === 1 ? 'file' : 'files'}</span>
        </div>
        {files.map((file) => <FileReview key={preset + file.path} file={file} layout={layout} />)}
      </section>
    </main>
  )
}
