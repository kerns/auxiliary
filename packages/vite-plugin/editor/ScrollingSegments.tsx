import { ChipTrack, useActiveTrack } from './ChipTrack'
import { Segments } from './Segments'
import './scrolling-segments.css'

export function ScrollingSegments<T extends string>(props: {
  label: string
  options: readonly T[]
  value: T
  onChange: (choice: T) => void
}) {
  const track = useActiveTrack(props.value)
  return (
    <ChipTrack className="scrolling-segments" label={props.label} ref={track}>
      <Segments {...props} roving />
    </ChipTrack>
  )
}
