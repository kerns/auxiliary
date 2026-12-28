import { useState } from 'react'
import { Field } from '@base-ui/react/field'
import { Check, Copy, RotateCcw, SlidersHorizontal } from 'lucide-react'
import { Button } from '../../editor/Button'
import { ChangeDot } from '../../editor/ChangeDot'
import { CopyButton } from '../../editor/ContextButton'
import { FocusTextArea } from '../../editor/FocusField'
import { Choice, Toggle } from '../../editor/Options'
import { FieldInput } from '../FieldInput'
import { InlineLayout } from './InlineLayout'
import {
  definition,
  layouts,
  type BooleanFieldName,
  type FieldName,
  type Layout,
  type LayoutName,
  type Placement,
  type Story,
} from './layout'
import './study.css'
import './designer.css'

const original: Story = {
  title: 'The last light',
  intro: 'Three islands, two boats and a week on foot.',
  date: '2026-09-18',
  section: 'Coast',
  featured: false,
  badge: '',
}
const labels: Record<FieldName, string> = {
  title: 'Title',
  intro: 'Intro',
  date: 'Date',
  section: 'Section',
  featured: 'Featured',
  badge: 'Badge',
}
const names = Object.keys(layouts) as LayoutName[]

export default function Designer() {
  // Values and layouts never share state, so arranging a form cannot change its content.
  const [story, setStory] = useState(original)
  const [plans, setPlans] = useState<Record<LayoutName, Layout>>(layouts)
  const [name, choose] = useState<LayoutName>('grouped')
  const [arranging, arrange] = useState(false)
  const layout = plans[name]
  const placements = layout.groups.flatMap((group) => group.fields)

  function isDirty(key: FieldName) {
    return story[key] !== original[key]
  }
  function visible(item: Placement) {
    return !item.when || !!story[item.when]
  }
  function hiddenChanges(controller: BooleanFieldName) {
    return placements.filter((item) => item.when === controller && !visible(item) && isDirty(item.field))
  }

  function bind<K extends FieldName>(key: K) {
    return {
      label: labels[key],
      value: story[key],
      changed: isDirty(key),
      onChange: (value: Story[K]) => setStory((now) => ({ ...now, [key]: value })),
    }
  }
  function control(key: FieldName) {
    if (key === 'featured') {
      const hidden = hiddenChanges(key)
      return (
        <>
          <div
            className="designer-hidden-change"
            data-hidden-change={hidden.length ? hidden.map(({ field }) => field).join(' ') : undefined}
            role="status"
          >
            {hidden.length > 0 && (
              <>
                <ChangeDot changed />
                <span>
                  Hidden change
                  <span className="sr-only">: {hidden.map(({ field }) => labels[field]).join(', ')}</span>
                </span>
              </>
            )}
          </div>
          <Toggle {...bind(key)} />
        </>
      )
    }
    if (key === 'section') return <Choice options={['Coast', 'Islands', 'Inland']} {...bind(key)} />
    const { label, value, changed, onChange } = bind(key)
    return (
      <Field.Root data-slot="field">
        <Field.Label>
          {label}
          <ChangeDot changed={changed} />
        </Field.Label>
        {key === 'intro' ? (
          <FocusTextArea label={label} rows={3} value={value} onValueChange={onChange} />
        ) : (
          <FieldInput
            label={label.toLowerCase()}
            type={key === 'date' ? 'date' : 'text'}
            value={value}
            onChange={onChange}
          />
        )}
        {changed && <Field.Description className="sr-only">Unsaved change</Field.Description>}
      </Field.Root>
    )
  }

  const source = definition(name, layout)
  return (
    <main className="study designer">
      <header>
        <h1>Story details</h1>
        <Button
          className="touch-target"
          variant="outline"
          aria-expanded={arranging}
          aria-controls="designer-layout"
          onClick={() => arrange(!arranging)}
        >
          {arranging ? <Check data-icon="inline-start" /> : <SlidersHorizontal data-icon="inline-start" />}
          {arranging ? 'Done' : 'Arrange'}
        </Button>
      </header>
      <div className="designer-form" id="designer-layout">
        <div className="designer-switch" role="group" aria-label="Layout">
          {names.map((key) => (
            <Button
              key={key}
              className="touch-target"
              variant="ghost"
              aria-pressed={key === name}
              onClick={() => choose(key)}
            >
              {plans[key].label}
            </Button>
          ))}
        </div>
        <InlineLayout
          key={name}
          groups={layout.groups}
          arranging={arranging}
          setGroups={(groups) => setPlans({ ...plans, [name]: { ...layout, groups } })}
          changed={isDirty}
          label={(key) => labels[key]}
          control={control}
          visible={visible}
        />
      </div>
      {arranging && (
        <div className="designer-source">
          <div>
            <h2>Definition</h2>
            <Button
              className="touch-target"
              variant="ghost"
              disabled={source === definition(name, layouts[name])}
              onClick={() => setPlans((now) => ({ ...now, [name]: layouts[name] }))}
            >
              <RotateCcw data-icon="inline-start" />
              Reset layout
            </Button>
            <CopyButton
              icon={Copy}
              label="Copy layout definition"
              text={source}
              success="Definition copied"
              failure="Couldn’t copy definition"
            />
          </div>
          <pre>{source}</pre>
        </div>
      )}
    </main>
  )
}
