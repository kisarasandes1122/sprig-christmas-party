import { useId } from 'react'

type DiscoBallProps = {
  /** Rendered width/height in px (the SVG scales). */
  size?: number
  className?: string
}

/**
 * Mirror-tile disco ball. The tile layer slides horizontally to suggest
 * rotation; the sphere outline and highlight stay put. Animation is
 * disabled automatically under prefers-reduced-motion (see index.css).
 */
export function DiscoBall({ size = 220, className = '' }: DiscoBallProps) {
  const id = useId().replace(/:/g, '')
  const rows = 9
  const cols = 18
  const tile = 200 / rows

  const tiles: { x: number; y: number; shade: string }[] = []
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols * 2; c++) {
      // Deterministic pseudo-random shade per tile.
      const n = (r * 31 + c * 17) % 7
      const shade = ['#ffffff', '#eef2f7', '#c9d1db', '#9aa6b5', '#dfe6ef', '#1e5bff', '#c9d1db'][n]
      tiles.push({ x: c * tile, y: r * tile, shade })
    }
  }

  return (
    <div className={className} style={{ width: size }} aria-hidden="true">
      {/* string */}
      <div className="mx-auto h-10 w-[2px] bg-navy" />
      <svg viewBox="0 0 200 200" width={size} height={size} className="block">
        <defs>
          <clipPath id={`clip-${id}`}>
            <circle cx="100" cy="100" r="96" />
          </clipPath>
          <radialGradient id={`shade-${id}`} cx="35%" cy="30%" r="75%">
            <stop offset="0" stopColor="#fff" stopOpacity="0.9" />
            <stop offset="0.45" stopColor="#fff" stopOpacity="0" />
            <stop offset="1" stopColor="#0b1f66" stopOpacity="0.55" />
          </radialGradient>
        </defs>
        <g clipPath={`url(#clip-${id})`}>
          <g className="disco-tiles">
            {tiles.map((t, i) => (
              <rect
                key={i}
                x={t.x + 0.8}
                y={t.y + 0.8}
                width={tile - 1.6}
                height={tile - 1.6}
                fill={t.shade}
                stroke="#0b1f66"
                strokeOpacity="0.25"
                strokeWidth="0.6"
              />
            ))}
          </g>
          <circle cx="100" cy="100" r="96" fill={`url(#shade-${id})`} />
        </g>
        <circle cx="100" cy="100" r="96" fill="none" stroke="#0b1f66" strokeWidth="4" />
        {/* glints */}
        <path d="M62 52 l3 -10 3 10 10 3 -10 3 -3 10 -3 -10 -10 -3z" fill="#fff" className="animate-twinkle" />
      </svg>
      <style>{`
        .disco-tiles { animation: disco-slide 6s linear infinite; }
        @keyframes disco-slide { from { transform: translateX(0); } to { transform: translateX(-${(cols * tile).toFixed(2)}px); } }
      `}</style>
    </div>
  )
}
