import { useState, useEffect } from 'react'
import { Button } from '../../editor/Button'
import { PickFile, type Picture } from '../Pictures'
import { prints } from '../Print'
import { FocusPoint, center } from './FocusPoint'

export default function Focus() {
  const [image, setImage] = useState<Picture>(prints[0])
  const [point, set] = useState({ x: 26, y: 32 })
  useEffect(() => {
    if ('url' in image) return () => URL.revokeObjectURL(image.url)
    return undefined
  }, [image])
  return (
    <main className="study focus">
      <header>
        <h1>Focal point</h1>
        <Button variant="outline" onClick={() => set(center)}>
          Center
        </Button>
      </header>
      <FocusPoint picture={image} point={point} onChange={set}>
        <PickFile
          add={(picture) => {
            setImage(picture)
            set(center)
          }}
        />
      </FocusPoint>
    </main>
  )
}
