# Progress

Event: Friday 18 December 2026. Last updated: 14 December 2026.

## Phase 1: Foundation

### Done (in repo)
- [x] Vite + React + TS, Tailwind v4, React Router; routes `/`, `/teams`, `/beer-pong`, `/photos`, `/admin`
- [x] Design tokens, fonts, chrome text, Sparkle, DiscoBall, Button, Card, PageShell (bottom nav mobile / top nav desktop)
- [x] `getSupabase()` with a clear `MissingSupabaseEnvError`
- [x] `netlify.toml` + `public/_redirects`
- [x] Migrations 0001 to 0006: schema, RLS + revoked write grants, PIN functions, storage bucket + policies, realtime, roster import function
- [x] `supabase/seed.sql`: 5 teams + leaders
- [x] `scripts/seed-roster.ts` + sample `roster.csv`
- [x] `scripts/verify-security.ts` (acceptance checks against the live project)
- [x] Temporary teams debug card on `/admin`
- [x] Migrations tested locally in an embedded Postgres (PGlite) with a stand-in for Supabase's roles and storage schema: 36/36 checks pass (anon reads, blocked writes, PIN true only for the correct value, photo path rules, storage insert-only, hidden photos invisible, seed and 0004/0005 re-runnable)
- [x] `npm run build` and `npm run lint` pass

### To do (needs the organiser's accounts)
- [ ] Create Supabase project, run migrations + seed, set admin PIN
- [ ] `npm run verify:security` against the real project (covers the real Storage API: 10 MB rejection, no delete)
- [ ] Import the real roster
- [ ] Deploy to Netlify or Cloudflare Pages with env vars; check all 5 routes on phone + laptop and the `/admin` debug card

## Phase 2: Home page

### Done
- [x] Hero: canvas disco ball (lit tiles, float, glow, sparkles) and poster title layout (pills, chrome GROOVY, script Christmas!)
- [x] Countdown with before, live and after states; `?now=` override (Colombo time by default)
- [x] Detail strip, welcome + dress code card with icons, venue map (mounted on scroll) + Maps/directions buttons
- [x] .ics generated client-side (TZID Asia/Colombo + VTIMEZONE); static copy for iOS; Google Calendar link
- [x] Explore cards, sign-off with sparkle divider
- [x] Title, meta description, OG/Twitter tags, generated OG image (`npm run og`)
- [x] Self-hosted, preloaded fonts; robots.txt; cache headers for fonts/assets; text/calendar header for .ics
- [x] Tests: `npm test` passes with the clock set to UTC, Los Angeles (UTC-8), Tokyo and Kiritimati (UTC+14)
- [x] .ics parsed by ical.js: 10:00 to 16:00 Asia/Colombo = 04:30 to 10:30 UTC, also with a Los Angeles machine clock
- [x] Browser: all three countdown states via `?now=`, live tick from 09:59:57 into "party is ON"; layouts checked at 360, 1280 and 1920 px
- [x] Lighthouse mobile (production build, 4 runs): performance 94 to 99, accessibility 100, best practices 100, SEO 100, CLS 0

### To check on real devices (can't be done here)
- [ ] Open the .ics in Apple Calendar (iPhone + Mac) and import it into Google Calendar
- [ ] Share the deployed link in WhatsApp and Slack to confirm the preview card (needs `VITE_SITE_URL` / Netlify `URL`)
- [ ] Confirm `VENUE_ADDRESS` finds the right place (the map search currently lands on "Tilapiya Colombo | BYOB Restaurant")

## Phase 3: Team divider

### Done
- [x] Migration 0007: `assign_team` (advisory lock, min-count random pick, already-assigned guard), `add_walkin`, `admin_reassign`, `admin_unassign`, `admin_reset_teams`, `admin_remove_attendee`, `team_counts` view
- [x] Kiosk `/teams?mode=kiosk`: PIN gate (sessionStorage), name search, walk-ins, SVG wheel with greyed full teams, server-first spin, reveal with confetti and roster, 8 s auto-reset, optional sound
- [x] Public `/teams`: live team cards (Realtime + polling fallback), "Find my team", progress line, balance explainer
- [x] Admin `/admin`: sizes and balance check, add names, reassign/unassign, remove, reset with confirm dialog; Phase 1 debug card removed
- [x] Balance simulation on real Postgres 17: N = 20 to 30, 200 runs each, 44,000 check-ins, spread never above 1; 25 gives 5/5/5/5/5, 27 gives 6/6/5/5/5, 30 gives 6/6/6/6/6
- [x] Concurrency: 50 rounds x 20 simultaneous calls on 10 connections, no double assignment, balance held. The test fails without the lock.
- [x] Browser, using the local backend stand-in:
  - wheel stopped on the server-chosen team in 14 of 14 spins (8 desktop, 6 at 375 px), never on a greyed slice
  - a second tab updated live without a refresh
  - lost response and app-level network error, then retry: same team, no double assignment
  - walk-in duplicate rejected
  - every admin action works
- [x] Teams and Admin pages lazy-loaded, so the home page bundle stays at 290 kB (supabase-js only loads on data pages)

### To check on the real project
- [ ] Run `0007_team_assignment.sql` in Supabase, then `npm run verify:security`
- [ ] Spin on the actual entrance device (tablet/phone) and watch `/teams` on a second phone over mobile data
- [ ] Do a rehearsal, then **Reset teams** in Admin before guests arrive

## Phase 4A: Beer Pong

### Done
- [x] Migration 0008: circle-method schedule, match status, result validation (exactly 10, or overtime), Final generation with tie handling, public standings function
- [x] `/beer-pong`: Now playing / Up next banner, rounds with byes, LIVE glow, live standings with leader shimmer, Final bracket card with trophy, CHAMPIONS celebration
- [x] Admin Beer Pong tab: schedule, mark live, score steppers, edit score, Final (with finalist pickers on ties)
- [x] `npm run test:db:beer-pong`: schedule shape, score rules, hand-checked standings, h2h, ties, Final gating
- [x] Browser, using the local backend stand-in:
  - schedule, live status and scores reached a second tab live
  - steppers and the corrected score worked
  - the public standings matched the hand-checked table exactly
  - Final 1st vs 2nd, and the Champions screen on the public tab
  - layout checked at 544 px and 1280 px

### To check on the real project
- [ ] Run `0008_beer_pong.sql`; generate the schedule on the day (Admin → Beer Pong)

## Notes for later phases
- Remove the `/admin` debug card.
- `settings` has no public read policy. If kiosk state must be public, add a narrow policy or a public function that returns only kiosk keys, never `admin_pin_hash`.
- Hiding a photo sends no Realtime event to the public (RLS filters it out). Clients should refetch or poll, or use a broadcast channel, to drop hidden photos.
- Hidden photos' files stay reachable by direct URL (public bucket). An admin delete function would be needed to remove them.
- `verify_admin_pin` has no rate limit. Use a strong PIN.
- Team names in `seed.sql` are placeholders (they now show on the wheel and team cards).
- Admin reassign/unassign can deliberately unbalance teams; the admin page warns and later spins even them out again.
- Local Node is 22.11; Vite 8 needs 22.12+. Builds work after `npm install --no-save` of the Windows rolldown/oxlint binaries (they disappear on the next `npm install`). Upgrading Node fixes this for good.
