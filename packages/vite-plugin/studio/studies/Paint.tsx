import { useLayoutEffect, useRef, useState } from 'react'
import { RotateCcw, TriangleAlert } from 'lucide-react'
import { Button } from '../../editor/Button'
import { ChangeDot } from '../../editor/ChangeDot'
import { ChipTrack } from '../../editor/ChipTrack'
import { Segments } from '../../editor/Segments'
import { PaintField } from './PaintField'
import { defaults, pickerColor, read, swatch } from './paintValue'
import { textContrast } from './paintContrast'
import './study.css'
import './paint.css'

const samples: [{ label: string; value: string }, ...{ label: string; value: string }[]] = [
  { label: 'Dusk', value: 'linear-gradient(45deg, #1d4e89, 65%, #e88d67)' },
  { label: 'Glow', value: 'radial-gradient(circle, #ffd8a6, 32%, #313259)' },
  { label: 'Pine', value: '#264653' },
  { label: 'Unset', value: '' },
  { label: 'OKLCH', value: 'oklch(0.68 0.14 235)' },
]

const modes = ['Auto', 'Light', 'Dark'] as const
type Mode = (typeof modes)[number]

export default function Paint() {
  const [paint, setPaint] = useState(samples[0].value)
  const [mode, setMode] = useState<Mode>('Auto')
  const [opacity, setOpacity] = useState(100)
  const [title, setTitle] = useState('')
  const [version, reset] = useState(0)
  const copy = useRef<HTMLDivElement>(null)
  const [area, measure] = useState({ width: 0, height: 0, left: 0, top: 0, right: 0, bottom: 0 })
  useLayoutEffect(() => {
    const text = copy.current
    const surface = text?.parentElement
    if (!text || !surface) return
    const update = () => {
      const box = surface.getBoundingClientRect()
      const rect = text.getBoundingClientRect()
      measure({
        width: box.width,
        height: box.height,
        left: rect.left - box.left,
        top: rect.top - box.top,
        right: rect.right - box.left,
        bottom: rect.bottom - box.top,
      })
    }
    const observer = new ResizeObserver(update)
    observer.observe(text)
    observer.observe(surface)
    update()
    return () => observer.disconnect()
  }, [])

  const fill = read(paint) ?? defaults
  const { color, low } = textContrast(
    { ...fill, start: pickerColor(fill.start) ?? defaults.start, end: pickerColor(fill.end) ?? defaults.end },
    area,
    mode,
    opacity,
    pickerColor(title) ?? undefined,
  )
  const ink = !paint && mode === 'Auto' ? 'var(--foreground)' : color
  return (
    <main className="study paint">
      <header>
        <h1>Paint</h1>
        <Button
          variant="outline"
          onClick={() => {
            reset((v) => v + 1)
            setTitle('')
            setPaint(samples[0].value)
            setMode('Auto')
            setOpacity(100)
          }}
        >
          <RotateCcw data-icon="inline-start" aria-hidden="true" />
          Reset
        </Button>
      </header>

      <section className="paint-stage" aria-label="Preview">
        <div className="paint-surface paint-checker">
          <div className="paint-preview" style={swatch(paint)}>
            <div className="paint-copy" ref={copy} style={{ color: ink, opacity: opacity / 100 }}>
              <span className="kicker">Field notes</span>
              <h2 style={{ color: title || undefined }}>The last light</h2>
              <p>North head · September</p>
            </div>
          </div>
        </div>
        <code className="paint-code">{paint || 'unset'}</code>
        <ChipTrack label="Samples" spacing="standard" className="paint-samples">
          {samples.map((sample) => (
            <button
              key={sample.label}
              type="button"
              className="paint-sample"
              aria-pressed={paint === sample.value}
              onClick={() => {
                reset((v) => v + 1)
                setPaint(sample.value)
              }}
            >
              <span className="paint-sample-dot paint-checker" aria-hidden="true">
                <span style={swatch(sample.value)} />
              </span>
              {sample.label}
            </button>
          ))}
        </ChipTrack>
      </section>

      <div className="settings">
        <PaintField
          key={'background-' + version}
          clearable
          label="Background"
          value={paint}
          changed={paint !== samples[0].value}
          onChange={setPaint}
        />
        <div className="paint-text">
          <span>
            Text
            <ChangeDot changed={mode !== 'Auto'} />
          </span>
          <Segments compact label="Text color" options={modes} value={mode} onChange={setMode} />
        </div>
        <PaintField
          key={'title-' + version}
          clearable
          label="Title"
          value={title}
          modes={['Solid']}
          inherited={paint || mode !== 'Auto' ? color : undefined}
          onChange={setTitle}
          changed={!!title}
        />
        <label className="paint-opacity">
          <span>
            Opacity
            <ChangeDot changed={opacity !== 100} />
          </span>
          <span aria-hidden="true">{opacity}%</span>
          <input
            aria-label="Text opacity"
            type="range"
            min={0}
            max={100}
            value={opacity}
            aria-valuetext={opacity + '%'}
            onChange={(e) => setOpacity(e.target.valueAsNumber)}
          />
        </label>
        <small className="paint-contrast" role="status">
          {paint && low && (
            <>
              <TriangleAlert size={14} />
              Text may be hard to read
            </>
          )}
        </small>
      </div>
    </main>
  )
}
