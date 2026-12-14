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

## Notes for later phases
- Remove the `/admin` debug card.
- `settings` has no public read policy. If kiosk state must be public, add a narrow policy or a public function that returns only kiosk keys, never `admin_pin_hash`.
- Hiding a photo sends no Realtime event to the public (RLS filters it out). Clients should refetch or poll, or use a broadcast channel, to drop hidden photos.
- Hidden photos' files stay reachable by direct URL (public bucket). An admin delete function would be needed to remove them.
- `verify_admin_pin` has no rate limit. Use a strong PIN.
- Team names in `seed.sql` are placeholders.
- Local Node is 22.11; Vite 8 needs 22.12+. Builds work after `npm install --no-save` of the Windows rolldown/oxlint binaries (they disappear on the next `npm install`). Upgrading Node fixes this for good.
