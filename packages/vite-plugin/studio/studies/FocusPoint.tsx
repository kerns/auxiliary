import { FocusTarget } from '../../editor/FocusTarget'
import type { CSSProperties, ReactNode } from 'react'
import { Art, type Picture } from '../Pictures'
import './study.css'
import './focus.css'

export type Point = { x: number; y: number }
export const center: Point = { x: 50, y: 50 }
const place = (point: Point) => ({ '--x': point.x + '%', '--y': point.y + '%' }) as CSSProperties

export function Crop({
  picture,
  point,
  shape,
  alt,
}: {
  picture: Picture
  point: Point
  shape: 'Square' | 'Wide'
  alt: string
}) {
  return (
    <div className="focus-crop" data-shape={shape} style={place(point)}>
      <Art picture={picture} alt={alt} />
    </div>
  )
}

// Goes inside a .focus element, which decides how the two parts sit together.
export function FocusPoint({
  picture,
  point,
  onChange,
  inline,
  frame,
  children,
}: {
  picture: Picture
  point: Point
  onChange: (point: Point) => void
  /** Inside a scrolling form: touch drags the ring, taps place it and swipes still scroll. */
  inline?: boolean
  frame?: ReactNode
  children?: ReactNode
}) {
  return (
    <>
      <FocusTarget point={point} onChange={onChange} inline={inline} frame={frame}>
        <Art picture={picture} />
      </FocusTarget>
      {!frame && (
        <div className="settings" role="group" aria-label="Focal point">
          <div className="crops">
            <Crop picture={picture} point={point} shape="Square" alt="Square crop" />
            <Crop picture={picture} point={point} shape="Wide" alt="Wide crop" />
          </div>
          {children}
        </div>
      )}
    </>
  )
}
