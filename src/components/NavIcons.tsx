/** Simple stroke icons for the navigation. Decorative; labels carry the meaning. */
type IconProps = { className?: string }

const base = {
  width: 24,
  height: 24,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
}

export const HomeIcon = ({ className }: IconProps) => (
  <svg {...base} className={className}>
    <circle cx="12" cy="13" r="7" />
    <path d="M12 2v4M5 13h14M12 6c-2.5 2-2.5 12 0 14M12 6c2.5 2 2.5 12 0 14" />
  </svg>
)

export const TeamsIcon = ({ className }: IconProps) => (
  <svg {...base} className={className}>
    <circle cx="9" cy="8" r="3.2" />
    <circle cx="17" cy="9.5" r="2.5" />
    <path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M15 14.5c3 0 6 1.8 6 5.5" />
  </svg>
)

export const ScoresIcon = ({ className }: IconProps) => (
  <svg {...base} className={className}>
    <path d="M4 20V13h4v7M10 20V8h4v12M16 20v-9h4v9M3 20h18" />
  </svg>
)

export const VoteIcon = ({ className }: IconProps) => (
  <svg {...base} className={className}>
    <path d="M12 3l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.4 6.8 19.1l1-5.8L3.5 9.2l5.9-.9z" />
  </svg>
)

export const PongIcon = ({ className }: IconProps) => (
  <svg {...base} className={className}>
    <path d="M6 9h12l-1.6 11H7.6z" />
    <path d="M7 13h10" />
    <circle cx="12" cy="4" r="2" />
  </svg>
)

export const PhotosIcon = ({ className }: IconProps) => (
  <svg {...base} className={className}>
    <rect x="3" y="6" width="18" height="14" rx="3" />
    <path d="M8 6l1.5-2h5L16 6" />
    <circle cx="12" cy="13" r="3.5" />
  </svg>
)

export const AdminIcon = ({ className }: IconProps) => (
  <svg {...base} className={className}>
    <rect x="5" y="11" width="14" height="10" rx="2" />
    <path d="M8 11V8a4 4 0 0 1 8 0v3" />
  </svg>
)
