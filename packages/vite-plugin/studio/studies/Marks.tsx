import { useState } from 'react'
import { ArrowLeft, ArrowRight } from 'lucide-react'
import { Disk } from '../../editor/Disk'
import { Button } from '../../editor/Button'
import type { Placement } from '../../editor/usePanel'
import { auxiliaryMark } from '../../editor/mark'
import { curvedGrips, ribStudies } from './jacks'
import { facets, letterforms, paper, pyramids, solids } from './letterforms'
import { signatures } from './signatures'
import './marks.css'

// Keep the triangle's rising edge parallel to the slash and both feet on one baseline.
function incline({
  gap = 10,
  lean = 16,
  height = 22.5,
}: {
  gap?: number
  lean?: number
  height?: number
}) {
  const weight = 8
  const rise = (lean * height) / 36
  const base = 2 * rise
  const x = (48 - weight - gap - base) / 2
  return `M${x} 42l${lean} -36h${weight}l-${lean} 36z M${x + weight + gap} 42l${rise} -${height} ${rise} ${height}z`
}

// The long exit of the a joins the u or returns underneath.
const bowl = 'M15 15C11 15 6 23 6 28c0 2 1 3 2.3 3C12 31 16.7 21 16.7 17.5Q16.7 15 15 15Z'
const a =
  'M17.5 16L19 13l5-1.5-5 15C17 32 20 32 23 26l1 .7C21.5 32 19 34 16.5 34c-3 0-4-2.2-3-5.8C11 32 8 34 5 34 2 34 .5 31.7.5 28 .5 21 7 13 13.5 13q3 0 4 3Z ' +
  bowl
const u =
  'M0 5C2 1 4 0 6 0c2 0 2.8 1.6 2 4l-2.5 8c-.9 3 1 3 3.2.4C11 9.5 12 5 13 .7l4.8-.7-3.5 12c-.8 2.8.6 3.2 3.3-.8l1 .7C16 16.2 14.2 17 12.5 17c-2.4 0-3.4-1.6-2.6-4.3C7.6 15.6 5.7 17 3.4 17c-2.8 0-3.8-2.2-2.6-6l2.4-7.5c.6-2-.7-1.6-2.2 2.1Z'
const x =
  'M0 5C1 2 3 0 5.5 0 8 0 9 2 9.8 6.4 12 2.3 13.6 0 16 0c3.4 0 3 5-.2 5-1.5 0-1.5-1-2.4-1-.7 0-1.8 1.5-3.1 3.9l1.5 5c.8 2.6 2.5 2 4.5-1.7l1 .6C15.7 15.6 13.7 17 11.6 17c-2.6 0-3.7-2.2-4.5-6.7C4.8 14.4 3.5 17 1 17c-3.5 0-3.3-5 .1-5 1.5 0 1.9 1.1 2.6 1.1.7 0 1.8-1.7 3-4L5 4c-.9-2.5-2.4-1.6-4 1.5Z'
const ux = (
  <>
    <path d={u} />
    <path d={x} transform="translate(20.5 0)" />
  </>
)

type Design = [number, string, string | React.ReactElement]

const families = {
  Facets: facets,
  Pyramids: pyramids,
  Signed: signatures,
  Paper: paper,
  '3D A': solids,
  'New A': letterforms,
  Geometric: [
    [1, 'Original', auxiliaryMark],
    [3, 'Open', incline({ gap: 16 })],
    [5, 'Leaning', incline({ lean: 21, gap: 8 })],
    [9, 'High peak', incline({ height: 30, gap: 5 })],
  ],
  Editorial: [
    [
      12,
      'Chancery',
      'M33 10l9-2-8 26c-1.3 4 1.5 5 7-2l1.5 1C39 40 34.7 43 30 43c-4.1 0-5.8-3.4-4.2-9C22 40 17.6 43 12.5 43 7 43 4 38.5 4 33 4 21 15 8 25.5 8 29 8 31 10 31.7 14ZM25.8 11C19 11 13 25 13 33c0 3.7 1.3 5.3 3.6 5.3 5.7 0 13.1-15 13.1-22.1 0-3.4-1.5-5.2-3.9-5.2Z',
    ],
    [
      14,
      'Wedge',
      'M1 42v-2C6 39 8 36 10 31L21 7 34 4 18 35c-1.4 2.8-.5 4.4 4 5v2ZM25 42v-2c4.4-.5 5.4-2.5 4-6l-2.5-6 5-10L40 35c1.5 3 3 4.5 7 5v2Z',
    ],
    [
      18,
      'Old style',
      'M2 42v-2.4C6 39 7.7 37 9.5 32L20 6l6-2 13.5 31c1.4 3.3 3.4 4.2 6.5 4.6V42H25v-2.4c4.5-.3 5.3-1.7 4-5L27 29H14l-1.7 5c-1.4 4 .3 5.2 5.7 5.6V42ZM15.2 25.7h10.5L20.2 12Z',
    ],
  ],
  Print: [
    [
      21,
      'Joining hand',
      <>
        <path d={a} />
        <g transform="translate(21 19.5) scale(.675 .84)">{ux}</g>
      </>,
    ],
    [
      22,
      'Ribbon',
      <>
        <path
          d={
            'M17.5 16L19 13l5-1.5-5.2 16.4C15 40 40 29 44 36c-7-3-31 7-31-5.3L13.5 28C11 32 8 34 5 34 2 34 .5 31.7.5 28 .5 21 7 13 13.5 13q3 0 4 3Z ' +
            bowl
          }
        />
        <g transform="translate(22.5 17) scale(.645 .78)">{ux}</g>
      </>,
    ],
    [
      30,
      'Leaf fan',
      <>
        <path d="M22.8 42Q16 34 1 33L2 15Q6 16 8 18L7 29Q17 32 22.8 42ZM25.2 42Q32 34 47 33L46 15Q42 16 40 18L41 29Q31 32 25.2 42Z" />
        <path d="M21.8 37Q18 31 9 27L11 7Q14 9 16 12L15 25ZM26.2 37Q30 31 39 27L37 7Q34 9 32 12L33 25Z" />
        <path d="M23 35Q21 29 17.5 24L19 3Q23 7 23 13ZM25 35Q27 29 30.5 24L29 3Q25 7 25 13Z" />
      </>,
    ],
  ],
  AX: [
    [31, 'Parallel', 'M4 41 20 7H28L32 15.5 36 7H44L36 24 44 41H36L32 32.5 28 41H20L28 24 24 15.5 12 41Z'],
    [
      32,
      'Offset',
      'M2 41 18 7H26L10 41Z M18.5 41 25.5 26.125 23 20.8125 27.5 11.25 31 18.6875 34.5 11.25H43.5L36.5 26.125 43.5 41H34.5L31 33.5625 27.5 41Z',
    ],
    [33, 'Delta', 'M1 41 16 7H25L10 41Z M18.5 41 26 24 23 18 26.75 9.5 30.5 17.2 35 7H45L37.5 24 45 41Z'],
    [
      36,
      'Stencil',
      'M1 41 17 7H25L9 41Z M18 41 36 7H45L27 41Z M22 18 26.5 8.44 30 15.5 25.25 24.5Z M32.5 33.44 37.25 24.47 45.5 41H36.28Z',
    ],
  ],
} satisfies Record<string, [Design, ...Design[]]>
const letters = Object.values(families).flat()
const grips = { Curved: curvedGrips, Straight: ribStudies }
const gripMarks = Object.values(grips).flat()
function Mark({ design: [, , drawing] }: { design: Design }) {
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true" fill="currentColor" fillRule="evenodd">
      {typeof drawing === 'string' ? <path d={drawing} /> : drawing}
    </svg>
  )
}

