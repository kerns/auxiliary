import { useState } from 'react'
import { Field } from '@base-ui/react/field'
import { RotateCcw } from 'lucide-react'
import { Button } from '../../editor/Button'
import { ChangeDot } from '../../editor/ChangeDot'
import { FieldInput } from '../FieldInput'
import { Choice, Toggle } from '../../editor/Options'
import './study.css'
import '../grid.css'

const original = { title: 'The last light', date: '2026-09-18', section: 'Coast', featured: false }
export default function Fields() {
  const [story, set] = useState({ ...original, section: 'Islands', featured: true })
  function bind<K extends keyof typeof story>(key: K) {
    return {
      value: story[key],
      changed: story[key] !== original[key],
      onChange: (value: (typeof story)[K]) => set({ ...story, [key]: value }),
    }
  }
  const dirty = Object.keys(original).some((key) => bind(key as keyof typeof story).changed)
  return (
    <main className="study fields">
      <header>
        <h1>Story details</h1>
        <Button variant="outline" disabled={!dirty} onClick={() => set(original)}>
          <RotateCcw data-icon="inline-start" />
          Reset
        </Button>
      </header>
      <div className="field-grid">
        {(['title', 'date'] as const).map((key) => {
          const { value, changed, onChange } = bind(key)
          return (
            <Field.Root key={key} data-slot="field" className={key === 'title' ? 'wide' : undefined}>
              <Field.Label>
                {key === 'title' ? 'Title' : 'Date'}
                <ChangeDot changed={changed} />
              </Field.Label>
              <FieldInput
                label={key === 'title' ? 'title' : 'date'}
                error={key === 'title' ? (value.trim() ? '' : 'Enter a title') : undefined}
                type={key === 'title' ? 'text' : 'date'}
                value={value}
                onChange={onChange}
              />
              {changed && <Field.Description className="sr-only">Unsaved change</Field.Description>}
            </Field.Root>
          )
        })}
        <Choice label="Section" options={['Coast', 'Islands', 'Inland']} {...bind('section')} />
        <Toggle label="Featured" {...bind('featured')} />
      </div>
    </main>
  )
}
