import { createElement, useState } from 'react'

export function Depth({ unit }) {
  const [meters, setMeters] = useState(unit === 'm')
  return createElement(
    'button',
    { type: 'button', onClick: () => setMeters(!meters) },
    meters ? '11 m' : '6 fathoms',
  )
}
