import { useImperativeHandle, useRef, type Ref } from 'react'
import { inkOn } from '../../lib/color'
import type { Team } from '../../lib/database.types'
import { easeOutCubic, landingRotation, sliceDeg, spinDurationMs, wheelLabel } from '../../lib/wheel'

export type TeamWheelHandle = {
  /**
   * Turn the wheel so `teamId`'s slice stops under the pointer. The team must
   * already be decided (by assign_team); this only reveals it.
   */
  spinTo: (teamId: number, opts?: { onTick?: () => void }) => Promise<void>
}

type Props = {
  teams: Team[]
  /** Teams that can't be landed on this round (already one bigger). */
  full?: Set<number>
  ref?: Ref<TeamWheelHandle>
  className?: string
}

const R = 100 // wheel radius in SVG units

const labelCache = new Map<string, ReturnType<typeof wheelLabel>>()
const label = (name: string) => {
  let v = labelCache.get(name)
  if (!v) labelCache.set(name, (v = wheelLabel(name)))
  return v
}
const point = (deg: number, r: number) => {
  const a = (deg * Math.PI) / 180
  return `${(r * Math.sin(a)).toFixed(3)} ${(-r * Math.cos(a)).toFixed(3)}`
}

function slicePath(i: number, n: number) {
  const s = sliceDeg(n)
  const a0 = i * s - s / 2
  const a1 = i * s + s / 2
  return `M0 0 L${point(a0, R)} A${R} ${R} 0 0 1 ${point(a1, R)} Z`
}

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

