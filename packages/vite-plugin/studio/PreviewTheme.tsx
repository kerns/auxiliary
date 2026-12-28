import { useState, useSyncExternalStore } from 'react'
import { Moon, Sun } from 'lucide-react'
import { Button } from '../editor/Button'

const system = window.parent.matchMedia('(prefers-color-scheme: dark)')
function watch(update: () => void) {
  system.addEventListener('change', update)
  return () => system.removeEventListener('change', update)
}

// Follow the device until someone switches the sample page by hand.
export function usePreviewTheme() {
  const preferred = useSyncExternalStore(watch, () => system.matches)
  const [override, set] = useState<boolean>()
  const dark = override ?? preferred
  const label = dark ? 'Light mode' : 'Dark mode'
  const toggle = (
    <Button
      variant="ghost"
      size="icon"
      aria-label={label}
      title={label}
      onClick={() => {
        window.parent.document.body.dataset.theme = dark ? 'light' : 'dark'
        set(!dark)
      }}
    >
      {dark ? <Sun /> : <Moon />}
    </Button>
  )
  return { dark, toggle }
}
