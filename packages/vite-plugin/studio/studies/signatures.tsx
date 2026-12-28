import { useId } from 'react'
import { rake } from './letterforms'

// Pen paths share a baseline at 16. The exit stroke of the u leads into the x.
const smallUX =
  'Q17 15 19 8C15 19 20 20 25 8C21 18 25 18 28 11Q30 7 32 11C34 16 35 18 40 13M38 8Q35 9 29 17'
const casual = 'M1 15Q3 19 7 11C15-4 18-2 15 7Q11 19 16 16M2 12Q8 10 17 10M16 16' + smallUX
const round = 'M12 9C10 2 0 12 3 16Q6 19 13 7C10 14 10 18 16 16' + smallUX
const capitals =
  'M1 16C5 17 11 1 15 2Q16 2 14 7C11 17 13 19 16 14M3 11Q10 10 16 10' +
  'M22 3C12 21 24 20 29 3M32 4C35 7 32 16 39 17M41 3Q35 8 28 17'
const flourish =
  'M1 16Q3 19 10 7C18-6 17 3 14 11Q12 18 16 16M3 13Q7 9 17 11M16 16' + smallUX
const connected =
  'M12 9C10 2 0 12 3 16Q6 19 13 7C8 20 15 19 19 8C14 18 20 20 25 8C21 18 25 18 29 10Q31 6 33 12T40 13M38 7 28 18'
const tail = 'M8 21Q19 17 37 20'

type Finish = 'cut' | 'cream' | 'outlined'
type SignatureProps = { pen: string; pose: string; width: number; finish: Finish }

function Signed({ pen, pose, width, finish }: SignatureProps) {
  // Knock the pen's margin out of the stripes so the proof can be reversed.
  const id = useId()
  return (
    <g strokeLinecap="round" strokeLinejoin="round">
      {finish === 'cut' && (
        <mask id={id} maskUnits="userSpaceOnUse" x="0" y="0" width="48" height="48">
          <rect width="48" height="48" fill="white" />
          <path d={pen} transform={pose} stroke="black" strokeWidth={width + 2.65} fill="none" />
        </mask>
      )}
      <path d={rake} mask={finish === 'cut' ? `url(#${id})` : undefined} />
      {finish === 'outlined' && (
        <path d={pen} transform={pose} fill="none" stroke="currentColor" strokeWidth={width + 2.1} />
      )}
      <path
        d={pen}
        transform={pose}
        fill="none"
        stroke={finish === 'cut' ? 'currentColor' : 'var(--signature, #fff4df)'}
        strokeWidth={width}
      />
    </g>
  )
}

type Signature = [number, string, React.ReactElement]
export const signatures = [
  [191, 'Autograph', <Signed pen={casual} pose="rotate(-12 24 24) translate(4 12.5)" width={1.95} finish="cut" />],
  [192, 'Cream', <Signed pen={casual} pose="rotate(-12 24 24) translate(4 12.5)" width={1.95} finish="cream" />],
  [193, 'Lowercase', <Signed pen={round} pose="rotate(-10 24 24) translate(3 12)" width={2.1} finish="outlined" />],
  [194, 'Capitals', <Signed pen={capitals} pose="rotate(-9 24 24) translate(3 15)" width={2} finish="cut" />],
  [195, 'Flourish', <Signed pen={flourish + tail} pose="rotate(-16 24 24) translate(4 13)" width={1.65} finish="outlined" />],
  [196, 'Underline', <Signed pen={round + tail} pose="rotate(-8 24 24) translate(5 13) scale(.9)" width={1.95} finish="cream" />],
  [197, 'Inscription', <Signed pen={casual} pose="rotate(-6 24 24) translate(10 21) scale(.7)" width={2.35} finish="outlined" />],
  [198, 'Running hand', <Signed pen={connected} pose="rotate(-18 24 24) translate(3 10.5)" width={2.1} finish="cut" />],
] satisfies [Signature, ...Signature[]]
