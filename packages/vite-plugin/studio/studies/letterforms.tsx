// The first proof matches the artwork and margins of the 192px favicon at 1:4.
type Letter = [number, string, string | React.ReactElement]
export const letterforms = [
  [120, 'Favicon · 09', 'M9.125 36 21.125 9h6l-12 27ZM18.875 36l10-22.5 10 22.5Z'],

  // A crossbar that fits into the opening in the arch.
  [
    121,
    'Socket',
    'M8 38V21a16 16 0 0 1 32 0v17h-9V21a7 7 0 0 0-14 0v17ZM20 23h8v8h-8Z',
  ],
  [
    122,
    'Split bowl',
    'M31 8h9v30h-9v-4C22 45 6 38 6 24 6 11 17 5 28 10v9C22 14 15 18 15 24a8 8 0 0 0 16 0Z',
  ],
  [
    123,
    'Mortise',
    'M8 38V16L18 6h12l10 10v22h-9v-5h5V21h-5v-2l-5-5h-4l-5 5v2h-5v12h5v5ZM15 24h18v6H15Z',
  ],

  // Lowercase cuts, from a solid printer’s a to a continuous pen stroke.
  [
    124,
    'Ball terminal',
    'M29 36c-3 4-7 6-12 6C2 42 1 23 19 21l10-1v-3c0-7-7-9-13-6a5 5 0 1 1-8 5C8 3 39 1 39 18v14q0 3 2 2v3q-8 7-12-1ZM29 24c-9 1-13 3-13 8 0 7 13 5 13-3Z',
  ],
  [
    125,
    'Cutaway',
    'M7 16Q11 6 24 6q15 0 15 14v18H23Q7 38 7 28q0-9 13-9h10q0-6-7-6-5 0-7 5ZM30 25h-9q-5 0-5 3.5t5 3.5h9Z',
  ],
  [
    126,
    'Spur',
    'M31 10h10l-6 19q-2 7 5 4l-1 4c-6 5-12 5-14-1C14 47 2 38 6 24 9 12 23 3 31 14ZM26 16c-7-3-16 17-9 18 7 2 15-16 9-18Z',
  ],
  [
    127,
    'Loop',
    <path
      d="M11 14C19 4 35 7 35 19v11a5 5 0 0 0 5 5M35 21H21C4 21 5 38 18 38c10 0 17-10 17-17"
      stroke="currentColor"
      strokeWidth="7"
      fill="none"
    />,
  ],

  // Capitals with a blunt crown, contrasting strokes or a stepped outline.
  [
    128,
    'Saddle',
    'M6 37Q14 31 17 7h14q3 24 11 30H29l-1-6h-9l-1 6ZM20 25h7l-3.5-13Z',
  ],
  [
    129,
    'Bridge',
    'M8 38V20Q8 5 24 5q16 0 16 15v18H29V27H16v11ZM16 21h13v-3q0-7-6.5-7T16 18Z',
  ],
  [
    130,
    'Bookplate',
    'M6 37v-3q5 0 8-7l8-21 7-1 8 25q1 4 5 4v3H24v-3q5 0 4-4l-1-3H17l-1 3q-1 4 5 4v3ZM18.5 23H26l-3.5-12Z',
  ],
  [
    131,
    'Type block',
    'M9 39V15h6V9h6V5h6v4h6v6h6v24H29v-8H19v8ZM19 24h10v-6h-3v-4h-4v4h-3Z',
  ],
] satisfies [Letter, ...Letter[]]

// A face uses the selected ink at full strength or as a flat tint.
function faces(front: string, side: string, top?: string, fold?: string) {
  return (
    <>
      <path d={front} />
      <path d={side} opacity=".52" />
      {top && <path d={top} opacity=".3" />}
      {fold && <path d={fold} opacity=".74" />}
    </>
  )
}

export const rake = 'M6 36 24 6l2.4 4L10.8 36ZM14 36l14-23.33 2.4 4L18.8 36ZM22 36l10-16.67 2.4 4L26.8 36ZM30 36l6-10 6 10Z'

