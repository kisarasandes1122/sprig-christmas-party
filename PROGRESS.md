# Progress

Event: Friday 18 December 2026. Last updated: 15 December 2026.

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

## Phase 4B: Photo Dump

### Done
- [x] Migration 0009: `originals/` + `thumbs/` JPEG-only paths, width/height, admin list / hide / storage usage
- [x] In-browser pipeline: HEIC converted only when needed (lazy chunk), EXIF orientation, full image max 1600 px (~300–500 KB), thumbnail max 480 px (<60 KB), metadata stripped
- [x] Upload queue: max 30 per batch, images only, prepared one at a time, 3 parallel XHR uploads with progress, auto-retry with backoff, manual Retry, no duplicates on retry, name remembered, toast, counter + "Aim: 300 photos"
- [x] Gallery: sticky masonry, fixed-aspect placeholders, lazy thumbnails, pages of 40 with infinite scroll + button, live sparkle-in, "new photos" pill when scrolled down
- [x] Lightbox: swipe / keys / pinch / wheel / double-tap zoom / pan / download; slideshow `?mode=slideshow` with "Just in"
- [x] Admin Photos tab: storage meter, hide/unhide (live on open walls via broadcast hint + re-check), Download all zip with progress
- [x] Tests: `npm run test:db:photos`; unit tests for the JPEG/EXIF parser, resize maths and masonry
- [x] Browser, using the local backend stand-in (Chrome), with generated phone-size test photos:
  - 20 JPEGs with EXIF orientation 1/3/6/8, 2 iPhone-style HEICs and a PNG all came out upright and unmirrored, in both full size and thumbnail (checked by pixel colour)
  - the hand-rotation code was also checked on all 8 orientations
  - a worst-case 12.7 MB high-detail photo came out at 434 KB (1280 px)
  - the full UI upload of 24 files: 23 added, the `.txt` skipped
  - a second tab showed every arrival live
  - injected 503 errors retried automatically, and exhausted retries left a failed item that Retry fixed with exactly one row
  - lightbox swipe, keys, double-tap, pan, pinch and download, and Esc restored page scrolling
  - infinite scroll loaded all 97 photos; layout shift on load is 0.0003 (after making the route fallback full height)
  - arrivals waited behind the pill while scrolled down
  - hide and unhide reached the public wall live, and a forged broadcast didn't reveal a hidden photo
  - the zip of 12 photos was checked
  - the slideshow at 1280×800 showed a new upload as "Just in" within 3 s

### To check on the real project / devices
- [ ] Run `0009_photo_dump.sql` and `npm run verify:security`
- [ ] Real phones: an iPhone HEIC and a portrait shot (Safari decodes HEIC natively); check each full image is under 600 KB on real photos (test photos compress better than real ones)
- [ ] Gallery scrolling on a mid-range Android phone
- [ ] HEIC conversion in desktop Chrome took ~8–10 s per 12 MP photo; fine for a few, slow for a big batch

## Phase 5: Testing, hardening and launch

### Done
- [x] Migration 0010: server-side name cleaning and length limits (guests 60, uploader 40, imports 500, oversized input rejected), check constraints against markup, `admin_reset_event` and the photo-file purge window (only orphaned files, only for 15 min)
- [x] `npm run test:db:hardening` (all pass), and the existing DB suites still pass
- [x] Playwright e2e: **21 tests** across Home, 404, Teams (kiosk unlock, wrong PIN, walk-in spin matches `/teams`), Beer Pong (schedule → results → standings → Final → champions) and Photos (5 uploads, gallery, lightbox, admin hide; a real HEIC), each on iPhone 13 (WebKit), Pixel 7 and desktop. **All pass** locally against the production build with the production headers, with zero page errors or CSP violations.
- [x] Against the local stand-in:
  - `load:photos`: 300/300 in 3.5 s, 120 MB, 0 failures
  - `load:teams`: no double assignments, balanced
  - `dry-run`: all pass, then the reset left only the roster and leaders
  - `verify:security`: 57 checks pass
  - `export`: 300 photos and the CSVs, and a re-run skips them all
