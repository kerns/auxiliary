// Every study uses 71's contacts, collar and tapered end at the original scale.
function grip(pattern: React.ReactElement) {
  return (
    <>
      <path d="M23 2h2l3 3-1.5 3 1.5 2h-8l1.5-2L20 5ZM20 12h8v5h-8ZM20 19h8v7h-8Z" />
      <path d="M16 25h16v4H16ZM18 41h12l-2 4h-8Z" />
      {pattern}
    </>
  )
}

const ribs = <path d="M15 31h18v3H15ZM16 36h16v3H16Z" />

function diamonds(y: number, count: number) {
  return Array.from({ length: count }, (_, i) => {
    const x = 24 + (i - (count - 1) / 2) * 3.8
    return `M${x} ${y - 1.25}l1.25 1.25-1.25 1.25-1.25-1.25Z`
  }).join('')
}

type Study = [number, string, React.ReactElement]
export const ribStudies = [
  [71, 'Ribs', grip(ribs)],
  [
    104,
    'Crossed ribs',
    grip(
      <>
        {ribs}
        <path d="M19 28l10 14M29 28 19 42" stroke="currentColor" strokeWidth="1.8" />
      </>,
    ),
  ],
  [
    105,
    'Crosshatch',
    grip(
      <path
        d="M16 32h16v6H16ZM16 32l8 6 8-6M16 38l8-6 8 6"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="bevel"
        fill="none"
      />,
    ),
  ],
  [
    106,
    'Diamond',
    grip(
      <path d="M15 31h18v4l-1 4H16l-1-4Z
        M17 35l2-2 2 2-2 2Zm5 0 2-2 2 2-2 2Zm5 0 2-2 2 2-2 2Z" />,
    ),
  ],
  [
    107,
    'Open knurl',
    grip(
      <path d="M15 31l4 4-4 4ZM16.5 31h6l-3 3Zm9 0h6l-3 3ZM20 35l4-4 4 4-4 4ZM33 31v8l-4-4ZM16.5 39l3-3 3 3Zm9 0 3-3 3 3Z" />,
    ),
  ],
  [
    108,
    'Fine knurl',
    grip(
      <path d={'M15 31h18v8H15Z' + diamonds(33, 4) + diamonds(35, 3) + diamonds(37, 4)} />,
    ),
  ],
  [
    109,
    'Double cut',
    grip(
      <path d="M15 31h18v8H15ZM17 32h2.5l4.5 2 4.5-2H31l-6 3 6 3h-2.5L24 36l-4.5 2H17l6-3Z" />,
    ),
  ],
  [
    110,
    'Lattice',
    grip(
      <path d="M16 31l8 8 8-8M16 39l8-8 8 8M16 31v8m16-8v8"
        fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="bevel" />,
    ),
  ],
] satisfies [Study, ...Study[]]

// Two opposing curves share a crossing. Their upper halves form a bowl and
// their lower halves an arch. A low rib doubles as the crossbar.
function weave(count: number, bend: number, weight: number, bar?: number, gap = 0) {
  const pitch = (18 - weight + gap) / count
  const width = pitch - gap
  const lower = 8 - bend - (bar ? 1.4 : 0)
  return (
    <g fill="none" stroke="currentColor" strokeWidth={weight}>
      {Array.from({ length: count }, (_, i) => (
        <path
          key={i}
          transform={`translate(${15 + weight / 2 + i * pitch} 31)`}
          d={`M0 0C0 ${bend} ${width} ${lower} ${width} 8M${width} 0C${width} ${bend} 0 ${lower} 0 8`}
        />
      ))}
      {bar && <path d={`M16 ${31 + bar}h16`} strokeWidth={weight * 0.8} />}
    </g>
  )
}

export const curvedGrips = [
  [111, 'Twin arch', grip(weave(2, 4.5, 1.55, 6.25))],
  [112, 'Open weave', grip(weave(2, 4, 2))],
  [113, 'Soft rib', grip(weave(3, 4.2, 1.3, 6.2))],
  [114, 'Fine weave', grip(weave(4, 4.5, 1.25))],
  [115, 'Spaced', grip(weave(2, 4, 1.35, 6.1, 2.4))],
  [
    116,
    'Double rail',
    grip(
      <>
        {weave(2, 4.4, 1.4)}
        <path d="M15 31h18v1.2H15ZM15 37h18v1.2H15Z" />
      </>,
    ),
  ],
  [117, 'Braid', grip(weave(3, 5, 1.05, 6.5, -1.6))],
  [
    118,
    'Mesh',
    grip(
      <g transform="translate(0 15.75) scale(1 .5)">
        {weave(3, 5, 1.4)}
        <g transform="translate(0 7)">{weave(3, 5, 1.4)}</g>
      </g>,
    ),
  ],
] satisfies [Study, ...Study[]]
