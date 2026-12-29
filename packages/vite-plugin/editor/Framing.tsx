import { useRef, useState, type CSSProperties } from 'react'
import ReactCrop, { type PercentCrop } from 'react-image-crop'
import 'react-image-crop/dist/ReactCrop.css'
import { Focus, RotateCcw } from 'lucide-react'
import { Button } from './Button'
import { ScrollingSegments } from './ScrollingSegments'
import { useDragGuard } from './useDragGuard'
import { focusInCrop, pixels, previewFrame, whole, type Crop, type Focal } from '../src/framing'
import type { ReactNode } from 'react'
export type Picture = { width: number; height: number; render: (alt?: string) => ReactNode }
import { FocusTarget } from './FocusTarget'
import './framing.css'

export type Framing = { crop?: Crop | undefined; focal?: Focal | undefined; lock?: Ratio }
export const sizes = { Free: undefined, '1:1': 1, '4:3': 4 / 3, '3:4': 3 / 4, '16:9': 16 / 9 }
type Ratio = keyof typeof sizes
const clamp = (n: number, max = 1) => Math.min(max, Math.max(0, n))
const pct = (n: number) => n * 100 + '%'
function selection([l, t, r, b]: Crop): PercentCrop {
  return { unit: '%', x: l * 100, y: t * 100, width: (r - l) * 100, height: (b - t) * 100 }
}

export function fitFrame(picture: Picture, aspect: number, [l, t, r, b]: Crop = whole): Crop {
  const { width, height } = picture
  // Keep the current center, fitting the new ratio inside the original.
  const normalized = (aspect * height) / width
  const widthRatio = Math.min(1, normalized, Math.max(r - l, (b - t) * normalized))
  const heightRatio = widthRatio / normalized
  const left = clamp((l + r - widthRatio) / 2, 1 - widthRatio)
  const top = clamp((t + b - heightRatio) / 2, 1 - heightRatio)
  return [left, top, left + widthRatio, top + heightRatio]
}

function constrain([l, t, r, b]: Crop, [x, y]: Focal): Focal {
  return [Math.max(l, Math.min(r, x)), Math.max(t, Math.min(b, y))]
}

export { previewFrame }

// Size the full original inside the clip. Changing the frame never creates another source.
export function Framed({ picture, crop = whole, alt }: { picture: Picture; crop?: Crop | undefined; alt?: string }) {
  const [l, t, r, b] = crop
  const { width, height } = picture
  const aspect = (width * (r - l)) / (height * (b - t))
  return (
    <span className="framed" style={{ aspectRatio: aspect, '--ratio': aspect } as CSSProperties}>
      <span
        style={{
          width: pct(1 / (r - l)),
          height: pct(1 / (b - t)),
          left: pct(-l / (r - l)),
          top: pct(-t / (b - t)),
        }}
      >
        {picture.render(alt)}
      </span>
    </span>
  )
}

export function FrameEditor({
  picture,
  initial,
  onSave,
  onCancel,
  onChange,
}: {
  picture: Picture
  initial: Framing
  onChange?: (value: Framing) => void
  onSave?: (value: Framing) => void
  onCancel?: () => void
}) {
  const [ratio, setRatio] = useState<Ratio>(() => initial.lock ?? 'Free')
  const [draft, setDraft] = useState<Framing>(() => ({
    ...initial,
    focal: initial.focal && constrain(initial.crop ?? whole, initial.focal),
  }))
  const { crop, focal } = onChange ? initial : draft
  function update(frame: Framing) {
    if (onChange) onChange(frame)
    else setDraft(frame)
  }
  function setFocal(focal?: Focal | undefined) {
    update({ crop, focal })
  }
  const protect = useDragGuard()
  const tap = useRef(false)
  const { width, height } = picture
  const bounds = crop ?? whole
  const { point } = focusInCrop(bounds, focal)
  const [x, y] = point
  const { width: w, height: h } = pixels(bounds, { width, height })

  function reframe(next: Crop) {
    // Keep an explicit point in place until an edge pushes it. Moving back won't pull it along.
    update({ crop: next, focal: focal && constrain(next, focal) })
  }
  function preset(name: Ratio) {
    setRatio(name)
    const aspect = sizes[name]
    if (!aspect) return
    reframe(fitFrame(picture, aspect, bounds))
  }
  function resize({ x, y, width, height }: PercentCrop) {
    const left = clamp(x / 100),
      top = clamp(y / 100)
    const right = clamp((x + width) / 100),
      bottom = clamp((y + height) / 100)
    if (right > left && bottom > top) reframe([left, top, right, bottom])
  }
  return (
    <div className="framing" style={{ '--original': width / height } as CSSProperties}>
      <div className="frame-tools button-group">
        <ScrollingSegments
          label="Aspect ratio"
          options={Object.keys(sizes) as Ratio[]}
          value={ratio}
          onChange={preset}
        />
        <Button
          className="touch-target"
          variant="ghost"
          aria-pressed={!focal}
          onClick={() => setFocal(focal ? undefined : point)}
        >
          <Focus data-icon="inline-start" />
          Auto focus
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="touch-target"
          aria-label="Reset crop"
          title="Reset crop"
          onClick={() => {
            update({ focal })
            setRatio('Free')
          }}
        >
          <RotateCcw />
        </Button>
      </div>
      <div className="frame-body focus">
        <FocusTarget
          point={{ x: x * 100, y: y * 100 }}
          onChange={(p) => setFocal(constrain(bounds, [p.x / 100, p.y / 100]))}
          frame={
            <div
              className="crop-source"
              onPointerDownCapture={(e) => {
                tap.current = e.isPrimary && e.button === 0 && !(e.target as Element).closest('[data-ord]')
                if (e.isPrimary && e.button === 0) protect(e)
              }}
              onClick={(e) => {
                if (!tap.current) return
                const box = e.currentTarget.getBoundingClientRect()
                const point: Focal = [(e.clientX - box.left) / box.width, (e.clientY - box.top) / box.height]
                setFocal(constrain(bounds, point))
              }}
            >
              <ReactCrop
                onDragStart={() => {
                  tap.current = false
                }}
                keepSelection
                ruleOfThirds
                minWidth={40}
                minHeight={40}
                {...(sizes[ratio] !== undefined && { aspect: sizes[ratio] })}
                crop={selection(bounds)}
                onChange={(_, percent) => resize(percent)}
              >
                {picture.render()}
              </ReactCrop>
            </div>
          }
        />
        <div className="framing-preview" role="group" aria-label="Wide, square and portrait previews">
          {[2.5, 1, 0.75].map((aspect) => (
            <Framed
              key={aspect}
              picture={picture}
              crop={previewFrame(picture, { crop: bounds, focal: point }, aspect)}
            />
          ))}
        </div>
      </div>
      {(!w || !h) && <span role="alert">Enlarge the crop to include at least one pixel</span>}
      {onSave && (
        <div className="frame-actions button-group">
          <Button className="touch-target" variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
          <Button
            className="touch-target"
            disabled={!w || !h}
            onClick={() => onSave({ crop, focal, lock: ratio })}
          >
            Save crop
          </Button>
        </div>
      )}
    </div>
  )
}