- [x] Error boundary on every page, offline strip, uploads that wait while offline, kiosk "Connection lost, retrying…" banner
- [x] Launch tools: QR codes + A4/A5 posters (each QR decoded again to check it), `reset:event`, `export`, keep-alive GitHub Action, production headers/CSP/caching/SPA fallback/themed 404 generated by the build
- [x] Performance:
  - HEIC converter, zip, wheel and supabase-js are lazy chunks
  - the photo wall prefetches its first page and thumbnails and skips the Suspense delay
  - Lighthouse mobile (simulated, local): Home 90–98; Photos 73–80 with 300 photos; A11y, Best Practices and SEO 100
- [x] Big-screen scaling for the kiosk and beer-pong page, checked at 1920×1080 and 1366×768 (the wheel and SPIN fit on one screen)
- [x] `RUNBOOK.md`, `docs/DEVICE-CHECKLIST.md`

### To check on the real project / devices
- [ ] Run `0010_hardening.sql` and `0011_explicit_read_grants.sql` (the live project showed "permission denied for table attendees": newer Supabase projects don't grant table access automatically; the local test database now behaves the same); then `npm run verify:security`
- [ ] Deploy with `VITE_SUPABASE_URL` set (the CSP is built for that project); check the response headers on the live site
- [ ] `E2E_BASE_URL=… E2E_ADMIN_PIN=… npm run e2e` against the deployed site, **then `npm run reset:event`**
- [ ] `npm run load:teams`, then `npm run dry-run` on the real project (counts against the 5 GB/month egress: ~120 MB up plus whatever the slideshow pulls), then `npm run reset:event -- roster.csv`
- [ ] PageSpeed Insights (mobile) on Home and Photos of the live site; aim for 90+
- [ ] `npm run qr -- https://<site>`, print, and scan each poster with an iPhone and an Android phone
- [ ] Add the GitHub secrets for the keep-alive workflow and run it once by hand
- [ ] Work through `docs/DEVICE-CHECKLIST.md` (real HEIC photos, projector at 5 m, venue Wi-Fi)

## Phase 6: Team names, outfit vote, team scoreboard

- [x] 0012: editable team names, leaders chosen on the day (old leaders become guests), teams on Realtime
- [x] Admin → Teams: name field + leader picker per team; team names everywhere (wheel wraps long names)
- [x] 0013: Men/Women tags, private votes, `cast_vote` with server-side rules, reveal with ties
- [x] `/vote` page (pick your name, vote per category, self-vote allowed, winners after Reveal) and Admin → Voting
- [x] 0014: games + team scores, Realtime; `/scores` leaderboard (+ `?mode=screen`) and Admin → Scores grid
- [x] Reset clears votes and scores; nav: Home, Teams, Scores, Vote, Photos on phones
- [x] DB tests (teams, vote, scores), verify:security, e2e (teams, vote, scores)

- [x] 0015: "DELETE requires a WHERE clause" on Supabase (regenerate schedule, event reset) fixed; hardening test checks every function

Acceptance (needs the real project):
- [ ] Run `0012`, `0013`, `0014`, `0015` in the SQL Editor, then deploy straight away (between the two, the old site shows teams without leaders)
- [ ] Rename the 5 teams in Admin → Teams
- [ ] Add the 5 old leaders to `roster.csv`, then `npm run reset:event -- roster.csv` (it now removes every guest)
- [ ] `npm run verify:security`

## Notes for later phases
- `settings` has no public read policy. If kiosk state must be public, add a narrow policy or a public function that returns only kiosk keys, never `admin_pin_hash`.
- Hidden photos' files stay reachable by direct URL (public bucket). An admin delete function would be needed to remove them.
- `verify_admin_pin` has no rate limit. Use a strong PIN.
- Team names in `seed.sql` are placeholders (they now show on the wheel and team cards).
- Admin reassign/unassign can deliberately unbalance teams; the admin page warns and later spins even them out again.
- Local Node is 22.11; Vite 8 needs 22.12+. Builds work after `npm install --no-save` of the Windows rolldown/oxlint binaries (they disappear on the next `npm install`). Upgrading Node fixes this for good.
