import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { AnimatePresence, motion, useReducedMotion, type Variants } from 'motion/react'

// Browse, the picture opened from it, and browse again to replace one use.
export type Depth = 0 | 1 | 2
type Trip = { way: -1 | 0 | 1; shift: number; top: number }

const distance = 56
const slide = { duration: 0.34, ease: [0.4, 0, 0.2, 1] } as const
const variants: Variants = {
  away: ({ way }: Trip) => ({ opacity: 0, x: way * distance, y: 0 }),
  here: {
    opacity: 1,
    x: 0,
    y: 0,
    transition: { x: slide, y: { duration: 0 }, opacity: { delay: 0.04, duration: 0.16, ease: 'linear' } },
  },
  // The page scrolls at once, so the level leaving makes up the difference.
  gone: ({ way, shift }: Trip) => ({
    opacity: 0,
    x: way * -distance,
    y: shift,
    transition: { x: slide, y: { duration: 0 }, opacity: { duration: 0.12, ease: 'linear' } },
  }),
}

/** Remembers where each level was scrolled to. Wide layouts show both and never travel. */
export function useTravel(depth: Depth, wide: boolean) {
  const kept = useRef({ browse: 0, detail: 0 })
  const [trip, setTrip] = useState<Trip>()
  useLayoutEffect(() => {
    if (trip) window.scrollTo({ top: trip.top, behavior: 'instant' })
  }, [trip])
  function travel(to: Depth) {
    if (wide || to === depth) return
    const from = window.scrollY
    kept.current[depth === 1 ? 'detail' : 'browse'] = from
    if (depth === 0) kept.current.detail = 0
    const top = kept.current[to === 1 ? 'detail' : 'browse']
    setTrip({ way: to > depth ? 1 : -1, shift: top - from, top })
  }
  return { trip, travel }
}

/** AnimatePresence makes the level on its way out inert. */
export function Levels({
  trip = { way: 0, shift: 0, top: 0 },
  wide,
  browse,
  detail,
}: {
  trip?: Trip | undefined
  wide: boolean
  browse?: ReactNode
  detail?: ReactNode
}) {
  const still = useReducedMotion()
  const custom: Trip = still || wide ? { ...trip, way: 0 } : trip
  const motionProps = { custom, variants, initial: 'away', animate: 'here', exit: 'gone' }
  return (
    <div className="levels">
      <AnimatePresence initial={false} mode="popLayout" custom={custom}>
        {browse && (
          <motion.div key="browse" className="level" data-level="browse" {...motionProps}>
            {browse}
          </motion.div>
        )}
        {detail && (
          <motion.div key="detail" className="level" data-level="detail" {...motionProps}>
            {detail}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
