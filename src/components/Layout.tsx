import { Link, Outlet } from 'react-router'
import { EVENT } from '../config/event'
import { Sparkle } from './Sparkle'

export function Layout() {
  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#main"
        className="label sr-only z-50 rounded-full bg-navy px-4 py-2 text-white focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Skip to content
      </a>

      <header className="sticky top-0 z-40 border-b-2 border-navy bg-cream/90 pt-[env(safe-area-inset-top)] backdrop-blur">
        <nav className="mx-auto flex h-14 max-w-5xl items-center justify-between px-5" aria-label="Main">
          <Link to="/" className="flex items-center gap-2">
            <Sparkle size={18} twinkle={false} />
            <span className="label text-navy">{EVENT.host} Xmas '26</span>
          </Link>
        </nav>
      </header>

      <main id="main" className="flex-1">
        <Outlet />
      </main>

      <footer className="bg-navy px-5 py-8 pb-[calc(2rem+env(safe-area-inset-bottom))] text-center text-white">
        <p className="label text-silver">
          {EVENT.host} · {EVENT.venue.name}, {EVENT.venue.city} · 18.12.2026
        </p>
      </footer>
    </div>
  )
}
