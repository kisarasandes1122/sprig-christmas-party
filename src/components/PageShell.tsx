import type { ComponentType } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router'
import { EVENT } from '../config/event'
import { OfflineBanner } from './ConnectionBanner'
import { ErrorBoundary } from './ErrorBoundary'
import { AdminIcon, HomeIcon, PhotosIcon, PongIcon, ScoresIcon, TeamsIcon, VoteIcon } from './NavIcons'
import { Sparkle } from './Sparkle'

type NavItem = { to: string; label: string; Icon: ComponentType<{ className?: string }>; mobile: boolean }

/**
 * Public sections. The mobile tab bar has room for 5: Beer Pong is reached from
 * the Scores page there. /admin stays out of the mobile tab bar on purpose.
 */
const NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'Home', Icon: HomeIcon, mobile: true },
  { to: '/teams', label: 'Teams', Icon: TeamsIcon, mobile: true },
  { to: '/scores', label: 'Scores', Icon: ScoresIcon, mobile: true },
  { to: '/beer-pong', label: 'Beer Pong', Icon: PongIcon, mobile: false },
  { to: '/vote', label: 'Vote', Icon: VoteIcon, mobile: true },
  { to: '/photos', label: 'Photos', Icon: PhotosIcon, mobile: true },
]

function TopNav() {
  return (
    <header className="sticky top-0 z-40 border-b-2 border-navy bg-cream pt-[env(safe-area-inset-top)]">
      <OfflineBanner />
      <nav className="mx-auto flex h-14 max-w-5xl items-center justify-between px-5" aria-label="Main">
        <Link to="/" className="flex items-center gap-2">
          <Sparkle size={18} twinkle={false} />
          <span className="label text-navy">{EVENT.host} Xmas '26</span>
        </Link>
        <ul className="hidden items-center gap-1 md:flex">
          {[...NAV_ITEMS, { to: '/admin', label: 'Admin', Icon: AdminIcon, mobile: false }].map(({ to, label }) => (
            <li key={to}>
              <NavLink
                to={to}
                end={to === '/'}
                className={({ isActive }) =>
                  `label rounded-full px-2.5 py-2 transition-colors lg:px-4 ${
                    isActive ? 'bg-navy text-white' : 'text-navy hover:bg-white'
                  }`
                }
              >
                {label}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </header>
  )
}

function BottomNav() {
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-40 border-t-2 border-navy bg-white pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      <ul className="grid grid-cols-5">
        {NAV_ITEMS.filter((i) => i.mobile).map(({ to, label, Icon }) => (
          <li key={to}>
            <NavLink
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                `flex min-h-16 flex-col items-center justify-center gap-1 text-[10px] font-bold tracking-[0.12em] uppercase ${
                  isActive ? 'text-electric' : 'text-navy/70'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <span
                    className={`flex h-8 w-12 items-center justify-center rounded-full transition-colors ${
                      isActive ? 'bg-electric/15' : ''
                    }`}
                  >
                    <Icon className="h-6 w-6" />
                  </span>
                  {label}
                </>
              )}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  )
}

/** App frame: top nav (desktop), bottom tab bar (mobile), footer. */
export function PageShell() {
  // New page = fresh error boundary, so one broken page doesn't stick around.
  const { pathname } = useLocation()
  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#main"
        className="label sr-only z-50 rounded-full bg-navy px-4 py-2 text-white focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Skip to content
      </a>

      <TopNav />

      <main id="main" className="flex-1">
        <ErrorBoundary key={pathname}>
          <Outlet />
        </ErrorBoundary>
      </main>

      {/* Bottom padding on mobile so content clears the fixed tab bar. */}
      <footer className="bg-navy px-5 pt-8 pb-[calc(6rem+env(safe-area-inset-bottom))] text-center text-white md:pb-8">
        <p className="label text-silver">
          {EVENT.host} · {EVENT.venue.name}, {EVENT.venue.city} · 18.12.2026
        </p>
        <Link to="/admin" className="label mt-3 inline-block text-[10px] text-silver hover:text-white md:hidden">
          Admin
        </Link>
      </footer>

      <BottomNav />
    </div>
  )
}
