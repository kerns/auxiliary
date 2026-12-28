import { useState } from 'react'
import { MarkdownField } from '../MarkdownField'
import { Button } from '../../editor/Button'
import './study.css'

const original =
  '## Between islands\n\nWe caught the first ferry just before sunrise. From the upper deck, we watched the lights disappear into the mist.\n\nBy noon we had walked **six miles** along the coast.\n\n- A folded map\n- Two apples\n- A thermos of coffee'
export default function Writing() {
  const [value, set] = useState(original)
  return (
    <main className="study writing">
      <header>
        <h1>Writing</h1>
        <Button variant="outline" disabled={value === original} onClick={() => set(original)}>
          Reset
        </Button>
      </header>
      <MarkdownField value={value} change={set} changed={value !== original} />
    </main>
  )
}
