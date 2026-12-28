// Ported from Excuse Me's web/src/components/spinner.tsx. The ticks use
// currentColor and CSS keyframes, with a static ring for reduced motion.
/** Tick geometry on the 24 grid, tuned per tick count; `compact` pushes the ticks to the edge for tiny sizes. */
function geometryFor(tickCount: number, compact: boolean) {
  if (compact) {
    if (tickCount <= 8) return { width: 2.8, height: 6.4, top: 0.8 }
    if (tickCount <= 10) return { width: 2.5, height: 6.6, top: 0.7 }
    return { width: 2.2, height: 6.8, top: 0.6 }
  }
  if (tickCount <= 8) return { width: 2.4, height: 5, top: 2.2 }
  if (tickCount <= 10) return { width: 2.2, height: 5.2, top: 2.0 }
  return { width: 2, height: 5.5, top: 1.8 }
}

/** At and below this size the compact geometry is used. */
const COMPACT_MAX_PX = 14

const round = (n: number) => Math.round(n * 10000) / 10000
/** A tick's brightness by how long ago the comet passed it (0 just now, 1 a full turn ago). */
const cometOpacity = (phase: number) => 0.2 + 0.8 * (1 - phase) ** 2

/** One shared keyframe for an even turn: every tick plays it, offset by a negative delay. */
function uniformKeyframes(name: string, tickCount: number) {
  const stops: string[] = []
  for (let k = 0; k < tickCount; k++) stops.push(`${round((k / tickCount) * 100)}%{opacity:${round(cometOpacity(k / tickCount))}}`)
  stops.push('100%{opacity:1}')
  return `@keyframes ${name}{${stops.join('')}}`
}

/**
 * A keyframe per tick for a weighted turn: the sample times are warped so the comet speeds up through
 * the bottom of the turn and slows over the top, which one shared keyframe can't express.
 */
function momentumKeyframes(baseName: string, tickCount: number, momentum: number) {
  const times: number[] = []
  for (let k = 0; k <= tickCount; k++) {
    const t = k / tickCount
    times.push(Math.min(Math.max(t + momentum * Math.sin(2 * Math.PI * t), 0), 1))
  }
  times[0] = 0
  times[times.length - 1] = 1
  const frames: string[] = []
  for (let i = 0; i < tickCount; i++) {
    const stops: string[] = []
    for (const [k, time] of times.entries()) {
      const phase = ((((k % tickCount) - i) % tickCount) + tickCount) % tickCount / tickCount
      stops.push(`${round(time * 100)}%{opacity:${round(cometOpacity(phase))}}`)
    }
    frames.push(`@keyframes ${baseName}-${i}{${stops.join('')}}`)
  }
  return frames.join('')
}

export function Spinner({ size = 24, ticks, duration = 0.68, momentum = 0, label, className }: {
  /** Its size in px. */
  size?: number
  /** How many ticks. Left out, it follows the size: 8 below 20px, 10 below 28px, then 12. */
  ticks?: number
  /** One full turn, in seconds. */
  duration?: number
  /** 0 is an even turn. Up to 0.15 gives the turn weight: quicker through the bottom, slower over the top. */
  momentum?: number
  /** Its name for screen readers. Without one it's hidden. */
  label?: string
  className?: string
}) {
  const tickCount = ticks ?? (size < 20 ? 8 : size < 28 ? 10 : 12)
  // Past about 0.159 the warped times would cross over and the comet would run out of order.
  const weight = Math.min(Math.max(momentum, 0), 0.15)
  const { width, height, top } = geometryFor(tickCount, size <= COMPACT_MAX_PX)
  // Named by their settings, so two spinners with the same settings write the same keyframes.
  const name = weight === 0 ? `spinner-tick-${tickCount}` : `spinner-tick-${tickCount}-m${Math.round(weight * 1000)}`
  const css = (weight === 0 ? uniformKeyframes(name, tickCount) : momentumKeyframes(name, tickCount, weight))
    + '@media (prefers-reduced-motion: reduce){.spinner-tick{animation:none!important}}'
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      {...(label ? { role: 'status', 'aria-label': label } : { 'aria-hidden': true })}
    >
      <style>{css}</style>
      {Array.from({ length: tickCount }, (_, i) => {
        // The resting look, and what Reduce Motion shows: the comet stopped at the top.
        const opacity = round(cometOpacity(((tickCount - i) % tickCount) / tickCount))
        return (
          <rect
            key={i}
            className="spinner-tick"
            x={12 - width / 2}
            y={top}
            width={width}
            height={height}
            rx={width / 2}
            fill="currentColor"
            transform={`rotate(${(i / tickCount) * 360} 12 12)`}
            style={weight === 0
              ? {
                  opacity,
                  animationName: name,
                  animationDuration: `${duration}s`,
                  animationTimingFunction: 'linear',
                  animationIterationCount: 'infinite',
                  animationDelay: `${(i / tickCount - 1) * duration}s`,
                }
              : { opacity, animation: `${name}-${i} ${duration}s linear infinite` }}
          />
        )
      })}
    </svg>
  )
}

export function MediaLoading() {
  return (
    <div className="media-loading">
      <Spinner momentum={0.12} label="Loading media" />
    </div>
  )
}
