import { Moon, Sun, SunMoon } from 'lucide-react'
import { Button } from './Button'
import type { Appearance } from './useSiteTheme'

const modes = {
  Auto: { icon: SunMoon, next: 'Light' },
  Light: { icon: Sun, next: 'Dark' },
  Dark: { icon: Moon, next: 'Auto' },
} as const

export function ThemeButton({ appearance }: { appearance: Appearance }) {
  const { mode, choose } = appearance
  const { icon: Icon, next } = modes[mode]
  const label = `Editor theme · ${mode} · Switch to ${next}`
  return (
    <Button
      variant="ghost"
      size="icon"
      className="touch-target"
      aria-label={label}
      title={label}
      onClick={() => choose(next)}
    >
      <Icon size={16} aria-hidden="true" />
    </Button>
  )
}