function Sizes({ design }: { design: Design }) {
  return (
    <span className="sizes" aria-hidden="true">
      <Mark design={design} />
      <Mark design={design} />
      <Mark design={design} />
    </span>
  )
}

const tones = ['Paper', 'Ink', 'Vermilion']
const number = ([id]: Design) => String(id).padStart(2, '0')

export default function Marks() {
  const [id, setId] = useState(() => Number(location.hash.slice(1)))
  // The retired plug studies keep their direct links.
  const plug = gripMarks.find((m) => m[0] === id)
  const groups: Record<string, [Design, ...Design[]]> = plug ? grips : families
  const mark = plug ?? letters.find((m) => m[0] === id) ?? facets[5]
  const group = Object.values(groups).find((list) => list.includes(mark)) ?? letterforms
  const widget = group === facets || group === pyramids || group === signatures
  const sheet = widget || group === letterforms || group === paper || group === solids
  const round = Boolean(plug) || sheet
  const [tone, change] = useState(round ? 2 : 0)
  const [position, place] = useState<Placement>({ edge: 'right', offset: 1 })
  function choose(next: Design) {
    setId(next[0])
    history.replaceState(null, '', '#' + number(next))
  }
  function step(direction: number) {
    choose(group[(group.indexOf(mark) + direction + group.length) % group.length] ?? mark)
  }
  return (
    <main
      className="study marks"
      data-large={round || undefined}
      data-sheet={sheet || undefined}
      onKeyDown={(event) => {
        if (event.key === 'ArrowLeft') step(-1)
        if (event.key === 'ArrowRight') step(1)
      }}
    >
      <section className="proof" data-tone={tone}>
        <header>
          <h1 aria-live="polite">
            <small>{number(mark)}</small>
            {mark[1]}
          </h1>
          <div role="group" aria-label="Background">
            {tones.map((name, i) => (
              <button
                type="button"
                key={name}
                data-tone={i}
                aria-label={name}
                aria-pressed={tone === i}
                onClick={() => change(i)}
              />
            ))}
          </div>
        </header>
        <div className="specimen">
          <Mark design={mark} />
          <div className="rail">
            <Disk
              {...position}
              place={place}
              aria-label="Cycle mark"
              title="Built-in mark size · Drag to dock or tap for the next mark"
              onClick={() => step(1)}
            >
              <Mark design={mark} />
            </Disk>
          </div>
        </div>
      </section>
      <div className="mark-tools">
        {!widget && <Sizes design={mark} />}
        <div role="group" aria-label="Style" className="mark-style">
          {Object.entries(groups).map(([label, list]) => (
            <Button key={label} variant="ghost" aria-pressed={group === list} onClick={() => choose(list[0])}>
              {label}
            </Button>
          ))}
        </div>
        <div>
          <Button size="icon" variant="ghost" aria-label="Previous mark" onClick={() => step(-1)}>
            <ArrowLeft />
          </Button>
          <Button size="icon" variant="ghost" aria-label="Next mark" onClick={() => step(1)}>
            <ArrowRight />
          </Button>
        </div>
      </div>
      <div className="mark-grid" data-tone={round ? tone : undefined} role="group" aria-label="Marks">
        {group.map((design) => (
          <button
            key={design[0]}
            onClick={() => choose(design)}
            type="button"
            aria-label={number(design) + ' ' + design[1]}
            aria-pressed={design === mark}
          >
            <Mark design={design} />
            {widget && (
              <span className="rail" aria-hidden="true" title="Site icon at widget size">
                <span className="disk">
                  <Mark design={design} />
                </span>
              </span>
            )}
            {plug && <Sizes design={design} />}
            <span>{number(design)}</span>
          </button>
        ))}
      </div>
    </main>
  )
}
