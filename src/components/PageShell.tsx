import type { ComponentType } from 'react'
import { Link, NavLink, Outlet } from 'react-router'
import { EVENT } from '../config/event'
import { AdminIcon, HomeIcon, PhotosIcon, PongIcon, TeamsIcon } from './NavIcons'
import { Sparkle } from './Sparkle'

type NavItem = { to: string; label: string; Icon: ComponentType<{ className?: string }> }

/** Public sections. /admin stays out of the mobile tab bar on purpose. */
const NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'Home', Icon: HomeIcon },
  { to: '/teams', label: 'Teams', Icon: TeamsIcon },
  { to: '/beer-pong', label: 'Beer Pong', Icon: PongIcon },
  { to: '/photos', label: 'Photos', Icon: PhotosIcon },
]

function TopNav() {
  return (
    <header className="sticky top-0 z-40 border-b-2 border-navy bg-cream/90 pt-[env(safe-area-inset-top)] backdrop-blur">
      <nav className="mx-auto flex h-14 max-w-5xl items-center justify-between px-5" aria-label="Main">
        <Link to="/" className="flex items-center gap-2">
          <Sparkle size={18} twinkle={false} />
          <span className="label text-navy">{EVENT.host} Xmas '26</span>
        </Link>
        <ul className="hidden items-center gap-1 md:flex">
          {[...NAV_ITEMS, { to: '/admin', label: 'Admin', Icon: AdminIcon }].map(({ to, label }) => (
            <li key={to}>
              <NavLink
                to={to}
                end={to === '/'}
                className={({ isActive }) =>
                  `label rounded-full px-4 py-2 transition-colors ${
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
      className="fixed inset-x-0 bottom-0 z-40 border-t-2 border-navy bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
    >
      <ul className="grid grid-cols-4">
        {NAV_ITEMS.map(({ to, label, Icon }) => (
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
        <Outlet />
      </main>

      {/* Bottom padding on mobile so content clears the fixed tab bar. */}
      <footer className="bg-navy px-5 pt-8 pb-[calc(6rem+env(safe-area-inset-bottom))] text-center text-white md:pb-8">
        <p className="label text-silver">
          {EVENT.host} · {EVENT.venue.name}, {EVENT.venue.city} · 18.12.2026
        </p>
        <Link to="/admin" className="label mt-3 inline-block text-[10px] text-silver/60 hover:text-white md:hidden">
          Admin
        </Link>
      </footer>

      <BottomNav />
    </div>
  )
}
