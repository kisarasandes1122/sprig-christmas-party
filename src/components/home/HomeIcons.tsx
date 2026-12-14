/** Decorative icons for the home page. All aria-hidden: nearby text carries the meaning. */
type P = { className?: string }

const stroke = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
}

export const CalendarIcon = ({ className }: P) => (
  <svg viewBox="0 0 24 24" className={className} {...stroke}>
    <rect x="3" y="5" width="18" height="16" rx="3" />
    <path d="M3 10h18M8 3v4M16 3v4" />
    <path d="M12 13.2l.9 1.8 2 .3-1.45 1.4.35 2-1.8-.95-1.8.95.35-2L9.1 15.3l2-.3z" fill="currentColor" strokeWidth="1" />
  </svg>
)

export const ClockIcon = ({ className }: P) => (
  <svg viewBox="0 0 24 24" className={className} {...stroke}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3.5 2" />
  </svg>
)

export const PinIcon = ({ className }: P) => (
  <svg viewBox="0 0 24 24" className={className} {...stroke}>
    <path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z" />
    <circle cx="12" cy="9.5" r="2.5" />
  </svg>
)

/** Cluster of sequins. */
export const SequinIcon = ({ className }: P) => (
  <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
    {[
      [14, 14, 8, '#1E5BFF'],
      [32, 12, 6, '#C9D1DB'],
      [26, 28, 9, '#FFFFFF'],
      [12, 34, 6, '#C9D1DB'],
      [38, 32, 6, '#1E5BFF'],
    ].map(([cx, cy, r, fill], i) => (
      <g key={i}>
        <circle cx={cx} cy={cy} r={r} fill={fill as string} stroke="#0B1F66" strokeWidth="2" />
        <circle cx={cx as number} cy={cy as number} r={1.6} fill="#0B1F66" />
      </g>
    ))}
  </svg>
)

/** Bell-bottom flares. */
export const FlaresIcon = ({ className }: P) => (
  <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
    <path
      d="M15 4h18l1 12-3 6 9 20H28l-4-16-4 16H8l9-20-3-6z"
      fill="#1E5BFF"
      stroke="#0B1F66"
      strokeWidth="2"
      strokeLinejoin="round"
    />
    <path d="M15 9h18" stroke="#0B1F66" strokeWidth="2" />
    <path d="M24 9v8" stroke="#C9D1DB" strokeWidth="2" strokeLinecap="round" />
  </svg>
)

/** Shirt with a huge 70s collar. */
export const CollarIcon = ({ className }: P) => (
  <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
    <path
      d="M17 6l-9 5-5 12 7 3v18h28V26l7-3-5-12-9-5z"
      fill="#FFFFFF"
      stroke="#0B1F66"
      strokeWidth="2"
      strokeLinejoin="round"
    />
    <path d="M17 6l7 10L10 26l2-14zM31 6l-7 10 14 10-2-14z" fill="#1E5BFF" stroke="#0B1F66" strokeWidth="2" strokeLinejoin="round" />
    <path d="M24 16v26" stroke="#0B1F66" strokeWidth="2" />
    <circle cx="24" cy="24" r="1.4" fill="#0B1F66" />
    <circle cx="24" cy="32" r="1.4" fill="#0B1F66" />
  </svg>
)

export const DownloadIcon = ({ className }: P) => (
  <svg viewBox="0 0 24 24" className={className} {...stroke}>
    <path d="M12 4v11M7 10l5 5 5-5M5 20h14" />
  </svg>
)

export const ArrowIcon = ({ className }: P) => (
  <svg viewBox="0 0 24 24" className={className} {...stroke}>
    <path d="M5 12h14M13 6l6 6-6 6" />
  </svg>
)