export function TeamWheel({ teams, full, ref, className = '' }: Props) {
  const spinner = useRef<SVGGElement>(null)
  const rotation = useRef(0)
  const n = teams.length

  function setRotation(deg: number) {
    rotation.current = deg
    spinner.current?.setAttribute('transform', `rotate(${deg.toFixed(3)})`)
    spinner.current?.closest('svg')?.setAttribute('data-rotation', deg.toFixed(3))
  }

  useImperativeHandle(ref, () => ({
    spinTo(teamId, opts) {
      const index = teams.findIndex((t) => t.id === teamId)
      if (index === -1) return Promise.reject(new Error(`Team ${teamId} is not on the wheel`))
      const from = rotation.current
      const to = landingRotation(from, index, n, Math.random() * 2 - 1, 5 + Math.floor(Math.random() * 2))
      if (reducedMotion()) {
        setRotation(to)
        return Promise.resolve()
      }
      const duration = spinDurationMs()
      const s = sliceDeg(n)
      let lastSlice = Math.floor((from + s / 2) / s)
      return new Promise<void>((resolve) => {
        const start = performance.now()
        const frame = (now: number) => {
          const t = Math.min(1, (now - start) / duration)
          const deg = from + (to - from) * easeOutCubic(t)
          setRotation(deg)
          const slice = Math.floor((deg + s / 2) / s)
          if (slice !== lastSlice) {
            lastSlice = slice
            opts?.onTick?.()
          }
          if (t < 1) requestAnimationFrame(frame)
          else resolve()
        }
        requestAnimationFrame(frame)
      })
    },
  }))

  const bulbs = Array.from({ length: 20 }, (_, i) => i * 18)

  return (
    <svg
      viewBox="-122 -128 244 250"
      className={`block h-auto w-full select-none ${className}`}
      role="img"
      aria-label={`Team wheel: ${teams.map((t) => t.name).join(', ')}`}
      data-rotation="0"
    >
      <defs>
        <pattern id="wheel-tiles" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(12)">
          <rect width="9" height="9" fill="none" stroke="#fff" strokeOpacity="0.28" strokeWidth="0.8" />
        </pattern>
        <radialGradient id="wheel-shine" cx="35%" cy="30%" r="75%">
          <stop offset="0" stopColor="#fff" stopOpacity="0.45" />
          <stop offset="0.45" stopColor="#fff" stopOpacity="0.08" />
          <stop offset="1" stopColor="#0B1F66" stopOpacity="0.25" />
        </radialGradient>
        <radialGradient id="wheel-hub" cx="38%" cy="32%" r="70%">
          <stop offset="0" stopColor="#fff" />
          <stop offset="0.55" stopColor="#C9D1DB" />
          <stop offset="1" stopColor="#6E7B8F" />
        </radialGradient>
        <linearGradient id="wheel-pointer" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff" />
          <stop offset="0.5" stopColor="#C9D1DB" />
          <stop offset="1" stopColor="#8E9AAB" />
        </linearGradient>
      </defs>

      {/* Rim with bulbs */}
      <circle r={R + 12} fill="#0B1F66" />
      <circle r={R + 12} fill="none" stroke="#1E5BFF" strokeWidth="2" />
      {bulbs.map((deg, i) => (
        <circle
          key={deg}
          cx={(R + 6) * Math.sin((deg * Math.PI) / 180)}
          cy={-(R + 6) * Math.cos((deg * Math.PI) / 180)}
          r="2.6"
          fill={i % 2 ? '#C9D1DB' : '#fff'}
          className="motion-safe:animate-twinkle"
          style={{ animationDelay: `${(i % 4) * 0.35}s`, transformBox: 'fill-box', transformOrigin: 'center' }}
        />
      ))}

      <g ref={spinner} transform="rotate(0)">
        {teams.map((t, i) => {
          const isFull = full?.has(t.id) ?? false
          const fill = isFull ? '#C9D1DB' : t.color
          const ink = isFull ? '#0B1F66' : inkOn(t.color)
          const centre = i * sliceDeg(n)
          return (
            <g key={t.id} data-team-id={t.id} opacity={isFull ? 0.75 : 1}>
              <path d={slicePath(i, n)} fill={fill} />
              <path d={slicePath(i, n)} fill="url(#wheel-tiles)" />
              <g transform={`rotate(${centre})`}>
                <text
                  textAnchor="middle"
                  fill={ink}
                  fillOpacity={isFull ? 0.55 : 1}
                  stroke={ink === '#FFFFFF' ? '#0B1F66' : 'none'}
                  strokeWidth="2.4"
                  paintOrder="stroke"
                  style={{ font: `italic 900 ${label(t.name).size}px "Playfair Display", Georgia, serif` }}
                >
                  {label(t.name).lines.map((line, k) => (
                    <tspan key={k} x="0" y={-R + 30 + k * label(t.name).size * 1.05}>
                      {line}
                    </tspan>
                  ))}
                </text>
                {isFull && (
                  <text
                    y={-R + 62}
                    textAnchor="middle"
                    fill="#0B1F66"
                    style={{ font: '800 7px Montserrat, sans-serif', letterSpacing: '0.3em' }}
                  >
                    FULL
                  </text>
                )}
              </g>
            </g>
          )
        })}
        {/* Slice dividers */}
        {teams.map((t, i) => (
          <line
            key={`d${t.id}`}
            x1="0"
            y1="0"
            x2={R * Math.sin(((i * sliceDeg(n) + sliceDeg(n) / 2) * Math.PI) / 180)}
            y2={-R * Math.cos(((i * sliceDeg(n) + sliceDeg(n) / 2) * Math.PI) / 180)}
            stroke="#fff"
            strokeWidth="2.2"
          />
        ))}
        <circle r={R} fill="url(#wheel-shine)" pointerEvents="none" />
        <circle r={R} fill="none" stroke="#0B1F66" strokeWidth="2.5" />
      </g>

      {/* Disco-ball hub (doesn't need to turn) */}
      <circle r="19" fill="url(#wheel-hub)" stroke="#0B1F66" strokeWidth="2.5" />
      <g stroke="#0B1F66" strokeOpacity="0.35" strokeWidth="0.7" fill="none">
        <ellipse rx="19" ry="6" />
        <ellipse rx="19" ry="13" />
        <ellipse rx="6" ry="19" />
        <ellipse rx="13" ry="19" />
      </g>
      <path d="M-6 -9 l2 -5 l2 5 l5 2 l-5 2 l-2 5 l-2 -5 l-5 -2 z" fill="#fff" />

      {/* Fixed pointer at the top */}
      <g transform={`translate(0 ${-R - 4})`}>
        <path d="M-15 -20 H15 L0 12 Z" fill="url(#wheel-pointer)" stroke="#0B1F66" strokeWidth="3" strokeLinejoin="round" />
        <circle cy="-11" r="3.2" fill="#1E5BFF" stroke="#0B1F66" strokeWidth="1.5" />
      </g>
    </svg>
  )
}