export const solids = [
  [144, 'Rake', rake],
  [
    153,
    'Extrusion',
    <>
      <path opacity=".38" d="M18 10l4-4h8l-4 4ZM17 26l1.667-4h6.666L27 26Z" />
      <path opacity=".65" d="M26 10l4-4 12 28-4 4ZM14 38l4-4 1.286-3H17ZM18.667 22 22 14l1.167 2.8L21 22Z" />
      <path d="M6 38 18 10h8l12 28h-8l-3-7H17l-3 7ZM17 26h10l-5-12Z" />
    </>,
  ],
  [
    157,
    'Edge',
    <>
      <path d="M6 34 19 6l7 4 10 26-7 4-6.5-17L13 38Z" />
      <path opacity=".52" d="M26 10l6-3 10 26-6 3ZM13 38l6-3 5.04-7.96L22.5 23Z" />
      <path opacity=".32" d="M19 6l6-3 7 4-6 3Z" />
    </>,
  ],
  [
    181,
    'Foundry',
    faces(
      'M6 33 18 7l9 4 10 26-8 4-2.5-7-10-4-3.5 7ZM19 24l5 2-2-8Z',
      'M27 11l6-3 10 26-6 3ZM13 37l6-3 1-2.6-3.5-1.4Z',
      'M18 7l6-3 9 4-6 3ZM19 24l3-6 2 8Z',
    ),
  ],
  [
    182,
    'Relief',
    faces(
      'M10 38 22 9h8l12 29h-8l-2.5-6h-11L18 38ZM22 26h8l-4-11Z',
      'M10 38l-5-5L17 4l5 5ZM30 26l-4-11-2 5.5 2 5.5Z',
      'M17 4h8l5 5h-8Z',
      'M34 38l-6-6h3.5Z',
    ),
  ],
  [
    183,
    'Slab',
    faces(
      'M7 36 18 8h12l11 28H30l-2-6h-8l-2 6ZM21 24h6l-3-10Z',
      'M7 36h11l3 5H11ZM30 36h11l-4 5h-10Z',
      'M20 30h8l2 6H18Z',
    ),
  ],
  [
    184,
    'Rebate',
    faces(
      'M6 36 20 7h8l14 29H32l-2-5H18l-2 5ZM17 26h14l-7-15Z',
      'M17 26l7-15v8Z',
      'M31 26l-7-15v8Z',
    ),
  ],
  [
    185,
    'Keystone',
    faces(
      'M5 34 19 6l5 10-10 23Z',
      'M29 6l14 28-9 5-10-23Z',
      'M19 6h10l-5 10Z',
      'M19 27.5h10l3 6.9H16Z',
    ),
  ],
] satisfies [Letter, ...Letter[]]

export const pyramids = [
  [
    161,
    'Mesa',
    faces('M5 30 18 9l8 4v29Z', 'M26 13l6-5 11 21-17 13Z', 'M18 9l6-5 8 4-6 5Z'),
  ],
  [
    162,
    'Summit',
    faces('M4 31 27 4l4 37Z', 'M27 4l17 23-13 14Z'),
  ],
  [
    163,
    'Capstone',
    faces(
      'M24 4 14 18l11 6ZM12 21l13 7v14L4 31Z',
      'M24 4l10 14-9 6ZM36 21l8 10-19 11V28Z',
    ),
  ],
  [
    164,
    'Fluted',
    faces(
      'M5 32 23 5 10 34ZM14 36 23 5l-3 33ZM24 40 23 5l7 37Z',
      'M23 5l20 24-13 13Z',
    ),
  ],
  [
    165,
    'Lantern',
    faces('M4 26 23 4l-3 16Z', 'M20 20l3-16 21 21Z', 'M20 20l24 5-17 18Z', 'M4 26l16-6 7 23Z'),
  ],
  [
    166,
    'Portal',
    faces(
      'M4 30 22 5l5 38-9-5-1-12-6 8Z',
      'M22 5l22 24-17 14Z',
      'M11 34l6-8 1 12Z',
    ),
  ],
  [
    167,
    'Pleat',
    faces('M5 33 25 4l-6 36Z', 'M25 4l18 27-11 7Z', 'M25 4l7 34-8-7Z', 'M25 4l-1 27-5 9Z'),
  ],
  [
    168,
    'Terrace',
    faces(
      'M24 4 16 15l8 4ZM14 18l10 5v8l-15-8ZM7 26l17 9v8L4 32Z',
      'M24 4l8 11-8 4ZM34 18l5 5-15 8v-8ZM41 26l3 6-20 11v-8Z',
    ),
  ],
] satisfies [Letter, ...Letter[]]

