import { ChipTrack, useActiveTrack } from './ChipTrack'
import { Segments } from './Segments'
import './scrolling-segments.css'

export function ScrollingSegments<T extends string>(props: {
  label: string
  options: readonly T[]
  optionLabel?(key: T): string
  compact?: boolean
  value: T
  onChange: (choice: T) => void
}) {
  const track = useActiveTrack(props.value)
  return (
    <ChipTrack className="scrolling-segments" spacing="compact" ref={track}>
      <Segments {...props} roving />
    </ChipTrack>
  )
}
