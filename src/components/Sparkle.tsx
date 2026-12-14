import type { CSSProperties } from 'react'

type SparkleProps = {
  size?: number
  color?: 'navy' | 'white' | 'electric'
  className?: string
  style?: CSSProperties
  /** Twinkle animation (respects prefers-reduced-motion). */
  twinkle?: boolean
}

const fills = { navy: '#0b1f66', white: '#ffffff', electric: '#1e5bff' } as const

/** 4-point sparkle star from the poster. Decorative only. */
export function Sparkle({ size = 24, color = 'navy', className = '', style, twinkle = true }: SparkleProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      aria-hidden="true"
      className={`${twinkle ? 'animate-twinkle' : ''} ${className}`}
      style={style}
    >
      <path
        d="M12 0 C13 8 16 11 24 12 C16 13 13 16 12 24 C11 16 8 13 0 12 C8 11 11 8 12 0Z"
        fill={fills[color]}
        stroke={color === 'white' ? '#0b1f66' : 'none'}
        strokeWidth={color === 'white' ? 0.8 : 0}
      />
    </svg>
  )
}

type Placement = { top: string; left: string; size: number; color: SparkleProps['color']; delay: number }

const placements: Placement[] = [
  { top: '8%', left: '6%', size: 26, color: 'navy', delay: 0 },
  { top: '18%', left: '88%', size: 34, color: 'white', delay: 0.6 },
  { top: '42%', left: '3%', size: 18, color: 'white', delay: 1.2 },
  { top: '60%', left: '92%', size: 22, color: 'navy', delay: 0.3 },
  { top: '78%', left: '10%', size: 30, color: 'white', delay: 1.8 },
  { top: '88%', left: '80%', size: 20, color: 'navy', delay: 0.9 },
  { top: '30%', left: '72%', size: 14, color: 'navy', delay: 2.1 },
]

/** Scatter of sparkles for a section background. */
export function SparkleField({ className = '' }: { className?: string }) {
  return (
    <div className={`pointer-events-none absolute inset-0 overflow-hidden ${className}`} aria-hidden="true">
      {placements.map((p, i) => (
        <Sparkle
          key={i}
          size={p.size}
          color={p.color}
          className="absolute"
          style={{ top: p.top, left: p.left, animationDelay: `${p.delay}s` }}
        />
      ))}
    </div>
  )
}
