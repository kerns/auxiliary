import { createContext, useLayoutEffect, useState } from 'react'
import type { MediaTheme } from '../src/theme'

// Closing the editor ends local previews without unmounting drafts.
export const PreviewTheme = createContext<MediaTheme | null>('light')

const preference = 'auxiliary:appearance'
type Mode = 'Auto' | 'Light' | 'Dark'

function readMode(): Mode {
  try {
    const saved = localStorage.getItem(preference)
    if (saved === 'Light' || saved === 'Dark') return saved
  } catch {
    // The editor can still switch themes when storage is unavailable.
  }
  return 'Auto'
}

export type Appearance = ReturnType<typeof useSiteTheme>

// Read the host's public theme signals without sharing its styles or React tree.
export function useSiteTheme(open: boolean) {
  const [mode, setMode] = useState(readMode)
  const [siteTheme, setSiteTheme] = useState<MediaTheme>('light')
  const theme = !open || mode === 'Auto' ? siteTheme : mode === 'Dark' ? 'dark' : 'light'
  function choose(next: Mode) {
    setMode(next)
    try {
      if (next === 'Auto') localStorage.removeItem(preference)
      else localStorage.setItem(preference, next)
    } catch {
      // Keep the choice for this session.
    }
  }
  useLayoutEffect(() => {
    function changed(event: StorageEvent) {
      if (event.key === preference || event.key === null) setMode(readMode())
    }
    window.addEventListener('storage', changed)
    return () => window.removeEventListener('storage', changed)
  }, [])
  useLayoutEffect(() => {
    const host = window.parent
    const { documentElement: html, body } = host.document
    const system = host.matchMedia('(prefers-color-scheme: dark)')

    function readSiteTheme() {
      for (const root of [body, html]) {
        if (root.matches('[data-theme="dark"], .dark')) return 'dark'
        if (root.matches('[data-theme="light"], .light')) return 'light'
      }
      const scheme = host.getComputedStyle(body).colorScheme
      if (scheme === 'dark' || scheme === 'light') return scheme
      return system.matches ? 'dark' : 'light'
    }

    function sync() {
      setSiteTheme(readSiteTheme())
    }
    sync()
    const observer = new MutationObserver(sync)
    for (const root of [html, body]) {
      observer.observe(root, { attributeFilter: ['class', 'data-theme', 'style'] })
    }
    system.addEventListener('change', sync)
    return () => {
      observer.disconnect()
      system.removeEventListener('change', sync)
    }
  }, [])
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme
    // Browsers paint an opaque canvas behind a transparent frame when the
    // embedding element and its document disagree about the color scheme.
    const frame = window.frameElement as HTMLIFrameElement | null
    if (frame) frame.style.colorScheme = theme
  }, [theme])
  return { theme, siteTheme, mode, choose }
}