export const facets = [
  // 163 · Carry the seam around both sides, then open the base into two feet.
  [
    201,
    'Saddle cut',
    faces(
      'M24 4 14 18l10 4ZM12 20.8 24 26v6l-7 6-13-6Z',
      'M24 4 34 18l-10 4ZM36 20.8 24 26v6l7 6 13-6Z',
    ),
  ],
  [
    202,
    'Crown',
    faces(
      'M24 4 12 22l7 2 5-9ZM10 25l14 4v5l-7-2-4 6-9-4Z',
      'M24 4 36 22l-7 2-5-9ZM38 25l-14 4v5l7-2 4 6 9-4Z',
    ),
  ],
  [
    203,
    'Lintel',
    faces(
      'M23 4 12 19l17 5ZM10 22l20 6 4 13-9-3-1.5-6-8-2.5L12 34l-8-3Z',
      'M23 4 34 18.67 29 24ZM36 21.33 44 32 34 41 30 28Z',
      'M12 34l3.5-4.5 5.5 1.7Z',
    ),
  ],
  [
    204,
    'Gable',
    faces(
      'M24 4 4 33l10 4 4-6 6 2v-6l-9-3 9-12Z',
      'M24 4 44 33l-10 4-4-6-6 2v-6l9-3-9-12Z',
      'M24 17l-4 5 4 1.5Z',
      'M24 17l4 5-4 1.5Z',
    ),
  ],

  // 164 · Spread the flutes from one apex. A short bridge can tie the ribs together.
  [
    205,
    'Reed',
    faces('M22 4 4 31l9 4ZM22 4l-3 33 11 4Z', 'M22 4l22 25-14 12Z'),
  ],
  [
    206,
    'Tie beam',
    faces('M22 4 4 31l8 3 2-6 7 3v6l9 4ZM15.5 23 21 10v15Z', 'M22 4l22 25-14 12Z'),
  ],
  [
    207,
    'Fan',
    faces(
      'M23 4 4 31l6 2.5ZM23 4 13 34.5l5 2 1-6 5 2v6.5l6 2.5ZM20 25l3-16 1 17.5Z',
      'M23 4l21 25-14 12.5Z',
    ),
  ],
  [
    208,
    'Colonnade',
    faces(
      'M22 4 4 30l8 4 3-5 7 3 1 7 7 3ZM16 24l5-9 1 12Z',
      'M22 4l12 35 4-4ZM22 4l19 28 3-4Z',
    ),
  ],

  // 168 · Each tier ends on the same pair of slopes, with a shallower lower edge.
  [
    209,
    'Strata',
    faces(
      'M24 4 17 13.8l7 2.45ZM15 16.6l9 3.15v8.75l-14-4.9ZM8 26.4l16 5.6v7L4 32Z',
      'M24 4 31 13.8l-7 2.45ZM33 16.6l-9 3.15v8.75l14-4.9ZM40 26.4l-16 5.6v7l20-7Z',
    ),
  ],
  [
    210,
    'Span',
    faces(
      'M24 4 16 16l8 2ZM14 19l10 2.5v9L9 26.5ZM7 29.5l10 2.5-4 6-9-4Z',
      'M24 4 32 16l-8 2ZM34 19l-10 2.5v9l15-4ZM41 29.5l-10 2.5 4 6 9-4Z',
    ),
  ],
  [
    211,
    'Inlay',
    faces(
      'M24 4 13.5 19.75l6.5 1.625 4-7ZM12 22l12 3v6L8.57 27.14ZM7 29.5l9 2.25-3 4.5L4 34Z',
      'M24 4 34.5 19.75 28 21.375l-4-7ZM36 22l-12 3v6l15.43-3.86ZM41 29.5l-9 2.25 3 4.5L44 34Z',
    ),
  ],
  [
    212,
    'Coursed',
    faces(
      'M22 4 15.7 13.45l9.1 3.15ZM13.9 16.15 25.6 20.2l2 9-18.2-6.3ZM7.6 25.6l9 3.12-3.6 5.4L4 31ZM21 30.24l7.4 2.56L30 40l-7.4-2.56Z',
      'M22 4l22 25-14 11Z',
    ),
  ],
] satisfies [Letter, ...Letter[]]

export const paper = [
  [
    171,
    'Tent',
    faces('M4 32 22 5l-5 23Z', 'M22 5l22 26-14 8Z', 'M22 5l8 34-13-11Z', 'M4 32l13-4 2 7Z'),
  ],
  [
    172,
    'Dart',
    faces('M6 27 38 8 19 31Z', 'M38 8 31 41 22 32Z', 'M19 31 38 8 22 32Z', 'M19 31l3 1 4 4-7 5Z'),
  ],
  [
    173,
    'Wing',
    faces('M4 18l23 8-7 15Z', 'M27 26 39 9l-3 25-16 7Z', 'M10 10l17 16-23-8Z', 'M27 26l-7-8 19-9Z'),
  ],
  [
    174,
    'Concertina',
    faces('M5 34 18 9l-2 31ZM26 35 33 11l9 23Z', 'M18 9l8 26-10 5Z', 'M18 9l15 2-7 24Z'),
  ],
  [
    175,
    'Turnback',
    faces('M5 35 21 6l4 16.6-3 6.4Z', 'M31 11l12 21-9 6-9-15.4Z', 'M5 35l11 5 6-11Z', 'M21 6l4 16.6 6-11.6Z'),
  ],
  [
    176,
    'Dog-ear',
    faces('M7 36 24 6l4 18-12 12Z', 'M24 6l17 30-13-12Z', 'M16 36l12-12 13 12Z'),
  ],
  [
    177,
    'Spinnaker',
    faces('M8 33 30 5l-5 24Z', 'M30 5l10 27-14 7Z', 'M8 33l14 10 3-14Z'),
  ],
  [
    178,
    'Envelope',
    faces('M5 20l28 18H15Z', 'M43 20 33 38l-9-5.786Z', 'M5 20l19-14 19 14Z', 'M5 20h38L24 32.214Z'),
  ],
] satisfies [Letter, ...Letter[]]
