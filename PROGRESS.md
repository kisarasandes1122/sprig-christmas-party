# Progress

Event: Friday 18 December 2026. Last updated: 14 December 2026.

## Phase 1: Foundation and event page ✅

- [x] Vite + React + TS scaffold, Tailwind v4, React Router
- [x] Design tokens, fonts, chrome headline style, mirror grid, glow
- [x] Disco ball, sparkle, countdown components
- [x] Home page: hero, intro, countdown, When / Where / Dress code cards
- [x] Google Calendar and Maps links
- [x] `prefers-reduced-motion` respected globally
- [x] Supabase browser client (anon key only), `.env.example`
- [x] Netlify and Cloudflare Pages config (SPA fallback)
- [x] `npm run build` and `npm run lint` pass

## Next phases (to confirm)

Features beyond Phase 1 have not been specified yet. Planned foundation for any write feature:

- **Phase 2: Supabase security foundation.** `supabase/migrations/0001_*.sql`: `pgcrypto`, a private admin-secret table storing a bcrypt hash of the PIN, a `verify_admin_pin()` helper, RLS on every table (public `SELECT` only), and the pattern for `SECURITY DEFINER` write functions.
- Later phases: feature work as defined by the organisers.

## Notes

- Local Node is 22.11; Vite 8 needs 22.12+. Builds work locally after installing the Windows rolldown/oxlint binaries with `--no-save`; upgrading Node removes the need. Netlify/Cloudflare use Node 22 (latest) via config.
