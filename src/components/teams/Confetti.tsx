import { useState, type CSSProperties } from 'react'

/**
 * One-shot burst of mirror confetti and sparkles from the centre.
 * Pure CSS (see .confetti-piece in index.css); hidden under reduced motion.
 */
export function Confetti({ colors, count = 60 }: { colors: string[]; count?: number }) {
  // Random layout is made once, when the burst mounts.
  const [pieces] = useState(() =>
      Array.from({ length: count }, (_, i) => {
        const angle = Math.random() * Math.PI * 2
        const dist = 30 + Math.random() * 45 // vmin
        return {
          key: i,
          sparkle: i % 5 === 0,
          style: {
            '--dx': `${Math.cos(angle) * dist}vmin`,
            '--dy': `${Math.sin(angle) * dist - 10}vmin`,
            '--rot': `${Math.random() * 720 - 360}deg`,
            '--delay': `${Math.random() * 0.15}s`,
            '--dur': `${1.4 + Math.random() * 0.9}s`,
            background: i % 5 === 0 ? undefined : i % 3 === 0 ? '#C9D1DB' : colors[i % colors.length],
            width: `${6 + Math.random() * 8}px`,
            height: `${4 + Math.random() * 6}px`,
          } as CSSProperties,
        }
      }),
  )

  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden motion-reduce:hidden">
      {pieces.map((p) =>
        p.sparkle ? (
          <svg key={p.key} viewBox="0 0 24 24" className="confetti-piece h-6 w-6" style={{ ...p.style, width: 22, height: 22 }}>
            <path d="M12 0 C13 8 16 11 24 12 C16 13 13 16 12 24 C11 16 8 13 0 12 C8 11 11 8 12 0 Z" fill="#fff" stroke="#0B1F66" strokeWidth="1.2" />
          </svg>
        ) : (
          <span key={p.key} className="confetti-piece rounded-[2px] border border-navy/30" style={p.style} />
        ),
      )}
    </div>
  )
}
