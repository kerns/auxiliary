import type { ComponentProps } from 'react'
import * as shared from '../../editor/Framing'
import { Art, type Picture } from '../Pictures'
import './framing.css'
export { sizes, type Framing } from '../../editor/Framing'

function source(picture: Picture) {
  const { width, height } = 'url' in picture ? picture : { width: 640, height: 386 }
  return { width, height, render: (alt?: string) => <Art picture={picture} alt={alt} /> }
}
export function Framed({
  picture,
  ...props
}: Omit<ComponentProps<typeof shared.Framed>, 'picture'> & { picture: Picture }) {
  return <shared.Framed picture={source(picture)} {...props} />
}
export function FrameEditor({
  picture,
  ...props
}: Omit<ComponentProps<typeof shared.FrameEditor>, 'picture'> & { picture: Picture }) {
  return <shared.FrameEditor picture={source(picture)} {...props} />
}
export function fitFrame(picture: Picture, aspect: number, crop?: shared.Framing['crop']) {
  return shared.fitFrame(source(picture), aspect, crop)
}
export function previewFrame(picture: Picture, frame: shared.Framing, ratio: number) {
  return shared.previewFrame(source(picture), frame, ratio)
}
